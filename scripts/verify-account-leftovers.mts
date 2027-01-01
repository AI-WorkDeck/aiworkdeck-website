// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 注销时一次处理干净，以及对以前注销的账户的补清脚本（lib/account-leftovers.ts、scripts/clean-closed-accounts.mts）。
 *
 * 不逐表手写样本：按库里的真实表结构，给每一张带账户编号的表各放一行。以后新增的表如果忘了在注销时处理，
 * 这里会直接报出表名。合成数据，必须在空目录里跑；两站各跑一次（NEXT_PUBLIC_AWD_SITE=cn / intl）。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';

assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-test-secret';
fs.mkdirSync('data/avatars', { recursive: true });
fs.mkdirSync('data/profile-qr', { recursive: true });

let passed = 0;
const ok = (m: string) => { passed++; console.log('  PASS', m); };
const now = new Date().toISOString();

interface Person { id: string; tag: string; phone: string; email: string; lawyer: string }
const person = (tag: string, n: number): Person => ({
    id: crypto.randomUUID(), tag, phone: `1390000050${n}`, email: `${tag}-mail@leftovers.test.local`, lawyer: `77000${n}`,
});
const author = person('author', 1), plain = person('plain', 2), active = person('active', 3);
const oldAuthor = person('pastwriter', 4), oldPlain = person('pastquiet', 5), owner = person('owner', 6);
const everyone = [author, plain, active, oldAuthor, oldPlain, owner];
const userRow = (p: Person) => ({
    id: p.id, username: `${p.tag}-handle`, displayName: `${p.tag}-realname`, bio: `${p.tag}-bio`, phone: p.phone, email: p.email,
    emailVerifiedAt: now, passwordHash: '', createdAt: now, lastLoginAt: now, avatarUpdatedAt: now,
});
const writeJson = (f: string, v: unknown) => fs.writeFileSync(`data/${f}`, JSON.stringify(v));
const readJson = (f: string) => JSON.parse(fs.readFileSync(`data/${f}`, 'utf8'));
writeJson('users.json', everyone.map(userRow));

// ---- 文件：除 plain / oldPlain 外，每人一份资料、测试结果、投稿、转化流水 ----
const withContent = [author, active, oldAuthor, owner];
writeJson('profile-sections.json', Object.fromEntries(withContent.map(p => [p.id, {
    order: ['practice', 'contact'], practice: { title: `${p.tag}-jobtitle`, org: `${p.tag}-org` },
    contact: { phone: p.phone, email: p.email, hasWechatQr: true },
}])));
writeJson('quiz-results.json', withContent.map(p => ({ userId: p.id, typeId: 'x', dims: [1, 2, 3], at: now })));
writeJson('badges.json', withContent.map((p, i) => ({ id: `cert${i}`, userId: p.id, badgeId: 'founder', seq: i + 1, awardedAt: now })));
writeJson('skills.json', withContent.map(p => ({ id: `${p.tag}-skill`, name: 'S', description: 'D', icon: 'x', version: '1.0.0', triggers: ['t'], allowedTools: [], prompt: 'P', authorId: p.id, priceCents: 100, downloads: 0, createdAt: now, updatedAt: now })));
writeJson('plugins.json', withContent.map(p => ({ id: `${p.tag}-plugin`, version: '1.0.0', name: 'P', description: 'D', author: `${p.tag}-handle`, authorId: p.id, status: 'approved', downloads: 0, permissions: [], tools: [], files: {}, submittedAt: now, updatedAt: now })));
writeJson('packs.json', withContent.map(p => ({ id: `${p.tag}-pack`, version: '1.0.0', author: `${p.tag}-handle`, authorId: p.id, note: '', status: 'approved', components: [] })));
writeJson('pack-drafts.json', withContent.map(p => ({ token: p.tag, id: `${p.tag}-draft`, version: '1.0.0', author: `${p.tag}-handle`, authorId: p.id, note: '', files: [], uploaded: {}, createdAt: now })));
for (const p of withContent) {
    fs.writeFileSync(`data/avatars/${p.id}.webp`, 'x');
    fs.writeFileSync(`data/profile-qr/${p.id}.webp`, 'x');
    fs.mkdirSync(`data/pack-submissions/${p.tag}-draft/1.0.0`, { recursive: true });
}
fs.writeFileSync('data/wx-phone.jsonl', everyone.map(p => JSON.stringify({ at: now, ref: `u-${p.tag}-handle`, created: true, userId: p.id })).join('\n') + '\nnot json\n');
fs.writeFileSync('data/cert-scans.jsonl', everyone.map(p => JSON.stringify({ at: now, username: `${p.tag}-handle` })).join('\n') + '\n');
fs.writeFileSync('data/start-refs.jsonl', everyone.map(p => JSON.stringify({ at: now, ref: `u-${p.tag}-handle`, mobile: false })).join('\n') + '\n');
fs.writeFileSync('data/failed-submissions.jsonl', withContent.map(p => JSON.stringify({ at: now, userId: p.id, error: 'x', input: { name: `${p.tag}-realname` } })).join('\n') + '\n');
const sandbox = new Database('data/appstore-sandbox.sqlite');
sandbox.exec(`CREATE TABLE account(userId TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE);
  CREATE TABLE retired_token(token TEXT PRIMARY KEY, userId TEXT NOT NULL);
  CREATE TABLE subscription(originalId TEXT PRIMARY KEY, userId TEXT NOT NULL, autoRenew INTEGER, renewalSignedAt INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE receipt(transactionId TEXT PRIMARY KEY, originalId TEXT NOT NULL, userId TEXT NOT NULL, startsAt INTEGER NOT NULL, endsAt INTEGER NOT NULL, revokedAt INTEGER, signedAt INTEGER NOT NULL);`);
