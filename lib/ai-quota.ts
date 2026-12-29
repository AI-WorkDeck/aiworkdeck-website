import { accountFingerprintOf, defaultMintAccount, type KeyAccount } from './openrouter-account-routing';
import { postpaidPolicy, POSTPAID_VERSION } from './postpaid';
import { platformProvider, bailianConfigured } from './platform-ai/config';
import { subscriptionSnapshot, captureServiceFunding, type ServiceFunding } from './subscription';
import { getDb, withTransaction } from './db';
import { getAiConfig, getExchangeRateInfo } from './ai-config';
import { getSpendableBalance, spendCredits, InsufficientCreditsError } from './credits';
import { CIRCLE_DEEPSEEK_SOURCE_KIND, canCircleUserCallOverseasModel, getCircleDeepseekBalanceCents, getUserCircleFirm, getUserMarginMultiplier } from './circle-firms';
import {
    getActiveKeyRow,
    encryptKeyMaterial,
    isEncryptionConfigured,
    holdForClosedAccount,
    type OrKeyRow,
    queueKeyReplacement,
    activateNewKey,
    requeueNewKey,
} from './openrouter-keys';
import { confirmDefaultLock, lockNewKeys, releaseNewKey } from './platform-ai/closed-block';
import type { AiRegion } from './platform-ai/ai-region';
import { lastFullSignOut } from './sign-in-changes';
import * as mgmt from './openrouter-mgmt';
import { addAiCharge, exactCents, sub, toNumber } from './ai-carry';
import { refreshBqtSnapshot } from './bqt-ai';
import { laggedUsage, perRequestSettleEnabled, settlePendingGenerationsLocked } from './platform-ai/or-generations';

/**
 * AI 额度自动预留（Credits 重构 P3，doc/credits-redesign.md §4）。
 *
 * 取代「用户手动从余额分配额度」那一步。用户看不到「分配」，充完值 AI 直接能用。
 *
 * ## 为什么不能按次精确扣费
 *
 * 桌面端持 provisioned key **直连** OpenRouter，我们不在请求路径上。要按次原子扣
 * Credits 就得代理全部 AI 请求，等于把延迟、可用性与流量成本全接过来。不划算。
 *
 * ## 取而代之：limit 派生自余额，用量事后回抄
 *
 *   目标 limit(USD) = 远端已用量 + 折算(可用 Credits)
 *
 * 每次同步做两件事：
 * 1. **回抄**：远端 usage 比上次结算多出来的部分，折成人民币分从 Credits 扣掉；
 * 2. **提额/降额**：把 limit 设成「已用 + 还买得起的」，让用户能花光 Credits 但不超支。
 *
 * ## 与旧 allocate 的关键区别：patch 失败不再是丢钱事故
 *
 * 旧路径先扣钱再提额，patch 抛错就必须实查三态再决定退不退款（退错了用户既拿回钱
 * 又白得额度）。现在钱只在**用量真实发生后**才扣，limit 只是一个上限阀门：
 * patch 失败 → 阀门维持原值 → 下次同步重试，一分钱都不会错。
 * 因此这里不需要两阶段事务，也不需要 pending 状态机。
 *
 * ## 已知的有界超支
 *
 * 「同步后、用户把 Credits 花在别处」这个窗口内，limit 会短暂高于余额，用户可能多花
 * 一点 AI。回抄时余额不够就只扣到 0 并写 admin_audit 记一笔缺口——平台自己吃掉。
 * 缺口上限就是并发那笔消费的金额，且 P4 在扣 Credits 时会顺手降额把窗口收窄。
 * 绝不能为了堵这个窗口把余额扣成负数：负余额会污染所有下游判断。
 */

/** REAL 列与 OpenRouter 浮点比较容差（半美分） */
const USD_EPSILON = 0.005;

