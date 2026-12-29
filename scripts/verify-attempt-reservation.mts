// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * An attempt is reserved before credentials are checked, and given back when they are right (lib/login-throttle.ts).
 * Synthetic data. Run in an empty directory, once per site.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
// Exercise the optional relay queue and sign-in limits; disabled behavior has its own regression.
process.env.AWD_RELAY_SECRET = 'synthetic '.repeat(4);
process.env.AWD_RELAY_SOURCE_IPS = '198.51.100.7';
const phoneSite = process.env.NEXT_PUBLIC_AWD_SITE !== 'intl';
const reviewer = phoneSite ? '13700000099' : 'reviewer@example.invalid';
Object.assign(process.env, { AUTH_REVIEW_ACCOUNT_IDENTITY: reviewer, AUTH_REVIEW_ACCOUNT_CODE: '246810' });
const self = fileURLToPath(import.meta.url), repo = path.dirname(path.dirname(self));
const { NextRequest } = await import('next/server');
const { getDb } = await import('@/lib/db');
const throttle = await import('@/lib/login-throttle');
const users = await import('@/lib/users');
const { MAX_ACCOUNT_FAILURES, MAX_IP_FAILURES, WINDOW_MS } = throttle;
type Handler = (r: InstanceType<typeof NextRequest>) => Promise<Response>;
const login = (await import('@/app/api/auth/login/route')).POST as Handler;
const exchange = (await import('@/app/api/auth/exchange-key/route')).POST as Handler;
const reset = (await import('@/app/api/auth/password/reset/route')).POST as Handler;
const verify = (phoneSite ? (await import('@/app/api/auth/sms-login/verify/route')).POST : (await import('@/app/api/auth/mail-login/verify/route')).POST) as Handler;
const PASSWORD = 'Synthetic right password';
const { relaySignature } = await import('@/lib/relay-source');
// The positive load fixture must never turn into an unsigned request through replay.
// Keep a clock per signed payload, so wall-clock advances cannot reuse a timestamp.
const signedClocks = new Map<string, number>();
let ignoredRelay = 0;
const originalWarn = console.warn;
console.warn = (...args: unknown[]) => {
    if (String(args[0]).startsWith('[relay] ignored:')) ignoredRelay++;
    originalWarn(...args);
};
type Signed = Record<string, string>;
function sign(ip: string, account: string): Signed {
    const clockKey = JSON.stringify([ip, account]);
    const now = Date.now();
    const next = Math.max(now, (signedClocks.get(clockKey) ?? 0) + 1);
    assert.ok(next - now <= 60_000, 'fixture exceeded the signature time window');
    signedClocks.set(clockKey, next);
    const timestamp = String(next);
    return { 'X-AWD-Relay-Client-IP': ip, 'X-AWD-Relay-Sig': `v1:${timestamp}:${relaySignature(process.env.AWD_RELAY_SECRET!, timestamp, ip, '/api/test', account)}` };
}
async function send(handler: Handler, body: object, signed: Signed, cookie = '') {
    const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.7', ...signed, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }));
    return { status: res.status, error: (await res.json()).error as string | undefined };
}
async function call(handler: Handler, body: object, ip = '192.0.2.1', cookie = '') {
    const fields = body as Record<string, unknown>;
    return send(handler, body, sign(ip, String(fields.phone || fields.email || fields.account || '')), cookie);
}
const tally = (list: { status: number }[]) => list.reduce<Record<number, number>>((t, r) => ({ ...t, [r.status]: (t[r.status] ?? 0) + 1 }), {});

