// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { withTransaction } from './db';

/**
 * 注销时要处理的行和文件。注销（lib/account-deletion.ts）与补清脚本
 * （scripts/clean-closed-accounts.mts）用同一份清单，两处不会各写一遍。
 *
 * - delete：账户信息，删除
 * - unlink：业务或财务记录，保留，只把账户编号换成注销占位值；金额、日期、单号不动
 * - clear：保留的行里不需要留的内容或支付人标识，置空
 *
 * 新增带账户编号的表时在这里加一行；漏了，scripts/verify-account-leftovers.mts 会报出表名。
 */
export type LeftoverAction = 'delete' | 'unlink' | 'clear';
export interface LeftoverCount { place: string; action: LeftoverAction; rows: number }
export interface ClosedAccount {
  id: string;
  /** 注销占位值（tombstoneUserId）。 */
  tombstone: string;
  /** 作品署名用的占位词（deletedDisplayName）。 */
  authorLabel: string;
  /** 只有注销当时还知道；以前注销的账户没有。 */
  phone?: string;
  /** 只传验证过的邮箱：没验证过的可能是别人的地址。 */
  email?: string;
  /** 还没换成匿名代号的旧用户名。 */
  username?: string;
}

interface Rule { table: string; action: LeftoverAction; where: string; set?: string }
const remove = (table: string, where = 'userId = @id'): Rule => ({ table, action: 'delete', where });
const unlink = (table: string, column = 'userId'): Rule => ({ table, action: 'unlink', where: `${column} = @id`, set: `${column} = @tombstone` });
const clear = (table: string, set: string, where: string): Rule => ({ table, action: 'clear', set, where: `userId IN (@id, @tombstone) AND ${where}` });

const RULES: Rule[] = [
  // 试用
  remove('trial_balance', 'accountId = @id'),
  remove('ai_turn_ledger', 'accountId = @id'),
  // 登录凭据、开发者资料与外部绑定。快照按绑定的外部编号存，要排在绑定行之前；仍被别的账户绑定的不删
  remove('api_keys'),
  remove('password_credential'),
  remove('password_setup_ticket'),
  remove('developer_profile'),
  remove('developer_review'),
  remove('plugin_submission_token'),
  remove('bqt_entitlement_snapshot', `lawyerId IN (SELECT bqtUserId FROM bqt_user_binding WHERE userId = @id
    UNION SELECT lawyerId FROM bqt_consume WHERE userId IN (@id, @tombstone))
    AND lawyerId NOT IN (SELECT bqtUserId FROM bqt_user_binding WHERE userId <> @id)`),
  remove('bqt_user_binding'),
  remove('bqt_scan_session'),
  remove('user_circle_binding'),
  remove('sms_code', 'phone = @phone'),
  remove('mail_code', 'email = @email'),
  remove('sms_send_log', 'phone = @phone'),
  remove('mail_send_log', 'email = @email'),
  remove('login_attempt', "scope = 'account' AND key IN (@phone, @email, @username)"),
  // 写作帮助的对话
  remove('skill_chat_sessions'),
  // 团队：普通成员退出；创建人的位置保留（团队没有转让），只去掉职务
  remove('team_member', "accountId = @id AND role <> 'OWNER'"),
  { table: 'team_member', action: 'clear', set: 'title = NULL', where: 'accountId = @id AND title IS NOT NULL' },
  unlink('team_member', 'invitedBy'),
  remove('team_invite', 'acceptedAccountId = @id OR (acceptedAt IS NULL AND (phone = @phone OR email = @email))'),
  unlink('team_invite', 'createdBy'),
  unlink('team_usage_daily', 'accountId'),
  unlink('team_project_daily', 'accountId'),
  remove('vault_idempotency', 'accountId = @id'),
  unlink('forum_reports', 'reporterUserId'),
  // 付费与计量记录：保留，不再指向本人
  ...['orders', 'wallet_ledger', 'credit_lots', 'purchases', 'entitlements', 'appstore_subscription_account', 'appstore_subscription',
    'appstore_subscription_transaction', 'pro_payment', 'subscription_period', 'subscription_preferences', 'postpaid_policy',
    'postpaid_grant', 'postpaid_debt', 'postpaid_case', 'postpaid_cleanup_claim', 'postpaid_meter', 'postpaid_usage', 'postpaid_egress',
    'postpaid_export', 'postpaid_external_budget', 'postpaid_payment_review', 'ai_allocations', 'web_ai_request', 'skill_ai_request',
    'platform_ai_request', 'web_ai_agent_run'].map(table => unlink(table)),
  unlink('purchases', 'creatorUserId'),
  unlink('creator_earnings', 'creatorUserId'),
  unlink('gift_codes', 'redeemedByUserId'),
  remove('ai_charge_carry'),
  unlink('plugin_subscription_payment'),
  unlink('billing_event'),
  unlink('bqt_monthly_grant'),
  unlink('bqt_consume'),
  unlink('gateway_hold'),
  unlink('gateway_request'),
  unlink('or_generation'),
  unlink('postpaid_shadow_event'),
  unlink('postpaid_shadow_meter'),
  // 留存行里的返回内容，以及订单上的付款人 openid（虚拟支付单另存在 providerRef，未付的单还要凭它查单，不动）
  clear('gateway_request', 'responseJson = NULL', 'responseJson IS NOT NULL'),
  clear('orders', 'payerOpenid = NULL', 'payerOpenid IS NOT NULL'),
  clear('orders', 'providerRef = NULL', "channel = 'wxvp' AND status <> 'pending' AND providerRef IS NOT NULL"),
];

