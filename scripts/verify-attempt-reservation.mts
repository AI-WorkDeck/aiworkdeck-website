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
async function call(handler: Handler, body: object, ip = '192.0.2.1', cookie = '') {
    const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }));
    return { status: res.status, error: (await res.json()).error as string | undefined };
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
const MANY = 300;

for (const [name, route] of [['login', login], ['exchange-key', exchange]] as const) {
    clear();
    let r = await Promise.all(Array.from({ length: MANY }, (_, i) => call(route, { account: 'try-anna', password: i === MANY - 1 ? PASSWORD : 'wrong' }, `10.2.${i >> 8}.${i & 255}`)));
    assert.deepEqual(tally(r), { 401: MAX_ACCOUNT_FAILURES, 429: MANY - MAX_ACCOUNT_FAILURES });
    assert.equal((await call(route, { account: 'try-anna', password: PASSWORD }, '10.2.9.9')).status, 429);
    clear();
    r = await Promise.all(Array.from({ length: MANY }, (_, i) => call(route, { account: `nobody-${i}`, password: 'wrong' })));
    assert.deepEqual(tally(r), { 401: MAX_IP_FAILURES, 429: MANY - MAX_IP_FAILURES });
    ok(`${name}: simultaneous requests stay within the limits, by account and by address`);

    clear();
    for (let i = 1; i < MAX_ACCOUNT_FAILURES; i++) assert.equal((await call(route, { account: 'try-anna', password: 'wrong' })).status, 401);
    assert.equal(rows(), 2 * (MAX_ACCOUNT_FAILURES - 1));
    assert.equal((await call(route, { account: 'try-anna', password: PASSWORD })).status, 200);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM login_attempt WHERE scope='account'").get() as { n: number }).n, 0);
    assert.equal(rows(), MAX_ACCOUNT_FAILURES - 1, 'the address keeps its real failures and nothing else');
    for (let i = 0; i < 40; i++) assert.equal((await call(route, { account: 'try-ben', password: PASSWORD }, '192.0.2.7')).status, 200);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM login_attempt WHERE key='192.0.2.7'").get() as { n: number }).n, 0);
    const together = await Promise.all(Array.from({ length: MAX_ACCOUNT_FAILURES }, () => call(route, { account: 'try-ben', password: PASSWORD }, '192.0.2.8')));
    assert.deepEqual(tally(together), { 200: MAX_ACCOUNT_FAILURES });
    ok(`${name}: the right password within the limit works and gives the attempt back`);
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
    assert.equal(others[401] + (others[429] ?? 0), MANY - 1, 'all others are refused');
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
assert.equal(parts.reduce((n, p) => n + (p[401] ?? 0), 0), MAX_ACCOUNT_FAILURES);
ok('several site processes share the limit');

// ---- A process that stops ----
clear();
await run('quit', 'try-dan');
assert.ok(rows() > 0, 'the reserved attempts are there');
db.prepare('UPDATE login_attempt SET failedAt = failedAt - ?').run(WINDOW_MS);
assert.equal((await call(login, { account: 'try-dan', password: PASSWORD })).status, 200);
assert.equal(rows(), 0);
ok('attempts of a stopped process end with the usual window');

// ---- Checking passwords is slow work: a queue with an end ----
clear();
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
assert.equal(rows(), 0, 'nothing stays reserved after success or a busy answer');
const waiting = Promise.allSettled(Array.from({ length: users.MAX_PASSWORD_CHECKS + users.MAX_PASSWORD_QUEUE }, () => users.verifyPassword('x', hash)));
for (const route of [login, exchange]) assert.deepEqual(await call(route, { account: 'try-eva', password: PASSWORD }), { status: 503, error: 'service_unavailable' });
assert.deepEqual(await call(reset, { ...(phoneSite ? { phone: '13700000004' } : { email: 'try-eva@example.invalid' }), code: '123456', password: PASSWORD }), { status: 503, error: 'service_unavailable' });
await waiting;
assert.equal(rows(), 0);
assert.equal((await call(login, { account: 'try-eva', password: PASSWORD })).status, 200);
ok('password checks run a few at a time; beyond the queue the answer is to try again, and no attempt is used');

// ---- Resetting a password ----
clear();
const contact = (i: number) => (phoneSite ? { phone: `138${String(i).padStart(8, '0')}` } : { email: `reset${i}@example.invalid` });
let done = await Promise.all(Array.from({ length: 80 }, (_, i) => call(reset, { ...contact(i), code: '000000', password: PASSWORD })));
assert.deepEqual(tally(done), { 401: MAX_IP_FAILURES, 429: 80 - MAX_IP_FAILURES });
clear();
done = await Promise.all(Array.from({ length: 80 }, (_, i) => call(reset, { ...contact(1), code: '000000', password: PASSWORD }, `10.5.0.${i}`)));
assert.deepEqual(tally(done), { 401: MAX_ACCOUNT_FAILURES, 429: 80 - MAX_ACCOUNT_FAILURES });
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

console.log(`PASS ${phoneSite ? 'cn' : 'intl'}: ${passed} attempt groups`);
