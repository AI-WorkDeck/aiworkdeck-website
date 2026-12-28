import { getDb, withTransaction } from '@/lib/db';
import { pickLangText } from '@/lib/api-locale';
import type { Locale } from '@/i18n-config';
import { siteConfig } from '@/lib/site-config';
import { GatewayError } from './errors';
import { isMcpErrorBody } from './adapters/types';

/**
 * 幂等去重。
 *
 * **为什么必须有**：网关的失败退款只覆盖「我们自己观测到的上游失败」这一侧。
 * 另一侧是「客户端超时了，而服务端其实已经调通上游并扣了费」——桌面端一重试
 * 就是再扣一次钱、再向上游付一次费，两笔在日志里都是成功。
 * 而 OCR、TTS、听悟建任务超过几秒是常态，这不是罕见路径。
 *
 * 形态照 lib/orders.ts 已有的 idempotencyKey / findOrderByIdempotencyKey /
 * markOrderPaid 的 alreadyPaid 语义，不发明新的。
 *
 * 状态机：
 *   (无) --claim--> in_flight --complete--> done      （重复请求回放原响应）
 *                             --fail-----> failed    （重复请求允许重跑）
 *
 * failed 之所以允许重跑：失败的调用没有扣费，也没有交付，重试是用户想要的行为。
 * done 之所以不许重跑：那一笔已经扣过费了。
 *
 * 执行编号（attempt）：每次占用都不一样，就是这一行的 createdAt，同一行上只增不减。
 * 处理太久被回收、又被重试占用之后，旧的那次手里的编号就失效了：它不能再扣款、记结果，也不能把重试标成失败。
 */

export type GatewayRequestStatus = 'in_flight' | 'done' | 'failed';

interface RequestRow {
    id: number;
    userId: string;
    idempotencyKey: string;
    service: string;
    op: string;
    status: GatewayRequestStatus;
    responseJson: string | null;
    spendLedgerId: number | null;
    createdAt: string;
    completedAt: string | null;
    /** 返回内容留到什么时候；没有内容可清的响应（以及已经清空的）是 null */
    keepUntil: string | null;
}

export type ClaimResult =
    /** 本次请求拿到了执行权，可以去调上游。之后扣款、记结果、记失败都要带上 attempt */
    | { kind: 'claimed'; attempt: string }
    /** 同一个键之前已经完成过，直接回放当时的响应 */
    | { kind: 'replay'; response: unknown };

/**
 * 返回内容（响应里的 `data`）留多久，从完成时算。它只为同一次操作的重试服务。
 *
 * 依据：桌面端各版本都是网络失败时立刻带同一个键再试一次，两次各自最长等 60 秒（所有服务里最长的一档，
 * 文字识别、法规检索），键只在内存里。所以从第一次发出起 120 秒后，已经没有客户端在等这份结果，再加 1 分钟余量。
 * 哪个服务的客户端改成等得更久，这里要跟着改。对外文案从这个数生成，不要另写。
 *
 * 语音转写与跨设备传输的响应没有 `data`，不受影响：转写结果每次都现向上游取，传输只有计费信息。
 */
export const RESPONSE_KEEP_MINUTES = 3;

/** 幂等键的格式约束：足够长以避免碰撞，足够短以免被当成注入向量。 */
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export function assertValidKey(key: string | null | undefined): string {
    if (!key || !KEY_PATTERN.test(key)) {
        throw new GatewayError(
            'bad_request',
            '缺少或格式不合法的 Idempotency-Key（8-128 位字母数字、下划线或连字符）'
        );
    }
    return key;
}

/**
 * 已完成的那一次当时的响应。所有回放都走这里：编号当时用在别的服务或操作上就拒绝；
 * 内容已清空、或已经到期只是还没轮到清理，都报「结果已过期」。只读，不改这一行。
 */
