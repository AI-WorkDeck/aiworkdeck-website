import { acceptsPostpaid } from '../postpaid';
import { captureServiceFunding, type ServiceFunding } from '@/lib/subscription';
import type Database from 'better-sqlite3';
import { getDb, withTransaction } from '@/lib/db';
import { getSpendableBalance, InsufficientCreditsError, recordZeroSpend, rowToEntry, spendCredits, refundSpend, type LedgerEntry } from '@/lib/credits';
import { addAiCharge, ceilCents, dec, decString, reverseAiCharge, toNumber, type Dec } from '@/lib/ai-carry';
import { syncAiQuota } from '@/lib/ai-quota';
import { GatewayError } from './errors';
import { creditsFor, exactCreditsFor, type PricingRow } from './pricing';
import { getThresholds } from './config';

/**
 * 网关的记账。整个文件只做一件事：把「调了多少上游」变成「扣了多少 Credits」，
 * 且在任何一条失败路径上都不留下坏账。
 *
 * ## 为什么预扣要走三行账
 *
 * `refundSpend` 按原流水行的 meta.lots 明细**全额**退回，没有部分退款能力，
 * 而这是刻意的：批次明细是「原批次原额退回」的依据，允许部分退就要在明细上做
 * 分摊，一旦分摊出错，reward 就能被洗成可退现的 topup。**不改核心记账**，
 * 多两行流水换一个不会算错的退款语义：
 *
 *   ① hold    spendCredits(估算额)                        —— 先把钱占住
 *   ② release refundSpend(①)                              —— 原批次原额退回
 *   ③ settle  spendCredits(真实额)                        —— 按上游真实计量重扣
 *
 * ②③ **必须同事务**：分开写的话，② 成功而 ③ 失败就是「退了钱、服务白干、分文未收」。
 *
 * ## 为什么每次扣费之后都要 syncAiQuota
 *
 * AI 额度是 `limit = 远端已用量 + 折算(当前余额)`，**只在 syncAiQuota 被调用时才重设**。
 * 不调这个钩子，同一笔余额会被网关和 AI 各花一遍：网关扣掉 90，key 的 limit 一动不动，
 * 用户接着把 AI 额度花光，回抄时只能扣到剩下的 10，差额写一条 shortfall 由平台吃掉。
 * 语音按分钟计价意味着单笔可以很大且高频，这个窗口会从偶发抖动变成稳定的白嫖路径。
 *
 * 退款之后同样要调一次把 limit 提回去，否则退了钱 AI 额度不恢复。
 *
 * 调用点在事务**之外**（syncAiQuota 是 async，better-sqlite3 事务里不能 await），
 * 且一律 fire-and-forget——照 app/api/account/purchase/route.ts 的既有写法，
 * 降额失败不能反过来把一笔已经成功的扣费搞砸。
 */

/** 扣费/退款之后把 AI 上限拉回与余额一致。失败不影响已完成的记账。 */
function resyncAiQuota(userId: string): void {
    void syncAiQuota(userId).catch(() => undefined);
}

/**
 * 这次该扣的整分。exactPrice 行按精确单价计：尾数留在账户上，与平台 AI 共用同一个累计（lib/ai-carry.ts），
 * 必须与扣款同事务。meta 里的 chargeExact / dueCents 是退回时还原尾数的依据。
 */
function owedFor(d: Database.Database, userId: string, pricing: PricingRow, units: number) {
    if (!pricing.exactPrice) return { owedCents: creditsFor(pricing, units), exact: undefined, meta: {} };
    const exact = exactCreditsFor(pricing, units), owedCents = addAiCharge(d, userId, exact);
    return { owedCents, exact: toNumber(exact), meta: { chargeExact: decString(exact), dueCents: owedCents } };
}

/** 写一条平台超支审计。**扣不满时平台自己吃掉差额，但必须留痕。** */
function writeShortfall(
    d: Database.Database,
    detail: { userId: string; service: string; op: string; owedCents: number; takenCents: number; taskId?: string }
): void {
    d.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(
        new Date().toISOString(),
        'gateway_spend_shortfall',
        JSON.stringify({ ...detail, shortfallCents: detail.owedCents - detail.takenCents })
    );
}

