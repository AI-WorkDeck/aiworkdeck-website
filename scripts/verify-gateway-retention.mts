// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 网关返回内容只保留到重试所需的时间（lib/gateway/idempotency.ts），过期没用的验证码行定期删除
 * （lib/expired-codes.ts），以及对更早留下的行的手动清理脚本。合成数据，不联网，必须在空目录里跑。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';

assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
fs.mkdirSync('data', { recursive: true });
Object.assign(process.env, { GW_BOCHA_API_KEY: 'x', AWD_ADMIN_TOKEN: 'admin-test-token', AWD_TRANSFER_BILLING_SECRET: 'transfer-test' });
const userId = crypto.randomUUID();
fs.writeFileSync('data/users.json', JSON.stringify([{ id: userId, username: 'retention', email: 'r@retention.test.local', displayName: 'R', passwordHash: '', createdAt: new Date().toISOString() }]));

/** 把时钟拨快：new Date() 与 Date.now() 都要跟着走。 */
const RealDate = Date;
let shift = 0;
globalThis.Date = class extends RealDate {
    constructor(...a: unknown[]) { super(...((a.length ? a : [RealDate.now() + shift]) as [number])); }
    static now() { return RealDate.now() + shift; }
} as DateConstructor;
const later = (ms: number) => { shift = ms; };

let passed = 0;
const ok = (m: string) => { passed++; console.log('  PASS', m); };
let calls = 0;
const SECRET = 'returned-content-text';
globalThis.fetch = (async (url: string | URL | Request) => {
    if (!String(url).includes('bochaai')) throw new Error('offline');
    calls++;
    return Response.json({ code: 200, data: { webPages: { value: [{ name: SECRET }] } } });
}) as typeof fetch;

const { NextRequest } = await import('next/server');
const { getDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { generateApiKey } = await import('@/lib/api-keys');
const { failedChargeReport } = await import('@/lib/gateway/failed-charges');
const { POST: gateway } = await import('@/app/api/gateway/[service]/[op]/route');
const { POST: reconcile } = await import('@/app/api/admin/ai/reconcile/route');
const { POST: transfer } = await import('@/app/api/internal/transfer/route');
const db = getDb();
db.prepare('UPDATE service_pricing SET enabled = 1').run();
withTransaction(d => grantCredits(d, { userId, pool: 'topup', amountCents: 100_000, ledgerKind: 'recharge' }));
const key = generateApiKey(userId).key!.plaintextKey;

const MIN = 60_000;
const newKey = () => `retry-${crypto.randomUUID()}`;
const call = async (service: string, op: string, body: unknown, idem: string) => {
    const r = await gateway(new NextRequest(`http://localhost/api/gateway/${service}/${op}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${key}`, 'idempotency-key': idem } }),
        { params: Promise.resolve({ service, op }) });
    return { status: r.status, replay: r.headers.get('x-gateway-replay'), body: await r.json() };
};
const search = (idem: string) => call('search', 'web', { query: 'q' }, idem);
const cron = async () => (await reconcile(new NextRequest('http://localhost/x', { method: 'POST', headers: { cookie: 'awd_admin=admin-test-token' } }))).json();
const row = (idem: string) => db.prepare('SELECT * FROM gateway_request WHERE idempotencyKey = ?').get(idem) as Record<string, unknown>;
const holds = (text: string) => JSON.stringify(db.prepare('SELECT * FROM gateway_request').all()).includes(text);

// ---- 1. 重试时间内：回放原结果，不重扣 ----
const k1 = newKey();
const first = await search(k1);
assert.equal(first.status, 200, JSON.stringify(first.body));
const balance = getBalance(userId);
later(10 * MIN);
await cron();
const again = await search(k1);
assert.equal(again.replay, '1');
assert.deepEqual(again.body, first.body);
assert.equal(calls, 1);
ok('重试时间内：同一个键回放原结果，上游只调一次');

// ---- 2. 过了时间：定时任务清空内容，计费信息保留 ----
const before = row(k1);
later(16 * MIN);
await cron();
assert.ok(!holds(SECRET), '返回内容应已清空');
const after = row(k1);
assert.deepEqual(JSON.parse(String(after.responseJson)).billing, first.body.billing);
for (const c of ['id', 'userId', 'idempotencyKey', 'service', 'op', 'status', 'spendLedgerId', 'createdAt', 'completedAt']) assert.equal(after[c], before[c], c);
ok('过了时间：定时任务清空内容，计费信息、扣费流水号和时间都保留');

// ---- 3. 清空后同一个键再来：明确报错，不重扣、不重调上游 ----
const late = await search(k1);
assert.equal(late.status, 400);
assert.equal(late.body.error, 'bad_request');
for (const w of ['登录', '未授权', '请先']) assert.ok(!late.body.message.includes(w));
assert.equal(calls, 1);
assert.equal(getBalance(userId), balance);
ok('清空后同一个键再来：报错，不重扣、不重调上游');

// ---- 4. 没有定时任务：下一次写入顺带清 ----
const k2 = newKey();
await search(k2);
assert.ok(holds(SECRET));
later(40 * MIN);
await call('ocr', 'nope', {}, newKey());
const k3 = newKey();
await search(k3);
assert.equal(JSON.parse(String(row(k2).responseJson)).data, undefined, '下次写入时应顺带清掉过期内容');
assert.ok(JSON.parse(String(row(k3).responseJson)).data, '刚写入的不受影响');
ok('没有定时任务时，下一次调用顺带清掉过期内容');

