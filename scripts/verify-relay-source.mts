// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Code requests passed on by our own backend with the user's address (lib/relay-source.ts, doc/relay-client-ip.md).
 * Synthetic data, nothing is sent. Run in an empty directory, once per site.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');
const phoneSite = process.env.NEXT_PUBLIC_AWD_SITE !== 'intl';
const SECRET = 'synthetic '.repeat(4), CLOUD = '198.51.100.7';
Object.assign(process.env, { AWD_SMS_ACCESS_KEY_ID: 'synthetic', AWD_SMS_ACCESS_KEY_SECRET: 'synthetic', AWD_SMS_SIGN_NAME: 'synthetic', AWD_SMS_TEMPLATE_CODE: 'synthetic',
    AWD_MAIL_RESEND_KEY: 'synthetic', AWD_MAIL_FROM: 'synthetic@example.invalid' });
const on = () => Object.assign(process.env, { AWD_RELAY_SOURCE_IPS: `192.0.2.1, ${CLOUD}, 2001:db8:c::1`, AWD_RELAY_SECRET: SECRET });
delete process.env.AWD_RELAY_SEND_CAP;

const { NextRequest } = await import('next/server');
const { getDb } = await import('@/lib/db');
const { ipBucket, relaySendCap, relaySignature, codeSource } = await import('@/lib/relay-source');
const { MAX_PER_IP_PER_WINDOW, MAX_PER_IP_PER_DAY, IP_WINDOW_MS, DAY_MS, purgeCodeSendRecords } = await import('@/lib/code-send-guard');
const db = getDb();
let passed = 0;
const ok = (m: string) => { passed++; console.log('  ok -', m); };
let delivered = 0;
globalThis.fetch = (async () => { delivered++; await new Promise(r => setTimeout(r, 5)); return new Response(JSON.stringify({ Code: 'OK' })); }) as typeof fetch;
const { fakeMail } = await import('./fake-mail.mjs');
const mailService = await fakeMail();
const sentCodes = () => delivered + mailService.mails.length;
const warnings: string[] = [];
console.warn = (...a: unknown[]) => { warnings.push(a.join(' ')); };

const SEND = phoneSite ? '/api/auth/sms-login/send-code' : '/api/auth/mail-login/send-code';
const RESET = '/api/auth/password/reset/send-code', CHALLENGE = '/api/auth/captcha-challenge', EXCHANGE = '/api/auth/exchange-key', RESET_DONE = '/api/auth/password/reset';
type Handler = (r: InstanceType<typeof NextRequest>) => Promise<Response>;
const routes: Record<string, Handler> = {
    [SEND]: (phoneSite ? await import('@/app/api/auth/sms-login/send-code/route') : await import('@/app/api/auth/mail-login/send-code/route')).POST as Handler,
    [RESET]: (await import('@/app/api/auth/password/reset/send-code/route')).POST as Handler,
    [EXCHANGE]: (await import('@/app/api/auth/exchange-key/route')).POST as Handler,
    [RESET_DONE]: (await import('@/app/api/auth/password/reset/route')).POST as Handler,
    [CHALLENGE]: (await import('@/app/api/auth/captcha-challenge/route')).POST as Handler,
};
let n = 0;
const contact = () => { n++; return phoneSite ? `139${String(n).padStart(8, '0')}` : `user${n}@example.invalid`; };
const bodyOf = (account: string, more = {}) => ({ [phoneSite ? 'phone' : 'email']: account, ...more });
let clock = 0;
/** Every signature gets a time of its own, as the backend's do. */
const stamp = (offset = 0) => String(Date.now() + offset - (clock = (clock + 1) % 5000));
const sign = (ip: string, account: string, { path: p = SEND, ts = stamp(), secret = SECRET, signedIp = ip } = {}) =>
    ({ 'X-AWD-Relay-Client-IP': ip, 'X-AWD-Relay-Sig': `v1:${ts}:${relaySignature(secret, ts, signedIp, p, account)}` });
