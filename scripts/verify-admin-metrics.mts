// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 后台首屏数字的口径测试，全部用编造的数据。必须在空目录执行：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-admin-metrics.mts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';

assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), '必须在隔离目录运行');
process.env.AWD_ADMIN_TOKEN = 'verify-admin-token-1!';
process.env.AUTH_REVIEW_ACCOUNT_IDENTITY = 'store-review@test.local';
process.env.AUTH_REVIEW_ACCOUNT_CODE = '123456';
process.env.AWD_FEEDBACK_INBOX_TOKEN = 'verify-inbox-token';

const m = await import('@/lib/admin-metrics');
const { SITE_ID, siteConfig } = await import('@/lib/site-config');

// ---- 日期：北京时间 ----
assert.equal(m.beijingDay('2026-12-20T15:59:59.999Z'), '2026-12-20');
assert.equal(m.beijingDay('2026-12-20T16:00:00.000Z'), '2026-12-21', 'UTC 16:00 已经是北京的第二天');
assert.equal(m.beijingMidnight('2026-12-01'), '2026-11-30T16:00:00.000Z');
assert.equal(m.addDays('2026-12-31', 1), '2027-01-01');

// ---- 在用人数：多台设备、多次、多种用途都只算一人一天 ----
const TODAY = '2026-12-24';
const w = (who: string, day: string, use: import('@/lib/admin-metrics').Use = 'ai') => ({ who, day, use });
{
  const weeks = m.weekly([
    w('a', '2026-12-23'), w('a', '2026-12-23'), w('a', '2026-12-23', 'ocr'), // 同一天三次 = 一天
    w('b', '2026-12-17'), w('b', '2026-12-18', 'law'), w('b', '2026-12-19', 'webAi'), // 三天 = 常用
    w('c', '2026-12-24'), // 今天还没过完，不算
    w('d', '2026-12-16'), // 上一周
    w('e', '2026-12-20', 'transfer'), w('e', '2026-12-21', 'team'), // 传文件、存资料不算干活
  ], TODAY);
  assert.equal(weeks.length, 12);
  assert.deepEqual(weeks[11], { from: '2026-12-17', to: '2026-12-23', people: 2, regular: 1 });
  assert.deepEqual(weeks[10], { from: '2026-12-10', to: '2026-12-16', people: 1, regular: 0 });
  assert.equal(weeks[0].from, '2026-10-01');
}

// ---- 漏斗：没到期的人不当流失 ----
{
  const members = [
    { id: 'kept', registered: '2026-12-01' }, { id: 'gone', registered: '2026-12-01' },
    { id: 'late', registered: '2026-12-01' }, { id: 'recent', registered: '2026-12-12' },
    { id: 'today-7', registered: '2026-12-17' }, { id: 'new', registered: '2026-12-22' },
    { id: 'old', registered: '2026-11-01' },
  ];
  const f = m.funnels(members, [
    w('kept', '2026-12-03'), w('kept', '2026-12-10'), // 第 8 天回来
    w('gone', '2026-12-07'), w('gone', '2026-12-13'), // 第 7 天还是第一周
    w('late', '2026-12-08'), // 第 8 天才用，不算 7 天内
    w('recent', '2026-12-13'), w('new', '2026-12-22'), w('old', '2026-11-02'), w('old', '2026-11-15'),
  ], TODAY);
  assert.deepEqual(f.now, {
    from: '2026-11-24', to: '2026-12-23', registered: 6,
    firstUse: { done: 3, due: 5, waiting: 1 }, secondWeek: { done: 1, due: 2, waiting: 1 },
  });
  assert.deepEqual(f.before.firstUse, { done: 1, due: 1, waiting: 0 });
  assert.deepEqual(f.before.secondWeek, { done: 1, due: 1, waiting: 0 });
}

