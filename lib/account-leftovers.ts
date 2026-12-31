// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { CLEARED_REQUEST, CLOSED_SENDER, THROTTLE_PREFIX } from './account-request-policy';
import { withTransaction } from './db';
import { SITE_ID } from './site-config';

/**
 * 注销时要处理的行和文件。注销（lib/account-deletion.ts）与补清脚本
 * （scripts/clean-closed-accounts.mts）用同一份清单，两处不会各写一遍。
 *
 * - delete：账户信息，删除
 * - unlink：业务或财务记录，保留，只把账户编号换成注销占位值；金额、日期、单号不动
 * - clear：保留的行里不需要留的内容或支付人标识，置空
 *
 * 不在清单里、按规则保留的：web_ai_consent（AI 出境同意的证明，注销满 3 年由 lib/web-ai/consent.ts 删除）；
 * visible_label_request（不加 AI 可见标识的申请，注销满 184 天由 lib/label-request.ts 删除）；
 * 没办结的 account_request（办结时清）；
 * terms_agreement、cross_border_consent（国际站换约和出境同意的证明，注销满保留期由 lib/terms-consent.ts 删除）。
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
  /** 账户上的邮箱，不管验证过没有。只用来清用户请求（lib/account-requests.ts）；不传就用 email。 */
  address?: string;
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
  // 签发记录：国际站删除；国内站只去掉账户编号，其余留满 12 个月（lib/platform-ai/auth.ts）。置空而不用占位值，免得和别的记录连起来
  SITE_ID === 'intl' ? remove('runtime_token_issue') : { table: 'runtime_token_issue', action: 'unlink', where: 'userId = @id', set: "userId = ''" },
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
  remove('login_attempt', `scope = 'account' AND key IN (@phone, @email, @username, '${THROTTLE_PREFIX}' || @address)`),
  // 写作帮助的对话
  remove('skill_chat_sessions'),
  // 团队：普通成员退出；创建人的位置保留（团队没有转让），只去掉职务
  remove('team_member', "accountId = @id AND role <> 'OWNER'"),
  { table: 'team_member', action: 'clear', set: 'title = NULL', where: 'accountId = @id AND title IS NOT NULL' },
  unlink('team_member', 'invitedBy'),
  remove('team_removal', 'accountId = @id'),
  remove('team_invite', 'acceptedAccountId = @id OR (acceptedAt IS NULL AND (phone = @phone OR email = @email))'),
  unlink('team_invite', 'createdBy'),
  unlink('team_usage_daily', 'accountId'),
  unlink('team_project_daily', 'accountId'),
  unlink('team_usage_daily_device', 'accountId'),
  unlink('team_project_daily_device', 'accountId'),
  remove('vault_idempotency', 'accountId = @id'),
  unlink('forum_reports', 'reporterUserId'),
  // 付费与计量记录：保留，不再指向本人
  ...['orders', 'wallet_ledger', 'credit_lots', 'purchases', 'entitlements', 'appstore_subscription_account', 'appstore_subscription',
    'appstore_subscription_transaction', 'pro_payment', 'subscription_period', 'subscription_preferences', 'postpaid_policy',
    'postpaid_grant', 'postpaid_debt', 'postpaid_case', 'postpaid_cleanup_claim', 'postpaid_meter', 'postpaid_usage', 'postpaid_egress',
    'postpaid_export', 'postpaid_external_budget', 'postpaid_payment_review', 'ai_allocations', 'web_ai_request', 'skill_ai_request',
    'platform_ai_request', 'web_ai_agent_run'].map(table => unlink(table)),
  unlink('purchases', 'creatorUserId'),
  // 买家订单里记的成交条款带着作者编号（lib/order-terms.ts）。按文字替换：一行坏数据不能拦住所有人注销
  { table: 'orders', action: 'unlink', where: 'instr(terms, @id) > 0', set: 'terms = replace(terms, @id, @tombstone)' },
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
  // 平台 AI 用量是从哪把账户 Key 来的（迁移 87）：留着会把同一个人的调用、和签发记录连起来
  clear('platform_ai_request', 'keyId = NULL', 'keyId IS NOT NULL'),
  // 留存行里的返回内容，以及订单上的付款人 openid（虚拟支付单另存在 providerRef，未付的单还要凭它查单，不动）
  clear('gateway_request', 'responseJson = NULL', 'responseJson IS NOT NULL'),
  clear('orders', 'payerOpenid = NULL', 'payerOpenid IS NOT NULL'),
  clear('orders', 'providerRef = NULL', "channel = 'wxvp' AND status <> 'pending' AND providerRef IS NOT NULL"),
  // 「内部 / 测试」标记：只有我们自己的账号留着，跟着换成占位编号，这样它以前的钱不会回到统计里
  remove('internal_mark', "kind = 'account' AND id = @id AND internal = 0"),
  { table: 'internal_mark', action: 'unlink', where: "kind = 'account' AND id = @id", set: 'id = @tombstone' },
  // 后台给账号分的组（迁移 78）
  remove('account_group'),
  // 用户请求：已办结的只留编号、类型、日期和状态。没办结的留到办结，那时由 lib/account-requests.ts 同样清掉（联系邮箱在注销时由它的 keepReplyAddress 抄进去）；
  // 其中按邮箱提交的先记下账户已注销，因为邮箱以后对不上账户了
  { table: 'account_request', action: 'unlink', where: "status = 'done' AND (userId = @id OR email = @address)", set: CLEARED_REQUEST },
  { table: 'account_request', action: 'unlink', where: "status <> 'done' AND userId IS NULL AND email = @address", set: `userId = '${CLOSED_SENDER}'` },
];