/**
 * 余额只读检查。用在「还没开始干活」的那一刻（ASR 的 ticket、通用入口的前置闸），
 * 让用户在上传两小时录音之前就被拦住，而不是传完才被拒。
 *
 * **不是承重结构**：它放行之后真正的闸门仍然是 spendCredits 自己的余额判定。
 */
export function assertBalanceFor(userId: string, estimatedCents: number): ServiceFunding {
    const funding = captureServiceFunding(userId);
    if (estimatedCents <= 0) return funding;
    const balance = getSpendableBalance(userId, new Date().toISOString(), funding);
    if (balance < estimatedCents) {
        throw new GatewayError('no_credits', 'Credits 余额不足，到官网充值后即可继续', {
            balanceCents: balance,
            requiredCents: estimatedCents,
        });
    }
    return funding;
}

/**
 * 这次动作是否贵到该让用户先确认一下。
 *
 * **不是「要不要预扣」的判据**——预扣与否由「同步还是异步」决定：
 * 对同步调用，「预检余额 → 事后扣」严格优于「预扣 → 结算」（少两行流水、
 * 少一个可能悬挂的状态，防的却是同一件事）。预扣真正解决的是异步任务的长间隔。
 */
export function needsUserConfirm(estimatedCents: number): boolean {
    return estimatedCents >= getThresholds().holdThresholdCents;
}

// ---------------------------------------------------------------------------
// 事后扣（默认路径）
// ---------------------------------------------------------------------------

export interface ChargeInput {
    userId: string;
    funding?: ServiceFunding;
    pricing: PricingRow;
    /** 上游返回的**真实**计量。客户端申报值绝不进这里。 */
    actualUnits: number;
    taskId?: string;
}

export interface ChargeResult {
    ledgerId: number | null;
    chargedCents: number;
    shortfallCents: number;
    /** exactPrice 行：这一次的精确应扣额（分，带小数）；chargedCents 是随它扣走的整分，可能为 0。 */
    exactCents?: number;
}

/**
 * 调用成功后扣费。**失败的调用绝不走这里**——调用方只在拿到上游成功响应后才调。
 *
 * 余额不足时扣到 0 而不是抛错：服务已经交付了，回滚改变不了「我们已经付给上游」
 * 这个事实，把它变成 500 只会让用户重试、我们再付一次。
 *
 * record 与扣款在同一个事务里执行，用来记下「这个编号已完成」和结果：要么都有，要么都没有，
 * 中途退出或 record 抛错时一分不扣。
 */
export function chargeAfterSuccess(input: ChargeInput, record?: (charge: ChargeResult) => void): ChargeResult {
    if (creditsFor(input.pricing, input.actualUnits) <= 0) {
        const free: ChargeResult = { ledgerId: null, chargedCents: 0, shortfallCents: 0 };
        record?.(free);
        return free;
    }

    const result = withTransaction((d) => {
        const { owedCents, exact, meta } = owedFor(d, input.userId, input.pricing, input.actualUnits);
        const available = getSpendableBalance(input.userId, new Date().toISOString(), input.funding);
        const takeCents = acceptsPostpaid(input.userId,input.funding) ? owedCents : Math.min(owedCents, available);
        let entry: LedgerEntry | null = null;
        const spendMeta = {
            service: input.pricing.service,
            op: input.pricing.op,
            units: input.actualUnits,
            unit: input.pricing.unit,
            ...(input.taskId ? { taskId: input.taskId } : {}),
            ...meta,
        };
        if (takeCents > 0) {
            entry = spendCredits(d, {
                userId: input.userId,
                amountCents: takeCents,
                funding: input.funding,
                delivered: true,
                ledgerKind: 'service_spend',
                meta: spendMeta,
            });
        } else if (exact !== undefined) {
            entry = recordZeroSpend(d, input.userId, spendMeta);
        }
        if (takeCents < owedCents) {
            writeShortfall(d, {
                userId: input.userId,
                service: input.pricing.service,
                op: input.pricing.op,
                owedCents,
                takenCents: takeCents,
                taskId: input.taskId,
            });
        }
        const charge: ChargeResult = { ledgerId: entry?.id ?? null, chargedCents: takeCents, shortfallCents: owedCents - takeCents, ...(exact !== undefined ? { exactCents: exact } : {}) };
        record?.(charge);
        return charge;
    });

    resyncAiQuota(input.userId);
    return result;
}