// ---- 用途按人数排，不按次数；没人用的也在 ----
{
  const u = m.uses([w('a', '2026-12-20'), w('a', '2026-12-21'), w('a', '2026-12-22'), w('a', '2026-12-01', 'ocr'), w('b', '2026-12-02', 'ocr'), w('b', '2026-11-20', 'law')], TODAY);
  assert.deepEqual(u.slice(0, 2), [{ use: 'ocr', people: 2 }, { use: 'ai', people: 1 }]);
  assert.equal(u.find(x => x.use === 'law')!.people, 0);
  assert.equal(u.length, m.USES.length);
}

// ---- 失败比平时多 ----
assert.equal(m.failingMoreThanUsual({ recentFailed: 4, recentTotal: 4, usualFailed: 0, usualTotal: 100 }), false, '太少不报');
assert.equal(m.failingMoreThanUsual({ recentFailed: 10, recentTotal: 100, usualFailed: 10, usualTotal: 100 }), false, '和平时一样不报');
assert.equal(m.failingMoreThanUsual({ recentFailed: 10, recentTotal: 50, usualFailed: 5, usualTotal: 500 }), true);

// ---- 从库里读 ----
fs.mkdirSync('data', { recursive: true });
const NOW = Date.parse('2026-12-24T02:00:00Z');
const ownDomain = new URL(siteConfig.origin).hostname.replace(/^www\./, '');
const user = (id: string, createdAt: string, extra: object = {}) => ({ id, username: id, displayName: id, email: `${id}@test.local`, passwordHash: 'x:y', createdAt, ...extra });
fs.writeFileSync('data/users.json', JSON.stringify([
  user('lawyer1', '2026-12-01T16:30:00Z', { phone: '13900000001' }), // 北京 12-02
  user('lawyer2', '2026-10-01T00:00:00Z'),
  user('colleague', '2026-10-01T00:00:00Z'), // 人工标为内部
  user('mailbox', '2026-10-01T00:00:00Z', { email: `qa-1@${ownDomain}` }),
  user('kept-real', '2026-10-01T00:00:00Z', { email: `partner@${ownDomain}` }), // 自动认定，被人工改回
  user('reviewer', '2026-10-01T00:00:00Z', { email: 'store-review@test.local' }),
  user('seeded', '2026-10-01T00:00:00Z', { email: 'x@seed.example' }),
  user('closed-test', '2026-10-01T00:00:00Z', { deletedAt: '2026-12-20T00:00:00Z' }),
  user('closed', '2026-12-05T00:00:00Z', { deletedAt: '2026-12-20T00:00:00Z' }),
]));
const { getDb } = await import('@/lib/db');
const { setMark, accountMarks, installMarks } = await import('@/lib/account-marks');
const db = getDb();
db.pragma('foreign_keys = OFF');
let n = 0;
const platform = (who: string, at: string, state = 'settled', costCny: number | null = 1) => db.prepare(`INSERT INTO platform_ai_request
  (userId,requestId,payloadHash,state,model,reserveCents,reserveLedgerId,fundingJson,priceJson,thinking,exchangeRate,margin,createdAt,updatedAt,costCny,costUsd)
  VALUES (?,?,'h',?,'m',1,1,'{}','{}',0,7,1.2,?,?,?,1)`).run(who, `r${n++}`, state, at, at, costCny);
const gen = (who: string, at: string, state: string, usd: number) => db.prepare(`INSERT INTO or_generation (genId,userId,orKeyId,turnTag,state,costUsd,createdAtProvider,reportedAt)
  VALUES (?,?,1,'t',?,?,?,?)`).run(`gen-${n++}`, who, state, usd, at, at);
const ledger = (who: string, at: string, kind: string, cents: number, meta: object) => db.prepare(`INSERT INTO wallet_ledger (userId,ts,kind,amountCents,balanceAfterCents,meta) VALUES (?,?,?,?,0,?)`)
  .run(who, at, kind, cents, JSON.stringify(meta));