async function call(p: string, account: string, headers: Record<string, string>, { from = CLOUD, more = {} } = {}) {
    const res = await routes[p](new NextRequest(`http://localhost${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': from, ...headers }, body: JSON.stringify(bodyOf(account, more)) }));
    return { status: res.status, data: await res.json() };
}
const TABLE = phoneSite ? 'sms_send_log' : 'mail_send_log';
const last = () => db.prepare(`SELECT ip, relayed FROM ${TABLE} ORDER BY rowid DESC LIMIT 1`).get();
const total = () => (db.prepare(`SELECT COUNT(*) AS n FROM ${TABLE}`).get() as { n: number }).n;
const clear = () => { db.exec('DELETE FROM sms_send_log; DELETE FROM mail_send_log; DELETE FROM captcha_challenge; DELETE FROM relay_signature; DELETE FROM login_attempt; DELETE FROM sms_code; DELETE FROM mail_code'); delivered = 0; mailService.mails.length = 0; warnings.length = 0; };

// ---- The published examples ----
const doc = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'doc', 'relay-client-ip.md'), 'utf8');
const secretInDoc = /密钥 `([^`]+)`/.exec(doc)![1];
const examples = [...doc.matchAll(/时间戳 {2}(\d+)\n地址 {4}(\S+)\n路径 {4}(\S+)\n账号 {4}'([^']*)'[^\n]*\nX-AWD-Relay-Sig: v1:(\d+):([0-9a-f]+)/g)];
assert.equal(examples.length, 3);
for (const [, ts, ip, p, account, ts2, sig] of examples) {
    assert.equal(ts, ts2);
    assert.equal(relaySignature(secretInDoc, ts, ip, p, account), sig);
    assert.equal(crypto.createHmac('sha256', secretInDoc).update(`awd-relay-v1\n${ts}\n${ip}\n${p}\n${account}`).digest('hex'), sig);
}
for (const p of Object.keys(routes)) assert.ok(doc.includes(`\`${p}\``), p);
ok('the examples in the document match');

// ---- Off unless both settings are there ----
for (const env of [{}, { AWD_RELAY_SOURCE_IPS: CLOUD }, { AWD_RELAY_SECRET: SECRET }, { AWD_RELAY_SOURCE_IPS: CLOUD, AWD_RELAY_SECRET: 'short' }]) {
    delete process.env.AWD_RELAY_SOURCE_IPS; delete process.env.AWD_RELAY_SECRET;
    Object.assign(process.env, env);
    clear();
    const a = contact(), key = (env as { AWD_RELAY_SECRET?: string }).AWD_RELAY_SECRET ?? '';
    assert.equal((await call(SEND, a, sign('203.0.113.9', a, { secret: key }))).status, 200);
    assert.deepEqual(last(), { ip: CLOUD, relayed: 0 });
}
ok('without the list or the secret the headers mean nothing');
on();

// ---- Many users behind one backend ----
clear();
for (let i = 1; i <= 12; i++) { const a = contact(); assert.equal((await call(SEND, a, sign(`203.0.113.${i}`, a))).status, 200, String(i)); assert.deepEqual(last(), { ip: `203.0.113.${i}`, relayed: 1 }); }
for (let i = 1; i < MAX_PER_IP_PER_WINDOW; i++) { const a = contact(); assert.equal((await call(SEND, a, sign('203.0.113.1', a))).status, 200); }
let a = contact();
const over = await call(SEND, a, sign('203.0.113.1', a));
assert.equal(over.status, 429); assert.equal(over.data.error, 'too_many_requests');
assert.equal((await call(SEND, a, {}, { from: '203.0.113.1' })).status, 429, 'the same person directly on the website shares the count');
ok('each user has the usual limit; one user cannot use up the others');
clear();
db.transaction(() => { for (let i = 0; i < MAX_PER_IP_PER_DAY; i++) db.prepare(`INSERT INTO ${TABLE} (scene, ${phoneSite ? 'phone' : 'email'}, sentAt, ip, relayed) VALUES ('signin', ?, ?, '203.0.113.50', 1)`).run(`day${i}`, Date.now() - IP_WINDOW_MS - 60_000); })();
a = contact();
assert.equal((await call(SEND, a, sign('203.0.113.50', a))).status, 429);
ok('the daily limit counts by user as well');

// ---- Not trusted: counted under the backend's address, same answer, no reason given ----
const plain = async () => { clear(); const c = contact(); return call(SEND, c, {}); };
const normal = await plain();
const cases: [string, (account: string) => Record<string, string>, string][] = [
    ['no signature', () => ({ 'X-AWD-Relay-Client-IP': '203.0.113.9' }), 'signature_format'],
    ['no address', c => ({ 'X-AWD-Relay-Sig': sign('203.0.113.9', c)['X-AWD-Relay-Sig'] }), 'address_format'],
    ['garbage', () => ({ 'X-AWD-Relay-Client-IP': '203.0.113.9', 'X-AWD-Relay-Sig': 'v1:abc' }), 'signature_format'],
    ['upper-case signature', c => { const h = sign('203.0.113.9', c); return { ...h, 'X-AWD-Relay-Sig': h['X-AWD-Relay-Sig'].toUpperCase().replace('V1', 'v1') }; }, 'signature_format'],
    ['another secret', c => sign('203.0.113.9', c, { secret: SECRET + 'x' }), 'signature'],
    ['another address', c => sign('203.0.113.9', c, { signedIp: '203.0.113.8' }), 'signature'],
    ['another account', () => sign('203.0.113.9', 'someone-else'), 'signature'],
    ['another path', c => sign('203.0.113.9', c, { path: RESET }), 'signature'],
    ['too old', c => sign('203.0.113.9', c, { ts: String(Date.now() - 61_000) }), 'timestamp'],
    ['too far ahead', c => sign('203.0.113.9', c, { ts: String(Date.now() + 65_000) }), 'timestamp'],
    ['seconds instead of milliseconds', c => sign('203.0.113.9', c, { ts: String(Math.floor(Date.now() / 1000)) }), 'signature_format'],
    ...['203.0.113', '203.0.113.999', '203.0.113.9:443', '[2001:db8::1]', '2001:db8::/64', 'fe80::1%eth0', 'localhost', '203.0.113.9, 203.0.113.10', "1' OR '1'='1"]
        .map(ip => [`address ${ip}`, (c: string) => sign(ip, c), 'address_format'] as [string, (c: string) => Record<string, string>, string]),
];
for (const [name, headers, reason] of cases) {
    clear();
    const c = contact();
    assert.deepEqual(await call(SEND, c, headers(c)), normal, name);
    assert.deepEqual(last(), { ip: CLOUD, relayed: 0 }, name);
    assert.deepEqual(warnings, [`[relay] ignored: ${reason}`], name);
}
ok(`${cases.length} kinds of bad headers are ignored; only a reason code is logged`);
clear();
for (const from of ['198.51.100.8', '203.0.113.200']) {
    a = contact();
    assert.deepEqual(await call(SEND, a, sign('203.0.113.9', a), { from }), normal);
    assert.deepEqual(last(), { ip: from, relayed: 0 });
}
assert.deepEqual(warnings, ['[relay] ignored: source'], 'logged once a minute at most, anybody can send these headers');
a = contact();
await call(SEND, a, { ...sign('203.0.113.9', a), 'x-forwarded-for': `${CLOUD}, 203.0.113.77` }, { from: '203.0.113.77' });
assert.deepEqual(last(), { ip: '203.0.113.77', relayed: 0 });
ok('a right signature from another address is ignored, also with a forged forwarding header');
clear();
for (let i = 0; i < MAX_PER_IP_PER_WINDOW; i++) { a = contact(); await call(SEND, a, sign(`203.0.113.${i}`, a, { secret: 'wrong'.repeat(9) })); }
a = contact();
assert.equal((await call(SEND, a, sign('203.0.113.99', a, { secret: 'wrong'.repeat(9) }))).status, 429);
ok('without trust the backend keeps the limit of a single address');

// ---- Replay ----
clear();
a = contact();
const headers = sign('203.0.113.9', a);
assert.equal((await call(CHALLENGE, a, sign('203.0.113.9', a, { path: CHALLENGE }), { more: { purpose: 'login' } })).status, 200);
assert.equal((await call(SEND, a, headers)).status, 200);
db.exec(`DELETE FROM ${TABLE}`); // even when the address is free again
assert.equal((await call(SEND, a, headers)).status, 200);
assert.deepEqual(last(), { ip: CLOUD, relayed: 0 });
assert.deepEqual(warnings, ['[relay] ignored: replay']);
const at = Date.now(), ahead = String(at + 59_000);
const early = () => new Request(`http://localhost${SEND}`, { method: 'POST', headers: { 'x-real-ip': CLOUD, ...sign('203.0.113.9', 'x', { ts: ahead }) } });
assert.equal(codeSource(early(), 'x', at).relayed, true);
for (const later of [1000, 60_000, 118_000]) assert.equal(codeSource(early(), 'x', at + later).relayed, false, String(later));
assert.equal(codeSource(early(), 'x', at + 119_001).relayed, false);
codeSource(new Request(`http://localhost${SEND}`, { headers: { 'x-real-ip': CLOUD, ...sign('203.0.113.9', 'y', { ts: String(at + 300_000) }) } }), 'y', at + 300_000);
assert.equal((db.prepare('SELECT COUNT(*) AS n FROM relay_signature').get() as { n: number }).n, 1, 'old ones are removed');
ok('a signature works once, for as long as its time is accepted');

// ---- Same address and simultaneous requests ----
clear();
a = contact();
const same = await Promise.all(Array.from({ length: 30 }, (_, i) => call(SEND, a, sign(`203.0.113.${i + 1}`, a))));
assert.equal(same.filter(r => r.status === 200).length, 1); assert.equal(sentCodes(), 1); assert.equal(total(), 1);
clear();
const crowd = await Promise.all(Array.from({ length: 30 }, () => { const c = contact(); return call(SEND, c, sign('203.0.113.9', c)); }));
assert.equal(crowd.filter(r => r.status === 200).length, MAX_PER_IP_PER_WINDOW); assert.equal(sentCodes(), MAX_PER_IP_PER_WINDOW);
ok('one phone number or address still gets one code at a time, whoever asks');

// ---- The backend as a whole ----
assert.equal(relaySendCap(), 200);
for (const v of ['0', '-1', 'abc', '1.5', '']) { process.env.AWD_RELAY_SEND_CAP = v; assert.equal(relaySendCap(), 200, v); }
const fill = (count: number, ago: number) => db.transaction(() => { for (let i = 0; i < count; i++) db.prepare(`INSERT INTO ${i % 2 ? 'sms_send_log (scene, phone' : 'mail_send_log (scene, email'}, sentAt, ip, relayed) VALUES ('signin', ?, ?, ?, 1)`).run(`fill${i}`, Date.now() - ago, `10.0.${i >> 8}.${i & 255}`); })();
clear(); fill(199, 1000);
a = contact(); assert.equal((await call(SEND, a, sign('203.0.113.9', a))).status, 200);
a = contact(); const full = await call(SEND, a, sign('203.0.113.10', a));
assert.equal(full.status, 429); assert.equal(full.data.error, 'too_many_requests');
assert.equal((await call(CHALLENGE, a, sign('203.0.113.10', a, { path: CHALLENGE }), { more: { purpose: 'login' } })).status, 429);
assert.equal((await call(SEND, contact(), {}, { from: '203.0.113.11' })).status, 200, 'people on the website are not affected');
clear(); fill(200, IP_WINDOW_MS + 1000);
a = contact(); assert.equal((await call(SEND, a, sign('203.0.113.9', a))).status, 200, 'over after ten minutes');
process.env.AWD_RELAY_SEND_CAP = '3'; clear();
const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => { const c = contact(); return call(SEND, c, sign(`203.0.113.${i}`, c)); }));
assert.equal(burst.filter(r => r.status === 200).length, 3); assert.equal(sentCodes(), 3);
delete process.env.AWD_RELAY_SEND_CAP;
ok('200 in ten minutes for the backend, adjustable, also with simultaneous requests');

// ---- Addresses ----
for (const [ip, want] of [['203.0.113.9', '203.0.113.9'], ['2001:DB8:1:2:3:4:5:6', '2001:db8:1:2::/64'], ['2001:db8:1:2::9', '2001:db8:1:2::/64'], ['2001:0db8:0001:0002::', '2001:db8:1:2::/64'], ['2001:db8:1:3::9', '2001:db8:1:3::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'], ['::1', '0:0:0:0::/64'], ['::ffff:203.0.113.9', '203.0.113.9'], ['::ffff:cb00:7109', '203.0.113.9'], ['', ''], ['unknown', 'unknown']]) assert.equal(ipBucket(ip), want, ip);
clear();
for (let i = 1; i <= MAX_PER_IP_PER_WINDOW; i++) { a = contact(); assert.equal((await call(SEND, a, sign(`2001:db8:1:2::${i}`, a))).status, 200); assert.deepEqual(last(), { ip: `2001:db8:1:2::${i}`, relayed: 1 }, 'new writes remain readable by #294'); }
a = contact(); assert.equal((await call(SEND, a, sign('2001:db8:1:2:ffff::1', a))).status, 429, 'another address of the same network');
assert.equal((await call(SEND, contact(), {}, { from: '2001:db8:1:2::77' })).status, 200, 'unsigned requests keep their full address');
assert.equal((await call(SEND, a, sign('2001:db8:1:3::1', a))).status, 200);
a = contact(); await call(SEND, a, sign('203.0.113.9', a), { from: '2001:0DB8:c:0::1' });
assert.deepEqual(last(), { ip: '203.0.113.9', relayed: 1 }, 'the list accepts any spelling of an address');
a = contact(); await call(SEND, a, sign('203.0.113.9', a), { from: '2001:db8:c::2' });
assert.equal((last() as { relayed: number }).relayed, 0, 'but not its neighbours');
ok('IPv6 is counted by /64, the list of sources by exact address');

// ---- The other routes; picture check from request to use ----
clear();
a = contact(); assert.equal((await call(RESET, a, sign('203.0.113.9', a, { path: RESET }))).status, 200);
assert.deepEqual(last(), { ip: '203.0.113.9', relayed: 1 });
const { consumeChallenge } = await import('@/lib/captcha-challenge');
a = contact();
const picture = await call(CHALLENGE, a, sign('2001:db8:1:2::9', a, { path: CHALLENGE }), { more: { purpose: 'login' } });
assert.equal(picture.status, 200);
assert.equal((db.prepare('SELECT ip FROM captcha_challenge WHERE id = ?').get(picture.data.id) as { ip: string }).ip, '2001:db8:1:2::9');
db.prepare('UPDATE captcha_challenge SET answerHash = ? WHERE id = ?').run(crypto.createHash('sha256').update(`${picture.data.id}:ABC234`).digest('hex'), picture.data.id);
assert.equal((await call(SEND, a, sign('2001:db8:1:2::10', a), { more: { captchaToken: `local:${picture.data.id}:abc234` } })).status, 200);
const other = await call(CHALLENGE, a, sign('203.0.113.9', a, { path: CHALLENGE }), { more: { purpose: 'login' } });
db.prepare('UPDATE captcha_challenge SET answerHash = ? WHERE id = ?').run(crypto.createHash('sha256').update(`${other.data.id}:ABC234`).digest('hex'), other.data.id);
assert.equal(consumeChallenge(`local:${other.data.id}:ABC234`, { account: a, purpose: 'login' }, CLOUD), false);
ok('password reset and the picture check use the same address');

// ---- Signing in and resetting a password ----
const { createUser } = await import('@/lib/users');
const { MAX_IP_FAILURES, MAX_ACCOUNT_FAILURES } = await import('@/lib/login-throttle');
const PASSWORD = 'Synthetic password';
for (const name of ['relay-anna', 'relay-ben']) assert.ok((await createUser({ username: name, email: `${name}@example.invalid`, password: PASSWORD, displayName: name })).user);
// The mainland site wants a phone number on every account.
fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: object, i: number) => ({ ...u, phone: `1370000000${i}` }))));
/** exchange-key with a password; the body has only `account`, as the backend sends it. */
async function signIn(account: string, password: string, ip: string | null, { from = CLOUD, headers = undefined as Record<string, string> | undefined } = {}) {
    const res = await routes[EXCHANGE](new NextRequest(`http://localhost${EXCHANGE}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': from,
        ...(headers ?? (ip ? sign(ip, account, { path: EXCHANGE }) : {})) }, body: JSON.stringify({ account, password, deviceName: 'Office Add-in', bridge: true }) }));
    return { status: res.status, data: await res.json() };
}
const failedKeys = () => (db.prepare("SELECT DISTINCT key FROM login_attempt WHERE scope='ip' ORDER BY key").all() as { key: string }[]).map(r => r.key);
clear();
for (let i = 0; i < MAX_IP_FAILURES; i++) assert.equal((await signIn(`nobody-${i}`, 'wrong password', '203.0.113.66')).status, 401);
assert.deepEqual(failedKeys(), ['203.0.113.66']);
const locked = await signIn('relay-anna', PASSWORD, '203.0.113.66');
assert.deepEqual([locked.status, locked.data.error], [429, 'too_many_attempts']);
assert.equal((await signIn('relay-anna', PASSWORD, null, { from: '203.0.113.66' })).status, 429, 'the same person directly on the website shares the count');
const fine = await signIn('relay-ben', PASSWORD, '203.0.113.67');
assert.equal(fine.status, 200); assert.ok(fine.data.key);
ok('30 wrong passwords lock that user only, everybody else behind the backend signs in');

clear();
for (let i = 0; i < MAX_ACCOUNT_FAILURES; i++) assert.equal((await signIn('relay-anna', 'wrong password', `203.0.113.${i + 1}`)).status, 401);
assert.equal((await signIn('relay-anna', PASSWORD, '203.0.113.200')).status, 429, 'ten failures for one account, from whatever addresses');
assert.equal((await signIn('relay-ben', PASSWORD, '203.0.113.1')).status, 200);
ok('the limit of one account is unchanged');

clear();
const wrongAnswer = await signIn('nobody', 'wrong password', null);
for (const bad of [{ 'X-AWD-Relay-Client-IP': '203.0.113.9' }, sign('203.0.113.9', 'nobody', { path: EXCHANGE, secret: 'wrong'.repeat(9) }), sign('203.0.113.9', 'somebody-else', { path: EXCHANGE }), sign('203.0.113.9', 'nobody', { path: RESET_DONE }),
    sign('203.0.113.9', 'nobody', { path: EXCHANGE, ts: String(Date.now() - 61_000) }), sign('203.0.113', 'nobody', { path: EXCHANGE })]) {
    db.exec('DELETE FROM login_attempt');
    assert.deepEqual(await signIn('nobody', 'wrong password', null, { headers: bad }), wrongAnswer);
    assert.deepEqual(failedKeys(), [CLOUD]);
}
db.exec('DELETE FROM login_attempt');
const once = sign('203.0.113.9', 'nobody', { path: EXCHANGE });
await signIn('nobody', 'wrong password', null, { headers: once }); assert.deepEqual(failedKeys(), ['203.0.113.9']);
await signIn('nobody', 'wrong password', null, { headers: once }); assert.deepEqual(failedKeys(), [CLOUD, '203.0.113.9'].sort());
db.exec('DELETE FROM login_attempt');
await signIn('nobody', 'wrong password', '203.0.113.9', { from: '198.51.100.8' }); assert.deepEqual(failedKeys(), ['198.51.100.8']);
ok('bad, old, reused or foreign signatures: counted under the source, same answer');

clear();
for (let i = 0; i < MAX_IP_FAILURES; i++) await signIn(`nobody-${i}`, 'wrong password', `2001:db8:9:9::${i + 1}`);
assert.equal((await signIn('relay-ben', PASSWORD, '2001:db8:9:9:ffff::1')).status, 429);
assert.equal((await signIn('relay-ben', PASSWORD, '2001:db8:9:a::1')).status, 200);
ok('IPv6 by /64 here too');

// A wrong code is not counted by address, with or without the headers; it cannot lock anybody else.
clear();
for (let i = 0; i < MAX_IP_FAILURES + 1; i++) { const c = contact(); assert.equal((await call(EXCHANGE, c, sign('203.0.113.70', c, { path: EXCHANGE }), { more: { code: '000000' } })).status, 401); }
assert.deepEqual(failedKeys(), []);
assert.equal((await signIn('relay-ben', PASSWORD, '203.0.113.70')).status, 200);
ok('wrong codes at sign-in lock nobody');

clear();
for (let i = 0; i < MAX_IP_FAILURES; i++) { const c = contact(); assert.equal((await call(RESET_DONE, c, sign('203.0.113.80', c, { path: RESET_DONE }), { more: { code: '000000', password: 'New synthetic password' } })).status, 401); }
assert.deepEqual(failedKeys(), ['203.0.113.80']);
a = contact();
assert.equal((await call(RESET_DONE, a, sign('203.0.113.80', a, { path: RESET_DONE }), { more: { code: '000000', password: 'New synthetic password' } })).status, 429);
a = contact();
assert.equal((await call(RESET_DONE, a, sign('203.0.113.81', a, { path: RESET_DONE }), { more: { code: '000000', password: 'New synthetic password' } })).status, 401);
ok('resetting a password counts each user as well');

// ---- Where the address goes, and how long it stays ----
clear();
const USER = '203.0.113.123';
a = contact();
await call(CHALLENGE, a, sign(USER, a, { path: CHALLENGE }), { more: { purpose: 'login' } });
await call(SEND, a, sign(USER, a));
await signIn('nobody', 'wrong password', USER);
await signIn('relay-ben', PASSWORD, USER);
const holding = () => (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(t => t.name)
    .filter(t => JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all()).includes(USER)).sort();
assert.deepEqual(holding(), ['captcha_challenge', 'login_attempt', TABLE].sort(), 'nowhere else in the database');
for (const f of fs.readdirSync('data')) if (!f.startsWith('awd.db')) assert.ok(!fs.readFileSync(`data/${f}`, 'utf8').includes(USER), f);
assert.ok(!warnings.join().includes(USER));
const { auditClientIp } = await import('@/lib/firm-audit');
assert.equal(auditClientIp(new Request('http://localhost/', { headers: { 'x-real-ip': CLOUD, ...sign(USER, 'x') } })), CLOUD, 'the audit of a law firm gets the source as before');
const start = Date.now();
purgeCodeSendRecords(start + 60_000);
assert.equal(holding().length, 3);
purgeCodeSendRecords(start + 10 * 60_000 + 1000);
assert.deepEqual(holding(), ['login_attempt', TABLE].sort(), 'the picture check goes after ten minutes');
purgeCodeSendRecords(start + 15 * 60_000 + 5000);
assert.deepEqual(holding(), [TABLE], 'failed sign-ins after fifteen');
purgeCodeSendRecords(start + DAY_MS - 5000);
assert.deepEqual(holding(), [TABLE]);
purgeCodeSendRecords(start + DAY_MS + 1000);
assert.deepEqual(holding(), [], 'gone after 24 hours without anybody asking for a code');
assert.equal((db.prepare('SELECT COUNT(*) AS n FROM relay_signature').get() as { n: number }).n, 0);
assert.match(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'instrumentation.ts'), 'utf8'), /setInterval\(\(\) => \{[\s\S]*purgeCodeSendRecords\(\)[\s\S]*\}, 60_000\)/);
ok('the address is kept only for the limits and removed after 24 hours by the clock');

if (!phoneSite) {
    Object.assign(process.env, { NEXT_PUBLIC_AWD_TURNSTILE_SITE_KEY: 'synthetic', AWD_TURNSTILE_SECRET: 'synthetic' });
    const { verifyCaptcha, captchaEnabled } = await import('@/lib/captcha');
    assert.ok(captchaEnabled());
    const bodies: string[] = [];
    globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { bodies.push(String(init?.body)); return new Response(JSON.stringify({ success: true })); }) as typeof fetch;
    await verifyCaptcha('token', { ip: USER, relayed: true });
    await verifyCaptcha('token', { ip: '203.0.113.5', relayed: false });
    assert.ok(!bodies[0].includes('remoteip') && !bodies[0].includes(USER));
    assert.ok(bodies[1].includes('remoteip=203.0.113.5'));
    ok('an address passed on by the backend is not given to the captcha service');
}

mailService.stop();
console.log(`PASS ${phoneSite ? 'cn' : 'intl'}: ${passed} relay groups`);