/** 退回一笔：整分按原批次退，精确单价的尾数同时还原。重复调用不会再退。返回退款流水（没扣过钱的返回原行）的 id。 */
function giveBack(d: Database.Database, userId: string, spendLedgerId: number, reason: string): number {
    const row = d.prepare('SELECT amountCents, meta FROM wallet_ledger WHERE id = ? AND userId = ?').get(spendLedgerId, userId) as { amountCents: number; meta: string | null } | undefined;
    const meta = row?.meta ? JSON.parse(row.meta) as { chargeExact?: string; dueCents?: number; billedCents?: number; reversed?: boolean } : {};
    const refunded = d.prepare("SELECT 1 FROM wallet_ledger WHERE json_extract(meta, '$.refundOf') = ?").get(spendLedgerId);
    if (meta.chargeExact && !meta.reversed && !refunded) reverseAiCharge(d, userId, dec(meta.chargeExact), meta.dueCents ?? 0);
    if (row?.amountCents === 0 && meta.billedCents === 0) {
        // 还没扣过钱：没有可退的批次，只把这一次从用量里拿掉
        d.prepare('UPDATE wallet_ledger SET meta = ? WHERE id = ?').run(JSON.stringify({ ...meta, units: 0, phase: 'reversed', reversed: true }), spendLedgerId);
        return spendLedgerId;
    }
    return refundSpend(d, spendLedgerId, { ledgerKind: 'adjust', meta: { reason } }).id;
}

/** 上游失败后原批次原额退回。**绝不「再发一笔」**——那会把 reward 洗成可退现的 topup。 */
export function refundCharge(userId: string, spendLedgerId: number): void {
    withTransaction((d) => giveBack(d, userId, spendLedgerId, 'gateway_upstream_failed'));
    resyncAiQuota(userId);
}

// ---------------------------------------------------------------------------
// 跨设备文件传输（dev-board#251）
// ---------------------------------------------------------------------------
//
// 这两个函数不是网关自己的调用路径——调用方是官网新增的窄权限内部记账口
// （app/api/internal/transfer/route.ts），代云后端（同机 Spring 服务）按 accountId
// 扣/退 transfer 一种计价项，见设计 §2.4。结构照抄 chargeAfterSuccess/refundCharge：
// 自己开一个 withTransaction，事务提交之后再 resyncAiQuota。
//
// 与 chargeAfterSuccess 的关键差异：那边「服务已经交付，扣不满也要扣到 0」，
// 因为上游已经付过费了；这边计费发生在 B 机真正传字节**之前**（PULL 建行即扣费，
// 等 B 上传），余额不够就该硬拒，不能先扣到 0 再让用户去交付一份收不回钱的传输。
// spendCredits 本身在余额不足时就会抛 InsufficientCreditsError 并回滚整个事务，
// 这正是我们要的语义，不用像 chargeAfterSuccess 那样手动算 min(owed, available)。

export interface ChargeTransferInput {
    userId: string;
    /** 客户端（云后端转述的 B 机声明值）传输字节数，只进审计 meta，不参与计价——
     *  计价在路由层用 creditsFor 已经按 service_pricing 算完并作为 credits 传入。 */
    bytes: number;
    /** 本次要扣的 Credits（分），路由层已按 transfer/relay 定价算好。 */
    credits: number;
    /** exactPrice 行：精确应扣额。credits 仍是向上取整的整分，作为余额闸。 */
    exact?: Dec;
    /** 幂等键：同一个键已经扣过、且没退过，就返回原来那一笔。扣完、还没记下结果时进程退出，重试也不会再扣；退过的要重新扣。 */
    idempotencyKey?: string;
    /** 云后端的 requestId，写进 meta，退款时用来核对「退的是哪一笔传输」。 */
    refId: string;
    nowIso?: string;
}