export interface QuotaState {
    /** 服务端是否配置齐全（Management key + 加密密钥） */
    configured: boolean;
    hasKey: boolean;
    /** 可用 Credits（分）——桌面端应当以此判断「能不能用平台 AI」，不要再看 hasKey */
    creditsCents: number;
    limitUsd: number;
    usageUsd: number;
    remainingUsd: number;
    disabled?: boolean;
    /** 本次同步从 Credits 扣掉的用量（分） */
    settledCents?: number;
}

export function isAiQuotaConfigured(): boolean {
    return platformProvider() === 'bailian' ? bailianConfigured() : mgmt.isMgmtConfigured() && isEncryptionConfigured();
}

/** Expired subscribers must explicitly authorize cash, including after a previously enabled fallback is revoked. */
export function captureAiFunding(userId: string): ServiceFunding {
    const funding = captureServiceFunding(userId);
    if (!funding.postpaidVersion && funding.periodId == null
        && getDb().prepare('SELECT 1 FROM subscription_period WHERE userId = ? LIMIT 1').get(userId)) {
        funding.walletAllowed = subscriptionSnapshot(userId).walletFallbackEnabled;
    }
    return funding;
}

export function getAiSpendableBalance(userId: string): number {
    return getSpendableBalance(userId, new Date().toISOString(), captureAiFunding(userId));
}

