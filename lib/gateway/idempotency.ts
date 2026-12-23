import { getDb, withTransaction } from '@/lib/db';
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
}

export type ClaimResult =
    /** 本次请求拿到了执行权，可以去调上游 */
    | { kind: 'claimed' }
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
    nowIso = new Date().toISOString()
): ClaimResult {
    return withTransaction((d) => {
        const existing = d
            .prepare('SELECT * FROM gateway_request WHERE userId = ? AND idempotencyKey = ?')
            .get(userId, idempotencyKey) as RequestRow | undefined;

        if (existing) {
            if (existing.status === 'done') {
                const response = existing.responseJson ? JSON.parse(existing.responseJson) : null;
                // 已经扣过费，不能重跑，也不能回一份空结果。旧桌面版只原样显示 bad_request 的文案，换新错误码它们会显示成故障
                if (response?.contentCleared) {
                    throw new GatewayError('bad_request', `结果已过期，请重新发起。同一次操作的结果只保留 ${RESPONSE_KEEP_MINUTES} 分钟，这次没有再扣费`,
                        { reason: 'result_expired' });
                }
                return { kind: 'replay' as const, response };
            }
            if (existing.status === 'in_flight') {
                throw new GatewayError('in_flight', '同一次操作的上一个请求仍在处理中，请稍候', {
                    idempotencyKey,
                });
            }
            // failed：允许重跑，把行改回 in_flight
            d.prepare(
                "UPDATE gateway_request SET status = 'in_flight', service = ?, op = ?, createdAt = ?, completedAt = NULL WHERE id = ?"
            ).run(service, op, nowIso, existing.id);
            return { kind: 'claimed' as const };
        }

        d.prepare(
            `INSERT INTO gateway_request (userId, idempotencyKey, service, op, status, createdAt)
             VALUES (?, ?, ?, ?, 'in_flight', ?)`
        ).run(userId, idempotencyKey, service, op, nowIso);
        return { kind: 'claimed' as const };
    });
}

export function complete(
    userId: string,
    idempotencyKey: string,
    response: unknown,
    spendLedgerId: number | null,
    nowIso = new Date().toISOString()
): void {
    const hasContent = !!response && typeof response === 'object' && 'data' in response;
    const keepUntil = hasContent ? new Date(Date.parse(nowIso) + RESPONSE_KEEP_MINUTES * 60_000).toISOString() : null;
    withTransaction((d) => {
        d.prepare(
            `UPDATE gateway_request
                SET status = 'done', responseJson = ?, spendLedgerId = ?, completedAt = ?, keepUntil = ?
              WHERE userId = ? AND idempotencyKey = ?`
        ).run(JSON.stringify(response ?? null), spendLedgerId, nowIso, keepUntil, userId, idempotencyKey);
    });
    try {
        clearExpiredResponses(nowIso, 50);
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
 * 清空时把旧内容在库文件里也覆盖掉：默认只是把那块空间标成空闲，原文还在文件里，直到被新数据写到。
 * 只在清理这一下打开，别的写入不受影响。必须包在事务外面。
 */
export function overwritingOldContent<T>(fn: () => T): T {
    const d = getDb();
    d.pragma('secure_delete = ON');
    try {
        return fn();
    } finally {
        d.pragma('secure_delete = OFF');
    }
}

/** 清掉已过保留时间的返回内容。每小时的对账任务调用，每次写入也顺带清一点。 */
export function clearExpiredResponses(nowIso = new Date().toISOString(), limit = 5000): { cleared: number } {
    return overwritingOldContent(() => withTransaction((d) => {
        const rows = d.prepare('SELECT id, responseJson FROM gateway_request WHERE keepUntil <= ? LIMIT ?').all(nowIso, limit) as
            { id: number; responseJson: string | null }[];
        const update = d.prepare('UPDATE gateway_request SET responseJson = ?, keepUntil = NULL WHERE id = ?');
        for (const r of rows) update.run(r.responseJson && withoutContent(r.responseJson), r.id);
        return { cleared: rows.length };
    }));
}

export function fail(
    userId: string,
    idempotencyKey: string,
    nowIso = new Date().toISOString()
): void {
    withTransaction((d) => {
        d.prepare(
            `UPDATE gateway_request
                SET status = 'failed', completedAt = ?
              WHERE userId = ? AND idempotencyKey = ?`
        ).run(nowIso, userId, idempotencyKey);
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
    olderThanIso: string
): { reclaimed: number } {
    const res = withTransaction((d) =>
        d
            .prepare(
                "UPDATE gateway_request SET status = 'failed', completedAt = ? WHERE status = 'in_flight' AND createdAt < ?"
            )
            .run(new Date().toISOString(), olderThanIso)
    );
    return { reclaimed: res.changes };
}