function savedResponse(row: RequestRow, service: string, op: string, nowIso: string, lang: Locale): unknown {
    if (row.service !== service || row.op !== op) {
        throw new GatewayError('bad_request', pickLangText(lang,
            '这个请求编号已经用于另一项操作，请换一个新的编号重新发起。这次没有扣费',
            'This request number was already used for a different operation. Please start again with a new one. You were not charged for this request'),
            { reason: 'key_reused' });
    }
    const response = row.responseJson ? JSON.parse(row.responseJson) : null;
    // 已经扣过费，不能重跑，也不能回一份空结果。旧桌面版只原样显示 bad_request 的文案，换新错误码它们会显示成故障
    if (response?.contentCleared || (row.keepUntil && row.keepUntil <= nowIso)) {
        throw new GatewayError('bad_request', pickLangText(lang,
            `结果已过期，请重新发起。同一次操作的结果只保留 ${RESPONSE_KEEP_MINUTES} 分钟，这次没有再扣费`,
            `This result has expired. Please start again. Results are kept for ${RESPONSE_KEEP_MINUTES} minutes only, and you were not charged again`),
            { reason: 'result_expired' });
    }
    return response;
}

const inFlightError = (idempotencyKey: string, lang: Locale) => new GatewayError('in_flight', pickLangText(lang,
    '同一次操作的上一个请求仍在处理中，请稍候', 'The previous request for this operation is still being processed. Please wait'), { idempotencyKey });

/**
 * 尝试占用一个幂等键。
 *
 * 并发安全靠 (userId, idempotencyKey) 的唯一索引 + `withTransaction` 的 BEGIN IMMEDIATE：
 * 两个并发请求里只有一个能插进去，另一个读到 in_flight 行并被回 409。
 */
export function claim(
    userId: string,
    idempotencyKey: string,
    service: string,
    op: string,
    nowIso = new Date().toISOString(),
    lang: Locale = siteConfig.defaultLocale
): ClaimResult {
    return withTransaction((d) => {
        const existing = d
            .prepare('SELECT * FROM gateway_request WHERE userId = ? AND idempotencyKey = ?')
            .get(userId, idempotencyKey) as RequestRow | undefined;

        if (existing) {
            if (existing.status === 'done') {
                return { kind: 'replay' as const, response: savedResponse(existing, service, op, nowIso, lang) };
            }
            if (existing.status === 'in_flight') {
                throw inFlightError(idempotencyKey, lang);
            }
            // failed：允许重跑，把行改回 in_flight。时间至少比上一次晚 1 毫秒，执行编号才不会重复
            const attempt = new Date(Math.max(Date.parse(nowIso), Date.parse(existing.createdAt) + 1)).toISOString();
            d.prepare(
                "UPDATE gateway_request SET status = 'in_flight', service = ?, op = ?, createdAt = ?, completedAt = NULL WHERE id = ?"
            ).run(service, op, attempt, existing.id);
            return { kind: 'claimed' as const, attempt };
        }

        d.prepare(
            `INSERT INTO gateway_request (userId, idempotencyKey, service, op, status, createdAt)
             VALUES (?, ?, ?, ?, 'in_flight', ?)`
        ).run(userId, idempotencyKey, service, op, nowIso);
        return { kind: 'claimed' as const, attempt: nowIso };
    });
}

/** 同一个编号之前已经完成过，就返回当时的响应；没有就返回 null，由调用方按新的一次处理。只读，不占编号。 */
export function findCompleted(userId: string, idempotencyKey: string, service: string, op: string, lang: Locale = siteConfig.defaultLocale): { response: unknown } | null {
    const row = findRequest(userId, idempotencyKey);
    return row?.status === 'done' ? { response: savedResponse(row, service, op, new Date().toISOString(), lang) } : null;
}

/** 这一次执行还作数吗：没被回收，也没被重试接手。要和扣款同时成立的，在扣款的事务里查。 */
export function isCurrent(userId: string, idempotencyKey: string, attempt: string): boolean {
    const row = findRequest(userId, idempotencyKey);
    return row?.status === 'in_flight' && row.createdAt === attempt;
}

