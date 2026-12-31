// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 后台会话：登录后发的是会话，不是口令；定时任务和两站转接用请求头；凭据不对的次数在 lib/admin.ts 一处计，
 * 每个认后台身份的接口都算；没带后台凭据的请求不碰数据库。
 * 全部用编造的数据与口令，不连外部服务。在空目录执行，两站各跑一次（NEXT_PUBLIC_AWD_SITE=cn / intl）：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-admin-session.mts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import type { NextRequest as Req } from 'next/server';

assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const ADMIN = 'synthetic-admin-token', HEADER = 'x-awd-admin-token';
process.env.AWD_ADMIN_TOKEN = ADMIN;
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');

const { NextRequest } = await import('next/server');
// 用户登录经 next/headers 的 cookies() 取；脚本里没有页面请求，换成下面这个
let visitor = '';
const inRepo = createRequire(new URL('../package.json', import.meta.url)), headersFile = inRepo.resolve('next/headers');
inRepo.cache[headersFile] = { id: headersFile, filename: headersFile, loaded: true, exports: { cookies: async () => ({ get: (name: string) => (visitor && name === 'awd_session' ? { value: visitor } : undefined) }), headers: async () => new Headers() } } as unknown as NodeJS.Module;
const { getDb } = await import('@/lib/db');
const admin = await import('@/lib/admin');
const { MAX_IP_FAILURES, WINDOW_MS } = await import('@/lib/login-throttle');
const { createUser } = await import('@/lib/users');
const { createSession, SESSION_COOKIE } = await import('@/lib/sessions');
const loginRoute = await import('@/app/api/admin/login/route');
const charges = await import('@/app/api/admin/charges/route');
const expire = await import('@/app/api/admin/credits/expire/route');
const bqt = await import('@/app/api/admin/bqt/route');
const chat = await import('@/app/api/community/chat/route');
const post = await import('@/app/api/community/posts/[id]/route');
const postComments = await import('@/app/api/community/posts/[id]/comments/route');
const userComments = await import('@/app/api/u/[username]/comments/route');

const db = getDb();
const account = (await createUser({ username: 'someone', email: 'someone@example.invalid', password: 'Synthetic password', displayName: 'Someone' })).user!;
const signedIn = `${SESSION_COOKIE}=${createSession(account.id).token}`;
const counted = (ip: string) => (db.prepare('SELECT COUNT(*) AS n FROM login_attempt WHERE key = ?').get(`admin:${ip}`) as { n: number }).n;
const allCounted = () => (db.prepare('SELECT COUNT(*) AS n FROM login_attempt').get() as { n: number }).n;
type Extra = { cookie?: string; header?: string; method?: string; more?: Record<string, string> };
const request = (ip: string, { cookie, header, method = 'GET', more = {} }: Extra = {}, path = 'admin/charges'): Req =>
  new NextRequest(`http://localhost/api/${path}`, { method, ...(method === 'GET' ? {} : { body: '{"id":"x"}' }), headers: { 'x-real-ip': ip, ...(cookie === undefined ? {} : { cookie }), ...(header === undefined ? {} : { [HEADER]: header }), ...more } });
