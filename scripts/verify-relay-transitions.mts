// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Synthetic compatibility fixtures; no network or password hashing. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty directory');
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');
const { getDb } = await import('@/lib/db');
const { assertCodeSendAllowed, CodeSendBlocked } = await import('@/lib/code-send-guard');
const { reserveAttempt, MAX_IP_FAILURES } = await import('@/lib/login-throttle');
const { issueChallenge } = await import('@/lib/captcha-challenge');
const db = getDb(), ip = '2001:db8:51:2::9';
const on = () => Object.assign(process.env, { AWD_RELAY_SECRET: 'synthetic '.repeat(4), AWD_RELAY_SOURCE_IPS: '198.51.100.7' });
const off = () => { delete process.env.AWD_RELAY_SECRET; delete process.env.AWD_RELAY_SOURCE_IPS; };
const clear = () => db.exec('DELETE FROM sms_send_log; DELETE FROM mail_send_log; DELETE FROM login_attempt; DELETE FROM captcha_challenge');
// Fully configured website alone must not change unsigned/invalid/expired requests.
const { codeSource, relaySignature } = await import('@/lib/relay-source');
for (const mode of ['absent', 'invalid', 'expired']) {
  clear(); on(); process.env.AWD_RELAY_SOURCE_IPS = ip;
  const timestamp = String(Date.now() - (mode === 'expired' ? 61_000 : 0));
  const headers: Record<string, string> = { 'x-real-ip': ip };
  if (mode !== 'absent') {
    headers['X-AWD-Relay-Client-IP'] = '203.0.113.9';
    headers['X-AWD-Relay-Sig'] = `v1:${timestamp}:${relaySignature(mode === 'invalid' ? 'wrong'.repeat(9) : process.env.AWD_RELAY_SECRET!, timestamp, '203.0.113.9', '/api/auth/captcha-challenge', mode)}`;
  }
  const source = codeSource(new Request('http://localhost/api/auth/captcha-challenge', { headers }), mode);
  assert.deepEqual(source, { ip, relayed: false });
  const issued = await issueChallenge({ account: mode, purpose: 'login' }, source);
  assert.equal((db.prepare('SELECT ip FROM captcha_challenge WHERE id=?').get(issued.id) as { ip: string }).ip, ip, `${mode}: configured website retains the complete source address`);
}
// Legacy and new records each represent one operation, never duplicate rows.
for (const table of ['sms_send_log', 'mail_send_log']) {
  clear(); off();
  const contact = table === 'sms_send_log' ? 'phone' : 'email';
  for (let i = 0; i < 5; i++) db.prepare(`INSERT INTO ${table}(scene,${contact},sentAt,ip,relayed) VALUES('signin',?,?,?,?)`).run(`fixture-${i}`, Date.now(), ip, i >= 3 ? 1 : 0);
  on();
  assert.throws(() => assertCodeSendAllowed({ ip, relayed: true }), CodeSendBlocked, 'enabled request includes old full-address records');
  off();
  assert.throws(() => assertCodeSendAllowed(ip), CodeSendBlocked, 'disabled request retains all operations');
}
clear(); off();
for (let i = 0; i < MAX_IP_FAILURES - 1; i++) reserveAttempt(`old-${i}`, ip)!.fail();
on();
const final = reserveAttempt('new-final', ip, true); assert.ok(final); final.fail();
assert.equal(reserveAttempt('new-over', ip, true), null);
assert.equal((db.prepare("SELECT COUNT(*) n FROM login_attempt WHERE scope='ip' AND key=?").get(ip) as { n: number }).n, MAX_IP_FAILURES, 'all writes retain the full address for old readers');
off(); assert.equal(reserveAttempt('old-over', ip), null);
// Old SQL readers still see every new challenge, after turning the feature off.
clear(); off();
for (let i = 0; i < 29; i++) db.prepare('INSERT INTO captcha_challenge(id,answerHash,account,purpose,ip,createdAt,expiresAt) VALUES(?,?,?,?,?,?,?)').run(`old-${i}`, 'synthetic', `account-${i}`, 'login', ip, Date.now(), Date.now() + 60_000);
on();
await issueChallenge({ account: 'last', purpose: 'login' }, { ip, relayed: true });
assert.equal((db.prepare('SELECT COUNT(*) n FROM captcha_challenge WHERE ip=?').get(ip) as { n: number }).n, 30);
await assert.rejects(issueChallenge({ account: 'overflow-new', purpose: 'login' }, { ip, relayed: true }), CodeSendBlocked);
off(); await assert.rejects(issueChallenge({ account: 'overflow-old', purpose: 'login' }, ip), CodeSendBlocked);
console.log(`PASS ${process.env.NEXT_PUBLIC_AWD_SITE}: off/on/off retains send, password-attempt and challenge quotas with full-address old-reader compatibility`);
