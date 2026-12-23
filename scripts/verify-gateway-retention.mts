// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 网关返回内容只保留到重试所需的时间（lib/gateway/idempotency.ts），以及对更早留下的行的手动清理脚本。
 * 文字识别与联网搜索各走一遍真实入口。合成数据，不联网，必须在空目录里跑。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';

assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
fs.mkdirSync('data', { recursive: true });
Object.assign(process.env, { GW_BOCHA_API_KEY: 'x', GW_OCR_AK_ID: 'x', GW_OCR_AK_SECRET: 'x', AWD_ADMIN_TOKEN: 'admin-test-token', AWD_TRANSFER_BILLING_SECRET: 'transfer-test' });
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
const { RESPONSE_KEEP_MINUTES } = await import('@/lib/gateway/idempotency');
const { setOcrUpstream } = await import('@/lib/gateway/adapters/ocr');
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
later(2 * MIN);
await cron();
const again = await search(k1);
assert.equal(again.replay, '1');
assert.deepEqual(again.body, first.body);
assert.equal(calls, 1);
ok('重试时间内：同一个键回放原结果，上游只调一次');

// ---- 2. 过了时间：定时任务清空内容，计费信息保留 ----
const before = row(k1);
later(4 * MIN);
await cron();
assert.ok(!holds(SECRET), '返回内容应已清空');
const after = row(k1);
assert.deepEqual(JSON.parse(String(after.responseJson)).billing, first.body.billing);
for (const c of ['id', 'userId', 'idempotencyKey', 'service', 'op', 'status', 'spendLedgerId', 'createdAt', 'completedAt']) assert.equal(after[c], before[c], c);
ok('过了时间：定时任务清空内容，计费信息、扣费流水号和时间都保留');

// ---- 3. 清空后同一个键再来：明确报错，不重扣、不重调上游 ----
const late = await search(k1);
assert.equal(late.status, 400);
assert.equal(late.body.error, 'bad_request', '旧桌面版只会原样显示这个码的文案');
assert.equal(late.body.reason, 'result_expired');
assert.match(late.body.message, new RegExp(`^结果已过期，请重新发起。.*保留 ${RESPONSE_KEEP_MINUTES} 分钟`));
assert.equal(late.body.data, undefined);
assert.equal(late.body.ok, undefined);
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