function runRules(db: Database.Database, account: ClosedAccount, apply: boolean): LeftoverCount[] {
  const params = { id: account.id, tombstone: account.tombstone, phone: account.phone || null, email: account.email || null, username: account.username || null };
  const present = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(t => t.name));
  const out: LeftoverCount[] = [];
  for (const r of RULES) {
    if (!present.has(r.table)) continue;
    const rows = !apply ? (db.prepare(`SELECT COUNT(*) AS n FROM ${r.table} WHERE ${r.where}`).get(params) as { n: number }).n
      : db.prepare(r.action === 'delete' ? `DELETE FROM ${r.table} WHERE ${r.where}` : `UPDATE ${r.table} SET ${r.set} WHERE ${r.where}`).run(params).changes;
    if (rows > 0) out.push({ place: r.table, action: r.action, rows });
  }
  return out;
}

export const countLeftoverRows = (db: Database.Database, account: ClosedAccount) => runRules(db, account, false);

/** 必须在事务内调用。 */
export function clearLeftoverRows(db: Database.Database, account: ClosedAccount): LeftoverCount[] {
  if (!db.inTransaction) throw new Error('clearLeftoverRows 必须在事务内调用（withTransaction 包裹）');
  return runRules(db, account, true);
}

// ---------------------------------------------------------------------------
// 文件侧
// ---------------------------------------------------------------------------

const dataFile = (...parts: string[]) => path.join(process.cwd(), 'data', ...parts);

function readJson(name: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(dataFile(name), 'utf-8'));
  } catch {
    return null; // 没有这个文件，或内容看不懂：不由注销流程替它做判断
  }
}

function writeFile(name: string, content: string) {
  const file = dataFile(name);
  fs.writeFileSync(`${file}.tmp`, content);
  fs.renameSync(`${file}.tmp`, file);
}

/** 按行处理 jsonl：返回 null 表示这一行不动，'drop' 表示删掉。看不懂的行原样保留。 */
function editLines(name: string, apply: boolean, edit: (record: Record<string, unknown>) => Record<string, unknown> | 'drop' | null): number {
  if (!fs.existsSync(dataFile(name))) return 0;
  let changed = 0;
  const lines = fs.readFileSync(dataFile(name), 'utf-8').split('\n').flatMap(line => {
    try {
      const next = edit(JSON.parse(line));
      if (!next) return line;
      changed += 1;
      return next === 'drop' ? [] : JSON.stringify(next);
    } catch {
      return line;
    }
  });
  if (changed && apply) writeFile(name, lines.join('\n'));
  return changed;
}

function removeFile(file: string, apply: boolean): number {
  if (!fs.existsSync(file)) return 0;
  if (apply) fs.rmSync(file, { recursive: true, force: true });
  return 1;
}