const gateway = (who: string, at: string, service: string, status = 'done') => db.prepare(`INSERT INTO gateway_request (userId,idempotencyKey,service,op,status,createdAt) VALUES (?,?,?,'op',?,?)`)
  .run(who, `k${n++}`, service, status, at);
const order = (who: string, cents: number, paidAt: string | null, o: { currency?: string; refundedAt?: string; kind?: string } = {}) => db.prepare(`INSERT INTO orders (id,outTradeNo,userId,kind,amountCents,status,createdAt,paidAt,currency,refundedAt) VALUES (?,?,?,?,?,'paid','2026-12-01T00:00:00Z',?,?,?)`)
  .run(`o${n}`, `t${n++}`, who, o.kind ?? 'recharge', cents, paidAt, o.currency ?? siteConfig.currency, o.refundedAt ?? null);

for (const who of ['lawyer1', 'colleague', 'mailbox', 'kept-real', 'reviewer', 'unknown-id']) platform(who, '2026-12-20T03:00:00Z');
platform('lawyer1', '2026-12-18T16:30:00Z'); // 北京 12-19
platform('lawyer1', '2026-12-19T01:00:00Z'); // 北京 12-19，同一天
platform('lawyer2', '2026-12-21T03:00:00Z', 'released', null); // 失败的请求不算在用
gen('lawyer1', '2026-12-21T03:00:00Z', 'settled', 2);
gen('lawyer1', '2026-12-21T03:01:00Z', 'covered', 5); // 用量已在汇总扣费里，成本不能再算一次
ledger('lawyer1', '2026-12-22T03:00:00Z', 'ai_alloc', -100, { aiUsageUsd: 5, exchangeRate: 1 }); // 前一天有逐次记录：晚到的汇总，不多算一天
ledger('lawyer2', '2026-11-20T03:00:00Z', 'ai_alloc', -100, { aiUsageUsd: 1, exchangeRate: 1 }); // 旧客户端只有汇总：算在用
ledger('lawyer2', '2026-12-10T03:00:00Z', 'ai_alloc', -100, { phase: 'settle', service: 'platform_ai' }); // 逐次扣费的流水，不重复读
gateway('lawyer2', '2026-12-03T03:00:00Z', 'ocr');
gateway('lawyer2', '2026-12-03T03:00:00Z', 'transfer');
gateway('lawyer2', '2026-12-04T03:00:00Z', 'pkulaw', 'failed');
order('lawyer1', 1000, '2026-11-30T16:00:00.000Z'); // 北京 12-01 零点整：本月
order('lawyer1', 7000, '2026-11-30T15:59:59.000Z'); // 上月
order('lawyer1', 500, null, { kind: 'purchase' }); // 用余额买的，充值时已算过
order('lawyer2', 300, '2026-10-05T00:00:00Z', { refundedAt: '2026-12-05T00:00:00Z' }); // 本月退款
order('colleague', 9900, '2026-12-05T00:00:00Z'); // 自己人充值不是收入
order('lawyer1', 4000, '2026-12-05T00:00:00Z', { currency: siteConfig.currency === 'CNY' ? 'USD' : 'CNY' }); // 别的币种不混加
const rollup = db.prepare(`INSERT INTO telemetry_rollup (installId,date,appVersion,platform,payload,receivedAt) VALUES (?,?,?,?,?,?)`);
const report = (id: string, date: string, version: string, payload: object = {}) => rollup.run(id, date, version, 'mac', JSON.stringify(payload), `${date}T12:00:00Z`);
const PC = (i: number) => `00000000-0000-4000-8000-00000000000${i}`;
report(PC(1), '2026-12-19', '0.95.2', { counters: { 'ai.turn': 2 } });
report(PC(2), '2026-12-19', 'dev');
report(PC(3), '2026-12-19', 'dev');

