import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getDb, withTransaction } from './db';
import { canRetireUsernames } from './retired-usernames';
import { cancelPendingCharges } from './payments/cancel-pending';
import { appstoreRenewalSnapshot } from './appstore-subscription';
import { reclaimStaleInFlight } from './gateway/idempotency';
import { getBalanceBreakdown, getRefundableCents, spendCredits } from './credits';
import { deleteApiKeysByUser } from './api-keys';
import { recordAccountDeleted } from './sign-in-changes';
import { deleteSessionsByUser } from './sessions';
import { findUserById, isDeletedUser, markUserDeleted } from './users';
import { clearLeftoverRows, leftoverFiles, type ClosedAccount } from './account-leftovers';
import { reclaimExpiredHolds } from './gateway/spend';
import { sweepExpiredAsrObjects } from './gateway/asr';
import * as mgmt from './openrouter-mgmt';
import { siteConfig, formatSiteAmount } from './site-config';
import { toBaseLocale, type Locale } from '@/i18n-config';

/**
 * 自助注销账户。
 *
 * 隐私政策第九条对外承诺「随时注销」，第八条承诺「账户信息：注销后 30 日内删除或
 * 匿名化」。国际站上线后这同时是 GDPR 第 17 条的硬要求。此前只有邮件人工一条路。
 *
 * ## 数据面的两个事实决定了整套做法
 *
 * 1. **没有任何外键。** `getDb()` 里的 `pragma foreign_keys = ON` 是空转——建表时
 *    一个 REFERENCES 都没写。userId 全是裸 TEXT，删账户不会级联到任何地方，
 *    每张表都得手点名。
 * 2. **跨两种存储。** 用户与会话在 JSON 文件（同步 fs 全量覆盖写、无锁），
 *    钱与权益在 SQLite。**一个事务盖不住全部**，见下面的执行顺序。
 *
 * ## 删 / 留 / 墓碑
 *
 * | 数据 | 处置 | 依据 |
 * |---|---|---|
 * | sessions.json、api_keys | 真删 | 凭据，无留存价值 |
 * | data/avatars/{id}.webp | 真删 | 用户上传的人像，属账户信息 |
 * | openrouter_keys.encKey | 远端作废后置 NULL | 密文是活的付费 key |
 * | credit_lots (reward) 剩余 | 清零 + expire 流水 | 条款明写奖励 Credits 不退还 |
 * | orders / wallet_ledger / credit_lots / purchases / entitlements / creator_earnings / gift_codes / web_ai_request / web_ai_agent_run | userId → 墓碑 | 交易记录须留存 ≥10 年 |
 * | orders.payerOpenid | 置 NULL | 微信 openid 可关联到自然人，税务留存不需要它 |
 * | admin_audit.detail | **原样不动** | 审计记录不许改写 |
 * | telemetry_* | **什么都不做** | 两张表根本没有 userId 列，去删等于承认存在关联 |
 * | 广场投稿（skills/plugins） | 保留，付费的改免费 | 「下架后 90 日内删除；已分发的副本不受影响」 |
 * | 试用额度、资料页、对话、团队席位、其余计费流水等 | 见 lib/account-leftovers.ts | 与补清脚本共用一份清单 |
 * | users.json 的 username | 换成匿名代号 | 旧名只留指纹，见 lib/retired-usernames.ts |
 * | team_usage_daily / team_project_daily | accountId → 墓碑 | 隐私政策「注销后 30 日内删除或匿名化」；团队看板只剩不具名合计（dev-board#1913） |
 *
 * ## 墓碑值为什么必须是稳定确定值
 *
 * `deleted:` + 原 UUID 的 sha256 前 16 位。同一个 userId 在 purchases 的 buyer 与
 * creator 两侧、在 orders 与 wallet_ledger 之间必须换出**同一个**值，否则财务对账
 * 直接断链。随机值或时间戳都不行。
 *
 * 几个绝不能置 NULL 的地方：
 * - `gift_codes.redeemedByUserId`：`lib/gift-codes.ts` 两处用
 *   `WHERE redeemedByUserId IS NULL AND revokedAt IS NULL` 判定可核销，
 *   置空等于把已用掉的兑换码复活，任何人拿到码就能再兑一次。
 * - `orders.userId`：`lib/orders.ts` 有一条 `WHERE userId IS NULL AND idempotencyKey = ?`
 *   的匿名打赏查询，置空会让注销用户的订单混进那个池子。
 */