if (process.argv[2] === 'worker') { // one of several site processes on the same data
    const [, , , account, count] = process.argv;
    console.log(JSON.stringify(tally(await Promise.all(Array.from({ length: Number(count) }, (_, i) => call(login, { account, password: 'wrong' }, `10.${process.pid % 250}.0.${i}`))))));
    process.exit(0);
}
if (process.argv[2] === 'quit') { // stops while checks are under way
    for (let i = 0; i < MAX_ACCOUNT_FAILURES; i++) void call(login, { account: process.argv[3], password: 'wrong' }, `10.1.1.${i}`);
    setTimeout(() => process.exit(0), 5);
    await new Promise(() => {});
}

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');
const hash = await users.hashPassword(PASSWORD);
const names = ['anna', 'ben', 'cara', 'dan', 'eva'];
fs.writeFileSync('data/users.json', JSON.stringify(names.map((n, i) => ({ id: crypto.randomUUID(), username: `try-${n}`, email: `try-${n}@example.invalid`, emailVerifiedAt: '2026-01-01T00:00:00.000Z', phone: `1370000000${i}`, passwordHash: hash, displayName: n, createdAt: '2026-01-01T00:00:00.000Z' }))));
const db = getDb();
let passed = 0;
const ok = (m: string) => { passed++; console.log('  ok -', m); };
const clear = () => db.exec('DELETE FROM login_attempt; DELETE FROM sms_code; DELETE FROM mail_code');
const rows = () => (db.prepare('SELECT COUNT(*) AS n FROM login_attempt').get() as { n: number }).n;
const signIns = () => (db.prepare("SELECT COUNT(*) AS n FROM login_attempt WHERE scope='signin'").get() as { n: number }).n;
const MANY = 300;

for (const [name, route] of [['login', login], ['exchange-key', exchange]] as const) {
    clear();
    let r = await Promise.all(Array.from({ length: MANY }, (_, i) => call(route, { account: 'try-anna', password: i === MANY - 1 ? PASSWORD : 'wrong' }, `10.2.${i >> 8}.${i & 255}`)));
    // Few at a time per account; the others are asked to try again and have used nothing.
    assert.deepEqual(tally(r), { 401: users.MAX_PLACES_PER_ACCOUNT, 429: MANY - MAX_ACCOUNT_FAILURES, 503: MAX_ACCOUNT_FAILURES - users.MAX_PLACES_PER_ACCOUNT });
    // Going on as fast as possible reaches the limit and no further.
    let checked = tally(r)[401];
    for (let round = 0; round < 12; round++) checked += tally(await Promise.all(Array.from({ length: 20 }, (_, i) => call(route, { account: 'try-anna', password: 'wrong' }, `10.21.${round}.${i}`))))[401] ?? 0;
    assert.equal(checked, MAX_ACCOUNT_FAILURES);
    assert.equal((await call(route, { account: 'try-anna', password: PASSWORD }, '10.2.9.9')).status, 429);
    clear();
    r = await Promise.all(Array.from({ length: MANY }, (_, i) => call(route, { account: `nobody-${i}`, password: 'wrong' })));
    assert.deepEqual(tally(r), { 401: users.MAX_PLACES_PER_ADDRESS, 429: MANY - MAX_IP_FAILURES, 503: MAX_IP_FAILURES - users.MAX_PLACES_PER_ADDRESS });
    ok(`${name}: simultaneous requests stay within the limits, by account and by address`);

    clear();
    for (let i = 1; i < MAX_ACCOUNT_FAILURES; i++) assert.equal((await call(route, { account: 'try-anna', password: 'wrong' })).status, 401);
    assert.equal(rows(), 2 * (MAX_ACCOUNT_FAILURES - 1));
    assert.equal((await call(route, { account: 'try-anna', password: PASSWORD })).status, 200);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM login_attempt WHERE scope='account'").get() as { n: number }).n, 0);
    assert.equal(rows() - signIns(), MAX_ACCOUNT_FAILURES - 1, 'the address keeps its real failures and nothing else');
    for (let i = 0; i < throttle.MAX_SIGN_INS; i++) assert.equal((await call(route, { account: 'try-ben', password: PASSWORD }, '192.0.2.7')).status, 200);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM login_attempt WHERE key='192.0.2.7'").get() as { n: number }).n, 0);
    assert.deepEqual(await call(route, { account: 'ben@example.invalid', password: PASSWORD }, '192.0.2.8').then(r => r.status), 401, 'not one of its names');
    for (const name of ['try-ben', 'try-ben@example.invalid', ...(phoneSite ? ['13700000001'] : [])]) assert.deepEqual(await call(route, { account: name, password: PASSWORD }, '192.0.2.8'), { status: 429, error: 'too_many_attempts' }, name);
    assert.equal((await call(route, { account: 'try-cara', password: PASSWORD }, '192.0.2.8')).status, 200);
    assert.deepEqual((db.prepare("SELECT DISTINCT key FROM login_attempt WHERE scope='signin' ORDER BY key").all() as { key: string }[]).map(r => r.key), [users.findUserByAccount('try-ben')!.id, users.findUserByAccount('try-cara')!.id, users.findUserByAccount('try-anna')!.id].sort(), 'account ids only');
    db.prepare("UPDATE login_attempt SET failedAt = failedAt - ? WHERE scope='signin'").run(WINDOW_MS);
    assert.equal((await call(route, { account: 'try-ben', password: PASSWORD }, '192.0.2.8')).status, 200);
    ok(`${name}: the right password within the limit works and gives the attempt back; sign-ins of one account have an end, whatever name is used`);
}