const source = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
assert.match(source('instrumentation.ts'), /setInterval\([\s\S]*clearExpiredResponses\([\s\S]*60_000/);
const { default: nextConfig } = await import('@/next.config');
const gatewayHeaders = (await nextConfig.headers!()).find(h => h.source === '/api/gateway/:path*');
assert.deepEqual(gatewayHeaders?.headers, [{ key: 'Cache-Control', value: 'private, no-store' }]);
ok('站点进程每分钟清一次；这组接口的回应不许任何代理缓存');

// ---- 文字识别：行数最多、单行最大 ----
let scans = 0;
const page = JSON.stringify({ content: SECRET, blocks: Array.from({ length: 2000 }, (_, i) => ({ i, text: SECRET, points: [1, 2, 3, 4] })) });
setOcrUpstream({ recognize: async () => { scans++; return { content: SECRET, raw: page, pages: null }; } });
const scan = (idem: string) => call('ocr', 'recognize', { imageBase64: Buffer.from('img').toString('base64'), layout: true }, idem);
// 别的账户拿同一个键来，取不到
const otherId = crypto.randomUUID();
fs.writeFileSync('data/users.json', JSON.stringify([...JSON.parse(fs.readFileSync('data/users.json', 'utf8')), { id: otherId, username: 'other', email: 'o@retention.test.local', displayName: 'O', passwordHash: '', createdAt: new Date().toISOString() }]));
const { claim } = await import('@/lib/gateway/idempotency');
const o1 = newKey();
const scanned = await scan(o1);
assert.equal(scanned.status, 200, JSON.stringify(scanned.body).slice(0, 300));
assert.ok(scanned.body.data.raw.length > 100_000);
const afterScan = getBalance(userId);
assert.deepEqual(claim(otherId, o1, 'ocr', 'recognize'), { kind: 'claimed' }, '键按账户隔离');
db.prepare('DELETE FROM gateway_request WHERE userId = ?').run(otherId);
later(42 * MIN);
assert.deepEqual((await scan(o1)).body, scanned.body, '重试时间内原样回放，含坐标和表格');
const others = Array.from({ length: 60 }, newKey);
for (const k of others) await scan(k);
const paid = getBalance(userId);
later(47 * MIN);
await scan(newKey());
const waiting = () => (db.prepare("SELECT COUNT(*) n FROM gateway_request WHERE service='ocr' AND keepUntil < ?").get(new Date().toISOString()) as { n: number }).n;
assert.equal(waiting(), 12, '一次写入最多顺带清 50 行（含一行联网搜索），不拖慢这次调用');
await cron();
assert.equal(waiting(), 0, '剩下的由每小时任务清完');
for (const k of [o1, ...others]) {
    const r = JSON.parse(String(row(k).responseJson));
    assert.equal(r.data, undefined);
    assert.equal(r.billing.service, 'ocr');
    assert.ok(row(k).spendLedgerId || r.billing.chargedCents === 0);
}
const scansBefore = scans, balanceBefore = getBalance(userId);
const lateScan = await scan(o1);
assert.deepEqual([lateScan.status, lateScan.body.reason, lateScan.body.data], [400, 'result_expired', undefined]);
assert.deepEqual([scans, getBalance(userId)], [scansBefore, balanceBefore]);
assert.ok(paid < afterScan);
ok('文字识别：重试时间内原样回放，之后内容清空、计费保留；过期重试不重扣、不重调上游');

// ---- 清空后库文件里也搜不到原文 ----
/** 把 WAL 并回主文件再读，看磁盘上还有没有这些字。 */
const onDisk = (text: string) => {
    db.pragma('wal_checkpoint(TRUNCATE)');
    return ['data/awd.db', 'data/awd.db-wal'].some(f => fs.existsSync(f) && fs.readFileSync(f).includes(text));
};
const MARK = `mark-${crypto.randomUUID()}`;
setOcrUpstream({ recognize: async () => ({ content: MARK, raw: MARK.repeat(3000), pages: null }) });
const o2 = newKey();
await scan(o2);
assert.ok(onDisk(MARK), '清空前应能搜到，否则下面的检查没有意义');
later(60 * MIN);
await cron();
assert.equal(JSON.parse(String(row(o2).responseJson)).data, undefined);
assert.ok(!onDisk(MARK), '清空后库文件的空闲区里仍有原文');
assert.equal(db.pragma('secure_delete', { simple: true }), 0, '只在清理时打开，不影响别的写入');
ok('日常清空后，库文件里搜不到原文');

// ---- 5. 上游报错却扣了费的对账表，清空后结果不变 ----
const OLD_MARK = `old-${crypto.randomUUID()}`;
const errorBody = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { isError: true, content: [{ type: 'text', text: SECRET + OLD_MARK.repeat(2000) }] } });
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
await cron();
assert.ok(row('old-error-1').responseJson?.toString().includes(SECRET));
ok('上线前留下的行，每小时任务和顺带清理都不碰');

const repo = path.join(import.meta.dirname, '..');
const run = (...args: string[]) => {
    const r = spawnSync(path.join(repo, 'node_modules', '.bin', 'tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), path.join(repo, 'scripts', 'clean-gateway-responses.mts'), ...args], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
};
const state = () => JSON.stringify(['gateway_request', 'wallet_ledger'].map(t => db.prepare(`SELECT * FROM ${t}`).all()));
const untouched = state();
assert.ok(onDisk(OLD_MARK));
let r = run();
assert.equal(r.code, 0, r.out);
assert.equal(state(), untouched);
assert.match(r.out, /gateway_request\s+pkulaw\s+2026-01\s+1\b/);
for (const s of [SECRET, userId, 'old-error-1']) assert.ok(!r.out.includes(s), s);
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
assert.ok(!onDisk(OLD_MARK), '脚本清完后库文件里仍有原文');
assert.equal(JSON.stringify(failedChargeReport('pkulaw')), report);
ok('加 --apply：先备份再清；对账表的结果与清空前一致');
const settled = state();
assert.match(run('--apply').out, /没有需要处理的行/);
assert.equal(state(), settled);
assert.equal(fs.readdirSync('data/backups').length, 1);
ok('重复执行不再改动');
console.log(`全部通过：${passed} 项`);