function runRules(db: Database.Database, account: ClosedAccount, apply: boolean): LeftoverCount[] {
  const params = { id: account.id, tombstone: account.tombstone, phone: account.phone || null, email: account.email || null, address: account.address || account.email || null, username: account.username || null };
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

const isMissing = (e: unknown) => (e as { code?: string })?.code === 'ENOENT';
/** 错误里只写文件名与错误类别：底层的解析错误会带文件内容。 */
const unreadable = (name: string, code: string) => Object.assign(new Error(`data/${name} could not be read (${code})`), { code: `${name}:${code}` });

/** 没有这个文件返回 null。其余读不到的情况都抛错：读不到不等于没有，不能当成已经清完。 */
function readText(name: string): string | null {
  try {
    return fs.readFileSync(dataFile(name), 'utf-8');
  } catch (e) {
    if (isMissing(e)) return null;
    throw unreadable(name, (e as { code?: string })?.code ?? 'READ_FAILED');
  }
}

/** 内容看不懂、或不是预期的形状，同样抛错，文件原样留给人看。 */
function readJson(name: string, shape: 'list' | 'map'): unknown {
  const text = readText(name);
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw unreadable(name, 'BAD_CONTENT');
  }
  if (shape === 'list' ? !Array.isArray(value) : !value || typeof value !== 'object' || Array.isArray(value)) throw unreadable(name, 'BAD_CONTENT');
  return value;
}
export const readDataList = <T>(name: string) => readJson(name, 'list') as T[] | null;

function exists(file: string): boolean {
  try {
    fs.lstatSync(file);
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}

function writeFile(name: string, content: string) {
  const file = dataFile(name);
  fs.writeFileSync(`${file}.tmp`, content);
  fs.renameSync(`${file}.tmp`, file);
}

/**
 * 按行处理 jsonl：返回 null 表示这一行不动，'drop' 表示删掉。看不懂的行原样保留；
 * 里面写着这个账户的（mine 里任一个词），做完其余的行再抛错，留给人看。
 */
function editLines(name: string, apply: boolean, mine: string[], edit: (record: Record<string, unknown>) => Record<string, unknown> | 'drop' | null): number {
  const text = readText(name);
  if (text === null) return 0;
  let changed = 0, stuck = false;
  const lines = text.split('\n').flatMap(line => {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line);
    } catch {
      stuck ||= mine.some(m => line.includes(m));
      return line;
    }
    const next = record && typeof record === 'object' ? edit(record) : null;
    if (!next) return line;
    changed += 1;
    return next === 'drop' ? [] : JSON.stringify(next);
  });
  if (changed && apply) writeFile(name, lines.join('\n'));
  if (stuck) throw unreadable(name, 'BAD_CONTENT');
  return changed;
}

function removeFile(file: string, apply: boolean): number {
  if (!exists(file)) return 0;
  if (apply) fs.rmSync(file, { recursive: true, force: true });
  return 1;
}