// ---- Someone signs in while wrong passwords are being checked ----
clear();
{
    // The test decides the order, not the speed of the machine: no check ends before every request is there,
    // the right password ends first, the wrong ones after it.
    const scrypt = crypto.scrypt;
    const held: { right: boolean; go: () => void }[] = [];
    let open = false;
    crypto.scrypt = ((...a: unknown[]) => {
        const go = () => (scrypt as (...x: unknown[]) => void)(...a);
        if (open) go(); else held.push({ right: a[0] === PASSWORD, go });
    }) as unknown as typeof crypto.scrypt;
    const until = async (done: () => boolean) => { while (!done()) await new Promise(r => setTimeout(r, 5)); };
    const right = call(login, { account: 'try-anna', password: PASSWORD }, '10.3.9.9');
    await until(() => held.length === 1);
    let refused = 0;
    const wrong = Array.from({ length: MANY - 1 }, (_, i) => call(login, { account: 'try-anna', password: 'wrong' }, `10.3.${i >> 8}.${i & 255}`).then(r => { if (r.status !== 401) refused++; return r; }));
    await until(() => refused >= MANY - MAX_ACCOUNT_FAILURES);
    held.splice(held.findIndex(h => h.right), 1)[0].go();
    assert.equal((await right).status, 200);
    open = true;
    held.forEach(h => h.go());
    const others = tally(await Promise.all(wrong));
    crypto.scrypt = scrypt;
    assert.ok(others[401] >= 1 && 1 + others[401] <= MAX_ACCOUNT_FAILURES, `${1 + others[401]} checked`);
    assert.equal(others[401] + (others[429] ?? 0) + (others[503] ?? 0), MANY - 1, 'all others are refused');
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM login_attempt WHERE scope='account'").get() as { n: number }).n, others[401], 'failures that end after the sign-in still count');
}
ok('a sign-in does not erase the attempts of others that are still being checked');

// ---- Several processes ----
clear();
const run = (...args: string[]) => new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', path.join(repo, 'node_modules/tsx/dist/loader.mjs'), self, ...args], { env: { ...process.env, TSX_TSCONFIG_PATH: path.join(repo, 'tsconfig.json') } });
    let out = '', err = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
    child.on('exit', c => (c === 0 ? resolve(out.trim().split('\n').at(-1)!) : reject(new Error(err))));
});
const parts = (await Promise.all([1, 2, 3].map(() => run('worker', 'try-cara', '100')))).map(s => JSON.parse(s) as Record<string, number>);
const across = parts.reduce((n, p) => n + (p[401] ?? 0), 0);
assert.ok(across > 0 && across <= MAX_ACCOUNT_FAILURES, String(across));
ok('several site processes share the limit');