for (const p of [author, active, oldAuthor]) {
    sandbox.prepare('INSERT INTO account VALUES (?,?)').run(p.id, p.tag);
    sandbox.prepare('INSERT INTO receipt VALUES (?,?,?,1,2,NULL,1)').run(p.tag, p.tag, p.id);
}
sandbox.close();

const { getDb } = await import('@/lib/db');
const { deleteAccount, tombstoneUserId, deletedDisplayName } = await import('@/lib/account-deletion');
const { findUserById, findUserByUsername, createUser, authorHandle } = await import('@/lib/users');
const db = getDb();

// ---- 数据库：按表结构给每张带账户编号的表各放一行 ----
const ACCOUNT_COLUMNS = ['userId', 'accountId', 'creatorUserId', 'authorUserId', 'reporterUserId', 'redeemedByUserId',
    'acceptedAccountId', 'ownerAccountId', 'invitedBy', 'lockedBy', 'authorId', 'updatedBy', 'createdBy', 'actor', 'resolvedBy'];
/** 后台管理员的操作人名，不是账户编号。 */
const ADMIN_COLUMNS = new Set(['gift_codes.createdBy', 'bqt_settings.updatedBy', 'bqt_settings_audit.actor', 'developer_review.actor', 'bqt_consume.resolvedBy']);
const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map(t => t.name);
type Col = { name: string; type: string; notnull: number; pk: number };
const columns = (t: string) => db.prepare(`PRAGMA table_info(${t})`).all() as Col[];
const accountColumns = (t: string) => columns(t).map(c => c.name).filter(c => ACCOUNT_COLUMNS.includes(c) && !ADMIN_COLUMNS.has(`${t}.${c}`));
const SITE = process.env.NEXT_PUBLIC_AWD_SITE || 'cn';
const FIXED: Record<string, Record<string, unknown>> = {
    ai_allocations: { status: 'done' }, web_ai_request: { state: 'settled' }, platform_ai_request: { state: 'settled' }, skill_ai_request: { state: 'settled' },
    ai_charge_carry: { payer: 'wallet' }, credit_lots: { pool: 'reward', remainingCents: 0 }, orders: { status: 'paid', kind: 'recharge', channel: 'wxvp', currency: SITE === 'intl' ? 'USD' : 'CNY' },
    purchases: { itemType: 'skill' }, wallet_ledger: { kind: 'recharge', balanceAfterCents: 0, meta: '{}' }, forum_posts: { type: 'blog', hiddenAt: null, deletedAt: null },
    forum_comments: { parentId: null, deletedAt: null }, team_member: { role: 'MEMBER' }, or_generation: { state: 'settled' },
    gateway_hold: { status: 'settled' }, gateway_request: { status: 'done' }, bqt_consume: { state: 'succeeded' }, trial_balance: { status: 'active', region: SITE },
    postpaid_debt: { outstandingCents: 0 }, postpaid_cleanup_claim: { state: 'complete' },
};
/** 列的取值约束从建表语句里读，取第一个允许值。 */
function allowed(t: string, col: string): unknown {
    const sql = (db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(t) as { sql: string }).sql;
    const first = sql.match(new RegExp(`CHECK\\s*\\(\\s*${col}\\s+IN\\s*\\(\\s*('[^']*'|\\d+)`, 'i'))?.[1];
    return first === undefined ? undefined : first.startsWith("'") ? first.slice(1, -1) : Number(first);
}
/**
 * 没有账户编号列的表，逐张看过。新表要么有上面认得的编号列（会自动放样本检查），要么在这里登记原因，
 * 否则测试失败——列名换个叫法（如 subjectId）也躲不过去。
 */
const NO_ACCOUNT: Record<string, string[]> = {
    '配置、统计与系统表': ['schema_version', 'sms_dispatch', 'service_pricing', 'circle_firms', 'cost_account', 'cost_snapshot', 'sign_in_reader', 'bqt_settings', 'bqt_settings_audit',
        'telemetry_event', 'telemetry_rollup', 'transparency_report', 'transparency_receipt', 'postpaid_shadow_unmapped', 'runtime_token_signer'],
    '挂在别的行上，那一行已处理': ['bailian_retired_key', 'openrouter_rotated_key', 'openrouter_key_replacement', 'or_usage_snapshot', 'subscription_usage', 'postpaid_repayment', 'postpaid_repayment_reversal'],
    '团队与团队知识库，属于团队': ['firm', 'team_project_alias', 'vault', 'vault_file', 'vault_content', 'vault_legacy_import', 'vault_legacy_path'],
    '按手机号、邮箱、外部编号清理': ['sms_code', 'mail_code', 'sms_send_log', 'mail_send_log', 'login_attempt', 'bqt_entitlement_snapshot'],
    '账户编号在 id 列，按类型清理（verify-admin-metrics 里测）': ['internal_mark'],
    '几分钟内过期': ['captcha_challenge', 'relay_signature'],
    '只有登录会话的哈希，30 天内过期': ['terms_card_hidden'],
    '只有后台登录会话的哈希，与用户账户无关，12 小时内过期': ['admin_session_ended'],
    '审计记录不改写': ['admin_audit'],
    '旧用户名的指纹，不连到账户': ['retired_username'],
    '注销后要人处理的事，只有占位编号与单号': ['closed_account_review'],
};
const registered = Object.values(NO_ACCOUNT).flat();
assert.deepEqual(tables.filter(t => !accountColumns(t).length && !registered.includes(t)), [], '新表没有登记注销时怎么处理');
assert.deepEqual(registered.filter(t => !tables.includes(t) || accountColumns(t).length), [], '登记表里有多余的名字');