/** 这一次之后还没有别的执行接手（自己可能已被回收）。只有这时才能退掉这个编号占着的预扣。 */
export function isLatest(userId: string, idempotencyKey: string, attempt: string): boolean {
    return findRequest(userId, idempotencyKey)?.createdAt === attempt;
}

/** 这一次执行已经不作数。在扣款的事务里抛出，让扣款一起撤销。 */
export class SupersededError extends Error {
    constructor() { super('This attempt was reclaimed or replaced by a retry'); this.name = 'SupersededError'; }
}

/**
 * 这一次执行没成时，该回什么：同一个编号已有付过费的结果就还给它；否则，不作数的说明现状，其余按真实原因报错。
 */
export function resultInstead(userId: string, idempotencyKey: string, service: string, op: string, error: unknown, lang: Locale): { response: unknown } {
    const completed = findCompleted(userId, idempotencyKey, service, op, lang);
    if (completed) return completed;
    if (!(error instanceof SupersededError)) throw error;
    if (findRequest(userId, idempotencyKey)?.status === 'in_flight') throw inFlightError(idempotencyKey, lang);
    throw new GatewayError('upstream_failed', pickLangText(lang, '这次处理时间太长，已经作废，没有扣费，请重试',
        'This request took too long and was cancelled. You were not charged. Please try again'), { reason: 'attempt_expired' });
}

/**
 * 记下「已完成」和结果。必须在扣款的事务里调用（通用服务见 lib/gateway/spend.ts 的 chargeAfterSuccess）。
 * 返回 false = 这一次执行已经不作数，什么都没记，调用方要让扣款一起撤销。
 */
export function markDone(
    userId: string,
    idempotencyKey: string,
    attempt: string,
    response: unknown,
    spendLedgerId: number | null,
    nowIso = new Date().toISOString()
): boolean {
    const hasContent = !!response && typeof response === 'object' && 'data' in response;
    const keepUntil = hasContent ? new Date(Date.parse(nowIso) + RESPONSE_KEEP_MINUTES * 60_000).toISOString() : null;
    return withTransaction((d) =>
        d.prepare(
            `UPDATE gateway_request
                SET status = 'done', responseJson = ?, spendLedgerId = ?, completedAt = ?, keepUntil = ?
              WHERE userId = ? AND idempotencyKey = ? AND status = 'in_flight' AND createdAt = ?`
        ).run(JSON.stringify(response ?? null), spendLedgerId, nowIso, keepUntil, userId, idempotencyKey, attempt)
    ).changes > 0;
}

/** 写入后顺带清一点。必须在事务提交之后调用；清理出错只记日志。 */
export function clearSomeExpired(nowIso = new Date().toISOString()): void {
    try {
        clearExpiredResponses(nowIso, 50, 2_000_000);
    } catch (e) {
        // 这一笔已经记好，顺带清理失败不能让调用方以为没记上而退款；下次写入或对账任务会再清
        console.error('[gateway] clearing expired responses failed', e instanceof Error ? e.message : e);
    }
}

/**
 * 去掉响应里的返回内容，留下计费信息。上游报错却扣了费的对账（lib/gateway/failed-charges.ts）原先要读正文，
 * 这里先记下判定结果。
 */
export function withoutContent(responseJson: string): string {
    const { data, ...rest } = JSON.parse(responseJson) as { data?: { raw?: unknown } | null };
    const failed = typeof data?.raw === 'string' && isMcpErrorBody(data.raw);
    return JSON.stringify({ ...rest, contentCleared: true, ...(failed ? { upstreamError: true } : {}) });
}