const read = async (ip: string, extra: Extra = {}) => (await charges.GET(request(ip, extra))).status;
const loginAs = (token: string, ip: string) => loginRoute.POST(new NextRequest('http://localhost/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip }, body: JSON.stringify({ token }) }));
const as = (value: string) => `awd_admin=${value}`;
console.warn = () => {};

// ---------- 1 会话 ----------
const res = await loginAs(ADMIN, '192.0.2.1');
assert.equal(res.status, 200);
const cookie = res.cookies.get('awd_admin')!;
assert.ok(cookie.value && ![ADMIN, encodeURIComponent(ADMIN), Buffer.from(ADMIN).toString('base64'), Buffer.from(ADMIN).toString('base64url'), Buffer.from(ADMIN).toString('hex')].some(v => cookie.value.includes(v)), 'the cookie does not hold the password');
assert.deepEqual([cookie.httpOnly, cookie.sameSite, cookie.maxAge, cookie.path], [true, 'strict', 12 * 3600, '/']);
const session = cookie.value;
assert.equal(await read('192.0.2.1', { cookie: as(session) }), 200);
console.log('ok - signing in gives a session, not the password');

const sign = (key: string, until: number, label = 'awd-admin-session-v1') => `ad.${until}.${crypto.createHmac('sha256', key).update(`${label}:${until}`).digest('base64url')}`;
const HOUR = 3600_000, soon = Date.now() + HOUR;
assert.equal(await read('192.0.2.1', { cookie: as(sign(ADMIN, soon)) }), 200, 'the test signs as the site does');
const [, until, mac] = session.split('.');
for (const [label, value] of Object.entries({
  'the password itself': ADMIN, 'expired': sign(ADMIN, Date.now() - 1), 'too far away': sign(ADMIN, Date.now() + 13 * HOUR), 'longer life': `ad.${Number(until) + 1}.${mac}`,
  'no signature': `ad.${until}.`, 'another key': sign('synthetic-other-token', soon), 'an empty key': sign('', soon), 'signed as read-only': sign(ADMIN, soon, 'awd-admin-readonly-v1'),
  'marked read-only': session.replace(/^ad/, 'ro'), 'extra text': `${session}x`,
})) assert.equal(await read('192.0.2.2', { cookie: as(value) }), 401, label);
console.log('ok - the password, altered, expired and foreign sessions in the cookie are nobody');

process.env.AWD_ADMIN_TOKEN = 'synthetic-admin-token-2';
assert.equal(await read('192.0.2.3', { cookie: as(session) }), 401);
delete process.env.AWD_ADMIN_TOKEN;
const before = allCounted();
for (const extra of [{ cookie: as(session) }, { cookie: as(sign('', soon)) }, { header: '' }, { header: 'undefined' }]) assert.equal(await read('192.0.2.3', extra), 401);
assert.equal(allCounted(), before, 'nothing to guess without a password');
process.env.AWD_ADMIN_TOKEN = ADMIN;
console.log('ok - a new password ends the sessions; without a password nobody is admin');

// ---------- 2 请求头 ----------
assert.equal(await read('192.0.2.4', { header: ADMIN }), 200);
assert.equal((await expire.POST(request('192.0.2.4', { header: ADMIN, method: 'POST' }, 'admin/credits/expire'))).status, 200, 'a timer');
assert.equal(await read('192.0.2.4', { header: ADMIN, cookie: as(ADMIN) }), 200, 'a timer that still sends the old cookie as well');
assert.equal(await read('192.0.2.4', { header: session }), 401, 'a session is not a password');
assert.equal(await read('192.0.2.4', { more: { authorization: `Bearer ${ADMIN}` } }), 401);
assert.equal(counted('192.0.2.4'), 1, 'only the wrong header is counted; other keys in Authorization are not ours to judge');
console.log('ok - timers send the password in their own header');

// ---------- 3 计次 ----------
// 每个认后台身份的接口，包括不在 /api/admin/ 下面的
const guarded: Array<[string, (r: Req) => Promise<Response>, string, string]> = [
  ['admin/charges', r => charges.GET(r), 'GET', ''],
  ['admin/bqt', r => bqt.GET(r), 'GET', ''],
  ['community/chat?id=x', r => chat.DELETE(r), 'DELETE', ''],
  ['community/posts/x', r => post.PATCH(r, { params: Promise.resolve({ id: 'x' }) }), 'PATCH', ''],
  ['community/posts/x', r => post.DELETE(r, { params: Promise.resolve({ id: 'x' }) }), 'DELETE', ''],
  ['community/posts/x/comments?id=x', r => postComments.DELETE(r), 'DELETE', signedIn],
  ['u/someone/comments?id=x', r => userComments.DELETE(r), 'DELETE', signedIn],
];
let n = 10;
for (const [path, run, method, base] of guarded) {
  visitor = base.replace(/^.*=/, '');
  const ip = `192.0.2.${n++}`;
  const plain = await run(request(ip, { method, ...(base ? { cookie: base } : {}) }, path));
  assert.equal(counted(ip), 0, `${method} ${path}: a visitor is not counted`);
  const wrong = await run(request(ip, { method, cookie: [base, as('wrong')].filter(Boolean).join('; ') }, path));
  assert.equal(counted(ip), 1, `${method} ${path}: a wrong cookie counts once`);
  assert.deepEqual([wrong.status, await wrong.text()], [plain.status, await plain.text()], `${method} ${path}: the answer is a visitor's`);
  await run(request(ip, { method, header: 'wrong', ...(base ? { cookie: base } : {}) }, path));
  assert.equal(counted(ip), 2, `${method} ${path}: a wrong header counts once`);
  await run(request(ip, { method, header: 'wrong', cookie: [base, as('wrong')].filter(Boolean).join('; ') }, path));
  assert.equal(counted(ip), 3, `${method} ${path}: both wrong are one failure`);
}
console.log(`ok - wrong credentials count once per request in ${guarded.length} interfaces, five of them outside /api/admin`);

// 和登录页是同一个数
const ip = '192.0.2.30';
for (let i = 0; i < 10; i++) assert.equal((await loginAs('wrong', ip)).status, 401);
for (let i = 0; i < 10; i++) assert.equal(await read(ip, { cookie: as(`wrong-${i}`) }), 401);
for (let i = 0; i < 9; i++) assert.equal(await read(ip, { header: `wrong-${i}` }), 401);
assert.equal(await read(ip, { header: ADMIN }), 200, 'under the limit');
assert.equal((await loginAs(ADMIN, ip)).status, 200);
assert.equal(counted(ip), MAX_IP_FAILURES - 1, 'what is right is given back');
await read(ip, { header: 'wrong' });
assert.equal(await read(ip, { header: ADMIN }), 401, 'at the limit the right header is refused too');
assert.equal((await loginAs(ADMIN, ip)).status, 429);
assert.equal(await read(ip, { cookie: as(session) }), 200, 'a session goes on');
for (let i = 0; i < 5; i++) await read(ip, { cookie: as('wrong') });
assert.equal(counted(ip), MAX_IP_FAILURES, 'the time does not start again');
assert.equal(await read('192.0.2.31', { header: ADMIN }), 200, 'another address is not affected');
db.prepare('UPDATE login_attempt SET failedAt = failedAt - ? WHERE key = ?').run(WINDOW_MS, `admin:${ip}`);
assert.equal(await read(ip, { header: ADMIN }), 200, 'open again after 15 minutes');
const together = await Promise.all(Array.from({ length: 40 }, () => read('192.0.2.32', { cookie: as('wrong') })));
assert.deepEqual([new Set(together).size, counted('192.0.2.32')], [1, MAX_IP_FAILURES]);
console.log('ok - 30 failures in 15 minutes per address, together with the login page; sessions go on');

// 到期的会话和改造前留在浏览器里的 cookie 只是要重新登录，不算试错
for (let i = 0; i < 40; i++) for (const value of [sign(ADMIN, Date.now() - 1), ADMIN]) assert.equal(await read('192.0.2.33', { cookie: as(value) }), 401);
assert.equal(counted('192.0.2.33'), 0);
assert.equal((await loginAs(ADMIN, '192.0.2.33')).status, 200);
console.log('ok - an expired session or the cookie from before only asks to sign in again');

// ---------- 4 访客和有效会话不碰数据库；库出错不挡人 ----------
{
  const original = db.prepare, begin = db.transaction, exec = db.exec;
  const touched: string[] = [];
  const broken = () => { touched.push('db'); throw new Error('synthetic database failure'); };
  Object.assign(db, { prepare: broken, transaction: broken, exec: broken });
  const logged: string[] = [], error = console.error;
  console.error = (...a: unknown[]) => { logged.push(a.join(' ')); };
  try {
    for (const extra of [{}, { cookie: signedIn }, { cookie: 'awd_admin=' }, { header: '' }, { more: { authorization: 'Bearer awdk_synthetic' } }]) assert.equal(admin.adminRole(request('192.0.2.40', extra)), null);
    assert.equal(admin.adminRole(request('192.0.2.40', { cookie: as(session) })), 'full');
    assert.deepEqual(touched, [], 'visitors and sessions do not read or write the database');
    assert.equal(admin.adminRole(request('192.0.2.40', { header: ADMIN })), 'full', 'a count that fails does not stop a timer');
    assert.equal(admin.adminRole(request('192.0.2.40', { header: 'wrong' })), null);
    assert.equal(admin.adminRole(request('192.0.2.40', { cookie: as('wrong') })), null);
    assert.ok(touched.length > 0 && logged.length > 0 && !logged.some(l => l.includes(ADMIN)), 'the failure is logged without the password');
  } finally {
    Object.assign(db, { prepare: original, transaction: begin, exec });
    console.error = error;
  }
}
console.log('ok - visitors and sessions never touch the database; a database failure stops nobody');