// ---- 5. 上游报错却扣了费的对账表，清空后结果不变 ----
const errorBody = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { isError: true, content: [{ type: 'text', text: SECRET }] } });
const ledger = db.prepare('SELECT MAX(id) AS id FROM wallet_ledger').get() as { id: number };
db.prepare("INSERT INTO gateway_request(userId,idempotencyKey,service,op,status,responseJson,spendLedgerId,createdAt,completedAt) VALUES(?,'old-error-1','pkulaw','get_article','done',?,?,?,?)")
    .run(userId, JSON.stringify({ ok: true, data: { raw: errorBody }, billing: { units: 1 } }), ledger.id, '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
const report = JSON.stringify(failedChargeReport('pkulaw'));
assert.equal(failedChargeReport('pkulaw').totals.calls, 1);

// ---- 6. 跨设备传输：只有计费信息，过多久都能回放 ----
const send = async () => (await transfer(new NextRequest('http://localhost/x', { method: 'POST', headers: { 'x-internal-secret': 'transfer-test' }, body: JSON.stringify({ action: 'charge', accountId: userId, bytes: 2_000_000_000, refId: 'r1', idempotencyKey: 'xfer-0000001' }) }))).json();
const sent = await send();
assert.ok(sent.ledgerId, JSON.stringify(sent));
later(48 * 60 * MIN);
await cron();
assert.deepEqual(await send(), sent);
ok('跨设备传输的扣费结果不含内容，两天后重试仍回放原结果');

// ---- 7. 更早留下的行：自动清理不碰，只由脚本处理 ----
assert.ok(row('old-error-1').responseJson?.toString().includes(SECRET), '以前留下的不自动清');
const migrated = Date.parse((db.prepare('SELECT appliedAt FROM schema_version ORDER BY version DESC LIMIT 1').get() as { appliedAt: string }).appliedAt);
for (const [t, c] of [['sms_code', 'phone'], ['mail_code', 'email']]) {
    const add = db.prepare(`INSERT INTO ${t}(scene,${c},codeHash,expiresAt) VALUES('login',?,'h',?)`);
    add.run('13900001111-old', migrated - 1000);
    add.run('13900001111-expired', migrated + 1000);
    add.run('13900001111-valid', Date.now() + 5 * MIN);
}
const codes = (t: string, c: string) => (db.prepare(`SELECT ${c} AS v FROM ${t} ORDER BY ${c}`).all() as { v: string }[]).map(r => r.v.split('-')[1]);
await cron();
for (const [t, c] of [['sms_code', 'phone'], ['mail_code', 'email']]) assert.deepEqual(codes(t, c), ['old', 'valid'], t);
ok('过期没用的验证码行由定时任务删除，有效的和更早留下的不动');

db.prepare("INSERT INTO mail_code(scene,email,codeHash,expiresAt) VALUES('login','x-expired','h',?)").run(migrated + 1000);
db.prepare("INSERT INTO sms_code(scene,phone,codeHash,expiresAt) VALUES('login','x-expired','h',?)").run(migrated + 1000);
const { purgeExpiredCodes } = await import('@/lib/expired-codes');
for (const f of ['lib/sms-auth.ts', 'lib/mail-auth.ts']) assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8'), /purgeExpiredCodes\(/, `${f} 发码时应顺带清理`);
assert.equal(purgeExpiredCodes(), 2);

const repo = path.join(import.meta.dirname, '..');
const run = (...args: string[]) => {
    const r = spawnSync(path.join(repo, 'node_modules', '.bin', 'tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), path.join(repo, 'scripts', 'clean-gateway-responses.mts'), ...args], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
};
const state = () => JSON.stringify(['gateway_request', 'sms_code', 'mail_code', 'wallet_ledger'].map(t => db.prepare(`SELECT * FROM ${t}`).all()));
const untouched = state();
let r = run();
assert.equal(r.code, 0, r.out);
assert.equal(state(), untouched);
assert.match(r.out, /gateway_request\s+pkulaw\s+2026-01\s+1\b/);
assert.match(r.out, /sms_code\s.*\b1\b/);
for (const s of [SECRET, userId, '13900001111', 'old-error-1']) assert.ok(!r.out.includes(s), s);
assert.ok(!fs.existsSync('data/backups'));
assert.equal(run('--aply').code, 2);
assert.equal(state(), untouched);
ok('清理脚本默认只列数量，不改动，不打印内容');

r = run('--apply');
assert.equal(r.code, 0, r.out);
const [backup] = fs.readdirSync('data/backups');
assert.equal(fs.statSync(`data/backups/${backup}`).mode & 0o777, 0o600);
const copy = new Database(`data/backups/${backup}`, { readonly: true });
assert.ok(JSON.stringify(copy.prepare("SELECT * FROM gateway_request WHERE idempotencyKey='old-error-1'").get()).includes(SECRET));
copy.close();
assert.ok(!String(row('old-error-1').responseJson).includes(SECRET));
for (const [t, c] of [['sms_code', 'phone'], ['mail_code', 'email']]) assert.deepEqual(codes(t, c), ['valid']);
assert.equal(JSON.stringify(failedChargeReport('pkulaw')), report);
ok('加 --apply：先备份再清；对账表的结果与清空前一致');
const settled = state();
assert.match(run('--apply').out, /没有需要处理的行/);
assert.equal(state(), settled);
assert.equal(fs.readdirSync('data/backups').length, 1);
ok('重复执行不再改动');
console.log(`全部通过：${passed} 项`);