let n = 0;
function seed(p: Person, skip: string[] = []) {
    const ledgerFirst = ['wallet_ledger', 'credit_lots', 'postpaid_case', 'openrouter_keys', ...tables].filter((t, i, a) => a.indexOf(t) === i);
    const ref: Record<string, unknown> = {};
    for (const t of ledgerFirst) {
        const acc = accountColumns(t);
        if (!acc.length || skip.includes(t) || t === 'sign_in_change' || t === 'team' || t === 'account_closing') continue;
        // circle_firms 是外键目标
        db.prepare("INSERT OR IGNORE INTO circle_firms(code,country,name,suffix,createdAt,updatedAt) VALUES('C1','CN','F','f',?,?)").run(now, now);
        const row: Record<string, unknown> = {};
        for (const c of columns(t)) {
            if (acc.includes(c.name)) row[c.name] = p.id;
            else if (c.pk && c.type === 'INTEGER' && c.name === 'id') continue;
            else if (FIXED[t] && c.name in FIXED[t]) row[c.name] = FIXED[t][c.name];
            else if (allowed(t, c.name) !== undefined) row[c.name] = allowed(t, c.name);
            else if (/ledgerid$/i.test(c.name)) row[c.name] = ref.wallet_ledger;
            else if (c.name === 'caseId') row[c.name] = ref.postpaid_case;
            else if (t === 'user_circle_binding' && c.name === 'code') row[c.name] = 'C1';
            else if (c.name === 'lawyerId' || c.name === 'bqtUserId') row[c.name] = p.lawyer;
            else if (t === 'team_member' && c.name === 'title') row[c.name] = `${p.tag}-jobtitle`;
            else if (c.name === 'mobile') row[c.name] = p.phone;
            else if (t === 'team_invite' && c.name === 'phone') row[c.name] = null;
            else if (t === 'team_invite' && c.name === 'email') row[c.name] = p.email;
            else if (c.name === 'userName') row[c.name] = `${p.tag}-realname`;
            else if (/INT|REAL/.test(c.type)) row[c.name] = c.pk ? ++n : 1;
            else if (/At$|^ts$/.test(c.name)) row[c.name] = now;
            else if (/json$/i.test(c.name)) row[c.name] = `{"content":"${p.tag}-content"}`;
            else row[c.name] = `${p.tag}-${c.name}-${++n}`;
        }
        const names = Object.keys(row);
        const r = db.prepare(`INSERT INTO ${t} (${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`).run(...names.map(k => row[k]));
        ref[t] = t === 'postpaid_case' ? row.id : r.lastInsertRowid;
    }
    if (!skip.length) {
        db.prepare('INSERT INTO bqt_entitlement_snapshot(lawyerId,json,fetchedAt) VALUES(?,?,?)').run(p.lawyer, '{}', now);
        db.prepare("INSERT INTO sms_code(scene,phone,codeHash,expiresAt) VALUES('login',?,'x',1)").run(p.phone);
        db.prepare("INSERT INTO mail_code(scene,email,codeHash,expiresAt) VALUES('login',?,'x',1)").run(p.email);
    }
}
const TRIAL_ONLY = tables.filter(t => !['trial_balance', 'ai_turn_ledger'].includes(t));
for (const p of [author, active, oldAuthor, owner]) seed(p);
for (const p of [plain, oldPlain]) seed(p, TRIAL_ONLY);
const createTeam = (p: Person) => {
    db.prepare('INSERT INTO team(id,name,ownerAccountId,createdAt) VALUES(?,?,?,?)').run(`team-${p.tag}`, 'T', p.id, now);
    db.prepare("UPDATE team_member SET role='OWNER' WHERE accountId=?").run(p.id);
};
createTeam(owner);
db.prepare("INSERT INTO team_invite(id,teamId,phone,role,createdBy,createdAt,expiresAt) VALUES('to-author','t',?,'MEMBER','someone',?,?)").run(author.phone, now, now);

// 别人买了这位作者的作品：订单上记着建单时的条款，里面有作者编号（lib/order-terms.ts）
for (const p of [author, oldAuthor, active]) db.prepare("INSERT INTO orders(id,outTradeNo,kind,userId,amountCents,currency,description,channel,status,createdAt,terms) VALUES(?,?,'purchase','some-buyer',100,?,'S','wechat','pending',?,?)")
    .run(`sold-${p.tag}`, `sold-${p.tag}`, SITE === 'intl' ? 'USD' : 'CNY', now, JSON.stringify({ brand: 'aiworkdeck', site: SITE, product: 'skill', authorId: p.id, authorPercent: 70 }));