// ---- A process that stops ----
clear();
await run('quit', 'try-dan');
assert.ok(rows() > 0, 'the reserved attempts are there');
db.prepare('UPDATE login_attempt SET failedAt = failedAt - ?').run(WINDOW_MS);
assert.equal((await call(login, { account: 'try-dan', password: PASSWORD })).status, 200);
assert.equal(rows(), signIns());
ok('attempts of a stopped process end with the usual window');

// ---- Checking passwords is slow work: a queue with an end ----
clear();
const places = () => (globalThis as unknown as { __awdPasswordChecks: { places: Map<string, number> } }).__awdPasswordChecks.places;
let running = 0, most = 0;
const real = crypto.scrypt;
const counted = ((...a: Parameters<typeof crypto.scrypt>) => { running++; most = Math.max(most, running); const done = a.at(-1) as (e: Error | null, k: Buffer) => void; (real as (...x: unknown[]) => void)(...a.slice(0, -1), (e: Error | null, k: Buffer) => { running--; done(e, k); }); }) as unknown as typeof crypto.scrypt;
crypto.scrypt = counted;
const crowd = await Promise.all(Array.from({ length: MANY }, (_, i) => call(login, { account: names.map(n => `try-${n}`)[i % 5], password: PASSWORD }, `10.4.${i >> 8}.${i & 255}`)));
const direct = await Promise.allSettled(Array.from({ length: MANY }, () => users.verifyPassword(PASSWORD, hash)));
crypto.scrypt = real;
assert.ok(most <= users.MAX_PASSWORD_CHECKS, `${most} at once`);
assert.deepEqual(Object.keys(tally(crowd)).filter(s => !['200', '429', '503'].includes(s)), []);
const refused = direct.filter(r => r.status === 'rejected');
assert.equal(refused.length, MANY - users.MAX_PASSWORD_CHECKS - users.MAX_PASSWORD_QUEUE);
assert.ok(refused.every(r => (r as PromiseRejectedResult).reason instanceof users.PasswordCheckBusy));
assert.equal(rows(), signIns(), 'nothing stays reserved after success or a busy answer');
clear();
const waiting = Promise.allSettled(Array.from({ length: users.MAX_PASSWORD_CHECKS + users.MAX_PASSWORD_QUEUE }, () => users.verifyPassword('x', hash)));
for (const route of [login, exchange]) assert.deepEqual(await call(route, { account: 'try-eva', password: PASSWORD }), { status: 503, error: 'service_unavailable' });
assert.deepEqual(await call(reset, { ...(phoneSite ? { phone: '13700000004' } : { email: 'try-eva@example.invalid' }), code: '123456', password: PASSWORD }), { status: 503, error: 'service_unavailable' });
await waiting;
assert.equal(rows(), 0);
assert.equal(places().size, 0);
assert.equal((await call(login, { account: 'try-eva', password: PASSWORD })).status, 200);
ok('password checks run a few at a time; beyond the queue the answer is to try again, and no attempt is used');

// ---- An account that is not there gets the same answers ----
const nobody = { id: crypto.randomUUID(), username: 'no-password', email: 'no-password@example.invalid', passwordHash: '', displayName: 'n', createdAt: '2026-01-01T00:00:00.000Z' };
fs.writeFileSync('data/users.json', JSON.stringify([...JSON.parse(fs.readFileSync('data/users.json', 'utf8')), nobody]));
for (const route of [login, exchange]) {
    const seen = [];
    for (const account of ['try-dan', 'not-there', 'no-password']) { clear(); seen.push(tally(await Promise.all(Array.from({ length: 8 }, (_, i) => call(route, { account, password: 'wrong' }, `10.22.0.${i}`))))); }
    assert.deepEqual(seen[0], { 401: users.MAX_PLACES_PER_ACCOUNT, 503: 8 - users.MAX_PLACES_PER_ACCOUNT });
    assert.deepEqual(seen, [seen[0], seen[0], seen[0]]);
    // Two names of one person do not affect each other.
    clear();
    const pair = await Promise.all(['try-dan', 'try-dan', 'try-dan@example.invalid', 'try-dan@example.invalid'].map((account, i) => call(route, { account, password: 'wrong' }, `10.23.0.${i}`)));
    assert.deepEqual(tally(pair), { 401: 4 });
}
let derived = 0;
crypto.scrypt = ((...a: unknown[]) => { derived++; return (real as (...x: unknown[]) => void)(...a); }) as unknown as typeof crypto.scrypt;
for (const account of ['try-dan', 'not-there', 'no-password']) { clear(); derived = 0; await call(login, { account, password: '' + account }); assert.equal(derived, 1, account); }
crypto.scrypt = real;
ok('an unknown account and one without a password: same work, same answers');