setMark('account', 'colleague', true);
setMark('account', 'kept-real', false);
setMark('account', 'closed-test', true);
const marks = accountMarks();
assert.deepEqual([...marks].filter(([, x]) => x.internal).map(([id]) => id).sort(), ['closed-test', 'colleague', 'mailbox', 'reviewer', 'seeded']);
assert.equal(marks.get('reviewer')!.auto, 'review');
assert.equal(marks.get('kept-real')!.decided, true);
assert.equal([...installMarks().values()].filter(x => x.internal).length, 2);

// 复核发现的几种情形
db.prepare("INSERT INTO gateway_hold (taskId,userId,service,op,holdLedgerId,estimatedUnits,status,createdAt,holdExpiresAt) VALUES ('h1','lawyer2','asr','transcribe',1,1,'released','2026-12-08T03:00:00Z','x')").run();
gateway('lawyer2', '2026-12-08T03:00:00Z', 'asr'); // 提交成功、转写失败：不算在用
db.prepare("INSERT INTO ai_turn_ledger (accountId,turnId,outcome,billable,reason,createdAt) VALUES ('lawyer2','t1','completed',0,'no_assistant_result','2026-12-09T03:00:00Z')").run();
const { tombstoneUserId } = await import('@/lib/account-deletion');
order(tombstoneUserId('closed-test'), 5500, '2026-12-05T00:00:00Z'); // 测试账号注销后，钱不能回到收入里
order(tombstoneUserId('closed'), 100, '2026-12-05T00:00:00Z'); // 真实用户注销前付的仍是收入

const feedback = (status: string) => ({
  NEW: [{ id: 1, text: 'same', appVersion: '1' }, { id: 2, text: 'same ', appVersion: '1' }, { id: 3, text: null, appVersion: '1' }, { id: 4, text: 'x', appVersion: 'dev' }],
  FAILED: [{ id: 5, text: 'other', appVersion: '1' }],
}[status] ?? []);
let inboxDown = false;
globalThis.fetch = (async (url: string | URL) => {
  if (inboxDown) throw new Error('down');
  return Response.json({ code: 0, data: { items: feedback(new URL(url).searchParams.get('status')!) } });
}) as typeof fetch;

const { siteSummary, pluginSync, PLUGIN_SYNC_LATE_MS } = await import('@/lib/admin-summary');
const s = await siteSummary(false, NOW);
assert.equal(s.site, SITE_ID);
assert.deepEqual(s.marked, { accounts: 4, installs: 2 });
assert.deepEqual(s.weeks[11], { from: '2026-12-17', to: '2026-12-23', people: 2, regular: 1 }, 'lawyer1（12-19、20、21）与 kept-real；标记的、库里没有的都不算');
assert.equal(s.weeks[7].people, 1, '旧客户端的汇总扣费也算在用');
assert.equal(s.weeks[8].people + s.weeks[9].people, 1, 'lawyer2 的文字识别');
assert.equal(s.funnel.now.registered, 1, '已注销的不算；北京时间 12-02 注册');
assert.equal(s.uses.find(u => u.use === 'transfer')!.people, 1);
assert.equal(s.uses.find(u => u.use === 'law')!.people, 0, '失败的检索不算');
assert.equal(s.money.incomeCents, 1000 + 100);
assert.equal(s.uses.find(u => u.use === 'asr')!.people, 0, '转写失败不算用成');
assert.equal(s.weeks[10].people, 0);
assert.equal(s.money.refundCents, 300);
// 8 笔 × 1 元 + 逐次 2 + 汇总 5；covered 的 5 不重复。自己人用掉 3 笔
assert.equal(Math.round(s.money.aiCostCents), 800 + 200 + 500);
assert.equal(Math.round(s.money.internalCostCents), 300);
assert.equal(m.balanceOf(s.money), 1100 - 300 - 1500);
assert.equal(s.feedback!.open, 3, '同一段话只算一条，源码构建的不算');
const text = JSON.stringify(s);
for (const secret of ['lawyer1', 'colleague', 'test.local', '139']) assert.ok(!text.includes(secret), `汇总里不能出现 ${secret}`);

