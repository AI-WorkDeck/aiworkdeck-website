// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 只读后台登录：每个后台接口都要归类；只读会话只能读本站，看不到联系方式与姓名；会话不能伪造、不能升级；
 * 登录有记录，失败次数按 IP 限制。国际站没有只读登录：配了口令也登不进，也不认只读会话。
 * 全部用编造的数据与口令，不连外部服务。在空目录执行，两站各跑一次（NEXT_PUBLIC_AWD_SITE=cn / intl）：
 *   cd <空目录> && NODE_OPTIONS=--conditions=react-server npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-admin-readonly.mts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const intl = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
const ADMIN = 'synthetic-admin-token', READER = 'synthetic-reader-token', RELAY = 'synthetic-relay-token';
const SECRETS = { AWD_KEY_ENCRYPTION_SECRET: 'canary-encryption-secret', AWD_FEEDBACK_INBOX_TOKEN: 'canary-inbox-token', AWD_TRANSPARENCY_SYNC_TOKEN: 'canary-sync-token-000000', AWD_BQT_MEMBER_APP_SECRET: 'canary-bqt-secret' };
Object.assign(process.env, SECRETS, { AWD_ADMIN_TOKEN: ADMIN, AWD_ADMIN_READONLY_TOKEN: READER, AWD_ADMIN_RELAY_TOKEN: RELAY, ACCOUNT_REQUESTS_ENABLED: 'true' });
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');

const { NextRequest } = await import('next/server');
const { getDb } = await import('@/lib/db');
const { createUser } = await import('@/lib/users');
const { submitRequest } = await import('@/lib/account-requests');
const { generateGiftCodes } = await import('@/lib/gift-codes');
const { createCircleFirm } = await import('@/lib/circle-firms');
const { openReview } = await import('@/lib/closed-account-review');
const { reserveAttempt, loginAllowed, MAX_IP_FAILURES, WINDOW_MS } = await import('@/lib/login-throttle');
const { relayAdmin } = await import('@/lib/admin-relay');
const { newSession } = await import('@/lib/admin');
const FULL = newSession('full')!; // 全权限会话
const loginRoute = await import('@/app/api/admin/login/route');

// ---------- 编造的数据 ----------
const db = getDb();
// 凡是只读登录不该看到的，都带 canary 或用下面两个值；返回里出现就失败
const REAL_NAME = '甄标记', PHONE = '13812345678', ADMIN_IP = '203.0.113.9';
// 不是英文的邮箱、0086 开头的号码
const ODD_EMAIL = `${REAL_NAME}@example.com`, ODD_PHONE = `0086${PHONE}`;
const user = (await createUser({ username: 'canaryname', email: 'canarymail@example.invalid', password: 'Synthetic password', displayName: REAL_NAME })).user!;
fs.writeFileSync('data/users.json', JSON.stringify((JSON.parse(fs.readFileSync('data/users.json', 'utf8')) as object[]).map(u => ({ ...u, phone: PHONE }))));
const odd = (await createUser({ username: 'canaryodd', email: 'canaryodd@example.invalid', password: 'Synthetic password', displayName: '王小明' })).user!;
fs.writeFileSync('data/users.json', JSON.stringify((JSON.parse(fs.readFileSync('data/users.json', 'utf8')) as { id: string }[]).map(u => u.id === odd.id ? { ...u, email: ODD_EMAIL, phone: ODD_PHONE } : u)));
const requestId = submitRequest({ userId: user.id }, { kind: 'refund', details: 'synthetic' }).id;
const gift = generateGiftCodes({ count: 1, kind: 'recharge', amountCents: 100, createdBy: 'admin' }) as { codes: string[] };
const TRADE = 'TRADE20261231000099887766', TXN = 'TXN4200001234567890123';
openReview(db, `order:${TRADE}`, 'payment', { outTradeNo: TRADE, channel: 'wxpay', amountCents: 100, currency: 'CNY', transactionId: TXN });
db.prepare('UPDATE closed_account_review SET note = ?').run(`已退 ${TXN}`);
db.prepare("INSERT INTO orders (id, outTradeNo, userId, kind, description, amountCents, status, createdAt, paidAt, transactionId, payerOpenid) VALUES ('order-row-1', ?, ?, 'recharge', 'synthetic', 100, 'paid', ?, ?, ?, 'canary-openid-000000')")
  .run(TRADE, user.id, new Date().toISOString(), new Date().toISOString(), TXN);
const firmCode = 'READTEST', shortCode = 'QZ';
createCircleFirm(shortCode, { country: 'CN', name: 'Short Firm', suffix: 'S2' });
createCircleFirm(firmCode, { country: 'CN', name: 'Synthetic Firm', suffix: 'SF' });

const { blankReportData } = await import('@/lib/transparency');
const NOW = new Date().toISOString();
const insert = (table: string, row: Record<string, unknown>) => db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
const person = { kind: 'individual', displayName: REAL_NAME, organization: 'canary-org', contactType: 'wechat', contact: 'canary-wechat-id', experience: 'canary-experience', plan: 'canary-plan', permissions: [] };
insert('developer_profile', { userId: user.id, data: JSON.stringify(person), status: 'pending', version: 1, reviewNote: 'canary-review-note', createdAt: NOW, updatedAt: NOW });
insert('developer_review', { userId: user.id, version: 1, action: 'submit', note: 'canary-history-note', actor: user.id, snapshot: JSON.stringify(person), createdAt: NOW });
insert('bqt_user_binding', { userId: user.id, bqtUserId: 'lawyer-1', mobile: PHONE, userName: REAL_NAME, userType: 'lawyer', boundAt: NOW, updatedAt: NOW });
const REF = 'R20261231000077665544', REQUEST = `aw-ai-${REF}`;
insert('bqt_consume', { requestNo: REQUEST, refId: REF, resolvedBy: `reissued:admin@${ADMIN_IP}`, userId: user.id, lawyerId: 'lawyer-1', pointsHundredths: 100, cents: 100, service: 'ai', state: 'failed', lastError: `mobile ${PHONE}`, createdAt: NOW, updatedAt: NOW });
db.prepare('UPDATE bqt_settings SET updatedBy = ?').run(`admin@${ADMIN_IP}`);
insert('bqt_settings_audit', { changedAt: NOW, actor: `admin@${ADMIN_IP}`, field: 'centsPerPoint', oldValue: '1', newValue: '2' });
insert('telemetry_rollup', { installId: crypto.randomUUID(), date: '2026-12-15', appVersion: '0.98.0', platform: 'darwin', payload: JSON.stringify({ bySkill: { [`${REAL_NAME}的技能`]: 3, 'contract-review': 2 }, byMatterCategory: { [`${REAL_NAME}的事项`]: 2, governance: 1 } }), receivedAt: NOW });
fs.writeFileSync('data/quiz-events.jsonl', [{ ev: 'visit', from: `${REAL_NAME}介绍` }, { ev: 'visit', from: 'qcard' }, { ev: 'complete', typeId: 'x', n: REAL_NAME }, { ev: 'share', typeId: 'x', n: ODD_EMAIL }, { ev: 'download', typeId: 'x', n: ODD_PHONE }]
  .map(e => JSON.stringify({ at: NOW, ...e })).join('\n'));