// ---- Nobody fills the queue alone ----
clear();
const settle = (list: Promise<unknown>[]) => Promise.allSettled(list).then(r => [r.filter(x => x.status === 'fulfilled').length, r.filter(x => x.status === 'rejected' && x.reason instanceof users.PasswordCheckBusy).length]);
assert.deepEqual(await settle(Array.from({ length: 20 }, (_, i) => users.verifyPassword('x', hash, { relayed: true, account: 'one', address: `10.8.0.${i}` }))), [users.MAX_PLACES_PER_ACCOUNT, 20 - users.MAX_PLACES_PER_ACCOUNT]);
assert.deepEqual(await settle(Array.from({ length: 50 }, (_, i) => users.verifyPassword('x', hash, { relayed: true, account: `a${i}`, address: '10.8.0.1' }))), [users.MAX_PLACES_PER_ADDRESS, 50 - users.MAX_PLACES_PER_ADDRESS]);
assert.deepEqual(await settle(Array.from({ length: 50 }, (_, i) => users.hashPassword('x', { relayed: true, account: `a${i}`, address: '10.8.0.1' }))), [users.MAX_PLACES_PER_ADDRESS, 50 - users.MAX_PLACES_PER_ADDRESS]);
assert.equal(places().size, 0, 'every place is given back');
// 18 accounts from 6 addresses sign in over and over; somebody else signs in as usual.
const crew = Array.from({ length: 18 }, (_, i) => ({ id: crypto.randomUUID(), username: `crew-${i}`, email: `crew-${i}@example.invalid`, phone: `137000001${String(i).padStart(2, '0')}`, passwordHash: hash, displayName: 'c', createdAt: '2026-01-01T00:00:00.000Z' }));
fs.writeFileSync('data/users.json', JSON.stringify([...JSON.parse(fs.readFileSync('data/users.json', 'utf8')), ...crew]));
let on = true;
const crewStatus: { status: number }[] = [];
const busy = Array.from({ length: 180 }, async (_, i) => { while (on) { crewStatus.push(await call(login, { account: `crew-${i % 18}`, password: PASSWORD }, `10.9.0.${i % 6}`)); await new Promise(r => setTimeout(r, 5)); } });
await new Promise(r => setTimeout(r, 100));
const others: number[] = [];
for (let i = 0; i < 10; i++) others.push((await call(i % 2 ? exchange : login, { account: `try-${['ben', 'cara', 'dan', 'eva'][i % 4]}`, password: PASSWORD }, `10.9.1.${i}`)).status);
on = false; await Promise.all(busy);
assert.deepEqual(others, Array(10).fill(200));
console.log('crew counts', JSON.stringify(tally(crewStatus)), 'ignored relay', ignoredRelay, 'limit', 18 * throttle.MAX_SIGN_INS + 18 * users.MAX_PLACES_PER_ACCOUNT);
assert.equal(ignoredRelay, 0, 'all positive load requests must pass relay verification');
assert.ok((tally(crewStatus)[200] ?? 0) <= 18 * throttle.MAX_SIGN_INS + 18 * users.MAX_PLACES_PER_ACCOUNT);
ok('one account and one address have a few places each; others sign in meanwhile');