/** 人民币分 → 美元额度。向下取整，宁少给不多给（与旧 computeUsdDelta 同一公式）。 */
export function usdFromCents(cents: number, exchangeRate: number, marginMultiplier: number): number {
    const usdCents = Math.floor(cents / (exchangeRate * marginMultiplier));
    return usdCents / 100;
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

/**
 * 把远端新增用量回抄成 Credits 扣减。按「成本 × 毛利」精确计，只扣整分，不足一分的留在账户上累计（lib/ai-carry.ts）。
 * 余额不足时只扣到 0 并记 audit——绝不把余额扣成负数。
 *
 * 汇率由调用方传入：即时汇率会在后台刷新（dev-board#853），同一次同步里回抄与重设 limit
 * 必须用同一个值，否则两步之间刷新落盘就会一半按旧汇率、一半按新汇率。
 * 汇率只作用于**本次新增**的那段用量（水位之上），水位之下的历史一分不重算。
 */
export function settleUsage(
    row: OrKeyRow,
    remoteUsageUsd: number,
    exchangeRate: number,
    marginMultiplier: number,
    // W21-post: when the remote usage was read (taken AFTER the read returns). Every watermark advance records
    // it, so lib/platform-ai/or-generations.ts can tell whether a generation is already inside settledUsageUsd.
    usageReadAt: string = new Date().toISOString(),
    // Only for keys closed before migration 63 (China site): the small tail the old rule dropped stays dropped.
    ignoreSmallTail = false
): number {
    return withTransaction(db => {
    row = db.prepare('SELECT * FROM openrouter_keys WHERE id=?').get(row.id) as OrKeyRow;
    if (!row) throw new Error('key_missing');
    // 水位未建立（迁移前建的 key）：这些用量在旧的「先分配后消费」模型下已经付过钱，
    // 只对齐水位、一分不扣。扣了就是二次收费。
    if (row.settledUsageUsd == null) {
        getDb()
            .prepare('UPDATE openrouter_keys SET settledUsageUsd = ?, usageReadAt = ? WHERE id = ?')
            .run(remoteUsageUsd, usageReadAt, row.id);
        return 0;
    }

    const delta = sub(remoteUsageUsd, row.settledUsageUsd);
    const deltaUsd = toNumber(delta);
    if (deltaUsd <= (ignoreSmallTail ? USD_EPSILON : 0)) return 0;

    return withTransaction(db => {
        const owedCents = addAiCharge(db, row.userId, exactCents(delta, exchangeRate, marginMultiplier));
        const funding: ServiceFunding = row.fundingJson ? JSON.parse(row.fundingJson) : captureServiceFunding(row.userId);
        const circleDeepseekCents = getCircleDeepseekBalanceCents(row.userId);
        const rawAvailable = getSpendableBalance(row.userId, new Date().toISOString(), funding);
        const available = Math.max(0, rawAvailable - circleDeepseekCents);
        const takeCents = Math.min(owedCents, available);
        if (takeCents > 0) {
            spendCredits(db, {
                userId: row.userId,
                amountCents: takeCents,
                funding,
                ledgerKind: 'ai_alloc',
                excludeSourceKinds: [CIRCLE_DEEPSEEK_SOURCE_KIND],
                // 汇率随即时值浮动之后，每笔回抄按哪个汇率折的要能从流水里查回来
                meta: { aiUsageUsd: round2(deltaUsd), orKeyId: row.id, exchangeRate },
            });
        }
        if (takeCents < owedCents) {
            // 有界超支：同步窗口内用户把 Credits 花在了别处。平台吃掉差额，但要留痕。
            db.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(
                new Date().toISOString(),
                'ai_usage_shortfall',
                JSON.stringify({
                    userId: row.userId,
                    owedCents,
                    takenCents: takeCents,
                    shortfallCents: owedCents - takeCents,
                    usageUsd: round2(remoteUsageUsd),
                })
            );
        }
        // 无论是否扣满，结算水位都要推进到远端用量，否则同一笔用量会被反复扣
        db.prepare('UPDATE openrouter_keys SET settledUsageUsd = ?, usageReadAt = ? WHERE id = ?').run(
            remoteUsageUsd,
            usageReadAt,
            row.id
        );
        return takeCents;
    });
    });
}

/**
 * OpenRouter allowance the next mint would get, in USD (the same formula syncAiQuota uses for a new key). Local only:
 * no upstream call. Used by the new-account migration dry run (item 302).
 */
export function openRouterAllowanceUsd(userId: string): number {
    const marginMultiplier = getUserMarginMultiplier(userId);
    const exchangeRate = getExchangeRateInfo().rate;
    const creditsCents = getSpendableBalance(userId, new Date().toISOString(), captureAiFunding(userId));
    const circleFirm = getUserCircleFirm(userId);
    const circleDeepseekCents = circleFirm ? getCircleDeepseekBalanceCents(userId) : 0;
    const orEligibleCents = circleFirm
        ? (canCircleUserCallOverseasModel(userId) ? Math.max(0, creditsCents - circleDeepseekCents) : 0)
        : creditsCents;
    return usdFromCents(orEligibleCents, exchangeRate, marginMultiplier);
}

/**
 * 不留存总闸打开时，新 key 先落库并排进更换队列（谁也拿不到），远端停用、读回策略、启用都确认了才从这里开始使用。
 * 任何一步不成就抛错，这一行留在队列里：下次同步或每分钟的定时任务把它停掉再说，不会攒下没人管的 key。
 * 启用请求没拿到回音时，远端可能已经启用，而注销收尾可能已经把这一行收掉了，所以抛错前一律重新排队。
 */
export async function confirmNewKey(userId: string, hash: string, signedOut: ReturnType<typeof lastFullSignOut>, region?: AiRegion): Promise<void> {
    try {
        await releaseNewKey(hash, region);
    } catch (e) {
        withTransaction(db => requeueNewKey(db, hash, new Date().toISOString()));
        throw e;
    }
    const refused = withTransaction(db => {
        const why = holdForClosedAccount(db, userId) ? 'account_closed'
            : lastFullSignOut(userId) === signedOut && activateNewKey(db, hash) ? null : 'key_superseded';
        // 远端刚启用过：注销收尾可能已经停过它一次，重新排队再停
        if (why) requeueNewKey(db, hash, new Date().toISOString());
        return why;
    });
    if (refused) throw new Error(refused);
}

/**
 * 同步该用户的 AI 额度：回抄用量 → 按余额重设 limit。没有 key 且有 Credits 时自动开一把。
 *
 * 幂等且可反复调用；上游失败时不抛错，返回当前已知状态并带 configured/hasKey，
 * 让调用方自己决定降级展示（**不能**把上游故障显示成「你的 Credits 是 0」）。
 */
async function syncAiQuotaOnce(userId: string, mintAccount?: KeyAccount, region?: AiRegion): Promise<QuotaState> {
    if (platformProvider() === 'bailian') {
        const { retireOpenRouter, domesticQuota } = await import('./platform-ai/billing');
        await retireOpenRouter(userId);
        await refreshBqtSnapshot(userId);
        return domesticQuota(userId);
    }
    const signedOut = lastFullSignOut(userId);
    // 有待更换的 key 就先停用旧的再往下走；停用失败即抛出，按上游故障处理
    await (await import('./openrouter-rotation')).replacePendingKeysLocked(userId);
    // W21-post: settle reported generations first. Never let it block the aggregate backstop below.
    if (perRequestSettleEnabled()) {
        try { await settlePendingGenerationsLocked(userId); } catch { /* the backstop below still charges everything */ }
    }
    if(postpaidPolicy(userId)?.version===POSTPAID_VERSION) {
        const {syncPostpaidOpenRouter}=await import('./postpaid-openrouter');
        return syncPostpaidOpenRouter(userId,region);
    }
    const marginMultiplier = getUserMarginMultiplier(userId);
    const exchangeRate = getExchangeRateInfo().rate;
    const funding = captureAiFunding(userId);
    const creditsCents = getSpendableBalance(userId, new Date().toISOString(), funding);
    const circleFirm = getUserCircleFirm(userId);
    const circleDeepseekCents = circleFirm ? getCircleDeepseekBalanceCents(userId) : 0;
    const orEligibleCents = circleFirm
        ? (canCircleUserCallOverseasModel(userId) ? Math.max(0, creditsCents - circleDeepseekCents) : 0)
        : creditsCents;
    const base: QuotaState = {
        configured: isAiQuotaConfigured(),
        hasKey: false,
        creditsCents,
        limitUsd: round2(usdFromCents(circleDeepseekCents, exchangeRate, marginMultiplier)),
        usageUsd: 0,
        remainingUsd: round2(usdFromCents(circleDeepseekCents, exchangeRate, marginMultiplier)),
    };
    let row = getActiveKeyRow(userId);
    // 服务端没配齐时也要如实报「有没有 key」——把已有的 key 报成没有，
    // 会让桌面端以为账户从没接过平台通道。金额字段此时确实不可信，保持 0。
    if (!base.configured) return { ...base, hasKey: !!row };

    // --- 没有 key：有可上 OpenRouter 的 Credits 才开，避免给零余额或仅含 DeepSeek 专项赠额账户造孤儿 key ---
    if (!row) {
        if (orEligibleCents <= 0) return base;
        const limitUsd = usdFromCents(orEligibleCents, exchangeRate, marginMultiplier);
        if (limitUsd <= 0) return base;
        // create 路径刻意不重试：runtime key 明文只在创建响应里出现一次，
        // 重试会建出一堆带 limit 的孤儿 key，全计入平台超卖告警却无人可用。
        // item 302: which OpenRouter account mints this key (the region-checked ai-key request chooses; others default)
        const mintFp = accountFingerprintOf(mintAccount ?? defaultMintAccount());
        const locked = lockNewKeys(mintFp);
        if (locked) await confirmDefaultLock(region);
        const created = await mgmt.createKey(`awd-user-${userId}`, limitUsd, mintFp);
        const superseded = withTransaction(db => {
            db.prepare(
                `INSERT INTO openrouter_keys (userId, orKeyHash, limitUsd, createdAt, encKey, settledUsageUsd, fundingJson, mgmtAccount)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
            ).run(
                userId,
                created.hash,
                created.limitUsd,
                new Date().toISOString(),
                encryptKeyMaterial(created.key),
                JSON.stringify(funding),
                mintFp
            );
            if (holdForClosedAccount(db, userId)) return 'account_closed';
            const same = lastFullSignOut(userId) === signedOut;
            if (!same || locked) queueKeyReplacement(db, userId, new Date().toISOString());
            return same ? null : 'key_superseded';
        });
        // 铸 key 途中改了密码或注销了账户：这把不能发出去。改密码的，下次同步先停用它再铸新的；注销的由收尾停用
        if (superseded) throw new Error(superseded);
        if (locked) await confirmNewKey(userId, created.hash, signedOut, region);
        const dsUsd = usdFromCents(circleDeepseekCents, exchangeRate, marginMultiplier);
        return {
            ...base,
            hasKey: true,
            limitUsd: round2(created.limitUsd + dsUsd),
            usageUsd: 0,
            remainingUsd: round2(created.limitUsd + dsUsd),
        };
    }

    // --- 有 key：实查远端，回抄用量，再按余额重设 limit ---
    if (perRequestSettleEnabled()) row = getActiveKeyRow(userId) ?? row; // per-request settle may have moved the watermark
    const remote = await mgmt.getKey(row.orKeyHash);
    const readAt = new Date().toISOString();
    // W21-post: with per-request settlement on, charge only up to a read >= BACKSTOP_LAG old (reported ids settle first).
    const lagged = perRequestSettleEnabled() ? laggedUsage(row.id, remote.usageUsd, readAt) : { usageUsd: remote.usageUsd, readAt };
    const settledCents = lagged ? settleUsage(row, lagged.usageUsd, exchangeRate, marginMultiplier, lagged.readAt) : 0;
    const nextFunding = captureAiFunding(userId);
    const balanceAfter = getSpendableBalance(userId, new Date().toISOString(), nextFunding);
    const dsAfterCents = circleFirm ? getCircleDeepseekBalanceCents(userId) : 0;
    const orAfterCents = circleFirm
        ? (canCircleUserCallOverseasModel(userId) ? Math.max(0, balanceAfter - dsAfterCents) : 0)
        : balanceAfter;

    const targetLimitUsd = round2(
        remote.usageUsd + usdFromCents(orAfterCents, exchangeRate, marginMultiplier)
    );
    let limitUsd = remote.limitUsd;
    if (Math.abs(targetLimitUsd - remote.limitUsd) > USD_EPSILON) {
        // patch 失败不是事故：钱已按真实用量扣过，limit 只是上限阀门，下次同步会重试。
        // 所以这里刻意不做三态实查，也不回滚任何账。
        try {
            await mgmt.patchKeyLimit(row.orKeyHash, targetLimitUsd);
            limitUsd = targetLimitUsd;
            getDb()
                .prepare('UPDATE openrouter_keys SET limitUsd = ? WHERE id = ?')
                .run(targetLimitUsd, row.id);
        } catch (error) {
            // A subscription must not report a lowered cap while an older wallet-funded cap remains.
            if (targetLimitUsd < remote.limitUsd && (subscriptionSnapshot(userId).active || !nextFunding.walletAllowed)) throw error;
            // Legacy prepaid quota retains its existing retry behaviour.
        }
    }

    // Only save the new authorization after the provider has that limit. Failed patches keep the old source.
    if (Math.abs(targetLimitUsd - limitUsd) <= USD_EPSILON) {
        getDb().prepare('UPDATE openrouter_keys SET fundingJson = ? WHERE id = ?').run(JSON.stringify(nextFunding), row.id);
    }
    return {
        configured: true,
        hasKey: true,
        creditsCents: balanceAfter,
        limitUsd: round2(limitUsd),
        usageUsd: round2(remote.usageUsd),
        remainingUsd: round2(Math.max(limitUsd - remote.usageUsd, 0)),
        disabled: remote.disabled,
        settledCents,
    };
}

// Serialize reads and settlement for a user: overlapping polls must not charge the same usage twice.
// Kept on globalThis: the timer in instrumentation.ts and the routes are separate bundles with their own module instances.
interface QuotaLocks { running: Map<string, Promise<QuotaState>>; queued: Map<string, Promise<QuotaState>>; last: Map<string, { state: QuotaState; at: number }> }
const locksKey = Symbol.for('awd.ai-quota.locks');
const locks = ((globalThis as unknown as Record<symbol, QuotaLocks | undefined>)[locksKey] ??= { running: new Map(), queued: new Map(), last: new Map() });
const quotaSyncs = locks.running;
export function withQuotaLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const previous = quotaSyncs.get(userId);
    const next = (previous ? previous.catch(() => undefined) : Promise.resolve()).then(fn);
    quotaSyncs.set(userId, next as Promise<QuotaState>);
    void next.finally(() => { if (quotaSyncs.get(userId) === next) quotaSyncs.delete(userId); }).catch(() => undefined);
    return next;
}
// A sync that is queued but has not started yet will read OpenRouter after every caller that arrives
// now, so those callers share it instead of each queuing another ~1-2 s sync (desktop reads timed out
// at 5 s behind gateway resyncs and overlapping polls). At most one running + one queued per user.
const queuedSyncs = locks.queued;
/** `region`: the verdict of the request a new key is for; with the retention lock on, the key gets its policy before it is started. */
export function syncAiQuota(userId: string, opts: { mintAccount?: KeyAccount; region?: AiRegion } = {}): Promise<QuotaState> {
    if (opts.mintAccount) {
        // a region-checked mint must not be coalesced into a sync queued without that choice
        return withQuotaLock(userId, async () => {
            const state = await syncAiQuotaOnce(userId, opts.mintAccount, opts.region);
            lastSyncs.set(userId, { state, at: Date.now() });
            return state;
        });
    }
    // shared only by callers with the same verdict
    const slot = opts.region ? `${userId} ${JSON.stringify(opts.region.closedWeight)}` : userId;
    const queued = queuedSyncs.get(slot);
    if (queued) return queued;
    const next: Promise<QuotaState> = withQuotaLock(userId, async () => {
        if (queuedSyncs.get(slot) === next) queuedSyncs.delete(slot);
        const state = await syncAiQuotaOnce(userId, undefined, opts.region);
        lastSyncs.set(userId, { state, at: Date.now() });
        return state;
    });
    queuedSyncs.set(slot, next);
    return next;
}

// Desktop reads (ai-usage, ai-key) must not wait on OpenRouter (~1 s per key read, more with a PATCH).
const lastSyncs = locks.last;
// maxAgeMs (dev-board#2138): 10 min, was 60 s. Past 60 s every read waited on OpenRouter (~1 s from SG): 40% of
// intl ai-usage calls took 0.98-1.5 s. The background sync kicked on every read still refreshes the cache.
const quotaReadDefaults = { maxAgeMs: 10 * 60_000, waitMs: 1_500 };
/** Test only: shorten the read budget so stale and timeout paths run without waiting a minute. */
export function __setQuotaReadDefaultsForTests(d: Partial<typeof quotaReadDefaults>) { Object.assign(quotaReadDefaults, d); }
const QUOTA_READ_PRODUCTION = { ...quotaReadDefaults };
/** Test only: back to the production read budget. */
export function __resetQuotaReadDefaultsForTests() { Object.assign(quotaReadDefaults, QUOTA_READ_PRODUCTION); }
export interface QuotaRead {
    /** Last synced OpenRouter state, or null when no sync has succeeded yet in this process. */
    state: QuotaState | null;
    /** When `state` was read from OpenRouter (ISO-8601), null with no state. */
    syncedAt: string | null;
}

/**
 * Quota for DISPLAY reads (only caller: /api/account/ai-usage): the last sync if it is at most maxAgeMs old (answered at once),
 * otherwise a fresh sync if it finishes within waitMs; a slower sync keeps running and the caller gets
 * the last known state. A background sync is always kicked, so charging/settlement runs exactly as before.
 * creditsCents is overlaid with the current local balance (a top-up shows at once).
 * A sync that fails within waitMs rejects, so callers keep their error handling.
 * Postpaid accounts (different creditsCents semantics) always wait for the sync, as before.
 * Never use this to ENFORCE quota: enforcement (ai-key limit, gateway spend, subscription, purchase/redeem,
 * review grants, web AI) calls syncAiQuota directly and keeps the fresh read.
 */
export async function readAiQuota(
    userId: string,
    opts: { maxAgeMs?: number; waitMs?: number } = {}
): Promise<QuotaRead> {
    const maxAgeMs = opts.maxAgeMs ?? quotaReadDefaults.maxAgeMs;
    const waitMs = opts.waitMs ?? quotaReadDefaults.waitMs;
    const read = (s: { state: QuotaState; at: number } | undefined): QuotaRead => s
        ? { state: { ...s.state, creditsCents: getAiSpendableBalance(userId) }, syncedAt: new Date(s.at).toISOString() }
        : { state: null, syncedAt: null };
    if (platformProvider() === 'bailian' || postpaidPolicy(userId)?.version === POSTPAID_VERSION) {
        const state = await syncAiQuota(userId);
        return { state, syncedAt: new Date().toISOString() };
    }
    const cached = lastSyncs.get(userId);
    const sync = syncAiQuota(userId);
    sync.catch(() => undefined); // background: a late failure must not become an unhandled rejection
    if (cached && Date.now() - cached.at < maxAgeMs) return read(cached);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<'timeout'>(resolve => { timer = setTimeout(() => resolve('timeout'), waitMs); });
    try {
        await Promise.race([sync, timedOut]); // a sync failing within waitMs rejects here
        return read(lastSyncs.get(userId));
    } finally {
        clearTimeout(timer);
    }
}

/**
 * 对账扫描：给定时任务用。逐个同步有 key 的账户，把用量回抄成 Credits 扣减。
 *
 * 取消用户侧 allocate 后，官网这边就再没有「用户主动发起一次分配」这个天然触发点了；
 * 用量回抄若只挂在读接口上，长期不打开账户页的用户就白用。因此必须有独立的定时任务。
 */
export async function reconcileAllQuotas(
    limit = 200
): Promise<{ scanned: number; settledCents: number; failed: number }> {
    // 无论国内站还是国际站，平台 AI 中转与付费 Skill 都会在 platform_ai_request 预扣余额，
    // 每小时对账都必须回收超时未结清的预扣，不能只在国内站调用（dev-board#2840）。
    const { recoverPending } = await import('./platform-ai/billing');
    recoverPending();
    if (!isAiQuotaConfigured()) return { scanned: 0, settledCents: 0, failed: 0 };
    const rows = getDb()
        .prepare(
            `SELECT DISTINCT userId FROM openrouter_keys WHERE disabledAt IS NULL OR id IN (SELECT keyId FROM bailian_retired_key) OR id IN (SELECT keyId FROM openrouter_rotated_key WHERE doneAt IS NULL) ORDER BY id DESC LIMIT ?`
        )
        .all(limit) as { userId: string }[];

    let settledCents = 0;
    let failed = 0;
    for (const { userId } of rows) {
        try {
            if (platformProvider() === 'bailian') {
                const { retireOpenRouter } = await import('./platform-ai/billing');
                await retireOpenRouter(userId, true);
            }
            // 账号轮换后旧账号 key 的迟到用量：先回读结算，再按（已扣减的）余额同步新 key
            const { settleRotatedKeys } = await import('./openrouter-rotation');
            await settleRotatedKeys(userId);
            const state = await syncAiQuota(userId);
            settledCents += state.settledCents ?? 0;
        } catch {
            // 单个账户的上游失败不该中断整轮对账
            failed++;
        }
    }
    return { scanned: rows.length, settledCents, failed };
}

export { InsufficientCreditsError };