const SKILLS_FILE = path.join(process.cwd(), 'data', 'skills.json');
const PLUGINS_FILE = path.join(process.cwd(), 'data', 'plugins.json');
const FAILED_SUBMISSIONS_FILE = path.join(process.cwd(), 'data', 'failed-submissions.jsonl');

/** 按请求语言或站点默认语言取文案。前端另有自己的词典，这里只保证服务端直出可读。 */
function L(zh: string, en: string, lang: Locale = siteConfig.defaultLocale): string {
  return toBaseLocale(lang) === 'zh' ? zh : en;
}

/** 墓碑行在广场上显示的作者名。中性措辞，不用 unknown 这种像故障的词。 */
export function deletedDisplayName(lang: Locale = siteConfig.defaultLocale): string {
  return L('已注销用户', 'Deleted user', lang);
}

/**
 * userId → 墓碑值。**确定性**：同一 userId 永远得到同一结果，跨表跨次调用一致。
 * 前缀 `deleted:` 保证它不可能与任何真实 UUID 相等。
 */
export function tombstoneUserId(userId: string): string {
  return 'deleted:' + crypto.createHash('sha256').update(userId, 'utf-8').digest('hex').slice(0, 16);
}

/** 名下还有会自动续费的苹果订阅吗。注销前后都要提醒：只有本人能在 Apple 那边取消。 */
export function appleAutoRenews(...userIds: string[]): boolean {
  const now = new Date().toISOString();
  return userIds.some(id => { const s = appstoreRenewalSnapshot(id); return !!s && s.enabled !== false && s.expiresAt > now; });
}

/** 把一个账户的团队工作量行改挂到墓碑上（供 scripts/anonymise-deleted-team-usage.mts 补跑；注销走 lib/account-leftovers.ts）。 */
export function anonymiseTeamUsage(db: ReturnType<typeof getDb>, userId: string, tombstone = tombstoneUserId(userId)): number {
  const daily = db.prepare('UPDATE team_usage_daily SET accountId = ? WHERE accountId = ?').run(tombstone, userId).changes;
  const projects = db.prepare('UPDATE team_project_daily SET accountId = ? WHERE accountId = ?').run(tombstone, userId).changes;
  return daily + projects;
}

export type DeletionBlockerCode =
  | 'has_pending_balance'
  | 'has_unsettled_earnings'
  | 'has_pending_allocation';

export interface DeletionBlocked {
  blocked: DeletionBlockerCode;
  message: string;
}

/** 远端 AI 通道没作废成功，或服务器缺必需的密钥。不是闸门，是「现在不能安全地删」，什么都没动，可以重试。 */
export interface DeletionKeyDisableFailed {
  keyDisableFailed: true;
  message: string;
}

export interface DeletionDone {
  deletedAt: string;
  notes: string[];
}

export type DeleteAccountResult = DeletionDone | DeletionBlocked | DeletionKeyDisableFailed;

/** 与 /api/admin/ai/reconcile 判定「卡死」的时长、按次计价放弃查价的时长一致。 */
const STALE_WORK_MS = 15 * 60_000;

class BlockedError extends Error {
  constructor(public readonly detail: DeletionBlocked) {
    super(detail.blocked);
    this.name = 'BlockedError';
  }
}

// ---------------------------------------------------------------------------
// 前置闸门（只读）
// ---------------------------------------------------------------------------

/**
 * 硬闸门。任一命中就不许自助注销——这些都是「平台与用户之间钱还没算清」的状态，
 * 删掉账户就没人能再把它算清了。返回 null 表示可以走。
 *
 * 纯只读，且**在事务内会被再跑一遍**：闸门到写入之间可能有一笔支付回调落地。
 */