// ---- The same signature sent again ----
// It counts as a request without a signature: under the address of the source, in the limits from before the relay.
// It is never a new place under the user's address, and never a way past the failures of an account or of the source.
const SOURCE = '198.51.100.7';
const failures = (scope: string, key: string) => (db.prepare('SELECT COUNT(*) AS n FROM login_attempt WHERE scope=? AND key=?').get(scope, key) as { n: number }).n;
for (const [name, route] of [['login', login], ['exchange-key', exchange]] as const) {
    // One signature sent many times at once is believed once.
    clear();
    let before: number = ignoredRelay;
    const once = sign('10.30.0.1', 'nobody');
    await Promise.all(Array.from({ length: 8 }, () => send(route, { account: 'nobody', password: 'wrong' }, once)));
    assert.deepEqual([failures('ip', '10.30.0.1'), failures('ip', SOURCE), ignoredRelay - before], [1, 7, 7]);

    // By address: all replays together have the one limit of the source, exactly as requests without a signature.
    const people = Array.from({ length: MAX_IP_FAILURES + 10 }, (_, i) => ({ account: `replay-${i}`, signed: sign(`10.31.0.${i}`, `replay-${i}`) }));
    const everybody = (signed: boolean) => Promise.all(people.map(p => send(route, { account: p.account, password: 'wrong' }, signed ? p.signed : {})));
    clear();
    const unsigned = tally(await everybody(false));
    assert.deepEqual(unsigned, { 401: MAX_IP_FAILURES, 429: 10 });
    clear();
    for (const p of people) assert.equal((await send(route, { account: p.account, password: 'wrong' }, p.signed)).status, 401);
    assert.equal(failures('ip', SOURCE), 0);
    before = ignoredRelay;
    assert.deepEqual(tally(await everybody(true)), unsigned);
    assert.deepEqual(tally(await everybody(true)), { 429: people.length }, 'sending them once more gives nothing');
    assert.equal(ignoredRelay - before, 2 * people.length);
    assert.equal(failures('ip', SOURCE), MAX_IP_FAILURES);
    assert.ok(people.every((_, i) => failures('ip', `10.31.0.${i}`) === 1), 'nothing more under the address of the user');

    // By account: verified and repeated requests share the failures, and then the right password does not help either.
    clear();
    const kept = Array.from({ length: MAX_ACCOUNT_FAILURES / 2 }, (_, i) => sign(`10.32.0.${i}`, 'try-anna'));
    for (const signed of [...kept, ...kept]) assert.equal((await send(route, { account: 'try-anna', password: 'wrong' }, signed)).status, 401);
    for (const signed of kept) assert.equal((await send(route, { account: 'try-anna', password: PASSWORD }, signed)).status, 429);
    assert.equal((await call(route, { account: 'try-anna', password: PASSWORD }, '10.32.1.1')).status, 429);
    assert.equal(failures('account', 'try-anna'), MAX_ACCOUNT_FAILURES);

    // Sign-ins: their limit is one of verified requests. A replay with the right password is answered like a request
    // without a signature; it neither uses that limit nor gives anything back to it.
    clear();
    const used: Signed[] = [];
    for (let i = 0; i < throttle.MAX_SIGN_INS; i++) { used.push(sign('10.33.0.1', 'try-ben')); assert.equal((await send(route, { account: 'try-ben', password: PASSWORD }, used[i])).status, 200); }
    assert.equal((await call(route, { account: 'try-ben', password: PASSWORD }, '10.33.0.1')).status, 429);
    const plain = await send(route, { account: 'try-ben', password: PASSWORD }, {});
    for (const signed of used.slice(0, 3)) assert.deepEqual(await send(route, { account: 'try-ben', password: PASSWORD }, signed), plain);
    assert.equal(signIns(), throttle.MAX_SIGN_INS);
    assert.equal((await call(route, { account: 'try-ben', password: PASSWORD }, '10.33.0.1')).status, 429, 'still at the limit after the replays');
    ok(`${name}: a repeated signature counts as none and gets past no limit of failures`);
}