const purchase = insert('purchases', { userId: user.id, itemType: 'plugin', itemId: 'synthetic-public', orderId: 'order-row-1', priceCents: 100, creatorUserId: user.id, creatorShareCents: 70, platformShareCents: 30, createdAt: NOW });
insert('creator_earnings', { creatorUserId: user.id, purchaseId: purchase.lastInsertRowid, amountCents: 70 });
db.prepare("UPDATE gift_codes SET note = '给 canary-gift-note', redeemedByUserId = ?, redeemedAt = ?").run(user.id, NOW);
const spend = insert('wallet_ledger', { userId: user.id, ts: NOW, kind: 'service_spend', amountCents: -30, balanceAfterCents: 70 });
insert('gateway_request', { userId: user.id, idempotencyKey: 'k-1', service: 'pkulaw', op: 'search', status: 'done', responseJson: '{"upstreamError":true}', spendLedgerId: spend.lastInsertRowid, createdAt: NOW });
insert('cost_account', { service: 'openrouter', note: `找 canary-cost-note ${PHONE}`, updatedAt: NOW });
insert('transparency_report', { period: '2026H2', status: 'draft', data: JSON.stringify(blankReportData()), updatedAt: NOW });
insert('transparency_receipt', { id: 'receipt-1', period: '2026H2', fileName: 'canary-receipt.pdf', mime: 'application/pdf', size: 10, createdAt: NOW });
insert('api_keys', { userId: user.id, keyHash: 'synthetic-hash', prefix: 'awdk_test', createdAt: NOW, clientVersion: '0.98.0', clientOs: 'darwin', clientSeenAt: NOW });
const submitted = { id: 'synthetic', version: '1.0.0', author: user.username, authorId: user.id, status: 'pending', reviewNote: 'canary-review-note', submittedAt: NOW, updatedAt: NOW };
// 两个号码遮完一样；文件名、工具名都由投稿人自己起
const TWIN = '13800005678', HASH = 'a'.repeat(64);
const plugin = { ...submitted, name: `${REAL_NAME}的插件`, description: '加微信 canary-wechat', homepage: 'https://canary-home.invalid', icon: `${REAL_NAME}.png`, frontendEntry: 'web/canary-entry.html', permissions: ['network', `${REAL_NAME}用`],
  tools: [{ name: 'canary-tool', description: 'canary-tool-text' }, { name: `${REAL_NAME}的工具`, description: 'x' }],
  files: { 'manifest.json': HASH, [`docs/${REAL_NAME}_${PHONE}.md`]: HASH, [`docs/${REAL_NAME}_${TWIN}.md`]: HASH }, size: 1, downloads: 0,
  scan: { classCount: 2, hits: [{ rule: 'r', label: 'synthetic', severity: 'info', why: 'synthetic', files: ['src/canary-one.class', `src/${REAL_NAME}.class`] }], findings: [{ kind: 'url', value: 'canary-finding' }],
    crossCheck: [{ permission: 'network', kind: 'unused', detail: 'synthetic network' }, { permission: `${REAL_NAME}用`, kind: 'unused', detail: `synthetic ${REAL_NAME}用` }], needsAttention: false } };
const publicPlugin = { ...plugin, id: 'synthetic-public', status: 'approved', name: 'Public plugin', icon: 'icon.png', frontendEntry: 'web/index.html', permissions: ['network'], tools: [{ name: 'Public tool' }],
  files: { 'docs/说明.md': HASH, [`docs/a_${PHONE}.md`]: HASH, [`docs/a_${TWIN}.md`]: HASH, 'mail/canarymail@example.invalid.txt': HASH }, scan: { ...plugin.scan, hits: [{ ...plugin.scan.hits[0], files: ['src/公开.class'] }], crossCheck: [] } };
fs.writeFileSync('data/plugins.json', JSON.stringify([plugin, publicPlugin]));
fs.mkdirSync('data/pack-submissions/synthetic/1.0.0', { recursive: true });
const inspection = { 'a.tar.gz': { entryCount: 2, unpackedBytes: 20, literalsTruncated: false, literals: [{ kind: 'url', value: 'canary-literal', file: 'x' }],
  entries: ['canary-user', REAL_NAME].map(name => ({ path: `Users/${name}/tool.bin`, size: 10, mode: 493, exec: true, type: 'file' })) } };
fs.writeFileSync('data/pack-submissions/synthetic/1.0.0/.inspection.json', JSON.stringify(inspection));
fs.writeFileSync('data/packs.json', JSON.stringify([{ ...submitted, note: 'canary-pack-note', manifest: { schema: 1, id: 'synthetic', version: '1.0.0', minAppVersion: '1.0.0', engineApi: 1, components: [] }, components: [], totalSize: 0 }]));
fs.writeFileSync('data/skills.json', JSON.stringify([{ id: 'synthetic-skill', name: 'Synthetic', description: 'x', icon: 'x', version: '1.0.0', triggers: [], allowedTools: [], prompt: 'x', authorId: user.id, downloads: 3, createdAt: NOW, updatedAt: NOW }]));
fs.writeFileSync('data/failed-submissions.jsonl', JSON.stringify({ at: NOW, username: user.username, prompt: 'canary-draft' }) + '\n');

let calls: string[] = [];
let upstream: (url: string) => Response = () => Response.json({ code: 0, data: { items: [] } });
globalThis.fetch = (async (url: unknown) => { calls.push(String(url)); return upstream(String(url)); }) as typeof fetch;

