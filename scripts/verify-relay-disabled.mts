// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Optional relay settings must leave existing authentication behavior unchanged when absent/incomplete. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

assert.ok(!fs.existsSync('package.json'), 'Run in an empty directory');
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');
const phoneSite = process.env.NEXT_PUBLIC_AWD_SITE !== 'intl';
Object.assign(process.env, { AWD_SMS_ACCESS_KEY_ID: 'synthetic', AWD_SMS_ACCESS_KEY_SECRET: 'synthetic', AWD_SMS_SIGN_NAME: 'synthetic', AWD_SMS_TEMPLATE_CODE: 'synthetic', AWD_RELAY_SEND_CAP: '1' });
globalThis.fetch = (async () => Response.json({ Code: 'OK' })) as typeof fetch;
const { fakeMail } = await import('./fake-mail.mjs');
const mail = await fakeMail();
console.log('fixture mail ready');
const { NextRequest } = await import('next/server');
const { getDb } = await import('@/lib/db');
const users = await import('@/lib/users');
const { MAX_SIGN_INS } = await import('@/lib/login-throttle');
const { relaySignature, relayEnabled } = await import('@/lib/relay-source');
const { purgeCodeSendRecords } = await import('@/lib/code-send-guard');
const db = getDb();
console.log('fixture database ready');
const SEND = phoneSite ? '/api/auth/sms-login/send-code' : '/api/auth/mail-login/send-code';
const RESET = '/api/auth/password/reset/send-code', DONE = '/api/auth/password/reset';
const CHALLENGE = '/api/auth/captcha-challenge', EXCHANGE = '/api/auth/exchange-key', LOGIN = '/api/auth/login';
const routes = {
  [SEND]: (phoneSite ? await import('@/app/api/auth/sms-login/send-code/route') : await import('@/app/api/auth/mail-login/send-code/route')).POST,
  [RESET]: (await import('@/app/api/auth/password/reset/send-code/route')).POST,
  [DONE]: (await import('@/app/api/auth/password/reset/route')).POST,
  [CHALLENGE]: (await import('@/app/api/auth/captcha-challenge/route')).POST,
  [EXCHANGE]: (await import('@/app/api/auth/exchange-key/route')).POST,
  [LOGIN]: (await import('@/app/api/auth/login/route')).POST,
};
const SOURCE = '2001:db8:41:2::1', OTHER = '2001:db8:41:2::2', CLAIMED = '203.0.113.9';
const table = phoneSite ? 'sms_send_log' : 'mail_send_log';
const contact = (i: number) => phoneSite ? { phone: `139${String(i).padStart(8, '0')}` } : { email: `disabled${i}@example.invalid` };
const clear = () => db.exec('DELETE FROM sms_send_log; DELETE FROM mail_send_log; DELETE FROM captcha_challenge; DELETE FROM login_attempt; DELETE FROM relay_signature; DELETE FROM sms_code; DELETE FROM mail_code');
let headerMode = 'invalid';
async function call(route: string, body: Record<string, unknown>, from = SOURCE, withHeaders = true) {
  const account = String(body.phone || body.email || body.account || '');
  const time = String(Date.now() - (headerMode === 'expired' ? 61_000 : 0));
  const headers: Record<string, string> = withHeaders && headerMode !== 'absent' ? {
    'X-AWD-Relay-Client-IP': CLAIMED,
    'X-AWD-Relay-Sig': `v1:${time}:${relaySignature(headerMode === 'invalid' ? 'wrong'.repeat(9) : 'synthetic '.repeat(4), time, CLAIMED, route, account)}`,
  } : {};
  const response = await routes[route](new NextRequest(`http://localhost${route}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': from, ...headers }, body: JSON.stringify(body),
  }));
  return { status: response.status, body: await response.json() };
}
console.log('fixture routes ready');
for (headerMode of ['absent', 'invalid', 'expired']) for (const settings of [{}, { AWD_RELAY_SOURCE_IPS: SOURCE }, { AWD_RELAY_SECRET: 'synthetic '.repeat(4) }, { AWD_RELAY_SOURCE_IPS: SOURCE, AWD_RELAY_SECRET: 'short' }, { AWD_RELAY_SOURCE_IPS: SOURCE, AWD_RELAY_SECRET: 'synthetic '.repeat(4) }]) {
  delete process.env.AWD_RELAY_SECRET; delete process.env.AWD_RELAY_SOURCE_IPS;
  Object.assign(process.env, settings);
  assert.equal(relayEnabled(), 'AWD_RELAY_SECRET' in settings && settings.AWD_RELAY_SECRET === 'synthetic '.repeat(4) && 'AWD_RELAY_SOURCE_IPS' in settings);
  for (const route of [SEND, RESET]) {
    clear();
    const plain = await call(route, contact(1), SOURCE, false);
    clear();
    assert.deepEqual(await call(route, contact(1)), plain);
    assert.equal(plain.status, 200);
    assert.deepEqual(db.prepare(`SELECT ip, relayed FROM ${table}`).get(), { ip: SOURCE, relayed: 0 });
    for (let i = 2; i <= 5; i++) assert.equal((await call(route, contact(i))).status, 200);
    assert.equal((await call(route, contact(6))).status, 429);
    assert.equal((await call(route, contact(7), OTHER)).status, 200, 'IPv6 addresses in one /64 stay separate while disabled');
  }
  clear();
  assert.equal((await call(CHALLENGE, { ...contact(8), purpose: 'login' })).status, 200);
  assert.equal((db.prepare('SELECT ip FROM captcha_challenge').get() as { ip: string }).ip, SOURCE);
  for (const route of [LOGIN, EXCHANGE, DONE]) {
    const body = route === DONE ? { ...contact(9), code: '123456', password: 'Synthetic disabled password' } : { account: 'does-not-exist', password: 'Synthetic disabled password' };
    clear(); const plain = await call(route, body, SOURCE, false);
    clear(); assert.deepEqual(await call(route, body), plain);
    assert.equal(plain.status, 401);
    assert.deepEqual(db.prepare("SELECT key FROM login_attempt WHERE scope = 'ip'").all(), [{ key: SOURCE }]);
  }
  assert.equal((db.prepare('SELECT COUNT(*) n FROM relay_signature').get() as { n: number }).n, 0);
  console.log('ok - absent/incomplete configuration ignores relay headers on every route, preserving original IP quotas');
}
// Successful sign-ins and the original shared queue remain unrestricted by the optional relay limits.
process.env.AWD_RELAY_SECRET = 'synthetic '.repeat(4); process.env.AWD_RELAY_SOURCE_IPS = SOURCE;
headerMode = 'absent';
clear();
const password = 'Synthetic disabled password';
const user = (await users.createUser({ username: 'disabled-login', email: 'disabled-login@example.invalid', password, displayName: 'Synthetic' })).user!;
if (phoneSite) users.bindPhone(user.id, '13900000999');
for (headerMode of ['absent', 'invalid', 'expired']) for (const route of [LOGIN, EXCHANGE]) {
  for (let i = 0; i <= MAX_SIGN_INS; i++) assert.equal((await call(route, { account: user.username, password })).status, 200);
  const concurrent = await Promise.all(Array.from({ length: 4 }, () => call(route, { account: user.username, password })));
  assert.ok(concurrent.every(r => r.status === 200));
}
assert.equal((db.prepare("SELECT COUNT(*) n FROM login_attempt WHERE scope='signin'").get() as { n: number }).n, 0);
let derived = 0;
const original = crypto.scrypt;
crypto.scrypt = ((...args: Parameters<typeof crypto.scrypt>) => { derived++; return original(...args); }) as typeof crypto.scrypt;
await call(LOGIN, { account: 'does-not-exist', password });
crypto.scrypt = original;
assert.equal(derived, 0, 'disabled unknown-account handling retains the original path');
db.prepare('INSERT INTO captcha_challenge(id,answerHash,account,purpose,ip,createdAt,expiresAt) VALUES(?,?,?,?,?,?,?)').run('old', 'synthetic', 'synthetic', 'login', SOURCE, 0, 0);
delete process.env.AWD_RELAY_SECRET;
assert.equal(purgeCodeSendRecords(), 0, 'optional cleanup is off; master contact-log cleanup remains responsible');
assert.ok(db.prepare("SELECT 1 FROM captcha_challenge WHERE id='old'").get());
mail.stop();
console.log(`PASS ${phoneSite ? 'cn' : 'intl'}: disabled relay preserves baseline headers, IPv6, sign-ins, queue and cleanup`);