/**
 * 跨设备传输扣费。**硬闸**：余额不足直接抛 `InsufficientCreditsError`（spendCredits
 * 自己抛的），事务整体回滚，不留一分钱悬挂的账。路由层据此回 409 no_credits。
 */
export function chargeTransfer(input: ChargeTransferInput): LedgerEntry {
    if (!Number.isInteger(input.credits) || input.credits <= 0) {
        throw new GatewayError('bad_request', '扣费金额必须为正整数（分）', { refId: input.refId });
    }
    const entry = withTransaction((d) => {
        if (input.idempotencyKey) {
            const done = d
                .prepare(`SELECT * FROM wallet_ledger l WHERE userId = ? AND kind = 'service_spend' AND json_extract(meta, '$.idempotencyKey') = ? AND json_extract(meta, '$.service') = 'transfer'
                    AND json_extract(meta, '$.reversed') IS NULL
                    AND NOT EXISTS (SELECT 1 FROM wallet_ledger r WHERE json_extract(r.meta, '$.refundOf') = l.id)`)
                .get(input.userId, input.idempotencyKey) as Parameters<typeof rowToEntry>[0] | undefined;
            if (done) return rowToEntry(done);
        }
        let amountCents = input.credits;
        let meta: Record<string, unknown> = {
            service: 'transfer', op: 'relay', units: input.bytes / 1024 ** 3, unit: 'gb', bytes: input.bytes, refId: input.refId,
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        };
        if (input.exact) {
            // 余额闸与整分计价时一样：盖不住向上取整的整分就拒，尾数也不记
            const available = getSpendableBalance(input.userId);
            if (available < ceilCents(input.exact)) throw new InsufficientCreditsError(available, ceilCents(input.exact));
            amountCents = addAiCharge(d, input.userId, input.exact);
            meta = { ...meta, chargeExact: decString(input.exact), dueCents: amountCents };
            if (amountCents === 0) return recordZeroSpend(d, input.userId, meta, input.nowIso);
        }
        return spendCredits(d, { userId: input.userId, amountCents, ledgerKind: 'service_spend', meta, nowIso: input.nowIso });
    });

    resyncAiQuota(input.userId);
    return entry;
}

export interface RefundTransferInput {
    userId: string;
    /** chargeTransfer 返回的流水行 id（云后端存作 chargeLedgerId）。 */
    spendLedgerId: number;
}

export interface RefundTransferResult {
    /** false = 这一笔之前已经退过，本次是幂等回放，没有再产生一笔新流水。 */
    refunded: boolean;
    ledgerId: number;
}

/**
 * 跨设备传输退款。原批次原额退回（refundSpend），并把 AI 额度拉回来。
 *
 * **必须自己扎幂等围栏**：`refundSpend` 只按 `meta.lots` 原样退，不认「这笔是不是已经
 * 退过」——重复调用它就是重复退款。TTL 清扫任务与业务失败两条路径都可能各调一次
 * 同一个 ledgerId（设计 §2.1 状态机原话就是「已扣未退才退」），这里查一次
 * `meta.refundOf` 就地拦掉，比指望上层永远不重复调更可靠。
 *
 * accountId 越权顺手挡在这里：spendLedgerId 不属于 userId 一律当成「找不到」，
 * 而不是把别的账户的流水退给调用方声称的这个 userId。
 */