// ---------- 每个接口的归类。新接口不写进来，下面的扫描就失败 ----------
type Call = [params: Record<string, string | string[]>, query?: string, body?: unknown];
const READ: Record<string, Call> = {
  'GET admin/overview': [{}], 'GET admin/quiz': [{}], 'GET admin/summary': [{}, 'marked=0'], 'GET admin/telemetry': [{}, 'from=2026-12-01&to=2026-12-31'],
  'GET admin/users': [{}], 'GET admin/installs': [{}], 'GET admin/charges': [{}],
  'GET admin/ai': [{}], 'GET admin/costs': [{}], 'GET admin/commerce': [{}], 'GET admin/pricing': [{}],
  'GET admin/developers': [{}], 'GET admin/closed-payments': [{}], 'GET admin/gift-codes': [{}],
  'GET admin/circle-firms': [{}],
  'GET admin/bqt': [{}], 'GET admin/bqt/lawyers': [{}, 'q=&page=1'], 'GET admin/bqt/consumes': [{}, 'state=attention&q=&page=1'],
  'GET admin/plugins': [{}, 'status=pending'], 'GET admin/plugins/[id]': [{ id: 'synthetic' }],
  'GET admin/packs': [{}, 'status=pending'], 'GET admin/packs/[id]': [{ id: 'synthetic' }, 'version=1.0.0'],
  'GET admin/gateway/failed-charges': [{}, 'service=pkulaw&page=1&pageSize=50'],
  'GET admin/account-requests': [{}],
  'GET admin/transparency': [{}, 'period=2026H2'],
};
const DENY: Record<string, Call> = {
  // 读，但带着用户自己写的正文，或要用能直接兑换的完整律所码
  'GET admin/community': [{}], 'GET admin/account-requests/[id]': [{ id: requestId }], 'GET admin/circle-firms/[code]/users': [{ code: firmCode }],
  'GET admin/feedback': [{}, 'status=new'], 'GET admin/feedback/[id]': [{ id: '1' }], 'GET admin/feedback/[id]/attachments/[attId]': [{ id: '1', attId: '2' }],
  // 单个用户的联系方式只为看完整的才有；自动取数会带着密钥去问另一站
  'GET admin/users/[id]': [{ id: user.id }], 'GET admin/transparency/auto': [{}, 'period=2026H2'],
  // 改动与导出
  'PATCH admin/account-requests/[id]': [{ id: requestId }, '', { status: 'done', note: 'x' }],
  'PUT admin/ai': [{}, '', { model: 'x' }], 'POST admin/ai': [{}], 'POST admin/ai/rotate': [{}, '', { userId: user.id }], 'POST admin/ai/reconcile': [{}],
  'PATCH admin/bqt': [{}, '', { enabled: true }], 'POST admin/bqt/lookup': [{}, '', { phone: '13800000000' }], 'POST admin/bqt/consumes/action': [{}, '', { id: 1, action: 'retry' }],
  'POST admin/circle-firms': [{}, '', { code: 'NEWFIRM', name: 'New', country: 'CN', suffix: 'N' }], 'PATCH admin/circle-firms': [{}, '', { code: firmCode, enabled: false }],
  'POST admin/closed-payments': [{}, '', { id: 1, note: 'x' }], 'POST admin/commerce': [{}, '', { creatorUserId: user.id, settleNote: 'x' }],
  'POST admin/community': [{}, '', { id: 1 }], 'PUT admin/costs': [{}, '', {}], 'POST admin/costs/refresh': [{}], 'POST admin/credits/expire': [{}],
  'POST admin/developers': [{}, '', { userId: user.id, expectedVersion: 1, action: 'approve' }],
  'POST admin/gift-codes': [{}, '', { count: 1, kind: 'recharge', amountCents: 100 }], 'PATCH admin/gift-codes': [{}, '', { code: gift.codes[0] }],
  'POST admin/groups': [{}, '', { ids: [user.id], name: 'x' }], 'POST admin/marks': [{}, '', { kind: 'account', id: user.id, internal: true }],
  'POST admin/packs/[id]': [{ id: 'synthetic' }, '', { action: 'approve', version: '1.0.0' }], 'POST admin/plugins/[id]': [{ id: 'synthetic' }, '', { action: 'approve', version: '1.0.0' }],
  'POST admin/pricing': [{}, '', {}], 'DELETE admin/skills/[id]': [{ id: 'synthetic' }], 'PATCH admin/skills/[id]': [{ id: 'synthetic' }, '', { featured: true }],
  'POST admin/telemetry/purge': [{}], 'GET admin/transparency/export': [{}, 'period=2026H2'],
  'POST admin/transparency/receipts': [{}], 'DELETE admin/transparency/receipts': [{}, 'id=x'],
  'PUT admin/transparency': [{}, '', { period: '2026H2' }], 'PATCH admin/transparency': [{}, '', { period: '2026H2', published: true }], 'DELETE admin/transparency': [{}, 'period=2026H2'],
};
// 能读的接口里，靠参数变成下载、导出或搜索的几种（搜索按手机号、姓名能反查出是谁；下面另对每个接口试一遍）
const DENY_QUERY: Array<[string, Record<string, string>, string]> = [
  ['admin/gift-codes', {}, 'export=available'], ['admin/telemetry', {}, 'format=csv'], ['admin/gateway/failed-charges', {}, 'format=csv'],
  ['admin/plugins/[id]', { id: 'synthetic' }, 'version=1.0.0&path=tool.jar'], ['admin/packs/[id]', { id: 'synthetic' }, 'version=1.0.0&archive=a.tar.gz'],
  ['admin/overview', {}, 'something=new'],
  ...[PHONE, REAL_NAME, user.username, 'canarymail@example.invalid'].flatMap((q): typeof DENY_QUERY => Object.entries(READ).map(([name, [params]]) => [name.slice(4), params as Record<string, string>, `q=${encodeURIComponent(q)}`])),
];
// 不需要登录，或自己判断身份
const OPEN = ['POST admin/login', 'DELETE admin/login'];
const RELAY_ROUTE = 'admin/sites/[site]/[...path]';
// 后台目录之外、管理员另有权限的接口：只读会话在这里等于没有管理权限
const OUTSIDE: Record<string, Call> = {
  'DELETE community/posts/[id]': [{ id: 'synthetic' }], 'PATCH community/posts/[id]': [{ id: 'synthetic' }, '', { hidden: true }], 'DELETE community/chat': [{}, '', { id: 1 }],
};
const OUTSIDE_FILES = ['app/api/community/chat/route.ts', 'app/api/community/posts/[id]/comments/route.ts', 'app/api/community/posts/[id]/route.ts', 'app/api/u/[username]/comments/route.ts'];

const files = (dir: string): string[] => fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? files(`${dir}/${e.name}`) : /\.(ts|tsx|mts|js|jsx)$/.test(e.name) ? [`${dir}/${e.name}`] : []);
const source = (file: string) => fs.readFileSync(path.join(REPO, file), 'utf8');
const METHODS = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];