export function findDeletionBlocker(userId: string, lang: Locale = siteConfig.defaultLocale): DeletionBlocked | null {
  const db = getDb();
  const email = siteConfig.legalEntity.contactEmail;

  const unsettled = db
    .prepare('SELECT COUNT(*) AS c FROM creator_earnings WHERE creatorUserId = ? AND settledAt IS NULL')
    .get(userId) as { c: number };
  if (unsettled.c > 0) {
    return {
      blocked: 'has_unsettled_earnings',
      message: L(
        `账户还有 ${unsettled.c} 笔未结算的创作者收益，平台欠着这笔钱，暂不能自助注销。可发邮件至 ${email} 由人工结清后办理。`,
        `Your account has ${unsettled.c} unsettled creator earning(s) still owed to you, so self-service deletion is unavailable. Email ${email} and we will settle them for you first.`,
        lang
      ),
    };
  }

  // 充值余额条款上可申请原路退还，而 lib/wxpay.ts 根本没有退款接口，
  // Stripe 侧退款也要人工确认——自助注销把它一并烧掉等于私吞。
  const refundable = getRefundableCents(userId);
  if (refundable > 0) {
    return {
      blocked: 'has_pending_balance',
      message: L(
        `账户还有 ${formatSiteAmount(refundable)} 充值余额可申请退还，暂不能自助注销。可发邮件至 ${email} 办理退还后再来。`,
        `Your account still holds ${formatSiteAmount(refundable)} in refundable top-up balance, so self-service deletion is unavailable. Email ${email} to arrange the refund first.`,
        lang
      ),
    };
  }

  const pending = db
    .prepare("SELECT COUNT(*) AS c FROM ai_allocations WHERE userId = ? AND status = 'pending'")
    .get(userId) as { c: number };
  // 这些 Web 请求仍可能退还预留款并按实际用量扣款，必须保留原 userId 与资金的关联。
  // refunded_pending 已退款且禁止事后追扣，只保留运营事件，不阻断用户注销。
  const pendingWeb = db
    .prepare("SELECT COUNT(*) AS c FROM web_ai_request WHERE userId = ? AND state IN ('reserved','submitted','usage_pending')")
    .get(userId) as { c: number };
  const pendingSkill = db.prepare("SELECT COUNT(*) AS c FROM skill_ai_request WHERE userId = ? AND state IN ('submitted','usage_pending')").get(userId) as { c: number };
  const pendingPlatform = db.prepare("SELECT COUNT(*) AS c FROM platform_ai_request WHERE userId = ? AND state IN ('reserved','submitted','usage_pending')").get(userId) as { c: number };
  if (pending.c > 0 || pendingWeb.c > 0 || pendingPlatform.c > 0 || pendingSkill.c > 0) {
    return {
      blocked: 'has_pending_allocation',
      message: L(
        `有一笔 AI 额度分配或 Web AI 请求尚未结算，暂不能自助注销。稍后再试，或发邮件至 ${email}。`,
        `An AI quota allocation or Web AI request is still pending settlement, so self-service deletion is unavailable. Try again later, or email ${email}.`,
        lang
      ),
    };
  }

  // 平台服务的调用、按次计价的 AI 用量：正在处理的结果要记在原账户上。两者都超过 STALE_WORK_MS 就不会再有结果，不再拦
  const since = new Date(Date.now() - STALE_WORK_MS).toISOString();
  const working = db.prepare(`SELECT EXISTS(SELECT 1 FROM gateway_request WHERE userId = @userId AND status = 'in_flight' AND createdAt >= @since)
    OR EXISTS(SELECT 1 FROM or_generation WHERE userId = @userId AND state = 'pending' AND reportedAt >= @since) AS busy`).get({ userId, since }) as { busy: number };
  if (working.busy) {
    return {
      blocked: 'has_pending_allocation',
      message: L(
        '有一次服务调用还在处理，暂不能自助注销。等处理完再试，最长 15 分钟。',
        'A service call is still being processed, so self-service deletion is unavailable. Try again once it has finished, within 15 minutes.',
        lang
      ),
    };
  }

  // 后付费欠款（含占用中的额度）还清前要能找到人；还没做完的云端清理要按原账户收尾
  const debt = db.prepare('SELECT COALESCE(SUM(outstandingCents), 0) AS cents FROM postpaid_debt WHERE userId = ? AND reversed = 0').get(userId) as { cents: number };
  if (debt.cents > 0) {
    return {
      blocked: 'has_pending_allocation',
      message: L(
        `账户还有 ${formatSiteAmount(debt.cents)} 后付费用量没有结清，暂不能自助注销。充值结清后再来，或发邮件至 ${email}。`,
        `Your account has ${formatSiteAmount(debt.cents)} of unpaid postpaid usage, so self-service deletion is unavailable. Top up to settle it and try again, or email ${email}.`,
        lang
      ),
    };
  }
  if (db.prepare("SELECT 1 FROM postpaid_cleanup_claim WHERE userId = ? AND state NOT IN ('complete', 'cancelled')").get(userId)) {
    return {
      blocked: 'has_pending_allocation',
      message: L(
        `云端文件的清理还没有完成，暂不能自助注销。稍后再试，或发邮件至 ${email}。`,
        `The clean-up of your cloud files has not finished, so self-service deletion is unavailable. Try again later, or email ${email}.`,
        lang
      ),
    };
  }

  // 录音转写这类任务先预扣、完成后按实际用量结算，退回的可能是充值款。每笔预扣建立时就定了到期时间，
  // 到期的由 deleteAccount 当场退回，所以这一条最多拦到到期为止。
  const hold = db.prepare("SELECT MAX(holdExpiresAt) AS until FROM gateway_hold WHERE userId = ? AND status = 'held'")
    .get(userId) as { until: string | null };
  if (hold.until) {
    const hours = Math.max(1, Math.ceil((Date.parse(hold.until) - Date.now()) / 3_600_000));
    return {
      blocked: 'has_pending_allocation',
      message: L(
        `有一项任务（如录音转写）还在处理，费用尚未结算，暂不能自助注销。等处理完再试，最长约 ${hours} 小时；或发邮件至 ${email}。`,
        `A task such as audio transcription is still being processed and its charge is not settled yet, so self-service deletion is unavailable. Try again once it has finished, within about ${hours} hour(s), or email ${email}.`,
        lang
      ),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// 文件侧
// ---------------------------------------------------------------------------

function writeJsonAtomic(file: string, data: unknown) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

interface SubmissionLike {
  authorId?: string;
  priceCents?: number;
}

/**
 * 把该作者的付费投稿改成免费，并统计他一共有多少条投稿。
 *
 * 不删投稿：已分发的副本收不回，隐私政策写的就是「下架后 90 日内删除；已分发的副本
 * 不受影响」。但价格必须归零——否则平台在替一个不存在的人收钱，每卖一份就往
 * creator_earnings 里累一笔永远结不掉的应付账款（而注销闸门恰恰卡的就是这个）。
 *
 * 归零的写法是删字段而不是写 0，与 skills-store / plugins-store 的
 * 「0 = 免费不落字段」约定一致。
 *
 * 直接读写 JSON 而不走 store 模块：两个 store 都没有「按作者批量改价」的出口，
 * 本轮不改它们（见文件末尾待办）。
 */
function unpricePaidSubmissions(file: string, userId: string): { total: number; unpriced: number } {
  if (!fs.existsSync(file)) return { total: 0, unpriced: 0 };
  let list: SubmissionLike[];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!Array.isArray(parsed)) return { total: 0, unpriced: 0 };
    list = parsed;
  } catch {
    return { total: 0, unpriced: 0 };
  }

  let total = 0;
  let unpriced = 0;
  for (const entry of list) {
    if (!entry || entry.authorId !== userId) continue;
    total += 1;
    if (typeof entry.priceCents === 'number' && entry.priceCents > 0) {
      delete entry.priceCents;
      unpriced += 1;
    }
  }
  if (unpriced > 0) writeJsonAtomic(file, list);
  return { total, unpriced };
}

/**
 * 删掉该用户在 data/failed-submissions.jsonl 里的留底行。
 *
 * 这个文件是校验失败投稿的人工挽回底稿（lib/skills-store.ts 的 logFailedSubmission），
 * 逐行含 userId + 投稿正文，属于账户信息，注销必须一并删。
 * 解析不了的行原样保留：那不是我们写的格式，不该由注销流程替它做判断。
 */
function purgeFailedSubmissions(userId: string): number {
  if (!fs.existsSync(FAILED_SUBMISSIONS_FILE)) return 0;
  const lines = fs.readFileSync(FAILED_SUBMISSIONS_FILE, 'utf-8').split('\n');
  const kept: string[] = [];
  let removed = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    let record: { userId?: string } | null = null;
    try {
      record = JSON.parse(line);
    } catch {
      record = null;
    }
    if (record && record.userId === userId) {
      removed += 1;
      continue;
    }
    kept.push(line);
  }
  if (removed > 0) {
    const tmp = `${FAILED_SUBMISSIONS_FILE}.tmp`;
    fs.writeFileSync(tmp, kept.length ? kept.join('\n') + '\n' : '');
    fs.renameSync(tmp, FAILED_SUBMISSIONS_FILE);
  }
  return removed;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

/**
 * 执行注销。调用方负责鉴权、用户名二次确认与清 cookie。
 *
 * 过期未结算的预扣先当场退回，然后按顺序执行（**一个事务不够**，better-sqlite3 的 withTransaction 是同步的，里面不能 await）：
 *   1. 前置闸门（只读）
 *   2. `await mgmt.disableKey(...)` —— 事务外的远端调用
 *   3. 取消还能取消的待付订单（远端，尽力而为；取消不了又付了款的，lib/wallet.ts 转人工）
 *   4. withTransaction：SQLite 侧全部删除 / 墓碑化
 *   5. 文件侧：资料、草稿、署名快照、投稿改价
 *   6. **最后**才改 users.json：换用户名、删口令、标记已注销
 *
 * 两种存储没有共同事务，所以靠「可以重来」：前面每一步重复执行都没有副作用，而第 6 步之前账户与会话
 * 都还有效、旧用户名还在，中途失败时本人再点一次就从头补齐。
 */
export async function deleteAccount(userId: string, lang: Locale = siteConfig.defaultLocale): Promise<DeleteAccountResult> {
  try {
    return await closeAccount(userId, lang);
  } catch (e) {
    // 网页与手机两个入口都经过这里。只记编号，运维据此跟进；账户仍在，本人再点一次就补齐
    console.error(`[account] account closing did not finish, account ${userId}:`, e instanceof Error ? e.message : e);
    throw e;
  }
}

async function closeAccount(userId: string, lang: Locale): Promise<DeleteAccountResult> {
  const email = siteConfig.legalEntity.contactEmail;
  if (!canRetireUsernames()) {
    console.error('[account] AWD_KEY_ENCRYPTION_SECRET is not set: account closing is unavailable');
    return {
      keyDisableFailed: true,
      message: L(`注销暂时不可用，你的账户没有任何改动。稍后再试，或发邮件至 ${email}。`,
        `Account deletion is temporarily unavailable and nothing was changed. Try again later, or email ${email}.`, lang),
    };
  }

  // --- 0. 过期未结算的预扣当场退回，不等定时任务。先删中转音频再释放，顺序同 /api/admin/ai/reconcile ---
  const startedAt = new Date().toISOString();
  await sweepExpiredAsrObjects(startedAt, userId);
  reclaimExpiredHolds(startedAt, userId);
  reclaimStaleInFlight(new Date(Date.now() - STALE_WORK_MS).toISOString(), userId);

  // --- 1. 前置闸门 ---
  const blocker = findDeletionBlocker(userId, lang);
  if (blocker) return blocker;

  // --- 2. 远端作废 provisioned key（事务外）---
  //
  // 必须先于本地置 encKey = NULL：密文解出来是一把**活的、能花平台钱**的 OpenRouter
  // key，而用户的桌面端本地还留着明文。先清密文再作废，中间任何一步失败都会留下
  // 一条无主的花钱通道。因此这一步失败即**整体中止**，不降级、不留 note 放行。
  const activeKeys = getDb()
    // 含已排队更换、但远端尚未确认停用的 key
    .prepare(`SELECT id, orKeyHash FROM openrouter_keys WHERE userId = ? AND (disabledAt IS NULL
      OR id IN (SELECT keyId FROM openrouter_key_replacement WHERE doneAt IS NULL))`)
    .all(userId) as { id: number; orKeyHash: string }[];

  const keyFailure: DeletionKeyDisableFailed = {
    keyDisableFailed: true,
    message: L(
      `平台 AI 通道暂时联系不上，为避免留下一条无人负责的计费通道，本次注销没有执行。稍后重试，或发邮件至 ${email}。`,
      `The platform AI channel is temporarily unreachable. To avoid leaving an unattended billing channel behind, nothing was deleted. Try again later, or email ${email}.`,
      lang
    ),
  };

  if (activeKeys.length > 0) {
    if (!mgmt.isMgmtConfigured()) return keyFailure;
    for (const key of activeKeys) {
      try {
        await mgmt.disableKey(key.orKeyHash);
      } catch (e) {
        // 404 = 远端已经没有这把 key，等同于已作废
        const gone =
          e instanceof mgmt.OpenRouterMgmtError && e.kind === 'client_error' && e.status === 404;
        if (!gone) return keyFailure;
      }
    }
  }

  // --- 3. 待付订单 ---
  await cancelPendingCharges(userId);

  // --- 4. SQLite 侧 ---
  const now = new Date().toISOString();
  const tombstone = tombstoneUserId(userId);
  const user = findUserById(userId);
  const account: ClosedAccount = {
    id: userId, tombstone, authorLabel: deletedDisplayName(),
    // 已注销的账户行里是匿名代号，不是旧用户名
    ...(user && !isDeletedUser(user) ? { phone: user.phone, email: user.emailVerifiedAt ? user.email : undefined, username: user.username } : {}),
  };
  let clearedRewardCents = 0;
  let deletedKeys = 0;

  try {
    withTransaction(db => {
      // 闸门复查：第 1 步到这里之间可能落地一笔支付回调 / 一笔分成 / Web AI 预留。
      // 命中就抛错整体回滚，绝不在「钱刚到账」的瞬间把账户墓碑化。
      const again = findDeletionBlocker(userId, lang);
      if (again) throw new BlockedError(again);

      // 奖励 Credits 清零。闸门已保证 topup 剩余为 0，所以当前余额全是 reward，
      // 走 spendCredits 正好按「reward 优先」把它们扣干净，并留下一行 expire 流水
      // 与批次明细。条款明写奖励 Credits 不退还，这里是把它落成数据层的事实。
      const balance = getBalanceBreakdown(userId, now);
      clearedRewardCents = balance.rewardCents;
      if (clearedRewardCents > 0) {
        spendCredits(db, {
          userId,
          amountCents: clearedRewardCents,
          ledgerKind: 'expire',
          meta: { reason: 'account_deleted' },
          nowIso: now,
        });
      }

      // 凭据真删
      deletedKeys = deleteApiKeysByUser(db, userId);
      // 让云端与案件库服务器结束这个账户的全部登录；它们确认读过就删（dev-board#2372）
      recordAccountDeleted(db, userId, now);

      // provisioned key：远端已作废，本地落状态并抹掉密文。
      // 行本身留着——orKeyHash 是「这把 key 确实被作废过」的唯一凭据。
      db.prepare('UPDATE openrouter_key_replacement SET doneAt = COALESCE(doneAt, ?) WHERE keyId IN (SELECT id FROM openrouter_keys WHERE userId = ?)').run(now, userId);
      db.prepare(
        'UPDATE openrouter_keys SET disabledAt = COALESCE(disabledAt, ?), encKey = NULL, userId = ? WHERE userId = ?'
      ).run(now, tombstone, userId);

      // 其余带账户编号的表。**必须一次全换**：任何一张漏掉的表都能把 userId 重新接回其余记录，
      // 半套墓碑等于没有墓碑。清单在 lib/account-leftovers.ts，补清脚本共用同一份。
      clearLeftoverRows(db, account);
      db.prepare('UPDATE openrouter_keys SET carryMicros = 0 WHERE userId = ?').run(tombstone);

      // 注销本身留痕：往后有人看到 orders 里挂着 `deleted:xxxx` 才查得到这是什么、
      // 什么时候发生的。只记墓碑值，不记原 userId——记了就等于再造一张对照表。
      // admin_audit 既有行的 detail 一个字都不动。
      db.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(
        now,
        'account_deleted',
        JSON.stringify({
          tombstone,
          clearedRewardCents,
          deletedApiKeys: deletedKeys,
          disabledAiKeys: activeKeys.length,
        })
      );
    });
  } catch (e) {
    if (e instanceof BlockedError) return e.detail;
    throw e;
  }

  const stillRenewing = appleAutoRenews(userId, tombstone);

  // --- 5. 文件侧 ---
  const { purgedDrafts, skills, plugins } = withTransaction(() => {
    const files = {
      purgedDrafts: purgeFailedSubmissions(userId),
      skills: unpricePaidSubmissions(SKILLS_FILE, userId),
      plugins: unpricePaidSubmissions(PLUGINS_FILE, userId),
    };
    // 头像、二维码、资料页、测试结果、草稿与署名快照
    leftoverFiles(account, true);
    return files;
  });

  // --- 6. 账户行 ---
  // 「这个账户没了」的权威标记，getUserByToken 与 findUserByApiKey 都以它为准；旧用户名也到这里才换掉。
  markUserDeleted(userId, deletedDisplayName());
  deleteSessionsByUser(userId);

  // --- 结果 ---
  const notes: string[] = [];
  if (clearedRewardCents > 0) {
    notes.push(
      L(
        `奖励 Credits ${formatSiteAmount(clearedRewardCents)} 已按条款作废（奖励部分不退还）。`,
        `${formatSiteAmount(clearedRewardCents)} of reward Credits has been voided, as reward Credits are non-refundable under the terms.`,
        lang
      )
    );
  }
  if (stillRenewing) {
    notes.push(
      L(
        '注销不会取消 Apple 的自动续费，请到 Apple 订阅管理中取消，否则 Apple 会继续扣款。',
        'Deleting your account does not cancel Apple auto-renewal. Cancel it in Apple subscription settings, or Apple will keep charging you.',
        lang
      )
    );
  }
  if (activeKeys.length > 0) {
    notes.push(
      L(
        '平台 AI 通道已作废，桌面端保存的那把密钥即刻失效。',
        'Your platform AI channel has been revoked; the key stored on the desktop app stops working immediately.',
        lang
      )
    );
  }
  if (deletedKeys > 0) {
    notes.push(
      L(
        `${deletedKeys} 个账户 Key 已删除，用它连接的桌面端会断开。`,
        `${deletedKeys} account key(s) deleted; desktop apps connected with them will disconnect.`,
        lang
      )
    );
  }
  const unpricedTotal = skills.unpriced + plugins.unpriced;
  if (unpricedTotal > 0) {
    notes.push(
      L(
        `${unpricedTotal} 个付费投稿已改为免费，平台不再为其收款。`,
        `${unpricedTotal} paid submission(s) have been switched to free; the platform will no longer collect payment for them.`,
        lang
      )
    );
  }
  const submissionTotal = skills.total + plugins.total;
  if (submissionTotal > 0) {
    notes.push(
      L(
        `${submissionTotal} 个投稿仍留在广场，作者名显示为「${deletedDisplayName(lang)}」；已分发的副本不受影响。`,
        `${submissionTotal} submission(s) remain in the marketplace, credited to "${deletedDisplayName(lang)}"; copies already distributed are unaffected.`,
        lang
      )
    );
  }
  if (purgedDrafts > 0) {
    notes.push(
      L(
        `${purgedDrafts} 份未通过校验的投稿草稿留底已删除。`,
        `${purgedDrafts} saved draft(s) of rejected submissions have been deleted.`,
        lang
      )
    );
  }
  notes.push(
    L(
      '账户信息将在 30 日内完成删除或匿名化。交易记录依《税收征收管理法实施细则》第二十九条留存不少于 10 年，但已与你的身份解除关联。',
      'Account information will be deleted or anonymised within 30 days. Transaction records are retained for at least 10 years as required by tax law, but they no longer carry your identity.',
      lang
    )
  );

  return { deletedAt: now, notes };
}