const all = await siteSummary(true, NOW);
assert.equal(all.weeks[11].people, 5, '打开开关后把标记的也算上');
assert.equal(all.money.incomeCents, 1100 + 9900 + 5500);

inboxDown = true;
assert.equal((await siteSummary(false, NOW)).feedback, null, '收件箱读不到要说读不到');
db.exec(`INSERT INTO account_request (id, userId, kind, status, createdAt) VALUES ('1','lawyer1','refund','received','x'),('2','lawyer1','export','processing','x'),('3','lawyer1','other','done','x');
  INSERT INTO closed_account_review (ref, kind, detail, createdAt, handledAt) VALUES ('r1','payment','{}','x',NULL),('r2','usage','{}','x','x')`);
const withRequests = await siteSummary(false, NOW);
assert.equal(withRequests.todo.find(t => t.kind === 'requests')!.count, 2, '没办结的才算');
assert.equal(withRequests.todo.find(t => t.kind === 'closedPayments')!.count, 1);

// ---- 注销以后库里不留原编号：自己的账号换成占位编号仍算自己人，真实用户的标记删掉 ----
{
  const { clearLeftoverRows } = await import('@/lib/account-leftovers');
  const { withTransaction } = await import('@/lib/db');
  setMark('account', 'closed', false);
  for (const id of ['closed-test', 'closed']) withTransaction(d => clearLeftoverRows(d, { id, tombstone: tombstoneUserId(id), authorLabel: 'x' }));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM internal_mark WHERE id IN ('closed-test','closed')").pluck().get(), 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM internal_mark WHERE id = ?').pluck().get(tombstoneUserId('closed')), 0);
  assert.equal(accountMarks().get('closed-test')!.internal, true);
  assert.equal((await siteSummary(false, NOW)).money.incomeCents, 1100);
}

// ---- 按电脑名与打码号码找出自己的账号 ----
{
  const { findOwnAccounts } = await import('@/lib/account-marks');
  db.prepare("INSERT INTO api_keys (userId, keyHash, prefix, createdAt, label) VALUES ('lawyer2','h1','p','2026-12-01','our-mac-1 (Mac)'),('colleague','h2','p','2026-12-01','our-mac-1 (Mac)')").run();
  assert.deepEqual(findOwnAccounts({ devices: ['our-mac%'], phoneMasks: [] }), ['lawyer2'], '标过的不重复返回');
  assert.deepEqual(findOwnAccounts({ devices: [], phoneMasks: ['139****0001'] }), ['lawyer1']);
  assert.deepEqual(findOwnAccounts({ devices: [], phoneMasks: ['139****0002'] }), []);
}

// ---- 没结清的扣费与失败明细 ----
{
  const { stuckCharges, recentFailures } = await import('@/lib/admin-summary');
  platform('lawyer1', '2026-12-23T20:00:00Z', 'usage_pending', null);
  platform('lawyer1', '2026-12-23T20:00:00Z', 'refunded_pending', null);
  platform('lawyer1', '2026-12-24T01:30:00Z', 'usage_pending', null); // 不到一小时
  platform('colleague', '2026-12-24T01:00:00Z', 'released', null);
  platform('lawyer1', '2026-12-24T01:00:00Z', 'released', null);
  const stuck = stuckCharges(NOW);
  assert.deepEqual([stuck.retry, stuck.manual], [1, 1]);
  assert.deepEqual(recentFailures(NOW), [{ name: 'ai', failed: 1, total: 1 }], '测试账号的失败不列');
}

// ---- 在用的人里还没确认的 ----
{
  const file = JSON.parse(fs.readFileSync('data/users.json', 'utf8'));
  file.find((u: { id: string }) => u.id === 'kept-real').username = 'demo'; // 有人确认过是真实用户：不再问
  file.find((u: { id: string }) => u.id === 'lawyer1').username = 'qa-one';
  fs.writeFileSync('data/users.json', JSON.stringify(file));
  assert.equal((await siteSummary(false, NOW)).unsure, 1);
  setMark('account', 'lawyer1', false);
  assert.equal((await siteSummary(false, NOW)).unsure, 0);
  file.find((u: { id: string }) => u.id === 'lawyer1').username = 'lawyer1';
  fs.writeFileSync('data/users.json', JSON.stringify(file));
}