// ---- Resetting a password ----
clear();
const contact = (i: number) => (phoneSite ? { phone: `138${String(i).padStart(8, '0')}` } : { email: `reset${i}@example.invalid` });
let done = await Promise.all(Array.from({ length: 80 }, (_, i) => call(reset, { ...contact(i), code: '000000', password: PASSWORD })));
assert.deepEqual(tally(done), { 401: users.MAX_PLACES_PER_ADDRESS, 429: 80 - MAX_IP_FAILURES, 503: MAX_IP_FAILURES - users.MAX_PLACES_PER_ADDRESS });
clear();
done = await Promise.all(Array.from({ length: 80 }, (_, i) => call(reset, { ...contact(1), code: '000000', password: PASSWORD }, `10.5.0.${i}`)));
assert.deepEqual(tally(done), { 401: users.MAX_PLACES_PER_ACCOUNT, 429: 80 - MAX_ACCOUNT_FAILURES, 503: MAX_ACCOUNT_FAILURES - users.MAX_PLACES_PER_ACCOUNT });
clear();
const eva = phoneSite ? '13700000004' : 'try-eva@example.invalid';
db.prepare(`INSERT INTO ${phoneSite ? 'sms_code(scene,phone' : 'mail_code(scene,email'},codeHash,expiresAt,attempts) VALUES('password_reset',?,?,?,0)`).run(eva, crypto.createHash('sha256').update(`${eva}:135790`).digest('hex'), Date.now() + 60_000);
assert.equal((await call(reset, { ...(phoneSite ? { phone: eva } : { email: eva }), code: '135790', password: 'Another right password' })).status, 200);
assert.equal(rows(), 0);
assert.equal((await call(login, { account: 'try-eva', password: 'Another right password' })).status, 200);
ok('resetting a password: the same limits, and success gives the attempt back');

// ---- The fixed code of the store review account ----
const review = phoneSite ? { phone: reviewer } : { email: reviewer };
for (const route of [verify, exchange]) {
    clear();
    assert.equal((await call(route, { ...review, code: '246810' })).status, 200);
    assert.equal(rows(), 0);
    const tries = await Promise.all(Array.from({ length: 40 }, (_, i) => call(route, { ...review, code: String(100000 + i) }, `10.6.0.${i}`)));
    assert.deepEqual(tally(tries), { 401: MAX_ACCOUNT_FAILURES, 429: 40 - MAX_ACCOUNT_FAILURES });
    assert.equal((await call(route, { ...review, code: '246810' })).status, 429);
    assert.equal((await call(login, { account: 'try-ben', password: PASSWORD }, '10.6.0.1')).status, 200);
    db.prepare('UPDATE login_attempt SET failedAt = failedAt - ?').run(WINDOW_MS);
    assert.equal((await call(route, { ...review, code: '246810' })).status, 200);
    assert.equal((await call(route, { ...(phoneSite ? { phone: '13700000001' } : { email: 'try-ben@example.invalid' }), code: '000000' })).status, 401);
}
ok('the fixed code has the limit of an account');

// ---- Linking an earlier email address ----
if (phoneSite) {
    const link = (await import('@/app/api/auth/legacy-email/verify/route')).POST as Handler;
    const { createSession } = await import('@/lib/sessions');
    const token = createSession(users.findUserByAccount('try-ben')!.id).token;
    clear();
    const linked = await Promise.all(Array.from({ length: 40 }, (_, i) => call(link, { email: 'try-ben@example.invalid', code: '000000' }, `10.7.0.${i}`, `awd_session=${token}`)));
    assert.equal(tally(linked)[429], 40 - MAX_ACCOUNT_FAILURES);
    ok('linking an earlier email address: the same limit');
}

// ---- IPv6: counted by network, and given back by network ----
clear();
for (const route of [login, exchange]) {
    assert.equal((await call(route, { account: 'try-ben', password: PASSWORD }, '2001:db8:5:6::7')).status, 200);
    assert.equal(rows(), signIns());
}
assert.equal((await call(login, { account: 'try-ben', password: 'wrong' }, '2001:db8:5:6::7')).status, 401);
assert.equal(rows() - signIns(), 2);
ok('IPv6 addresses are given back too');

console.log(`PASS ${phoneSite ? 'cn' : 'intl'}: ${passed} attempt groups`);