/** 测试购买的独立账本（lib/appstore-sandbox-subscription.ts），多数服务器上没有这个文件。 */
function sandboxPurchases(id: string, apply: boolean): number {
  if (!exists(dataFile('appstore-sandbox.sqlite'))) return 0;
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

/** 这个账户待删的草稿目录都先挪到这里。别的账户的文件不会进来，所以不占数据库锁也能整个删掉；没删完，下一轮照样找得到。 */
const removedDraftsDir = (account: ClosedAccount) => dataFile('pack-submissions', '.closed', account.tombstone.replace(/[^a-z0-9]/g, '-'));

/** 逐个文件做，一个出错不耽误别的，最后把第一个错误抛出去。 */
function collecting() {
  const errors: unknown[] = [];
  return {
    attempt: (run: () => void) => { try { run(); } catch (e) { errors.push(e); } },
    finish: () => { if (errors.length) throw errors[0]; },
  };
}

/**
 * 数出或清掉 data/ 下的文件残留。作品与证书保留，只换署名。清理时持数据库锁，与各处正常写入互斥。
 * 有文件读不到或看不懂时，处理完其余的再抛错。
 */
export function leftoverFiles(account: ClosedAccount, apply: boolean): LeftoverCount[] {
  // 编号要拼进文件路径
  if (!/^[A-Za-z0-9-]{1,64}$/.test(account.id)) throw new Error('invalid account id');
  const out: LeftoverCount[] = [];
  const { attempt, finish } = collecting();
  attempt(() => { if (apply) withTransaction(() => runFiles(account, true, out)); else runFiles(account, false, out); });
  // 大目录与独立账本不占数据库锁
  // 挪过来还没删掉的也要数：只剩它时，补清脚本才不会以为没事可做
  attempt(() => {
    const waiting = removeFile(removedDraftsDir(account), apply);
    if (waiting) out.push({ place: 'pack-submissions/.closed/', action: 'delete', rows: waiting });
  });
  attempt(() => {
    const purchases = sandboxPurchases(account.id, apply);
    if (purchases) out.push({ place: 'appstore-sandbox.sqlite', action: 'delete', rows: purchases });
  });
  finish();
  return out;
}

function runFiles(account: ClosedAccount, apply: boolean, out: LeftoverCount[]): void {
  const { id, username, authorLabel } = account;
  const add = (place: string, action: LeftoverAction, rows: number) => { if (rows > 0) out.push({ place, action, rows }); };
  const { attempt, finish } = collecting();

  attempt(() => {
    const sections = readJson('profile-sections.json', 'map') as Record<string, unknown> | null;
    if (!sections || !Object.hasOwn(sections, id)) return;
    delete sections[id];
    if (apply) writeFile('profile-sections.json', JSON.stringify(sections, null, 1));
    add('profile-sections.json', 'delete', 1);
  });
  for (const dir of ['profile-qr', 'avatars']) attempt(() => add(`${dir}/`, 'delete', removeFile(dataFile(dir, `${id}.webp`), apply)));

  attempt(() => {
    const quiz = readDataList<{ userId?: string }>('quiz-results.json') ?? [];
    const kept = quiz.filter(r => r?.userId !== id);
    if (kept.length < quiz.length && apply) writeFile('quiz-results.json', JSON.stringify(kept, null, 1));
    add('quiz-results.json', 'delete', quiz.length - kept.length);
  });

  attempt(() => {
    const drafts = readDataList<Authored>('pack-drafts.json') ?? [];
    const mine = drafts.filter(d => d?.authorId === id);
    if (mine.length && apply) {
      // 归属以锁里刚读到的清单为准，目录当场改名挪走：编号让出去以后，同一路径下的就是别人的文件了
      for (const d of mine) {
        if (!/^[a-z0-9-]+$/.test(d.id ?? '') || !/^[\d.]+$/.test(d.version ?? '')) continue;
        const dir = dataFile('pack-submissions', d.id!, d.version!);
        if (!exists(dir)) continue;
        fs.mkdirSync(removedDraftsDir(account), { recursive: true });
        fs.renameSync(dir, path.join(removedDraftsDir(account), crypto.randomBytes(6).toString('hex')));
      }
      writeFile('pack-drafts.json', JSON.stringify(drafts.filter(d => d?.authorId !== id), null, 2));
    }
    add('pack-drafts.json', 'delete', mine.length);
  });

  for (const name of ['plugins.json', 'packs.json']) attempt(() => {
    const list = readDataList<Authored>(name) ?? [];
    const mine = list.filter(p => p?.authorId === id && p.author !== authorLabel);
    for (const p of mine) p.author = authorLabel;
    if (mine.length && apply) writeFile(name, JSON.stringify(list, null, 2));
    add(name, 'unlink', mine.length);
  });

  // 未通过校验的投稿留底，含投稿正文
  attempt(() => add('failed-submissions.jsonl', 'delete', editLines('failed-submissions.jsonl', apply, [id], r => r.userId === id ? 'drop' : null)));

  // 统计流水：保留次数，去掉账户编号与主页来源里的旧用户名
  const named = username ? `u-${username}` : null;
  for (const name of ['wx-phone.jsonl', 'start-refs.jsonl']) {
    attempt(() => add(name, 'unlink', editLines(name, apply, [id, ...(named ? [`"${named}"`] : [])], r => {
      const byId = r.userId === id, byRef = named !== null && r.ref === named;
      if (!byId && !byRef) return null;
      const next = { ...r };
      if (byId) delete next.userId;
      if (byRef) next.ref = 'u-deleted';
      return next;
    })));
  }
  if (username) attempt(() => add('cert-scans.jsonl', 'unlink', editLines('cert-scans.jsonl', apply, [`"${username}"`], r => r.username === username ? { ...r, username: 'deleted' } : null)));

  finish();
}