// ---- 分组：照常计入，漏斗可以不算某一组 ----
{
  const { POST } = await import('@/app/api/admin/groups/route');
  const post = (body: unknown, authed = true) => POST(new NextRequest('https://console.example/api/admin/groups', { method: 'POST', headers: authed ? { cookie: `awd_admin=${process.env.AWD_ADMIN_TOKEN}` } : {}, body: JSON.stringify(body) }));
  assert.equal((await post({ ids: ['lawyer1'], name: '培训' }, false)).status, 401);
  assert.equal((await post({ ids: ['lawyer1', 'nobody'], name: '培训' })).status, 404);
  assert.equal((await siteSummary(false, NOW)).groups.length, 0, '有一个不存在就整批不改');
  assert.equal((await post({ ids: ['lawyer1'], name: 'x'.repeat(21) })).status, 400);
  assert.equal((await post({ ids: ['lawyer1'], name: ' 培训 ' })).status, 200);
  const g = await siteSummary(false, NOW);
  assert.equal(g.funnel.now.registered, 1, '分组不影响总数');
  assert.deepEqual(g.groups.map(x => [x.name, x.funnel.now.registered]), [['培训', 1]]);
  assert.equal(m.without(g.funnel, g.groups[0].funnel).now.registered, 0);
  const both = m.combine([g, { ...g, site: SITE_ID === 'cn' ? 'intl' : 'cn' }])!;
  assert.equal(both.groups[0].funnel.now.registered, 2);
  // 两站先后部署：另一站还是旧版时，它的回答里没有 groups
  const { groups: _none, ...old } = g;
  const mixed = [g, { ...old, site: SITE_ID === 'cn' ? 'intl' : 'cn' }] as Parameters<typeof m.combine>[0];
  assert.deepEqual(m.combine(mixed)!.groups, g.groups);
  assert.deepEqual(m.combine(mixed.slice(1))!.groups, []);
  assert.equal((await post({ ids: ['lawyer1'], name: '' })).status, 200);
  assert.equal((await siteSummary(false, NOW)).groups.length, 0);
}