export function refundTransfer(input: RefundTransferInput): RefundTransferResult {
    const result = withTransaction((d) => {
        const original = d
            .prepare('SELECT userId, meta FROM wallet_ledger WHERE id = ?')
            .get(input.spendLedgerId) as { userId: string; meta: string | null } | undefined;
        if (!original || original.userId !== input.userId) {
            throw new GatewayError('bad_request', `找不到属于该账户的流水行：${input.spendLedgerId}`);
        }

        const already = d
            .prepare(`SELECT id FROM wallet_ledger WHERE json_extract(meta, '$.refundOf') = ?`)
            .get(input.spendLedgerId) as { id: number } | undefined;
        if (already) {
            return { refunded: false, ledgerId: already.id };
        }

        if (original.meta && JSON.parse(original.meta).reversed) return { refunded: false, ledgerId: input.spendLedgerId };
        // 退过的扣费不再是有效结果：同一个幂等键再来要重新扣，不能回放那次成功
        d.prepare("UPDATE gateway_request SET status = 'failed', responseJson = NULL WHERE userId = ? AND service = 'transfer' AND spendLedgerId = ?")
            .run(input.userId, input.spendLedgerId);
        return { refunded: true, ledgerId: giveBack(d, input.userId, input.spendLedgerId, 'transfer_refund') };
    });

    resyncAiQuota(input.userId);
    return result;
}

// ---------------------------------------------------------------------------
// 预扣三行账
// ---------------------------------------------------------------------------

export type HoldStatus = 'held' | 'settled' | 'released';

export interface HoldRow {
    taskId: string;
    userId: string;
    service: string;
    op: string;
    holdLedgerId: number;
    estimatedUnits: number;
    upstreamRef: string | null;
    status: HoldStatus;
    createdAt: string;
    holdExpiresAt: string;
    lastPolledAt: string | null;
    settledAt: string | null;
    /** 该服务自己的长任务状态（JSON 字符串）。语音用它存中转 OSS 的 objectKey。 */
    meta: string | null;
}