/** 测试购买的独立账本（lib/appstore-sandbox-subscription.ts），多数服务器上没有这个文件。 */
function sandboxPurchases(id: string, apply: boolean): number {
  if (!fs.existsSync(dataFile('appstore-sandbox.sqlite'))) return 0;
  const db = new Database(dataFile('appstore-sandbox.sqlite'), { readonly: !apply, timeout: 5000 });
  try {
    return db.transaction(() => ['receipt', 'subscription', 'retired_token', 'account'].reduce((n, t) => n + (apply
      ? db.prepare(`DELETE FROM ${t} WHERE userId = ?`).run(id).changes
      : (db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE userId = ?`).get(id) as { n: number }).n), 0))();
  } finally {
    db.close();
  }
}

type Authored = { authorId?: string; author?: string; id?: string; version?: string };

function removeDraftFiles(id: string) {
  const drafts = readJson('pack-drafts.json');
  if (!Array.isArray(drafts)) return;
  for (const d of drafts as Authored[]) {
    if (d?.authorId === id && /^[a-z0-9-]+$/.test(d.id ?? '') && /^[\d.]+$/.test(d.version ?? '')) removeFile(dataFile('pack-submissions', d.id!, d.version!), true);
  }
}

/** 数出或清掉 data/ 下的文件残留。作品与证书保留，只换署名。清理时持数据库锁，与各处正常写入互斥。 */
export function leftoverFiles(account: ClosedAccount, apply: boolean): LeftoverCount[] {
  // 大目录与独立账本不占数据库锁：先删草稿的文件，再在锁里改清单，中途断了重做一遍即可
  if (apply) removeDraftFiles(account.id);
  const out = apply ? withTransaction(() => runFiles(account, true)) : runFiles(account, false);
  const purchases = sandboxPurchases(account.id, apply);
  return purchases ? [...out, { place: 'appstore-sandbox.sqlite', action: 'delete', rows: purchases }] : out;
}

function runFiles(account: ClosedAccount, apply: boolean): LeftoverCount[] {
  const { id, username, authorLabel } = account;
  // 编号要拼进文件路径
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new Error('invalid account id');
  const out: LeftoverCount[] = [];
  const add = (place: string, action: LeftoverAction, rows: number) => { if (rows > 0) out.push({ place, action, rows }); };

  const sections = readJson('profile-sections.json') as Record<string, unknown> | null;
  if (sections && Object.hasOwn(sections, id)) {
    delete sections[id];
    if (apply) writeFile('profile-sections.json', JSON.stringify(sections, null, 1));
    add('profile-sections.json', 'delete', 1);
  }
  add('profile-qr/', 'delete', removeFile(dataFile('profile-qr', `${id}.webp`), apply));
  add('avatars/', 'delete', removeFile(dataFile('avatars', `${id}.webp`), apply));

  const quiz = readJson('quiz-results.json');
  if (Array.isArray(quiz)) {
    const kept = quiz.filter(r => r?.userId !== id);
    if (kept.length < quiz.length && apply) writeFile('quiz-results.json', JSON.stringify(kept, null, 1));
    add('quiz-results.json', 'delete', quiz.length - kept.length);
  }

  const drafts = readJson('pack-drafts.json');
  if (Array.isArray(drafts)) {
    const mine = (drafts as Authored[]).filter(d => d?.authorId === id);
    if (mine.length && apply) writeFile('pack-drafts.json', JSON.stringify(drafts.filter(d => d?.authorId !== id), null, 2));
    add('pack-drafts.json', 'delete', mine.length);
  }

  for (const name of ['plugins.json', 'packs.json']) {
    const list = readJson(name);
    if (!Array.isArray(list)) continue;
    const mine = (list as Authored[]).filter(p => p?.authorId === id && p.author !== authorLabel);
    for (const p of mine) p.author = authorLabel;
    if (mine.length && apply) writeFile(name, JSON.stringify(list, null, 2));
    add(name, 'unlink', mine.length);
  }

  // 未通过校验的投稿留底，含投稿正文
  add('failed-submissions.jsonl', 'delete', editLines('failed-submissions.jsonl', apply, r => r.userId === id ? 'drop' : null));

  // 统计流水：保留次数，去掉账户编号与主页来源里的旧用户名
  const named = username ? `u-${username}` : null;
  for (const name of ['wx-phone.jsonl', 'start-refs.jsonl']) {
    add(name, 'unlink', editLines(name, apply, r => {
      const byId = r.userId === id, byRef = named !== null && r.ref === named;
      if (!byId && !byRef) return null;
      const next = { ...r };
      if (byId) delete next.userId;
      if (byRef) next.ref = 'u-deleted';
      return next;
    }));
  }
  if (username) add('cert-scans.jsonl', 'unlink', editLines('cert-scans.jsonl', apply, r => r.username === username ? { ...r, username: 'deleted' } : null));

  return out;
}