// ---- 用户页：选中的组没有人了，就回到全部账号。真的组件，只换掉 React 的状态和外观部件 ----
{
  const { build } = await import('esbuild');
  const user = (id: string, group: string | null) => ({ id, username: id, displayName: id, email: '', phone: '', group, internal: false, suggested: null, auto: null, registeredAt: '2026-12-01', lastLoginAt: null, lastWorkDay: null, activeDays: 0, costCents: 0 });
  const states: unknown[] = [];
  let index = 0, changed = false;
  const page = {
    data: { currency: 'CNY', days: 28, users: [user('a', '培训'), user('b', null)] },
    fetch: async () => ({ ok: true }),
    reload: async () => { page.data = { ...page.data, users: [user('a', null), user('b', null)] }; },
    useState(initial: unknown) {
      const i = index++;
      if (!(i in states)) states[i] = initial;
      return [states[i], (v: unknown) => { states[i] = typeof v === 'function' ? v(states[i]) : v; changed = true; }];
    },
  };
  Object.assign(globalThis, { __usersPage: page });
  const parts = (...names: string[]) => names.map(n => `export const ${n} = '${n}';`).join('');
  const stubs: Record<string, string> = {
    'react': 'export const useState = x => globalThis.__usersPage.useState(x); export const useMemo = f => f();',
    'react/jsx-runtime': "export const Fragment = 'fragment'; export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx;",
    'lucide-react': parts('ArrowDown', 'ArrowUp', 'Users'),
    '@/components/ui/button': parts('Button'), '@/components/ui/input': parts('Input'),
    '../AdminWorkspace': 'export const useAdminSite = () => globalThis.__usersPage;',
    '../useAdminData': "export const useAdminData = () => ({ ...globalThis.__usersPage, error: '' });",
    '../Explain': parts('Explain'), '../LoadState': parts('LoadState'),
    '../ui': parts('EmptyState', 'Notice', 'TableShell', 'TD', 'TD_NUM', 'TH', 'TH_RIGHT', 'TR'),
  };
  const bundle = await build({
    entryPoints: [new URL('../app/[lang]/admin/sections/UsersSection.tsx', import.meta.url).pathname.replace(/%5B/g, '[').replace(/%5D/g, ']')],
    bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic',
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /.*/ }, a => a.path in stubs ? { path: a.path, namespace: 'stub' } : undefined);
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: stubs[a.path], loader: 'js' }));
    } }],
  });
  const { UsersSection } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  type Node = { type: string; props: Record<string, any> };
  const nodes = (x: any): Node[] => Array.isArray(x) ? x.flatMap(nodes) : x?.props ? [x, ...nodes(x.props.children)] : [];
  // 渲染中改了状态就再渲染一次，和 React 一样
  const render = () => { let tree: Node[], n = 0; do { assert.ok(n++ < 10); changed = false; index = 0; tree = nodes(UsersSection({})); } while (changed); return tree; };
  const boxes = (tree: Node[]) => tree.filter(n => n.type === 'input' && n.props['aria-label']?.startsWith('选中 ')).length;
  assert.equal(boxes(render()), 2);
  render().find(n => n.type === 'select')!.props.onChange({ target: { value: '培训' } });
  assert.equal(boxes(render()), 1, '按组筛选');
  render().find(n => n.type === 'input' && n.props['aria-label'] === '选中 a')!.props.onChange();
  await render().find(n => n.type === 'Button' && n.props.children === '移出分组')!.props.onClick();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(boxes(render()), 2, '组里没有人了，要回到全部账号');
}

// ---- 插件同步只在国际站有意义 ----
if (SITE_ID === 'intl') {
  assert.equal(pluginSync()!.late, true, '没有目录文件 = 从未同步');
  fs.writeFileSync('data/plugins.json', '[]');
  assert.equal(pluginSync()!.late, false);
  assert.equal(pluginSync(Date.now() + PLUGIN_SYNC_LATE_MS + 60_000)!.late, true);
  // 不能在国际站审核：会被下一次同步覆盖
  const { POST: review } = await import('@/app/api/admin/plugins/[id]/route');
  for (const action of ['approve', 'reject', 'revoke']) {
    const res = await review(new NextRequest('https://console.example/api/admin/plugins/x', {
      method: 'POST', headers: { cookie: `awd_admin=${process.env.AWD_ADMIN_TOKEN}` }, body: JSON.stringify({ version: '1.0.0', action, note: 'n' }),
    }), { params: Promise.resolve({ id: 'x' }) });
    assert.equal(res.status, 409, action);
  }
} else assert.equal(pluginSync(), null);

// ---- 两站相加 ----
{
  const other = { ...s, site: SITE_ID === 'cn' ? 'intl' as const : 'cn' as const, computedAt: '2026-12-24T01:00:00.000Z' };
  const sum = m.combine([s, other])!;
  assert.equal(sum.weeks[11].people, 4);
  assert.equal(sum.weeks[11].regular, 2);
  assert.equal(sum.funnel.now.registered, 2);
  assert.equal(sum.uses.find(u => u.use === 'ai')!.people, 2 * s.uses.find(u => u.use === 'ai')!.people);
  assert.equal(sum.computedAt, other.computedAt, '显示较早的那次计算时间');
  assert.equal(m.combine([s, { ...other, today: '2026-12-25' }]), null, '日期对不上就不相加');
  assert.equal(m.todoList([s, other]).filter(t => t.kind === 'feedback').length, 1, '同一个收件箱只列一次');
  const low = (names: string[]) => [{ kind: 'balance' as const, count: names.length, names }];
  assert.deepEqual(m.todoList([{ ...s, feedback: null, todo: low(['甲']) }, { ...other, feedback: null, todo: low(['甲', '乙']) }]).map(t => t.names), [['甲'], ['乙']], '两站共用的账户只列一次');
  assert.equal(m.todoList([s, { ...other, feedback: { inbox: 'another', open: 1 } }]).filter(t => t.kind === 'feedback').length, 2);
}