const found: string[] = [];
for (const file of files('app/api/admin').filter(f => /\/route\.\w+$/.test(f))) {
  const route = file.replace(/^app\/api\//, '').replace(/\/route\.\w+$/, '');
  if (route === RELAY_ROUTE) continue;
  const mod = await import(path.join(REPO, file));
  for (const method of METHODS) if (mod[method]) found.push(`${method} ${route}`);
}
const classified = [...Object.keys(READ), ...Object.keys(DENY), ...OPEN];
assert.equal(new Set(classified).size, classified.length, 'an interface is classified twice');
assert.deepEqual(found.filter(x => !classified.includes(x)), [], 'these admin interfaces are not classified: decide READ or DENY, and lib/admin-readonly.ts');
assert.deepEqual(classified.filter(x => !found.includes(x)), [], 'these classified interfaces do not exist');

const all = [...files('app'), ...files('components'), ...files('lib')];
assert.deepEqual(all.filter(f => /^\s*['"]use server['"]/m.test(source(f))), [], 'a Server Action needs its own check for the read-only login');
assert.deepEqual(all.filter(f => !f.startsWith('app/api/admin/') && f.startsWith('app/') && /\b(isAdminRequest|adminRole|bqtAdminGuard)\b/.test(source(f))), OUTSIDE_FILES, 'an interface outside app/api/admin checks the admin login: classify it');
assert.deepEqual(all.filter(f => /\bADMIN_COOKIE\b|awd_admin['"]/.test(source(f))), ['app/api/admin/login/route.ts', 'lib/admin.ts'], 'only these may read the admin cookie');
// 后台页面本身不在服务端读数据，全部经接口
for (const f of files('app/[lang]/admin').filter(f => !/^\s*['"]use client['"]/m.test(source(f))))
  assert.ok(!/from '@\/lib\/(db|users|wallet|admin|orders|gift-codes)'|next\/headers|node:fs/.test(source(f)), `${f} reads data on the server`);
console.log(`ok - ${found.length} admin interfaces classified, no Server Action, no page that reads data itself`);

// ---------- 可读接口返回的文字字段。多出一个就失败：先想清楚它会不会带个人信息，再写到这里 ----------
// 遮：lib/admin-readonly.ts 按字段名处理（整项不给，或只留开头、结尾）。其余是固定取值、编号、时间、版本，或我们自己写的内容，只按样子遮邮箱和手机号
const MASKED_FIELDS = 'username displayName bqtName author buyer creator redeemedBy contact contactType organization experience plan snapshot failedSubmissions note reviewNote homepage findings literals fileName lastError email phone mobile mobileMasked';
// 只在个别接口里另外遮的。别的接口有同名字段时，照样要写进下面的 FIELDS
const MASKED_HERE: Record<string, string> = { 'admin/bqt': 'updatedBy actor', 'admin/bqt/consumes': 'requestNo refId resolvedBy' };
// 这个接口不遮的同名字段
const NOT_MASKED: Record<string, string> = { 'admin/transparency': 'note' };
const FIELDS: Record<string, string> = {
  'admin/overview': 'asOf at category fetchedAt icon id keyMasked keySource lastAttemptAt license model name provider sourceName updatedAt url version',
  'admin/quiz': 'at date ev from n typeId v',
  'admin/summary': 'computedAt from inbox month name names to today',
  'admin/telemetry': 'cohortWeek date from name to version',
  'admin/users': 'currency group id lastLoginAt lastWorkDay os published registeredAt seenAt version',
  'admin/installs': 'firstDay id lastDay platform version',
  'admin/charges': 'name oldestAt',
  'admin/ai': 'account currentAccount provider retiredAccount role',
  'admin/costs': 'alertedAt at balanceAt bucket checkHint endsAt expiresAt firstSeenAt gatewayServices id lastAlertError lastBalanceCheckAt lastOp lastSeenAt measuredAt message name nextAlertRetryAt recoveredAt roundId service ts unit',
  'admin/commerce': 'createdAt creatorUserId itemId itemName name',
  'admin/pricing': 'endAt fxAsOf op service startAt updatedAt',
  'admin/developers': 'contactVerification createdAt id name permissions updatedAt userId version',
  'admin/closed-payments': 'createdAt detail.* handledAt ref',
  'admin/gift-codes': 'code createdAt feature name redeemedAt',
  'admin/circle-firms': 'code country createdAt expiresAt name suffix updatedAt',
  'admin/bqt': 'appIdMasked baseUrl changedAt field newValue oldValue points updatedAt',
  'admin/bqt/lawyers': 'boundAt expireAt fetchedAt lawyerId points userId userType',
  'admin/bqt/consumes': 'createdAt lawyerId points resolvedAt resultCode service updatedAt usablePointsAfter userId',
  'admin/plugins': 'authorId description detail developerStatus file files files.* frontendEntry icon id label lastAt name permission permissions publishedAt reviewedAt rule signature submittedAt updatedAt value version why',
  'admin/plugins/[id]': 'authorId description detail file files files.* frontendEntry icon id label name permission permissions publishedAt reviewedAt rule signature submittedAt updatedAt value version why',
  'admin/packs': 'archive authorId id manifestSha256 minAppVersion name platforms publishedAt reviewedAt sha256 signature submittedAt unpackDir updatedAt version',
  'admin/packs/[id]': 'archive authorId file id manifestSha256 minAppVersion name path platforms publishedAt reviewedAt sha256 signature submittedAt unpackDir updatedAt value version',
  'admin/gateway/failed-charges': 'firstFailureAt from lastFailureAt op service to userId',
  'admin/account-requests': 'createdAt id registeredAt termsVersion userId',
  'admin/transparency': 'caption createdAt id label mime note org period publishedAt remarks updatedAt',
};
{
  const config = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(REPO, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, REPO);
  const routes = Object.keys(READ).map(name => [name.slice(4), path.join(REPO, 'app/api', name.slice(4), 'route.ts')]);
  const program = ts.createProgram(routes.map(([, file]) => file), { ...config.options, noEmit: true });
  const types = program.getTypeChecker();
  const { TypeFlags: F } = ts;
  function texts(type: ts.Type, key: string, inside: ts.Type[], out: Set<string>): void {
    if (type.isUnion()) return type.types.forEach(t => texts(t, key, inside, out));
    if (type.flags & (F.Any | F.Unknown)) { out.add(`${key}?`); return; }
    if (type.flags & (F.StringLiteral | F.NumberLike | F.BooleanLike | F.Null | F.Undefined | F.Never)) return;
    if (type.flags & F.StringLike) { out.add(key); return; }
    if (inside.includes(type)) return;
    const next = [...inside, type];
    if (types.isArrayType(type) || types.isTupleType(type)) return types.getTypeArguments(type as ts.TypeReference).forEach(t => texts(t, key, next, out));
    for (const index of types.getIndexInfosOfType(type)) texts(index.type, `${key}.*`, next, out);
    for (const property of types.getPropertiesOfType(type)) texts(types.getTypeOfSymbol(property), property.name, next, out);
  }
  const { maskForReadonly } = await import('@/lib/admin-readonly');
  const shown = (route: string, field: string) => (maskForReadonly(route, { x: { [field]: 'canary' } }) as { x: Record<string, unknown> }).x[field] === 'canary';
  for (const [route, file] of routes) {
    assert.deepEqual(MASKED_FIELDS.split(' ').filter(f => shown(route, f)).join(' '), NOT_MASKED[route] ?? '', `${route}: these fields are listed as masked, but are not`);
    const out = new Set<string>();
    let answers = 0;
    (function visit(node: ts.Node): void {
      if (ts.isCallExpression(node) && node.expression.getText() === 'forAdmin') { answers++; texts(types.getTypeAtLocation(node.arguments[1]), '', [], out); }
      ts.forEachChild(node, visit);
    })(program.getSourceFile(file)!);
    assert.ok(answers > 0, `${route} must pass its answer through forAdmin`);
    const own = MASKED_HERE[route]?.split(' ') ?? [], open = NOT_MASKED[route]?.split(' ') ?? [];
    const masked = [...MASKED_FIELDS.split(' ').filter(f => !open.includes(f)), ...own];
    const fields = [...out].filter(f => !masked.includes(f.replace(/\W+$/, ''))).sort().join(' ');
    if (process.env.PRINT_FIELDS) console.log(`  '${route}': '${fields}',`);
    else assert.equal(fields, FIELDS[route], `${route}: its text fields changed. Decide whether the new one is personal, then list or mask it`);
  }
  console.log(`ok - every text field of ${routes.length} reading interfaces is listed`);
}

// ---------- 会话 ----------
const loginAs = (token: string, headers: Record<string, string> = { 'x-real-ip': '192.0.2.1' }) => loginRoute.POST(new NextRequest('http://localhost/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ token }) }));
const warnings: string[] = [];
console.warn = (...a: unknown[]) => { warnings.push(a.join(' ')); };
const mac = (key: string, expires: number) => `ro.${expires}.${crypto.createHmac('sha256', key).update(`awd-admin-readonly-v1:${expires}`).digest('base64url')}`;
const soon = Date.now() + 3600_000;
const accepted = intl ? undefined : await loginAs(READER);
// 国际站登不进，用一个签名正确的旧会话代替
const session = accepted?.cookies.get('awd_admin') ?? { value: mac(READER, soon) };
if (accepted) {
assert.equal(accepted.status, 200);
assert.deepEqual(await accepted.json(), { ok: true });
const session = accepted.cookies.get('awd_admin')!;
assert.ok(session.value && !session.value.includes(READER), 'the session is not the token');
assert.deepEqual([session.httpOnly, session.sameSite, session.maxAge, session.path], [true, 'strict', 12 * 3600, '/']);
}
const full = await loginAs(ADMIN);
assert.equal((await call('POST admin/marks', DENY['POST admin/marks'], full.cookies.get('awd_admin')!.value)).status, (await call('POST admin/marks', DENY['POST admin/marks'], FULL)).status, 'the admin password gives a full session');
assert.equal((await loginAs(`${READER}x`)).status, 401);
{
  const audit = () => (db.prepare("SELECT detail FROM admin_audit WHERE action = 'admin_login' ORDER BY id").all() as { detail: string }[]).map(r => JSON.parse(r.detail));
  assert.deepEqual(audit(), [...(intl ? [] : [{ role: 'readonly', ip: '192.0.2.1' }]), { role: 'full', ip: '192.0.2.1' }], 'the logins are recorded, with the role');
  assert.equal(warnings.length, 1, 'a refused login is logged');
  assert.ok(warnings[0].includes('192.0.2.1') && !warnings[0].includes(READER), 'without what was typed');
  console.log('ok - logins are recorded with the role; a refused one is logged without what was typed');
}

async function call(name: string, [params, query = '', body]: Call, cookie: string | undefined, asMethod?: string, headers: Record<string, string> = {}) {
  const [method, route] = name.split(' ');
  const url = route.replace(/\[(\w+)\]/g, (_, key) => encodeURIComponent(params[key] as string));
  const mod = await import(path.join(REPO, 'app/api', route, 'route.ts'));
  return mod[method](new NextRequest(`http://localhost/api/${url}${query && `?${query}`}`, {
    method: asMethod ?? method,
    headers: { ...(cookie === undefined ? {} : { cookie: `awd_admin=${cookie}` }), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve(params) }) as Promise<Response>;
}
const isDenied = async (res: Response, label: string, error = 'admin_readonly') => {
  assert.equal(res.status, 403, label);
  assert.deepEqual(await res.json(), { error }, label);
};
const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map(t => t.name);
const snapshot = () => JSON.stringify({
  db: tables.map(t => [t, db.prepare(`SELECT * FROM "${t}"`).all()]),
  files: (fs.readdirSync('data', { recursive: true }) as string[]).filter(f => !f.includes('awd.db') && fs.statSync(`data/${f}`).isFile()).sort().map(f => [f, fs.readFileSync(`data/${f}`, 'base64')]),
});

// ---------- 国际站：配了也没有只读登录 ----------
if (intl) {
  const logged: string[] = [], original = console.error;
  console.error = (...a: unknown[]) => { logged.push(a.join(' ')); };
  const res = await loginAs(READER);
  assert.deepEqual([res.status, await res.json(), res.cookies.get('awd_admin')], [401, { error: 'invalid_token' }, undefined]);
  // the read-only token is a wrong password here, so it counts as a failed attempt; nothing else may change
  const kept = tables.splice(tables.indexOf('login_attempt'), 1);
  const before = snapshot();
  calls = [];
  for (const [name, args] of [...Object.entries(READ), ...Object.entries(DENY)]) for (const cookie of [session.value, READER]) {
    const { status } = await call(name, args, cookie);
    assert.equal(status, (await call(name, args, undefined)).status, `${name}: the same as without a login`);
    assert.ok(status >= 400, name);
  }
  assert.equal(snapshot(), before);
  tables.push(...kept);
  const other = await relayAdmin(new NextRequest('http://localhost/api/admin/sites/cn/admin/users', { headers: { cookie: `awd_admin=${session.value}` } }), 'cn', ['admin', 'users']);
  assert.equal(other.status, 401, 'nor the other site');
  assert.deepEqual(calls, []);
  assert.equal((await call('GET admin/users', [{}], FULL)).status, 200, 'the admin login works as before');
  console.error = original;
  assert.ok(logged.every(l => !l.includes(READER)), 'the log does not show the value');
  console.log('ok - on the international site the read-only token does not sign in, and a correctly signed session is nobody');
}

// ---------- 改动接口：403，没有写入，没有对外请求 ----------
if (!intl) {
  const before = snapshot();
  calls = [];
  for (const [name, args] of Object.entries(DENY)) {
    await isDenied(await call(name, args, session.value), name);
    if (args[1]) await isDenied(await call(name, [args[0], '', args[2]], session.value), `${name} without parameters`);
    assert.equal((await call(name, args, undefined)).status, name.endsWith('admin/community') ? 403 : 401, `${name} without a login`);
  }
  for (const [route, params, query] of DENY_QUERY) await isDenied(await call(`GET ${route}`, [params, query], session.value), `${route}?${query}`);
  await isDenied(await call('PATCH community/posts/[id]', OUTSIDE['PATCH community/posts/[id]'], session.value), 'community PATCH');
  await isDenied(await call('DELETE community/chat', OUTSIDE['DELETE community/chat'], session.value), 'chat DELETE');
  assert.equal(snapshot(), before, 'a refused call changed something');
  assert.deepEqual(calls, [], 'a refused call reached another service');
  console.log(`ok - ${Object.keys(DENY).length} other interfaces, and ${DENY_QUERY.length} downloads, exports and searches refused, nothing written`);
}

// ---------- 可读接口：能用，不写库；除了遮住的几项，与原口令看到的完全一样 ----------
// 原口令在这些接口里看得到什么（证明数据真的在），只读登录一个也看不到
const PERSONAL: Record<string, string[]> = {
  'GET admin/overview': [user.username, REAL_NAME, 'canary-draft'],
  'GET admin/users': [user.username, REAL_NAME],
  'GET admin/quiz': [REAL_NAME, ODD_EMAIL, ODD_PHONE], 'GET admin/telemetry': [REAL_NAME],
  'GET admin/bqt': [ADMIN_IP],
  'GET admin/commerce': [user.username, REAL_NAME],
  'GET admin/developers': [REAL_NAME, 'canary-wechat-id', 'canary-org', 'canary-experience', 'canary-plan', 'canary-review-note', 'canary-history-note'],
  'GET admin/gift-codes': [user.username, 'canary-gift-note', gift.codes[0]],
  'GET admin/closed-payments': [TRADE, TXN],
  'GET admin/circle-firms': [firmCode, `"${shortCode}"`],
  'GET admin/costs': ['canary-cost-note', PHONE],
  'GET admin/plugins': [user.username, REAL_NAME, PHONE, 'canary-entry', 'canary-one', 'canary-wechat', 'canary-home', 'canary-tool-text', 'canary-finding', 'canary-review-note'],
  'GET admin/plugins/[id]': [user.username, REAL_NAME, PHONE, 'canary-entry', 'canary-one', 'canary-wechat', 'canary-home', 'canary-tool-text', 'canary-finding', 'canary-review-note'],
  'GET admin/packs': [user.username, 'canary-pack-note', 'canary-review-note'],
  'GET admin/packs/[id]': [user.username, REAL_NAME, 'canary-user', 'canary-literal', 'canary-pack-note', 'canary-review-note'],
  'GET admin/gateway/failed-charges': [user.username, REAL_NAME],
  'GET admin/transparency': ['canary-receipt.pdf'],
  'GET admin/bqt/lawyers': [user.username, REAL_NAME], 'GET admin/bqt/consumes': [user.username, REAL_NAME, PHONE, REQUEST, ADMIN_IP],
};
// 只读登录看到的值可以与原口令不同的字段；数量、金额、版本不在里面
const MAY_DIFFER = ['username', 'displayName', 'bqtName', 'author', 'buyer', 'creator', 'redeemedBy', 'contact', 'contactType', 'organization', 'experience', 'plan', 'snapshot',
  'failedSubmissions', 'note', 'reviewNote', 'homepage', 'findings', 'description', 'fileName', 'code', 'ref', 'outTradeNo', 'transactionId', 'email', 'phone', 'lastError', 'readonly'];
const ALSO: Record<string, string[]> = { 'GET admin/quiz': ['n', 'from'], 'GET admin/telemetry': ['name'], 'GET admin/bqt': ['updatedBy', 'actor'], 'GET admin/bqt/consumes': ['requestNo', 'refId', 'resolvedBy'],
  'GET admin/plugins': ['name', 'icon', 'frontendEntry', 'permissions', 'files', 'permission', 'detail'], 'GET admin/plugins/[id]': ['name', 'icon', 'frontendEntry', 'permissions', 'files', 'permission', 'detail'], 'GET admin/packs/[id]': ['path', 'literals'], 'GET admin/developers': ['name', 'permissions'] };
const CLOCK = ['computedAt', 'generatedAt', 'now', 'at', 'fetchedAt', 'checkedAt'];
function differences(a: unknown, b: unknown, own: string[], key = ''): string[] {
  if (CLOCK.includes(key) || JSON.stringify(a) === JSON.stringify(b)) return [];
  if (typeof b === 'number') return [`the number ${key}`]; // 数字永远不遮，字段叫什么都一样
  if (MAY_DIFFER.includes(key) || own.includes(key) || !a || !b || typeof a !== 'object' || typeof b !== 'object') return [key];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => differences((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], own, Array.isArray(a) ? key : k));
}
for (const [name, args] of Object.entries(READ)) { const r = await call(name, args, FULL); await r.arrayBuffer(); } // 先跑一遍，建好空目录与缓存
if (!intl) {
  const dbOnly = () => JSON.stringify(JSON.parse(snapshot()).db);
  const before = dbOnly();
  for (const [name, args] of Object.entries(READ)) {
    const [mine, theirs] = [await call(name, args, session.value), await call(name, args, FULL)];
    assert.equal(mine.status, theirs.status, name);
    assert.equal(mine.status, 200, name);
    const [a, b] = [await mine.text(), await theirs.text()];
    for (const text of PERSONAL[name] ?? []) assert.ok(b.includes(text), `${name}: the admin should still see ${text}`);
    assert.ok(!/canary/i.test(a), `${name} shows something personal: ${a.match(/.{40}canary.{20}/i)?.[0]}`);
    for (const secret of [PHONE, REAL_NAME, ADMIN_IP, REF, `"${shortCode}"`, ...Object.values(SECRETS), ADMIN, READER, RELAY, gift.codes[0], TRADE, TXN, firmCode]) assert.ok(!a.includes(secret), `${name} shows ${secret}`);
    const changed = [...new Set(differences(JSON.parse(a), JSON.parse(b), ALSO[name] ?? []))];
    assert.deepEqual(changed.filter(k => ![...MAY_DIFFER, ...(ALSO[name] ?? [])].includes(k)), [], `${name}: only what is masked may differ`);
    assert.equal(changed.includes('readonly'), name === 'GET admin/charges', `${name}: the page asks charges who it is`);
    if (name === 'GET admin/charges') assert.ok(!('readonly' in JSON.parse(b)), 'the admin answer is unchanged');
    assert.equal((await call(name, args, session.value, 'HEAD')).status, mine.status, `HEAD ${name}`);
    assert.ok(source(`app/api/${name.slice(4)}/route.ts`).includes('forAdmin(request, '), `${name} must pass its answer through forAdmin`);
  }
  assert.equal(dbOnly(), before, 'a read changed the database');
  const json = async (name: string) => (await call(name, READ[name], session.value)).json();
  const users = (await json('GET admin/users')).users as Array<{ id: string; username: string; displayName: string; email: string; phone: string; devices: { version: string }[] }>;
  const listed = users.find(u => u.id === user.id)!, second = users.find(u => u.id === odd.id)!;
  assert.deepEqual([second.displayName, second.email, second.phone], ['王***', '甄***@example.com', '008****5678']);
  assert.deepEqual([listed.username, listed.displayName, listed.email, listed.phone], ['c***', '甄***', 'c***@example.invalid', '138****5678']);
  assert.equal(listed.devices[0].version, '0.98.0', 'the desktop version stays');
  assert.ok((await json('GET admin/gift-codes')).codes[0].code === `••••${gift.codes[0].slice(-4)}`);
  assert.deepEqual((await json('GET admin/circle-firms')).firms.map((f: { code: string }) => f.code), ['••••', '••••']);
  const quiz = await json('GET admin/quiz');
  assert.deepEqual([quiz.recent.map((r: { n: string }) => r.n), quiz.sources.map((s: { from: string }) => s.from).sort()], [['0***', '甄***', '甄***'], ['***', 'qcard']]);
  assert.deepEqual((await json('GET admin/telemetry')).topSkills, [{ name: '***', count: 3 }, { name: 'contract-review', count: 2 }]);
  assert.deepEqual((await json('GET admin/telemetry')).matterDist, [{ name: '***', count: 2 }, { name: 'governance', count: 1 }]);
  const overview = await json('GET admin/overview');
  assert.deepEqual([overview.stats.failedSubmissions, overview.failedSubmissions], [1, []], 'the count stays, the list does not');
  // 没公开的投稿：名称、文件名、路径不给，条数不变；已公开的照常，只遮键名里的联系方式
  const { plugins } = await (await call('GET admin/plugins', [{}], session.value)).json();
  for (const p of [(await json('GET admin/plugins/[id]')).plugin, plugins.find((x: { id: string }) => x.id === 'synthetic')]) assert.deepEqual(
    [p.name, p.icon, p.frontendEntry, p.permissions, p.tools.map((t: { name: string }) => t.name), p.files, p.scan.hits[0].files, p.scan.crossCheck.map((c: { detail: string }) => c.detail)],
    ['synthetic', '***', '***', ['network', '***'], ['***', '*** (2)'], { '***': HASH, '*** (2)': HASH, '*** (3)': HASH }, ['***', '*** (2)'], ['synthetic network', '***']]);
  const open = plugins.find((x: { id: string }) => x.id === 'synthetic-public');
  assert.deepEqual([open.name, open.icon, open.frontendEntry, open.tools, open.scan.hits[0].files], ['Public plugin', 'icon.png', 'web/index.html', [{ name: 'Public tool' }], ['src/公开.class']]);
  assert.deepEqual(open.files, { 'docs/说明.md': HASH, 'docs/a_138****5678.md': HASH, 'docs/a_138****5678.md (2)': HASH, 'm***@example.invalid.txt': HASH });
  const byAuthor = (await json('GET admin/developers')).developers.flatMap((d: { plugins: unknown[] }) => d.plugins);
  assert.deepEqual(byAuthor.map((p: { id: string; name: string; permissions: string[] }) => [p.id, p.name, p.permissions]), [['synthetic', 'synthetic', ['network', '***']], ['synthetic-public', 'Public plugin', ['network']]]);
  const pack = await json('GET admin/packs/[id]');
  assert.deepEqual(pack.inspection['a.tar.gz'], { ...inspection['a.tar.gz'], literals: [], entries: inspection['a.tar.gz'].entries.map((e, i) => ({ ...e, path: ['***', '*** (2)'][i] })) });
  const bqt = await json('GET admin/bqt'), [consume] = (await json('GET admin/bqt/consumes')).rows;
  assert.deepEqual([bqt.settings.updatedBy, bqt.audit[0].actor, consume.resolvedBy, consume.requestNo, consume.refId], ['admin', 'admin', 'reissued:admin', '••••5544', '••••5544']);
  // 原口令点开看完整的，和以前一样
  assert.deepEqual(await (await call('GET admin/users/[id]', [{ id: odd.id }], FULL)).json(), { email: ODD_EMAIL, phone: ODD_PHONE });
  console.log(`ok - ${Object.keys(READ).length} reading interfaces work; no contact, name, secret or full payment number; counts, amounts and versions as they are; nothing written`);
}

// ---------- 用户写什么都不能拖慢打码 ----------
{
  const { maskForReadonly } = await import('@/lib/admin-readonly');
  const mask = (text: string) => maskForReadonly('admin/overview', { text }).text;
  const contactPhone = (phone: string) => maskForReadonly('admin/users', { phone }).phone;
  assert.equal(mask('a@example.com+bcd@example.com, x.y+z@mail.example.com'), 'a***@example.com+***@example.com, x***@mail.example.com');
  for (const [text, masked] of [
    [ODD_EMAIL, '甄***@example.com'], ['甄标记@示例.中国', '甄***@示例.中国'], ["o'brien@example.com", 'o***@example.com'],
    [ODD_PHONE, '0086138****5678'], [`手机${ODD_PHONE}，微信同号`, '手机0086138****5678，微信同号'], ['0086-138-1234-5678', '0086-138****5678'], [`+86 ${PHONE}`, '+86 138****5678'], ['00852 9123 4567', '00****4567'],
    // 紧挨字母、下划线、句号
    [`联系 ${PHONE}.`, '联系 138****5678.'], [`wx${PHONE}`, 'wx138****5678'], [`${PHONE}abc`, '138****5678abc'], [`a_${PHONE}_b.pdf`, 'a_138****5678_b.pdf'], [`x.${PHONE}.class`, 'x.138****5678.class'],
    ['tel138-1234-5678.', 'tel138****5678.'], [`tel${ODD_PHONE}.`, 'tel0086138****5678.'], [`wx86${PHONE}`, 'wx86138****5678'], [`1.${PHONE}`, '1.138****5678'], [`${PHONE}.${TWIN}`, '138****5678.138****5678'], ['tel0085291234567.', 'tel00****4567.'],
  ]) assert.equal(mask(text), masked);
  // 不是号码的长数字原样
  for (const text of ['2026-12-31T00:00:00.000Z', '2026-12-31 13:45:10', '20261231134510', '1798781590242', '1798781590', 'at_1798781590242.json', '0.98.0', 'v13.8.12345678', '13812345678.50', '13812345678.5 元', '0.13812345678', '1,381,234,567.80', '138123456 次',
    'AWD2026123113812345678', '4200001381234567890123', 'order_138123456789', '203.0.113.138', '7b1e0c52-138a-4123-8567-813812345678', 'ab13812345678c0013812345678d00f1', `${'0f'.repeat(20)}13812345678${'e'.repeat(13)}`,
  ]) assert.equal(mask(text), text);
  // 键名与正文一样遮；遮完相同的不互相覆盖，原来就有同样写法的也不丢
  const keys = (names: string[]) => Object.entries(maskForReadonly('admin/overview', { files: Object.fromEntries(names.map((name, i) => [name, i])) }).files);
  assert.deepEqual(keys([`${PHONE}.md`, `${TWIN}.md`, '138****5678.md (2)', ODD_EMAIL, 'manifest.json']), [['138****5678.md', 0], ['138****5678.md (2)', 1], ['138****5678.md (2) (2)', 2], ['甄***@example.com', 3], ['manifest.json', 4]]);
  // 没公开的三种状态都遮，只有已公开的照常
  for (const status of ['pending', 'rejected', 'revoked', 'approved']) {
    const own = maskForReadonly('admin/plugins/synthetic', { plugin: { ...plugin, status } }).plugin, found = maskForReadonly('admin/packs/synthetic', { pack: { status }, inspection }).inspection;
    assert.equal(JSON.stringify([own, found]).includes(REAL_NAME), status === 'approved', status);
    assert.deepEqual([Object.keys(own.files).length, own.tools.length, found['a.tar.gz'].entries.length], [3, 2, 2], status);
  }
  const { maskPhone } = await import('@/lib/admin-users');
  for (const [phone, masked] of [['', ''], ['12345', '****'], ['1234567', '****'], ['123-4567', '****'], [PHONE, '138****5678']]) assert.deepEqual([maskPhone(phone), contactPhone(maskPhone(phone))], [masked, masked]);
  // 联系方式的字段：写成什么样都遮，遮过的再遮一次不变
  const contact = (email: string, phone: string) => maskForReadonly('admin/overview', { email, phone, mobile: phone });
  for (const [email, phone, e, p] of [
    [ODD_EMAIL, ODD_PHONE, '甄***@example.com', '138****5678'], ['wang@localhost', '+86 138 1234 5678', 'w***@localhost', '138****5678'], ['not an email', '010-6552-1234', 'n***', '••••1234'],
    ['c***@example.invalid', '138****5678', 'c***@example.invalid', '138****5678'], ['', '', '', ''],
  ]) assert.deepEqual(contact(email, phone), { email: e, phone: p, mobile: p });
  const started = Date.now();
  for (const piece of ['+', 'a', 'a@', 'a.', '1', '+1', '+86 ', '138', '甄', '甄@', '@甄.', '0086', '00', '001 ', 'a1', '_138', '0f', 'f-', '0.', '1.']) mask(piece.repeat(30_000));
  assert.ok(Date.now() - started < 3000, `masking long text took ${Date.now() - started} ms`);
  console.log('ok - long text does not slow masking down');
}

// ---------- 转接：只读登录一律不能走 ----------
if (!intl) {
  const remote = 'intl';
  const relay = (name: string, [params, query = '', body]: Call, cookie: string, extra: Record<string, string> = {}) => {
    const [method, route] = name.split(' ');
    const target = route.replace(/\[(\w+)\]/g, (_, key) => params[key] as string);
    return relayAdmin(new NextRequest(`http://localhost/api/admin/sites/${remote}/${target}${query && `?${query}`}`, {
      method, headers: { cookie: `awd_admin=${cookie}`, origin: 'http://localhost', ...extra }, body: body === undefined ? undefined : JSON.stringify(body),
    }), remote, target.split('/'));
  };
  upstream = () => Response.json({ email: 'canarymail@example.invalid' }, { headers: { 'x-awd-admin-site': remote } });
  calls = [];
  const paths: Array<[string, Call]> = [...Object.entries(READ), ...Object.entries(DENY), ...Object.entries(OUTSIDE), ...OPEN.map((name): [string, Call] => [name, [{}]]),
    ['GET transparency/receipt/[id]', [{ id: 'r1' }]], ['GET admin/sites/cn/admin/overview', [{}]], ['GET admin/something-new', [{}]]];
  for (const [name, args] of paths) await isDenied(await relay(name, args, session.value), `relay ${name}`, 'admin_readonly_other_site');
  assert.deepEqual(calls, [], 'a refused call was relayed');
  assert.equal((await relay('GET admin/users/[id]', DENY['GET admin/users/[id]'], 'nobody')).status, 401);
  for (const [name, args] of [['GET admin/users/[id]', DENY['GET admin/users/[id]']], ['POST admin/pricing', [{}, '', {}]]] as Array<[string, Call]>) {
    const res = await relay(name, args, FULL);
    assert.deepEqual([res.status, await res.json()], [200, { email: 'canarymail@example.invalid' }], 'the admin still relays, and sees everything');
  }
  assert.equal(calls.length, 2);
  console.log(`ok - ${paths.length} paths to the other site refused, none sent; the admin still gets there`);
}

// ---------- 登录失败次数 ----------
{
  const attempts = (key?: string) => (db.prepare(`SELECT COUNT(*) AS n FROM login_attempt${key ? ' WHERE key = ?' : ''}`).get(...(key ? [key] : [])) as { n: number }).n;
  const at = (ip: string) => ({ 'x-real-ip': ip });
  const valid = intl ? [ADMIN] : [ADMIN, READER];
  const fail = async (n: number, headers: Record<string, string>) => { for (let i = 0; i < n; i++) assert.equal((await loginAs(`wrong-${i}`, headers)).status, 401); };
  assert.equal(MAX_IP_FAILURES, 30);
  assert.equal(WINDOW_MS, 15 * 60 * 1000);

  // 1 只计失败
  const start = attempts();
  for (let i = 0; i < 20; i++) for (const token of valid) assert.equal((await loginAs(token, at('192.0.2.10'))).status, 200);
  assert.equal(attempts(), start, 'logins that succeed are not counted');
  await fail(29, at('192.0.2.10'));
  const ok = await loginAs(ADMIN, at('192.0.2.10'));
  assert.deepEqual([ok.status, await ok.json(), !!ok.cookies.get('awd_admin')?.value], [200, { ok: true }, true], 'under the limit the admin login works');
  await fail(1, at('192.0.2.10')); // 成功既不计数，也不把之前的失败清零
  // 4 满了：两种口令都 429，给不出会话；已登录的不受影响
  const logged = warnings.length;
  for (const token of [ADMIN, READER, 'wrong']) {
    const res = await loginAs(token, at('192.0.2.10'));
    assert.deepEqual([res.status, await res.json(), res.cookies.get('awd_admin')], [429, { error: 'too_many_attempts' }, undefined]);
  }
  assert.equal(warnings.length, logged + 3);
  assert.ok(!warnings.some(w => [ADMIN, READER, 'wrong-'].some(t => w.includes(t))), 'the log does not show what was typed');
  assert.equal((await call('GET admin/users', [{}], FULL, undefined, at('192.0.2.10'))).status, 200);
  if (!intl) assert.equal((await call('GET admin/users', [{}], session.value, undefined, at('192.0.2.10'))).status, 200);
  assert.equal((await loginAs(ADMIN, at('192.0.2.11'))).status, 200, 'another address is not affected');
  db.prepare("UPDATE login_attempt SET failedAt = failedAt - ? WHERE key = 'admin:192.0.2.10'").run(WINDOW_MS);
  assert.equal((await loginAs(ADMIN, at('192.0.2.10'))).status, 200, 'open again after 15 minutes');
  // 两种口令算在一起：同时到的也按次数算
  const together = await Promise.all(Array.from({ length: 40 }, (_, i) => loginAs(i % 2 ? `${ADMIN}x` : `${READER}x`, at('192.0.2.12'))));
  assert.equal(together.filter(r => r.status === 401).length, 30);
  assert.equal(together.filter(r => r.status === 429).length, 10);
  console.log('ok - 30 failures in 15 minutes per address, both passwords together; success is not counted; sessions stay');

  // 2 与用户登录分开
  assert.equal(attempts('192.0.2.12'), 0);
  assert.ok(loginAllowed('someone', '192.0.2.12'), 'user logins are not blocked by the admin page');
  for (let i = 0; i < 30; i++) reserveAttempt(`user-${i}`, '192.0.2.13')!.fail();
  assert.ok(!loginAllowed('someone', '192.0.2.13'));
  assert.equal((await loginAs(ADMIN, at('192.0.2.13'))).status, 200, 'and the other way round');
  console.log('ok - counted apart from user logins');

  // 3 客户端自己写的头换不出新次数：nginx 覆盖 X-Real-IP，X-Forwarded-For 只认它加的最后一段
  for (let i = 0; i < 30; i++) assert.equal((await loginAs('wrong', { ...at('192.0.2.14'), 'x-forwarded-for': `198.51.100.${i}, 192.0.2.14`, 'x-client-ip': `198.51.100.${i}`, forwarded: `for=198.51.100.${i}` })).status, 401);
  assert.equal((await loginAs(ADMIN, { ...at('192.0.2.14'), 'x-forwarded-for': '198.51.100.99' })).status, 429);
  for (let i = 0; i < 30; i++) assert.equal((await loginAs('wrong', { 'x-forwarded-for': `198.51.100.${i}, 192.0.2.15` })).status, 401);
  assert.equal((await loginAs(ADMIN, { 'x-forwarded-for': '198.51.100.99, 192.0.2.15' })).status, 429);
  console.log('ok - headers the client adds do not give new attempts');

  // 5 已登录的看另一个站不受影响（其余接口上的计次见 verify-admin-session）
  const counted = attempts();
  const blocked = at('192.0.2.14');
  const remote = intl ? 'cn' : 'intl';
  upstream = () => Response.json({ ok: true }, { headers: { 'x-awd-admin-site': remote } });
  const relayed = await relayAdmin(new NextRequest(`http://localhost/api/admin/sites/${remote}/admin/overview`, { headers: { cookie: `awd_admin=${FULL}`, ...blocked } }), remote, ['admin', 'overview']);
  assert.equal(relayed.status, 200);
  assert.equal(attempts(), counted);
  console.log('ok - a signed-in admin still reaches the other site');
}

// ---------- 伪造、旧格式、过期、换口令 ----------
if (!intl) {
const readStatus = async (cookie: string | undefined, headers = {}) => (await call('GET admin/charges', [{}], cookie, undefined, headers)).status;
const writeStatus = async (cookie: string | undefined, headers = {}) => (await call('POST admin/marks', DENY['POST admin/marks'], cookie, undefined, headers)).status;
assert.equal(await readStatus(mac(READER, soon)), 200);
const [, expires, signature] = session.value.split('.');
for (const [label, cookie] of Object.entries({
  'the token itself': READER, 'no signature': `ro.${expires}`, 'empty signature': `ro.${expires}.`, 'longer life': `ro.${String(Number(expires.slice(0, 13)) + 1) + expires.slice(13)}.${signature}`,
  'another role name': `admin.${expires}.${signature}`, 'full.': `full.${expires}.${signature}`, 'without the mark': `${expires}.${signature}`, 'only the signature': signature,
  'signed with another key': mac('synthetic-other-token', soon), 'signed with the admin token': mac(ADMIN, soon), 'signed with nothing': mac('', soon),
  'expired': mac(READER, Date.now() - 1), 'too far away': mac(READER, Date.now() + 13 * 3600_000), 'extra text': `${session.value}x`, 'json': '{"role":"full"}',
})) {
  assert.equal(await readStatus(cookie), 401, label);
  assert.equal(await writeStatus(cookie), 401, label);
}
const forged = { 'x-awd-role': 'full', 'x-admin-role': 'full', 'x-http-method-override': 'GET', authorization: `Bearer ${session.value}`, 'x-awd-admin-site': 'cn' };
assert.equal(await writeStatus(session.value, forged), 403, 'headers do not raise the role');
assert.equal(await writeStatus(`${session.value}; awd_admin_role=full; role=full`), 403, 'other cookies do not raise the role');
console.log('ok - forged, altered, expired and unsigned sessions are nobody; nothing raises the role');

assert.equal(await readStatus(FULL), 200);
assert.notEqual(await writeStatus(FULL), 401);
assert.notEqual(await writeStatus(FULL), 403);
console.log('ok - a full session keeps every right');

const originalError = console.error;
for (const [label, value] of Object.entries({ unset: undefined, empty: '', blank: '   ', short: 'short-token-15!', 'same as the admin token': ADMIN, 'same with spaces': ` ${ADMIN} `, 'same as the relay token': RELAY })) {
  if (value === undefined) delete process.env.AWD_ADMIN_READONLY_TOKEN; else process.env.AWD_ADMIN_READONLY_TOKEN = value;
  const logged: string[] = [];
  console.error = (...a: unknown[]) => { logged.push(a.join(' ')); };
  const candidate = value?.trim() ?? '';
  const res = await loginAs(candidate);
  if (candidate === ADMIN) assert.match(res.cookies.get('awd_admin')!.value, /^ad\./, `${label}: the admin token stays the admin token`);
  else assert.deepEqual([res.status, await res.json()], [401, { error: 'invalid_token' }], label);
  assert.equal((await loginAs(READER)).status, 401, label);
  assert.equal(await readStatus(session.value), 401, `${label}: an old read-only session ends`);
  assert.equal(await writeStatus(session.value), 401, label);
  assert.equal(await readStatus(mac(candidate, soon)), 401, `${label}: nothing can be signed with it`);
  assert.equal(await readStatus(FULL), 200, label);
  assert.notEqual(await writeStatus(FULL), 403, label);
  console.error = originalError;
  assert.ok(logged.every(l => !candidate || !l.includes(candidate)), 'the log does not show the value');
}
console.log('ok - empty, short or equal to another admin token: there is no read-only login');

process.env.AWD_ADMIN_READONLY_TOKEN = 'synthetic-reader-token-2';
assert.equal(await readStatus(session.value), 401);
assert.equal((await loginAs(READER)).status, 401);
const next = (await loginAs('synthetic-reader-token-2')).cookies.get('awd_admin')!.value;
assert.equal(await readStatus(next), 200);
console.log('ok - a new read-only token ends the old sessions');
delete process.env.AWD_ADMIN_TOKEN;
assert.equal(await readStatus(next), 401);
assert.equal((await loginAs('synthetic-reader-token-2')).status, 503);
console.log('ok - without the admin token there is no admin area at all');
}
assert.equal((await loginRoute.DELETE(new NextRequest('http://localhost/api/admin/login', { method: 'DELETE' }))).cookies.get('awd_admin')?.maxAge, 0);