/** 读 hold.meta。存的不是合法 JSON 就当没有——meta 是清理线索，不该反过来把结算搞崩。 */
export function holdMeta(hold: HoldRow): Record<string, unknown> {
    if (!hold.meta) return {};
    try {
        const parsed = JSON.parse(hold.meta) as unknown;
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

export function findHold(taskId: string, d: Database.Database = getDb()): HoldRow | null {
    const row = d.prepare('SELECT * FROM gateway_hold WHERE taskId = ?').get(taskId) as HoldRow | undefined;
    return row ?? null;
}

/** 同一个请求编号还占着的那笔预扣（建预扣时把编号写进 meta.requestKey）。重试接手时沿用它，不另占一笔。 */
export function findHoldByRequest(userId: string, requestKey: string): HoldRow | null {
    const row = getDb().prepare(`SELECT * FROM gateway_hold WHERE userId = ? AND status = 'held' AND json_valid(meta) AND json_extract(meta, '$.requestKey') = ?`)
        .get(userId, requestKey) as HoldRow | undefined;
    return row ?? null;
}

/** 更新预扣上的状态，并把到期时间从现在重新算起。 */
export function updateHold(taskId: string, patch: Record<string, unknown>, nowMs = Date.now()): void {
    withTransaction((d) => {
        const hold = findHold(taskId, d);
        if (!hold) return;
        d.prepare('UPDATE gateway_hold SET meta = ?, holdExpiresAt = ? WHERE taskId = ?')
            .run(JSON.stringify({ ...holdMeta(hold), ...patch }), new Date(nowMs + getThresholds().holdTtlMinutes * 60_000).toISOString(), taskId);
    });
}

export interface OpenHoldInput {
    userId: string;
    taskId: string;
    pricing: PricingRow;
    /** 客户端申报的估算计量。**只用于预扣，不用于计价。** */
    estimatedUnits: number;
    nowMs: number;
    /**
     * 该服务的长任务状态，与 hold 行**同一条 INSERT 落库**。
     *
     * 不做成事后 UPDATE：中间那个「hold 已存在但还不知道要清理哪个 OSS 对象」的窗口，
     * 正好覆盖了最容易崩的一段（刚扣完钱、还没调上游）。
     */
    meta?: Record<string, unknown>;
}

/**
 * ① hold：把估算额占住，并落一行服务端状态。
 *
 * hold **必须落库**：初稿把释放与结算全挂在桌面主动轮询上，用户合盖笔记本
 * 那笔钱就永久冻结，客服除手工 adjust 无解。落库之后回收任务才有东西可扫。
 */
export function openHold(input: OpenHoldInput): { holdLedgerId: number; heldCents: number } {
    const heldCents = creditsFor(input.pricing, input.estimatedUnits);
    if (heldCents <= 0) {
        throw new GatewayError('bad_request', '预扣金额必须为正', { taskId: input.taskId });
    }
    const nowIso = new Date(input.nowMs).toISOString();
    const expiresIso = new Date(
        input.nowMs + getThresholds().holdTtlMinutes * 60_000
    ).toISOString();

    const result = withTransaction((d) => {
        const available = getSpendableBalance(input.userId);
        if (available < heldCents) {
            throw new GatewayError('no_credits', 'Credits 余额不足，到官网充值后即可继续', {
                balanceCents: available,
                requiredCents: heldCents,
            });
        }
        const entry = spendCredits(d, {
            userId: input.userId,
            amountCents: heldCents,
            ledgerKind: 'service_spend',
            meta: {
                service: input.pricing.service,
                op: input.pricing.op,
                phase: 'hold',
                taskId: input.taskId,
                units: input.estimatedUnits,
                unit: input.pricing.unit,
            },
        });
        d.prepare(
            `INSERT INTO gateway_hold
               (taskId, userId, service, op, holdLedgerId, estimatedUnits, status, createdAt, holdExpiresAt, meta)
             VALUES (?, ?, ?, ?, ?, ?, 'held', ?, ?, ?)`
        ).run(
            input.taskId,
            input.userId,
            input.pricing.service,
            input.pricing.op,
            entry.id,
            input.estimatedUnits,
            nowIso,
            expiresIso,
            input.meta ? JSON.stringify(input.meta) : null
        );
        return { holdLedgerId: entry.id, heldCents };
    });

    resyncAiQuota(input.userId);
    return result;
}

export function attachUpstreamRef(taskId: string, upstreamRef: string): void {
    withTransaction((d) => {
        d.prepare('UPDATE gateway_hold SET upstreamRef = ? WHERE taskId = ?').run(upstreamRef, taskId);
    });
}

export function touchHoldPoll(taskId: string, nowIso = new Date().toISOString()): void {
    withTransaction((d) => {
        d.prepare('UPDATE gateway_hold SET lastPolledAt = ? WHERE taskId = ?').run(nowIso, taskId);
    });
}

export interface SettleResult {
    chargedCents: number;
    shortfallCents: number;
    exactCents?: number;
}

/**
 * ②③ 结算：全额释放预扣，再按上游真实计量重扣。**同一个事务。**
 *
 * 三条路径里最容易被漏掉的是第三条——真实计量大于预扣估算、且余额已经不够补差。
 * 这不需要恶意就会发生：hold 90 分钟之后用户在转写期间把余额花在别处，
 * 结算 95 分钟即撞上。此时**扣到 0、写 shortfall、绝不回滚整笔结算**：
 * 回滚等于「服务交付了、我们向上游付过费了、账面上却什么都没发生」。
 */
export function settleHold(taskId: string, actualUnits: number, pricing: PricingRow): SettleResult {
    const result = withTransaction((d) => {
        const hold = findHold(taskId, d);
        if (!hold) throw new GatewayError('bad_request', `找不到预扣记录：${taskId}`);
        if (hold.status !== 'held') {
            // 幂等：已结算/已释放的重复结算请求直接返回零变更，不抛错。
            return { chargedCents: 0, shortfallCents: 0 };
        }
        const original = d.prepare('SELECT meta FROM wallet_ledger WHERE id = ?').get(hold.holdLedgerId) as { meta: string | null };
        // Legacy holds predate subscriptions and were wallet-funded. New holds retain explicit consent and period.
        const funding: ServiceFunding = (original.meta ? JSON.parse(original.meta).funding : null)
            ?? { periodId: null, weekStart: null, walletAllowed: true };
        refundSpend(d, hold.holdLedgerId, {
            ledgerKind: 'adjust',
            meta: { phase: 'hold_release', taskId },
        });

        const { owedCents, exact, meta } = owedFor(d, hold.userId, pricing, actualUnits);
        const available = getSpendableBalance(hold.userId, new Date().toISOString(), funding);
        const takeCents = acceptsPostpaid(hold.userId,funding) ? owedCents : Math.min(owedCents, available);
        const spendMeta = {
            service: hold.service,
            op: hold.op,
            phase: 'settle',
            taskId,
            units: actualUnits,
            unit: pricing.unit,
            ...meta,
        };
        if (takeCents > 0) {
            spendCredits(d, {
                userId: hold.userId,
                amountCents: takeCents,
                funding,
                delivered: true,
                ledgerKind: 'service_spend',
                meta: spendMeta,
            });
        } else if (exact !== undefined) {
            recordZeroSpend(d, hold.userId, spendMeta);
        }
        if (takeCents < owedCents) {
            writeShortfall(d, {
                userId: hold.userId,
                service: hold.service,
                op: hold.op,
                owedCents,
                takenCents: takeCents,
                taskId,
            });
        }

        d.prepare(
            "UPDATE gateway_hold SET status = 'settled', settledAt = ? WHERE taskId = ?"
        ).run(new Date().toISOString(), taskId);

        return { chargedCents: takeCents, shortfallCents: owedCents - takeCents, ...(exact !== undefined ? { exactCents: exact } : {}) };
    });

    const hold = findHold(taskId);
    if (hold) resyncAiQuota(hold.userId);
    return result;
}

/** ② 只释放不重扣：任务中途失败时走这条，用户不花一分钱。 */
export function releaseHold(taskId: string, reason: string): void {
    const userId = withTransaction((d) => {
        const hold = findHold(taskId, d);
        if (!hold || hold.status !== 'held') return null;
        refundSpend(d, hold.holdLedgerId, {
            ledgerKind: 'adjust',
            meta: { phase: 'hold_release', taskId, reason },
        });
        d.prepare(
            "UPDATE gateway_hold SET status = 'released', settledAt = ? WHERE taskId = ?"
        ).run(new Date().toISOString(), taskId);
        return hold.userId;
    });
    if (userId) resyncAiQuota(userId);
}

/** 某用户尚未结算的预扣总额（分）。账户页据此显示「N Credits 正被一项任务占用」。 */
export function pendingHoldCents(userId: string, d: Database.Database = getDb()): number {
    const rows = d
        .prepare(
            `SELECT -COALESCE(json_extract(l.meta, '$.billedCents'), -l.amountCents) AS amountCents
               FROM gateway_hold h JOIN wallet_ledger l ON l.id = h.holdLedgerId
              WHERE h.userId = ? AND h.status = 'held'`
        )
        .all(userId) as { amountCents: number }[];
    return rows.reduce((sum, r) => sum + Math.abs(r.amountCents), 0);
}

/**
 * 超时回收：把过期仍未结算的 hold 全部释放。
 *
 * 挂在 /api/admin/ai/reconcile（已有的每小时 cron）上，不新开 crontab 条目。
 *
 * 这里**只释放不结算**：判定「上游其实已经完成了」需要各服务自己的查询实现，
 * 而释放对用户永远是安全的一侧——最坏的结果是一次我们已经付过费的转写没收到钱，
 * 好过让用户的钱永久冻结。真正的结算仍走桌面轮询那条正路。
 *
 * 给了 userId 就只处理这一个账户：注销前调用，不等定时任务（lib/account-deletion.ts）。
 */
export function reclaimExpiredHolds(nowIso = new Date().toISOString(), userId: string | null = null): { released: number } {
    const expired = getDb()
        .prepare("SELECT taskId FROM gateway_hold WHERE status = 'held' AND holdExpiresAt < ? AND (? IS NULL OR userId = ?)")
        .all(nowIso, userId, userId) as { taskId: string }[];
    for (const row of expired) {
        releaseHold(row.taskId, 'hold_expired');
    }
    return { released: expired.length };
}