const soldTerms = (p: Person) => JSON.parse((db.prepare('SELECT terms FROM orders WHERE id=?').get(`sold-${p.tag}`) as { terms: string }).terms);

const rows = (t: string, col: string, id: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE "${col}"=?`).get(id) as { n: number }).n;
/** 仍挂着原账户编号的 表.列。 */
const stillLinked = (id: string) => tables.flatMap(t => accountColumns(t).filter(c => rows(t, c, id) > 0).map(c => `${t}.${c}`)).sort();
/** 公开内容、团队知识库的作者、团队创建人：编号保留，姓名由 users.json 的占位行显示；登出通知按期自行删除；AI 出境同意留作证明，满 3 年删除；没办结的用户请求留到办结（scripts/verify-account-requests.mts）。 */
const KEPT = ['account_request.userId', 'chat_messages.userId', 'forum_comments.authorUserId', 'forum_posts.authorUserId', 'shared_memory_document.updatedBy',
    'sign_in_change.userId', 'vault_lock.lockedBy', 'vault_revision.authorId', 'web_ai_consent.userId',
    // Proof of the change of contract and of the consent to the transfer; removed by lib/terms-consent.ts years after closing
    'terms_agreement.userId', 'cross_border_consent.userId',
    // Requests not to add the visible AI label; removed by lib/label-request.ts 184 days after closing
    'visible_label_request.userId'].sort();
const dump = (t: string, where: string, id: string) => db.prepare(`SELECT * FROM ${t} WHERE ${where}=? ORDER BY rowid`).all(id) as Record<string, unknown>[];
const wholeState = (id: string) => JSON.stringify(tables.flatMap(t => accountColumns(t).map(c => [t, c, dump(t, `"${c}"`, id)])));
/** 库和 data/ 下全部文件里还有没有这些字（备份目录除外）。 */
function placesWith(text: string): string[] {
    const out: string[] = [];
    for (const t of tables) if (JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all()).includes(text)) out.push(t);
    for (const f of fs.readdirSync('data')) if (/\.jsonl?$/.test(f) && fs.readFileSync(`data/${f}`, 'utf8').includes(text)) out.push(f);
    return out;
}
const MONEY = ['orders', 'wallet_ledger', 'credit_lots', 'purchases', 'entitlements', 'creator_earnings', 'pro_payment', 'subscription_period',
    'plugin_subscription_payment', 'billing_event', 'bqt_monthly_grant', 'bqt_consume', 'gateway_hold', 'postpaid_debt', 'postpaid_usage'];
/** 保留的财务行：去掉账户编号、支付人标识后，应当一字不差。 */
const money = (ids: string[]) => JSON.stringify(MONEY.map(t => [t, db.prepare(`SELECT * FROM ${t} WHERE ${t === 'creator_earnings' ? 'creatorUserId' : 'userId'} IN (${ids.map(() => '?').join(',')}) ORDER BY rowid`).all(...ids)
    .map(r => ({ ...(r as object), userId: 0, creatorUserId: 0, payerOpenid: 0, providerRef: 0 }))]));

const activeBefore = wholeState(active.id);
/** 口令哈希由 readUsers 从库里并进用户行，写回时会落进 users.json，与注销无关，不比较。 */
const activeFiles = () => JSON.stringify(['profile-sections.json', 'quiz-results.json', 'skills.json', 'plugins.json', 'packs.json', 'pack-drafts.json', 'users.json']
    .map(f => { const v = readJson(f); return Array.isArray(v) ? v.filter((x: { id?: string; userId?: string; authorId?: string }) => [x.id, x.userId, x.authorId].includes(active.id)) : v[active.id]; }),
    (k, v) => (k === 'passwordHash' || k === 'passwordVersion' ? undefined : v));
const activeFilesBefore = activeFiles();

const issueRecords = () => db.prepare('SELECT id, at, userId, keyId, purpose FROM runtime_token_issue ORDER BY id').all() as { id: number; userId: string }[];
const issueRecordsBefore = issueRecords();
const aiCalls = () => db.prepare('SELECT * FROM platform_ai_request ORDER BY rowid').all() as { userId: string; keyId: number | null }[];
const aiCallsBefore = aiCalls();

// ---- 1. 没有订单、只有试用额度的账户 ----
assert.ok('deletedAt' in await deleteAccount(plain.id));
assert.deepEqual(stillLinked(plain.id).filter(c => c !== 'sign_in_change.userId'), [], '试用额度与计次不应留下');
assert.equal(rows('trial_balance', 'accountId', tombstoneUserId(plain.id)), 0, '试用额度是删除，不是换编号');
ok('无订单账户：试用额度与计次全部删除');

// ---- 2. 有订单、投过稿、每张表都有数据的账户 ----
const moneyBefore = money([author.id]);
const consentBefore = dump('web_ai_consent', 'userId', author.id);
assert.equal(consentBefore.length, 1);
assert.ok('deletedAt' in await deleteAccount(author.id));
const linked = stillLinked(author.id);
assert.deepEqual(linked, KEPT, `注销后只应剩公开内容与通知行，实际：${linked.join(', ')}`);
ok('有订单账户：每张带账户编号的表都已处理');
assert.deepEqual(placesWith(author.id).filter(t => !/\.json/.test(t) && !KEPT.some(k => k.startsWith(`${t}.`))), [], '编号也不能留在别的列的内容里');
assert.deepEqual(soldTerms(author), { brand: 'aiworkdeck', site: SITE, product: 'skill', authorId: tombstoneUserId(author.id), authorPercent: 70 });
assert.equal(soldTerms(active).authorId, active.id);
ok('别人订单的条款里，作者编号换成占位编号，其余不变');
assert.deepEqual(dump('web_ai_consent', 'userId', author.id), consentBefore);
assert.deepEqual(columns('web_ai_consent').map(c => c.name).sort(), ['answer', 'answeredAt', 'id', 'kind', 'noticeVersion', 'receivedAt', 'source', 'userId'], '只留编号、每次回答与时间、告知版本、来源');
assert.deepEqual(columns('visible_label_request').map(c => c.name).sort(), ['answer', 'answeredAt', 'id', 'receivedAt', 'termsVersion', 'userId'], '不加可见标识的申请只留这几项');
const keptRow = (readJson('users.json') as Record<string, unknown>[]).find(u => u.id === author.id)!;
assert.deepEqual(Object.entries(keptRow).filter(([, v]) => v !== '').map(([k]) => k).sort(), ['createdAt', 'deletedAt', 'displayName', 'id', 'username']);
assert.match(String(keptRow.username), /^deleted-/);
ok('AI 出境同意记录原样保留，账户行里没有能认出人的资料');
const tomb = tombstoneUserId(author.id);
// 签发记录：国际站整行删除；国内站只去掉账户编号，其余一字不差，也不换成能和别的记录连起来的占位值。别人的都不动
assert.equal(issueRecordsBefore.filter(r => r.userId === author.id).length, 1);
assert.deepEqual(issueRecords(), SITE === 'intl' ? issueRecordsBefore.filter(r => r.userId !== author.id)
    : issueRecordsBefore.map(r => (r.userId === author.id ? { ...r, userId: '' } : r)));
ok(SITE === 'intl' ? '签发记录：注销账户的整行删除' : '签发记录：只去掉账户编号，时间、Key 编号、用途不变');
// 平台 AI 用量：换掉账户编号，清空账户 Key 编号，次数、用量、费用一字不差。别人的都不动
assert.equal(aiCallsBefore.filter(r => r.userId === author.id && r.keyId !== null).length, 1);
assert.deepEqual(aiCalls(), aiCallsBefore.map(r => (r.userId === author.id ? { ...r, userId: tomb, keyId: null } : r)));
ok('平台 AI 用量：账户 Key 编号已清空，次数与费用不变');
assert.equal(money([tomb]), moneyBefore);
ok('财务行保留：行数、金额、日期、单号一字不差，只换掉账户编号');
const order = db.prepare('SELECT payerOpenid, providerRef FROM orders WHERE userId=?').get(tomb) as Record<string, unknown>;
assert.deepEqual(order, { payerOpenid: null, providerRef: null });
ok('订单里的支付人标识（两列）都已清空');
assert.equal(dump('gateway_request', 'userId', tomb)[0].responseJson, null, '网关返回内容应清空');
assert.equal(dump('skill_ai_request', 'userId', tomb)[0].resultJson, '{"content":"author-content"}', '写作帮助这一列存的是计费结果，应保留');
ok('服务调用记录保留计费信息，返回内容已清空');
for (const text of ['author-handle', 'author-realname', 'author-bio', 'author-jobtitle', 'author-org', author.phone, author.email]) assert.deepEqual(placesWith(text), [], text);
ok('姓名、简介、手机号、邮箱、职务在库和文件里都搜不到');
assert.equal(rows('bqt_entitlement_snapshot', 'lawyerId', author.lawyer), 0);
assert.ok(!fs.existsSync(`data/avatars/${author.id}.webp`) && !fs.existsSync(`data/profile-qr/${author.id}.webp`));
assert.ok(!fs.existsSync('data/pack-submissions/author-draft/1.0.0'));
assert.ok(!fs.readFileSync('data/wx-phone.jsonl', 'utf8').includes(author.id));
assert.equal(fs.readFileSync('data/wx-phone.jsonl', 'utf8').trim().split('\n').length, everyone.length + 1, '转化流水行数不变，看不懂的行原样保留');
const sandboxRows = (id: string) => { const s = new Database('data/appstore-sandbox.sqlite', { readonly: true }); try { return ['account', 'receipt'].reduce((a, t) => a + (s.prepare(`SELECT COUNT(*) n FROM ${t} WHERE userId=?`).get(id) as { n: number }).n, 0); } finally { s.close(); } };
assert.equal(sandboxRows(author.id), 0);
ok('头像、二维码、草稿、权益快照、测试购买记录都已删除');

// ---- 3. 投稿作者：作品留着，署名换成占位词 ----
const mine = (f: string) => (readJson(f) as { authorId: string; author?: string; priceCents?: number }[]).filter(x => x.authorId === author.id);
assert.equal(mine('skills.json').length, 1);
assert.equal(mine('skills.json')[0].priceCents, undefined);
assert.equal(mine('plugins.json')[0].author, deletedDisplayName());
assert.equal(mine('packs.json')[0].author, deletedDisplayName());
assert.equal(findUserById(author.id)?.displayName, deletedDisplayName());
assert.equal((readJson('badges.json') as { userId: string }[]).filter(b => b.userId === author.id).length, 1);
ok('投稿作者：作品与证书保留，署名显示占位词');

// ---- 用户名：换成匿名代号；旧名不能再注册，也查不出原来是谁 ----
const closedRow = findUserById(author.id)!;
assert.match(closedRow.username, /^deleted-[0-9a-f]{12}$/);
assert.deepEqual(Object.keys(closedRow).sort(), ['createdAt', 'deletedAt', 'displayName', 'email', 'id', 'passwordHash', 'username']);
assert.equal(findUserByUsername('author-handle'), undefined, '旧网址不再对应任何账户');
assert.equal(findUserByUsername(closedRow.username)?.id, author.id, '匿名主页仍能打开');
assert.equal(authorHandle(closedRow), deletedDisplayName());
const signUp = (username: string) => createUser({ username, email: `${crypto.randomUUID()}@leftovers.test.local`, password: 'test-password-only', displayName: 'N' });
assert.equal((await signUp('author-handle')).error, 'username_taken');
assert.equal((await signUp('Author-Handle')).error, 'username_taken');
assert.equal((await signUp('deleted-someone')).error, 'username_taken', '不能注册形似匿名代号的名字');
assert.ok((await signUp('author-handle-2')).user);
const prints = db.prepare('SELECT * FROM retired_username').all() as { fingerprint: string }[];
assert.deepEqual(Object.keys(prints[0]), ['fingerprint'], '指纹表不连到账户');
for (const p of prints) assert.ok(!everyone.some(e => [`${e.tag}-handle`, `u-${e.tag}-handle`].some(u => crypto.createHash('sha256').update(u).digest('hex') === p.fingerprint)), '不能是普通哈希');
ok('用户名换成匿名代号，旧名不能再注册，指纹带密钥且不连到账户');

// 对外的市场接口：以后下载的作者栏显示占位词
const { NextRequest } = await import('next/server');
const bundle = await (await import('@/app/api/registry/skills/[id]/bundle/route')).GET(new NextRequest('http://localhost/x'), { params: Promise.resolve({ id: 'author-skill' }) });
assert.match((await bundle.json()).files['skill.yml'], new RegExp(`author: "${deletedDisplayName()}"`));
const listed = async (kind: 'skills' | 'plugins', id: string) => {
    const route = kind === 'skills' ? await import('@/app/api/registry/skills/route') : await import('@/app/api/registry/plugins/route');
    return ((await (await route.GET(new NextRequest('http://localhost/x'))).json()) as { id: string; author: string; authorDisplayName: string }[]).find(e => e.id === id)!;
};
for (const e of [await listed('skills', 'author-skill'), await listed('plugins', 'author-plugin')]) assert.deepEqual([e.author, e.authorDisplayName], [deletedDisplayName(), deletedDisplayName()]);
assert.equal((await listed('skills', 'active-skill')).author, 'active-handle');
ok('市场清单与 Skill 下载包：注销作者显示占位词，正常作者不变');

// ---- 收益或余额未结清：注销规则不变，什么都不动 ----
const owed = person('owed', 7);
writeJson('users.json', [...readJson('users.json'), userRow(owed)]);
db.prepare("INSERT INTO creator_earnings(creatorUserId,purchaseId,amountCents) VALUES(?,'p-owed',100)").run(owed.id);
db.prepare("INSERT INTO trial_balance(accountId,status,daysQuota,callsQuota,callsUsed,updatedAt) VALUES(?,'active',14,80,0,?)").run(owed.id, now);
const owedResult = await deleteAccount(owed.id);
assert.ok('blocked' in owedResult && owedResult.blocked === 'has_unsettled_earnings');
assert.equal(findUserById(owed.id)?.username, 'owed-handle');
assert.equal(rows('trial_balance', 'accountId', owed.id), 1);
ok('收益未结清的账户不能注销，用户名与数据都不动');

// ---- 还没结算的预扣：先不能注销；过期的当场退回，不会一直挡着 ----
const busy = person('busy', 8), other = person('other', 0);
writeJson('users.json', [...readJson('users.json'), userRow(busy), userRow(other)]);
const { withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { openHold, findHold } = await import('@/lib/gateway/spend');
const { findPricing } = await import('@/lib/gateway/pricing');
const { setAsrUpstream } = await import('@/lib/gateway/asr');
for (const [k, v] of Object.entries({ GW_ALIYUN_AK_ID: 'x', GW_ALIYUN_AK_SECRET: 'x', GW_TINGWU_APP_KEY: 'x', GW_OSS_BUCKET: 'x', GW_OSS_ENDPOINT: 'x' })) process.env[k] = v;
const removed: string[] = [];
setAsrUpstream({ deleteObject: async (k: string) => { removed.push(k); } } as unknown as Parameters<typeof setAsrUpstream>[0]);
withTransaction(d => grantCredits(d, { userId: busy.id, pool: 'reward', amountCents: 100_000, ledgerKind: 'gift', sourceKind: 'test' }));
const pricing = { ...findPricing('asr', 'transcribe')!, creditsPerUnit: 10, exactPrice: false };
const hold = (taskId: string, userId: string) => openHold({ userId, taskId, pricing, estimatedUnits: 10, nowMs: Date.now(), meta: { objectKey: `asr/${taskId}` } });
hold('task-busy', busy.id);
withTransaction(d => grantCredits(d, { userId: other.id, pool: 'reward', amountCents: 100_000, ledgerKind: 'gift', sourceKind: 'test' }));
hold('task-other', other.id);
const setExpiry = (task: string, ms: number) => db.prepare('UPDATE gateway_hold SET holdExpiresAt=? WHERE taskId=?').run(new Date(Date.now() + ms).toISOString(), task);
setExpiry('task-other', -60_000);
const waiting = await deleteAccount(busy.id, 'zh');
assert.ok('blocked' in waiting && waiting.blocked === 'has_pending_allocation', JSON.stringify(waiting));
assert.match(waiting.message, /处理完.*再试/);
assert.match(waiting.message, /4 小时/);
for (const word of ['登录', '未授权', '请先']) assert.ok(!waiting.message.includes(word));
const waitingEn = await deleteAccount(busy.id, 'en');
assert.ok('blocked' in waitingEn && /try again/i.test(waitingEn.message) && !/[\u4e00-\u9fff]/.test(waitingEn.message));
assert.equal(findHold('task-busy')?.status, 'held');
assert.equal(findUserById(busy.id)?.username, 'busy-handle');
ok('预扣没结算：暂时不能注销，提示处理完再试和最长等待时间，数据不动');
setExpiry('task-busy', -60_000);
const balanceHeld = getBalance(busy.id);
assert.ok('deletedAt' in await deleteAccount(busy.id));
assert.equal(findHold('task-busy')?.status, 'released', '过期预扣不等定时任务，注销时当场退回');
assert.deepEqual(removed, ['asr/task-busy'], '先删中转音频，且不碰别人的');
assert.equal(findHold('task-other')?.status, 'held', '别人的过期预扣不归这次注销处理');
assert.ok(balanceHeld < 100_000);
const busyLedger = db.prepare("SELECT kind, amountCents FROM wallet_ledger WHERE userId=? ORDER BY id DESC LIMIT 2").all(tombstoneUserId(busy.id)) as { kind: string; amountCents: number }[];
assert.equal(busyLedger[0].kind, 'expire');
assert.equal(busyLedger[0].amountCents, -100_000, '退回后按原规则作废奖励余额');
ok('过期预扣在注销时退回，不会让人一直注销不了');
const paid = person('paid', 9);
writeJson('users.json', [...readJson('users.json'), userRow(paid)]);
withTransaction(d => grantCredits(d, { userId: paid.id, pool: 'topup', amountCents: 100, ledgerKind: 'recharge', sourceKind: 'test' }));
hold('task-paid', paid.id);
setExpiry('task-paid', -60_000);
const owedBack = await deleteAccount(paid.id);
assert.ok('blocked' in owedBack && owedBack.blocked === 'has_pending_balance', '退回的是充值款时，仍按可退余额的规则拦住');
ok('退回的充值款不会随注销消失');

// ---- 注销确认框：20 个语种都写明 ----
for (const f of fs.readdirSync(path.join(import.meta.dirname, '..', 'dictionaries'))) {
    const facts = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'dictionaries', f), 'utf8')).accountPage.dangerFacts as string[];
    assert.equal(facts.length, 8, `${f} 应有 8 条`);
    assert.equal(new Set(facts).size, 8, f);
    assert.equal(facts.filter(x => /(?:3|٣|三)/.test(x)).length, 1, `${f} 写明同意记录保留 3 年`);
}
ok('注销确认框：各语种都写明主页网址失效、用户名不能再用与同意记录保留 3 年');

// ---- 4. 团队：普通成员退出；创建人保留位置、去掉职务 ----
assert.ok('deletedAt' in await deleteAccount(owner.id));
const seat = dump('team_member', 'accountId', owner.id);
assert.equal(seat.length, 1);
assert.equal(seat[0].title, null);
assert.equal(rows('team', 'ownerAccountId', owner.id), 1);
assert.equal(rows('team_invite', 'id', 'to-author'), 0, '发给已注销账户手机号的邀请应删除');
ok('团队：普通成员退出，创建人位置保留且职务清空，发给本人的邀请删除');

// ---- 5. 重复执行 ----
const again = () => JSON.stringify([tables.filter(t => !['admin_audit', 'sign_in_change'].includes(t)).map(t => db.prepare(`SELECT * FROM ${t}`).all()),
    fs.readdirSync('data').filter(f => /\.jsonl?$/.test(f)).map(f => fs.readFileSync(`data/${f}`, 'utf8'))]);
const settled = again();
await deleteAccount(author.id);
assert.equal(again(), settled);
ok('重复注销不再改动任何数据');

assert.equal(wholeState(active.id), activeBefore);
assert.equal(activeFiles(), activeFilesBefore);
assert.equal(sandboxRows(active.id), 2);
ok('其他账户的数据一行未动');

// ---- 6. 以前注销的账户：补清脚本 ----
const repo = path.join(import.meta.dirname, '..');
const run = (...args: string[]) => runWith(process.env, ...args);
const runWith = (env: NodeJS.ProcessEnv, ...args: string[]) => {
    const r = spawnSync(path.join(repo, 'node_modules', '.bin', 'tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), path.join(repo, 'scripts', 'clean-closed-accounts.mts'), '--site', SITE, ...args], { encoding: 'utf8', env });
    return { code: r.status, out: r.stdout + r.stderr };
};
const closed = [oldAuthor, oldPlain];
writeJson('users.json', (readJson('users.json') as ReturnType<typeof userRow>[]).map(u => closed.some(p => p.id === u.id)
    ? { id: u.id, username: u.username, displayName: u.displayName, email: '', passwordHash: '', createdAt: u.createdAt, deletedAt: '2026-01-02T03:04:05.000Z' } : u));
// 以前注销时订单与账本已换过编号
for (const t of ['openrouter_keys', 'orders', 'wallet_ledger', 'credit_lots', 'purchases', 'entitlements', 'pro_payment']) db.prepare(`UPDATE ${t} SET userId=? WHERE userId=?`).run(tombstoneUserId(oldAuthor.id), oldAuthor.id);
const oldMoney = money([oldAuthor.id, tombstoneUserId(oldAuthor.id)]);

const before = again();
let r = run();
assert.equal(r.code, 0, r.out);
assert.equal(again(), before, '默认只列出，不改动');
assert.match(r.out, /2026-01-02\s+trial_balance\s+\S+\s+2\b/, r.out);
for (const p of everyone) for (const secret of [p.id, p.phone, p.email, `${p.tag}-`, p.lawyer]) assert.ok(!r.out.includes(secret), `输出里出现了 ${secret}`);
assert.ok(!fs.existsSync('data/backups'), '只列出时不写备份');
assert.doesNotMatch(r.out, /web_ai_consent\s+(删除|去标识|清空)/);
const keptConsents = (readJson('users.json') as { id: string; deletedAt?: string }[]).filter(u => u.deletedAt && rows('web_ai_consent', 'userId', u.id)).length;
assert.ok(keptConsents >= 2);
assert.doesNotMatch(r.out, /请人工核对/);
assert.match(r.out, new RegExp(`按规则保留[^\\n]*web_ai_consent[^\\n]*\\b${keptConsents} 行`), r.out);
ok('补清脚本默认只列出表名、行数、注销日期，不改动、不打印个人信息；同意记录列为按规则保留');

assert.equal(run('--aply').code, 2);
assert.equal(again(), before);
assert.equal(runWith({ ...process.env, AWD_KEY_ENCRYPTION_SECRET: '' }, '--apply').code, 1);
assert.equal(again(), before);
ok('参数写错或缺少密钥时拒绝执行');

r = run('--apply');
assert.equal(r.code, 0, r.out);
const snapshot = fs.readdirSync('data/backups').find(f => /^awd-.*\.db$/.test(f));
const archive = fs.readdirSync('data/backups').find(f => /^data-.*\.tar\.gz$/.test(f));
assert.ok(snapshot && archive, '应先写库快照与文件包');
for (const f of [snapshot, archive]) assert.equal(fs.statSync(`data/backups/${f}`).mode & 0o777, 0o600);
const copy = new Database(`data/backups/${snapshot}`, { readonly: true });
assert.equal((copy.prepare('SELECT COUNT(*) n FROM trial_balance WHERE accountId=?').get(oldPlain.id) as { n: number }).n, 1, '快照是清理前的数据');
copy.close();
ok('执行前先备份，备份是清理前的数据，仅本用户可读');

assert.deepEqual(stillLinked(oldPlain.id), []);
assert.deepEqual(stillLinked(oldAuthor.id), KEPT.filter(c => c !== 'sign_in_change.userId'));
assert.equal(money([oldAuthor.id, tombstoneUserId(oldAuthor.id)]), oldMoney);
assert.equal((await signUp('pastwriter-handle')).error, 'username_taken');
assert.equal(soldTerms(oldAuthor).authorId, tombstoneUserId(oldAuthor.id));
for (const text of ['pastwriter-handle', 'pastquiet-handle', 'pastwriter-realname', 'pastwriter-jobtitle', 'pastwriter-org', 'pastquiet-realname']) assert.deepEqual(placesWith(text), [], text);
assert.equal(sandboxRows(oldAuthor.id), 0);
assert.equal(wholeState(active.id), activeBefore);
assert.equal(activeFiles(), activeFilesBefore);
assert.equal(dump('web_ai_consent', 'userId', oldAuthor.id).length, 1);
ok('补清结果与注销当时处理一致；财务行与其他账户不变；同意记录仍在');

const done = again();
r = run();
assert.match(r.out, /没有需要处理的行/);
r = run('--apply');
assert.equal(r.code, 0, r.out);
assert.equal(again(), done);
assert.equal(fs.readdirSync('data/backups').length, 2, '没有要处理的行就不再写备份');
ok('重复执行不再改动任何数据');

console.log(`全部通过：${passed} 项`);