/**
 * 清空时把旧内容覆盖成零，而不是只把那块空间标成空闲。覆盖先写进写前日志，由每晚的备份脚本
 * （scripts/backup-db.mjs）并回主文件；站点进程里不做，那一步是同步的，遇到读事务会卡住所有请求。
 * 只在清理这一下打开，用完恢复原值。必须包在事务外面。
 */
export function overwritingOldContent<T>(fn: () => T): T {
    const d = getDb();
    const before = d.pragma('secure_delete', { simple: true });
    d.pragma('secure_delete = ON');
    try {
        return fn();
    } finally {
        d.pragma(`secure_delete = ${before}`);
    }
}

/**
 * 清掉已过保留时间的返回内容，一次一批：行数与正文总字节都封顶（至少一行），不长时间占着写锁。
 * 站点进程每分钟调用，每次写入顺带清一点，每小时的对账任务兜底。
 */
export function clearExpiredResponses(nowIso = new Date().toISOString(), limit = 200, maxBytes = 8_000_000): { cleared: number } {
    return overwritingOldContent(() => withTransaction((d) => {
        const due = d.prepare('SELECT id, octet_length(responseJson) AS bytes FROM gateway_request WHERE keepUntil <= ? ORDER BY keepUntil LIMIT ?').all(nowIso, limit) as
            { id: number; bytes: number | null }[];
        const read = d.prepare('SELECT responseJson FROM gateway_request WHERE id = ?');
        const update = d.prepare('UPDATE gateway_request SET responseJson = ?, keepUntil = NULL WHERE id = ?');
        const skip = d.prepare('UPDATE gateway_request SET keepUntil = NULL WHERE id = ?');
        let cleared = 0, bytes = 0;
        for (const r of due) {
            bytes += r.bytes ?? 0;
            if (cleared > 0 && bytes > maxBytes) break;
            const { responseJson } = read.get(r.id) as { responseJson: string | null };
            try {
                update.run(responseJson && withoutContent(responseJson), r.id);
            } catch (e) {
                // 看不懂的行不再排队，免得每次都卡在它上面；留给人看。日志里不写内容
                skip.run(r.id);
                console.error(`[gateway] could not clear the response of request ${r.id}:`, e instanceof Error ? e.name : 'error');
            }
            cleared++;
        }
        return { cleared };
    }));
}

/** 记失败，同编号可以重跑。这一次执行已经不作数时什么都不改。 */
export function fail(
    userId: string,
    idempotencyKey: string,
    attempt: string,
    nowIso = new Date().toISOString()
): void {
    withTransaction((d) => {
        d.prepare(
            `UPDATE gateway_request
                SET status = 'failed', completedAt = ?
              WHERE userId = ? AND idempotencyKey = ? AND status = 'in_flight' AND createdAt = ?`
        ).run(nowIso, userId, idempotencyKey, attempt);
    });
}

/** 仅供测试与回收任务：读一行。 */
export function findRequest(userId: string, idempotencyKey: string): RequestRow | null {
    const row = getDb()
        .prepare('SELECT * FROM gateway_request WHERE userId = ? AND idempotencyKey = ?')
        .get(userId, idempotencyKey) as RequestRow | undefined;
    return row ?? null;
}

/**
 * 清扫卡在 in_flight 的行：进程在调上游的过程中被杀掉会留下这种行，
 * 而它会把同一个幂等键永久锁死在 409。超过阈值一律降级为 failed（允许重跑）。
 *
 * 阈值取所有服务里最长的那个超时上限再放宽一倍，避免把真的还在跑的请求判死。
 */
export function reclaimStaleInFlight(
    olderThanIso: string,
    userId: string | null = null
): { reclaimed: number } {
    const res = withTransaction((d) =>
        d
            .prepare(
                "UPDATE gateway_request SET status = 'failed', completedAt = ? WHERE status = 'in_flight' AND createdAt < ? AND (? IS NULL OR userId = ?)"
            )
            .run(new Date().toISOString(), olderThanIso, userId, userId)
    );
    return { reclaimed: res.changes };
}