// ---- 用户页：联系方式默认打码 ----
const { listAdminUsers, maskEmail, maskPhone } = await import('@/lib/admin-users');
const list = listAdminUsers(NOW).users;
const one = list.find(u => u.id === 'lawyer1')!;
assert.equal(one.phone, '139****0001');
assert.equal(one.email, 'l***@test.local');
assert.equal(one.lastWorkDay, '2026-12-21');
assert.equal(one.activeDays, 3);
assert.ok(!list.some(u => u.id === 'seeded' || u.id === 'closed'));
assert.equal(maskEmail(''), ''); assert.equal(maskPhone(''), '');

// ---- 统计页：标记的电脑不算；从来没收到过的数字给 null ----
const { summarizeTelemetry } = await import('@/lib/telemetry-store');
const stats = summarizeTelemetry('2026-12-01', '2026-12-24');
assert.equal(stats.totals.installs, 1);
assert.equal(stats.totals.wau, 1);
assert.equal(stats.totals.tokens, null);
assert.equal(stats.totals.aiTurns, 2);
assert.equal(summarizeTelemetry('2026-12-01', '2026-12-24', true).totals.installs, 3);
report(PC(4), '2026-12-20', '0.95.2', { tokens: { platform: { promptTokens: 10, completionTokens: 5, cost: 9 } } });
assert.equal(summarizeTelemetry('2026-12-01', '2026-12-24').totals.tokens, 15);

// ---- 权限：没有口令一律 401 ----
const { GET: summaryGet } = await import('@/app/api/admin/summary/route');
const { GET: usersGet } = await import('@/app/api/admin/users/route');
const { GET: contactGet } = await import('@/app/api/admin/users/[id]/route');
const { GET: installsGet } = await import('@/app/api/admin/installs/route');
const { GET: chargesGet } = await import('@/app/api/admin/charges/route');
const { POST: markPost } = await import('@/app/api/admin/marks/route');
const req = (authed: boolean, body?: unknown) => new NextRequest('https://console.example/api/admin/x', {
  method: body === undefined ? 'GET' : 'POST', headers: authed ? { cookie: `awd_admin=${process.env.AWD_ADMIN_TOKEN}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
});
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
for (const res of [await summaryGet(req(false)), await usersGet(req(false)), await contactGet(req(false), ctx('lawyer1')), await installsGet(req(false)), await chargesGet(req(false)), await markPost(req(false, { kind: 'account', id: 'lawyer1', internal: true }))]) {
  assert.equal(res.status, 401);
}
assert.ok(!(await (await usersGet(req(true))).text()).includes('13900000001'), '列表不带完整手机号');
assert.deepEqual(await (await contactGet(req(true), ctx('lawyer1'))).json(), { email: 'lawyer1@test.local', phone: '13900000001' });
assert.equal((await contactGet(req(true), ctx('closed'))).status, 404);
assert.equal((await markPost(req(true, { kind: 'account', id: 'nobody', internal: true }))).status, 404);
assert.equal((await markPost(req(true, { kind: 'account', id: 'lawyer1', internal: 'yes' }))).status, 400);
assert.equal((await markPost(req(true, { kind: 'account', id: 'lawyer1', internal: true }))).status, 200);
assert.equal((await siteSummary(false, NOW)).weeks[11].people, 1, '标上立刻生效');
assert.equal((await chargesGet(req(true))).status, 200);

console.log(`OK admin metrics (${SITE_ID})`);
