// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { getDb, withTransaction } from '@/lib/db';
import { brandName } from '@/lib/brand';
import { deliver } from '@/lib/mail-transport';
import { getVendorConfig } from './config';

/**
 * 北大法宝平台渠道积分状态监控与低余额查询（dev-board#1926 / 事项 849）。
 *
 * 两层防护：
 * 1. **实时兜底（900001 积分不足）**：平台渠道收到上游返回 900001 时，原子记入 `admin_audit`，
 *    并通过既有内部邮件通道（`AWD_COST_ALERT_EMAIL` + `lib/mail-transport.ts`）通知维护者。
 *    - 跨轮限频：同一站 6 小时内最多发 1 封「积分不足（900001）」提醒，避免反复刷屏；
 *    - 失败补发：首封发信失败或发信前服务重启时，挂到现有 60 秒定时器按退避自动补发；
 *    - 恢复有据：单次检索成功不算已恢复，必须通过免费余额查询确认未冻结且可用积分高于提醒底线，
 *      才会关闭故障轮、写 1 条 `pkulaw_credits_recovered` 并对已发出过告警的轮次发 1 封「已恢复」。
 * 2. **事前预警与故障核验（免费余额查询）**：调用北大法宝官方 0 积分账户接口
 *    `POST https://apim-gateway.pkulaw.com/pkulaw-account/mcp`（tool `get_points_balance`，
 *    见 `@pkulaw/mcp-cli` 0.4.2 内置清单）。平时仅随每日成本台账刷新（每天 1 次），
 *    仅在活跃 900001 故障期间允许由 60 秒定时器每小时最多查 1 次，绝不更密、绝不做自动签到。
 *
 * 隐私与安全硬红线：
 * - 审计记录、错误信息与告警邮件一律**不带**用户的检索内容、请求参数、原始上游响应体或任何密钥/Token。
 * - 只记事件时间、本轮次数、受影响的固定网关 op 名、余额整数与轮次编号。
 */

export const PKULAW_ACCOUNT_MCP_URL = 'https://apim-gateway.pkulaw.com/pkulaw-account/mcp';
export const PKULAW_BALANCE_TOOL = 'get_points_balance';
/** 默认低余额预警底线（积分）：约 200 次基础法条检索（25 积分/次）或 40 次语义检索（125 积分/次）。 */
export const DEFAULT_PKULAW_LOW_BALANCE_POINTS = 5_000;
/** 跨轮限频：同一站 6 小时内最多发送 1 封「用完」提醒。 */
export const PKULAW_EXHAUSTED_COOLDOWN_MS = 6 * 60 * 60 * 1000;
/** 故障期间免费余额查询最小间隔：每小时最多 1 次；平时不通过 60 秒定时器查询。 */
export const PKULAW_RECOVERY_PROBE_INTERVAL_MS = 60 * 60 * 1000;
/** 发信失败退避阶梯（1m / 2m / 4m / 8m / 15m / 30m 封顶），兼顾 10 分钟内补发成功与不轰炸发信接口。 */
export const PKULAW_ALERT_RETRY_BACKOFF_MS = [60_000, 120_000, 240_000, 480_000, 900_000, 1_800_000] as const;

export const AUDIT_EXHAUSTED = 'pkulaw_credits_exhausted';
export const AUDIT_RECOVERED = 'pkulaw_credits_recovered';

export interface PkulawBalanceInfo {
    /** 可用积分（允许为负；负数或 0 按已用尽处理） */
    availablePoints: number;
    /** 账户是否已冻结（冻结时即使 availablePoints > 0 也不可用） */
    frozen: boolean;
    /** 是否已用尽（availablePoints <= 0） */
    exhausted: boolean;
}

export interface PkulawCreditsAlertStatus {
    /** 当前是否处于积分用尽（900001）未恢复状态 */
    active: boolean;
    /** 最近一轮故障编号 */
    roundId: string | null;
    /** 最近一轮首次发生时间（ISO） */
    firstSeenAt: string | null;
    /** 最近一次收到 900001 的时间（ISO） */
    lastSeenAt: string | null;
    /** 最近一轮累计收到 900001 的次数 */
    count: number;
    /** 历史各轮累计收到 900001 的总次数 */
    totalCount: number;
    /** 最近一次命中的网关 op（白名单操作名，不含用户输入） */
    lastOp: string | null;
    /** 最近一轮发出告警邮件的时间（ISO）；未发成功为 null */
    alertedAt: string | null;
    /** 最近一轮发信尝试次数 */
    alertAttempts: number;
    /** 下次允许重试发信时间（ISO）；无待补发时为 null */
    nextAlertRetryAt: string | null;
    /** 最近一次未发出的原因（如 busy / not_configured / throttled_6h） */
    lastAlertError: string | null;
    /** 最近一次故障期余额核验时间（ISO） */
    lastBalanceCheckAt: string | null;
    /** 最近一轮恢复时间（ISO）；仍在故障中为 null */
    recoveredAt: string | null;
    /** 确认恢复时查到的可用积分 */
    recoveredBalance: number | null;
}

interface ExhaustedDetail {
    roundId: string;
    firstSeenAt: string;
    lastSeenAt: string;
    count: number;
    lastOp: string;
    alertedAt: string | null;
    alertAttempts: number;
    nextAlertRetryAt: string | null;
    lastAlertError: string | null;
    lastBalanceCheckAt: string | null;
    recoveredAt: string | null;
    recoveredBalance: number | null;
}

interface RecoveredDetail {
    roundId: string;
    firstSeenAt: string;
    lastSeenAt: string;
    count: number;
    recoveredAt: string;
    recoveredBalance: number;
    floorPoints: number;
    shouldNotify: boolean;
    recoveryAlertedAt: string | null;
    recoveryAlertAttempts: number;
    nextRecoveryRetryAt: string | null;
    lastRecoveryError: string | null;
}

interface RuntimeState {
    inFlightAlertRounds: Set<string>;
    inFlightRecoveryRounds: Set<string>;
    pendingNotifications: Set<Promise<unknown>>;
    inFlightBalanceProbe: boolean;
}

/**
 * 进程内防重态挂在 globalThis：instrumentation.ts 与各路由可能位于不同的打包产物，
 * 必须共用同一份运行态，避免 60 秒定时器与请求路径并发重复发信或并发查余额。
 */
const GLOBAL_STATE_KEY = Symbol.for('awd.pkulawCreditsMonitorState');

function runtimeState(): RuntimeState {
    const g = globalThis as Record<symbol, RuntimeState | undefined>;
    if (!g[GLOBAL_STATE_KEY]) {
        g[GLOBAL_STATE_KEY] = {
            inFlightAlertRounds: new Set<string>(),
            inFlightRecoveryRounds: new Set<string>(),
            pendingNotifications: new Set<Promise<unknown>>(),
            inFlightBalanceProbe: false,
        };
    }
    return g[GLOBAL_STATE_KEY]!;
}

function trackNotification(p: Promise<unknown>): void {
    const pending = runtimeState().pendingNotifications;
    pending.add(p);
    void p.finally(() => pending.delete(p)).catch(() => undefined);
}

/** 仅供测试：等待当前已派发的告警/恢复邮件异步流程结束。 */
export async function waitForPkulawNotifications(): Promise<void> {
    const pending = runtimeState().pendingNotifications;
    while (pending.size > 0) {
        await Promise.allSettled([...pending]);
    }
}

/** 仅供测试：清空进程内并发防重集合（模拟服务重启）。 */
export function resetPkulawAlertStateForTests(): void {
    const s = runtimeState();
    s.inFlightAlertRounds.clear();
    s.inFlightRecoveryRounds.clear();
    s.inFlightBalanceProbe = false;
}

export function pkulawLowBalanceFloorPoints(env: Record<string, string | undefined> = process.env): number {
    const raw = (env.PKULAW_LOW_BALANCE_POINTS ?? '').trim();
    if (!raw) return DEFAULT_PKULAW_LOW_BALANCE_POINTS;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : DEFAULT_PKULAW_LOW_BALANCE_POINTS;
}

function backoffDelayMs(attemptNumber: number): number {
    const idx = Math.max(0, Math.min(attemptNumber - 1, PKULAW_ALERT_RETRY_BACKOFF_MS.length - 1));
    return PKULAW_ALERT_RETRY_BACKOFF_MS[idx];
}

// ---------------------------------------------------------------------------
// 900001 检测
// ---------------------------------------------------------------------------

function isCode900001(value: unknown): boolean {
    return value === 900001 || value === '900001';
}

function objectHas900001(v: unknown, depth = 0): boolean {
    if (depth > 4 || !v || typeof v !== 'object') return false;
    if (Array.isArray(v)) return v.some((item) => objectHas900001(item, depth + 1));
    const o = v as Record<string, unknown>;
    if (isCode900001(o.code) || isCode900001(o.errorCode) || isCode900001(o.errCode)) return true;
    if (o.error && objectHas900001(o.error, depth + 1)) return true;
    if (o.data && objectHas900001(o.data, depth + 1)) return true;
    return false;
}

function parseCandidateObjects(text: string): unknown[] {
    const rawCandidates: string[] = [text];
    for (const event of text.split(/(?:\r?\n){2,}/)) {
        const dataLines = event
            .split(/\r?\n/)
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
        rawCandidates.push(...dataLines);
        if (dataLines.length > 1) rawCandidates.push(dataLines.join('\n'));
    }
    const parsed: unknown[] = [];
    for (const c of rawCandidates) {
        if (!c) continue;
        try {
            const v = JSON.parse(c) as unknown;
            if (Array.isArray(v)) parsed.push(...v);
            else if (v && typeof v === 'object') parsed.push(v);
        } catch {
            // 非 JSON，忽略
        }
    }
    return parsed;
}

function stringHasStructured900001(s: string, inErrorContext: boolean): boolean {
    if (!s.includes('900001')) return false;
    const jsonStart = s.indexOf('{');
    const jsonEnd = s.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
        try {
            const embedded = JSON.parse(s.slice(jsonStart, jsonEnd + 1)) as unknown;
            if (objectHas900001(embedded)) return true;
        } catch {
            // 继续正则判断
        }
    }
    if (/"(?:code|errorCode|errCode)"\s*:\s*"?900001"?/.test(s)) return true;
    if (inErrorContext && /\b900001\b/.test(s)) return true;
    return false;
}

/**
 * 判断法宝上游响应是否属于 900001（积分不足）。
 *
 * 普通法条/案例正文里偶然出现数字 `900001` 不会误判（非错误上下文下要求结构化 code 字段）。
 */
export function isPkulawCreditsExhausted(text: string, httpStatus?: number): boolean {
    if (!text || !text.includes('900001')) return false;
    const isHttpError = httpStatus !== undefined && (httpStatus < 200 || httpStatus >= 300);

    const objs = parseCandidateObjects(text);
    for (const obj of objs) {
        if (!obj || typeof obj !== 'object') continue;
        const m = obj as Record<string, unknown>;
        if (objectHas900001(m)) return true;

        const err = m.error as Record<string, unknown> | undefined;
        if (err && typeof err === 'object') {
            if (typeof err.message === 'string' && stringHasStructured900001(err.message, true)) return true;
        }

        const result = m.result as Record<string, unknown> | undefined;
        if (result && typeof result === 'object') {
            const isError = result.isError === true;
            if (result.structuredContent && objectHas900001(result.structuredContent)) return true;
            if (Array.isArray(result.content)) {
                for (const part of result.content) {
                    if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
                        if (stringHasStructured900001((part as { text: string }).text, isError || isHttpError)) {
                            return true;
                        }
                    }
                }
            }
        }
    }

    return stringHasStructured900001(text, isHttpError);
}

// ---------------------------------------------------------------------------
// 故障记录、跨轮限频、退避补发与有据恢复
// ---------------------------------------------------------------------------

function parseExhaustedDetail(raw: string): ExhaustedDetail | null {
    try {
        const d = JSON.parse(raw) as Partial<ExhaustedDetail>;
        if (typeof d.roundId !== 'string' || typeof d.lastSeenAt !== 'string' || typeof d.count !== 'number') {
            return null;
        }
        return {
            roundId: d.roundId,
            firstSeenAt: typeof d.firstSeenAt === 'string' ? d.firstSeenAt : d.lastSeenAt,
            lastSeenAt: d.lastSeenAt,
            count: d.count,
            lastOp: typeof d.lastOp === 'string' ? d.lastOp : 'unknown',
            alertedAt: typeof d.alertedAt === 'string' ? d.alertedAt : null,
            alertAttempts: typeof d.alertAttempts === 'number' && Number.isFinite(d.alertAttempts) ? d.alertAttempts : 0,
            nextAlertRetryAt: typeof d.nextAlertRetryAt === 'string' ? d.nextAlertRetryAt : null,
            lastAlertError: typeof d.lastAlertError === 'string' ? d.lastAlertError : null,
            lastBalanceCheckAt: typeof d.lastBalanceCheckAt === 'string' ? d.lastBalanceCheckAt : null,
            recoveredAt: typeof d.recoveredAt === 'string' ? d.recoveredAt : null,
            recoveredBalance: typeof d.recoveredBalance === 'number' && Number.isFinite(d.recoveredBalance) ? d.recoveredBalance : null,
        };
    } catch {
        return null;
    }
}

function parseRecoveredDetail(raw: string): RecoveredDetail | null {
    try {
        const d = JSON.parse(raw) as Partial<RecoveredDetail>;
        if (typeof d.roundId !== 'string' || typeof d.recoveredAt !== 'string') return null;
        return {
            roundId: d.roundId,
            firstSeenAt: typeof d.firstSeenAt === 'string' ? d.firstSeenAt : d.recoveredAt,
            lastSeenAt: typeof d.lastSeenAt === 'string' ? d.lastSeenAt : d.recoveredAt,
            count: typeof d.count === 'number' ? d.count : 0,
            recoveredAt: d.recoveredAt,
            recoveredBalance: typeof d.recoveredBalance === 'number' ? d.recoveredBalance : 0,
            floorPoints: typeof d.floorPoints === 'number' ? d.floorPoints : DEFAULT_PKULAW_LOW_BALANCE_POINTS,
            shouldNotify: d.shouldNotify === true,
            recoveryAlertedAt: typeof d.recoveryAlertedAt === 'string' ? d.recoveryAlertedAt : null,
            recoveryAlertAttempts:
                typeof d.recoveryAlertAttempts === 'number' && Number.isFinite(d.recoveryAlertAttempts)
                    ? d.recoveryAlertAttempts
                    : 0,
            nextRecoveryRetryAt: typeof d.nextRecoveryRetryAt === 'string' ? d.nextRecoveryRetryAt : null,
            lastRecoveryError: typeof d.lastRecoveryError === 'string' ? d.lastRecoveryError : null,
        };
    } catch {
        return null;
    }
}

/** 查询本站最近一次成功发出「用完（900001）」告警邮件的时间戳（跨轮持久化）。 */
function latestExhaustedAlertedAtMs(db: Database.Database): number | null {
    const rows = db
        .prepare('SELECT detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 20')
        .all(AUDIT_EXHAUSTED) as { detail: string }[];
    let best: number | null = null;
    for (const r of rows) {
        const d = parseExhaustedDetail(r.detail);
        if (!d?.alertedAt) continue;
        const ms = Date.parse(d.alertedAt);
        if (Number.isFinite(ms) && (best === null || ms > best)) best = ms;
    }
    return best;
}

function cooldownReleaseMs(db: Database.Database, nowMs: number): number | null {
    const lastAlert = latestExhaustedAlertedAtMs(db);
    if (lastAlert === null) return null;
    const until = lastAlert + PKULAW_EXHAUSTED_COOLDOWN_MS;
    return until > nowMs ? until : null;
}

export function getPkulawCreditsAlertStatus(): PkulawCreditsAlertStatus {
    const db = getDb();
    const rows = db
        .prepare('SELECT id, ts, detail FROM admin_audit WHERE action = ? ORDER BY id DESC')
        .all(AUDIT_EXHAUSTED) as { id: number; ts: string; detail: string }[];
    if (rows.length === 0) {
        return {
            active: false,
            roundId: null,
            firstSeenAt: null,
            lastSeenAt: null,
            count: 0,
            totalCount: 0,
            lastOp: null,
            alertedAt: null,
            alertAttempts: 0,
            nextAlertRetryAt: null,
            lastAlertError: null,
            lastBalanceCheckAt: null,
            recoveredAt: null,
            recoveredBalance: null,
        };
    }
    let totalCount = 0;
    let latest: ExhaustedDetail | null = null;
    for (const r of rows) {
        const d = parseExhaustedDetail(r.detail);
        if (!d) continue;
        totalCount += d.count;
        if (!latest) latest = d;
    }
    if (!latest) {
        return {
            active: false,
            roundId: null,
            firstSeenAt: null,
            lastSeenAt: null,
            count: 0,
            totalCount: 0,
            lastOp: null,
            alertedAt: null,
            alertAttempts: 0,
            nextAlertRetryAt: null,
            lastAlertError: null,
            lastBalanceCheckAt: null,
            recoveredAt: null,
            recoveredBalance: null,
        };
    }
    return {
        active: latest.recoveredAt === null,
        roundId: latest.roundId,
        firstSeenAt: latest.firstSeenAt,
        lastSeenAt: latest.lastSeenAt,
        count: latest.count,
        totalCount,
        lastOp: latest.lastOp,
        alertedAt: latest.alertedAt,
        alertAttempts: latest.alertAttempts,
        nextAlertRetryAt: latest.nextAlertRetryAt,
        lastAlertError: latest.lastAlertError,
        lastBalanceCheckAt: latest.lastBalanceCheckAt,
        recoveredAt: latest.recoveredAt,
        recoveredBalance: latest.recoveredBalance,
    };
}

function formatBjTime(iso: string): string {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return iso;
    return new Date(ms + 8 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ') + ' (北京时间)';
}

function recordExhaustedAlertFailure(rowId: number, roundId: string, reason: string, nowMs: number): void {
    withTransaction((db) => {
        const row = db
            .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
            .get(rowId, AUDIT_EXHAUSTED) as { detail: string } | undefined;
        if (!row) return;
        const current = parseExhaustedDetail(row.detail);
        if (!current || current.roundId !== roundId || current.alertedAt || current.recoveredAt) return;
        const attempts = current.alertAttempts + 1;
        current.alertAttempts = attempts;
        current.lastAlertError = reason;
        current.nextAlertRetryAt = new Date(nowMs + backoffDelayMs(attempts)).toISOString();
        db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(current), rowId);
    });
}

async function sendExhaustedAlertMail(rowId: number, detail: ExhaustedDetail, nowIso: string): Promise<boolean> {
    const state = runtimeState();
    const nowMs = Date.parse(nowIso);
    if (state.inFlightAlertRounds.has(detail.roundId)) return false;

    // 跨轮 6 小时限频闸（发信前再核一次，防并发漏网）
    const waitUntil = cooldownReleaseMs(getDb(), nowMs);
    if (waitUntil !== null) {
        withTransaction((db) => {
            const row = db
                .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
                .get(rowId, AUDIT_EXHAUSTED) as { detail: string } | undefined;
            if (!row) return;
            const current = parseExhaustedDetail(row.detail);
            if (!current || current.roundId !== detail.roundId || current.alertedAt || current.recoveredAt) return;
            current.lastAlertError = 'throttled_6h';
            current.nextAlertRetryAt = new Date(waitUntil).toISOString();
            db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(current), rowId);
        });
        return false;
    }

    const to = process.env.AWD_COST_ALERT_EMAIL || '';
    if (!to) {
        recordExhaustedAlertFailure(rowId, detail.roundId, 'not_configured', nowMs);
        return false;
    }

    state.inFlightAlertRounds.add(detail.roundId);
    try {
        const subject = `[${brandName('zh')}] 北大法宝平台积分不足（900001），法条检索已中断`;
        const text =
            `平台渠道调用北大法宝返回 900001（积分不足），当前用户侧法条与案例检索不可用（本次及后续失败均未向用户扣费）。\n\n` +
            `- 首次发生：${formatBjTime(detail.firstSeenAt)}\n` +
            `- 最近发生：${formatBjTime(detail.lastSeenAt)}\n` +
            `- 本轮已发生次数：${detail.count}\n` +
            `- 最近触发接口：pkulaw/${detail.lastOp}\n\n` +
            `请尽快前往 https://mcp.pkulaw.com/console 查看并补充积分。同一站 6 小时内不会重复发送同类提醒；待通过免费余额查询确认可用积分高于底线后将自动记录并通知已恢复。\n` +
            `（可在官网后台「成本台账」查看实时状态。）\n`;
        const result = await deliver({ kind: 'alert', to, subject, text });
        if (!result.ok) {
            recordExhaustedAlertFailure(rowId, detail.roundId, result.reason, nowMs);
            return false;
        }
        withTransaction((db) => {
            const row = db
                .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
                .get(rowId, AUDIT_EXHAUSTED) as { detail: string } | undefined;
            if (!row) return;
            const current = parseExhaustedDetail(row.detail);
            if (!current || current.roundId !== detail.roundId || current.alertedAt) return;
            current.alertedAt = nowIso;
            current.alertAttempts = current.alertAttempts + 1;
            current.nextAlertRetryAt = null;
            current.lastAlertError = null;
            db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(current), rowId);
        });
        return true;
    } catch {
        recordExhaustedAlertFailure(rowId, detail.roundId, 'exception', nowMs);
        return false;
    } finally {
        state.inFlightAlertRounds.delete(detail.roundId);
    }
}

function recordRecoveryAlertFailure(recoveredRowId: number, roundId: string, reason: string, nowMs: number): void {
    withTransaction((db) => {
        const row = db
            .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
            .get(recoveredRowId, AUDIT_RECOVERED) as { detail: string } | undefined;
        if (!row) return;
        const current = parseRecoveredDetail(row.detail);
        if (!current || current.roundId !== roundId || current.recoveryAlertedAt) return;
        const attempts = current.recoveryAlertAttempts + 1;
        current.recoveryAlertAttempts = attempts;
        current.lastRecoveryError = reason;
        current.nextRecoveryRetryAt = new Date(nowMs + backoffDelayMs(attempts)).toISOString();
        db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(current), recoveredRowId);
    });
}

async function sendRecoveredMail(recoveredRowId: number, detail: RecoveredDetail, nowIso: string): Promise<boolean> {
    const state = runtimeState();
    const nowMs = Date.parse(nowIso);
    if (state.inFlightRecoveryRounds.has(detail.roundId)) return false;

    const to = process.env.AWD_COST_ALERT_EMAIL || '';
    if (!to) {
        recordRecoveryAlertFailure(recoveredRowId, detail.roundId, 'not_configured', nowMs);
        return false;
    }

    state.inFlightRecoveryRounds.add(detail.roundId);
    try {
        const subject = `[${brandName('zh')}] 北大法宝平台积分已恢复`;
        const text =
            `已通过北大法宝免费余额查询确认账户未冻结且可用积分高于提醒底线，平台法条与案例检索恢复正常。\n\n` +
            `- 故障开始：${formatBjTime(detail.firstSeenAt)}\n` +
            `- 最后一次 900001：${formatBjTime(detail.lastSeenAt)}\n` +
            `- 本轮累计受影响次数：${detail.count}\n` +
            `- 确认恢复时间：${formatBjTime(detail.recoveredAt)}\n` +
            `- 当前可用积分：${detail.recoveredBalance} 点（提醒底线 ${detail.floorPoints} 点）\n`;
        const result = await deliver({ kind: 'alert', to, subject, text });
        if (!result.ok) {
            recordRecoveryAlertFailure(recoveredRowId, detail.roundId, result.reason, nowMs);
            return false;
        }
        withTransaction((db) => {
            const row = db
                .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
                .get(recoveredRowId, AUDIT_RECOVERED) as { detail: string } | undefined;
            if (!row) return;
            const current = parseRecoveredDetail(row.detail);
            if (!current || current.roundId !== detail.roundId || current.recoveryAlertedAt) return;
            current.recoveryAlertedAt = nowIso;
            current.recoveryAlertAttempts = current.recoveryAlertAttempts + 1;
            current.nextRecoveryRetryAt = null;
            current.lastRecoveryError = null;
            db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(current), recoveredRowId);
        });
        return true;
    } catch {
        recordRecoveryAlertFailure(recoveredRowId, detail.roundId, 'exception', nowMs);
        return false;
    } finally {
        state.inFlightRecoveryRounds.delete(detail.roundId);
    }
}

/**
 * 记下一次 900001（积分不足），并在未受 6 小时限频且不在退避窗口时异步发出内部告警邮件。
 * 注意：`op` 仅限固定网关操作名，严禁传入用户查询或密钥。
 */
export function recordPkulawCreditsExhausted(op: string, nowIso = new Date().toISOString()): PkulawCreditsAlertStatus {
    const nowMs = Date.parse(nowIso);
    const { rowId, detail, shouldNotify } = withTransaction((db) => {
        const latest = db
            .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
            .get(AUDIT_EXHAUSTED) as { id: number; detail: string } | undefined;
        const parsed = latest ? parseExhaustedDetail(latest.detail) : null;
        const waitUntil = cooldownReleaseMs(db, nowMs);

        if (latest && parsed && parsed.recoveredAt === null) {
            const next: ExhaustedDetail = {
                ...parsed,
                lastSeenAt: nowIso,
                count: parsed.count + 1,
                lastOp: op,
            };
            const retryDue = next.nextAlertRetryAt === null || Date.parse(next.nextAlertRetryAt) <= nowMs;
            let notify = next.alertedAt === null && retryDue && waitUntil === null;
            if (next.alertedAt === null && waitUntil !== null) {
                next.lastAlertError = 'throttled_6h';
                next.nextAlertRetryAt = new Date(waitUntil).toISOString();
                notify = false;
            }
            db.prepare('UPDATE admin_audit SET ts = ?, detail = ? WHERE id = ?').run(
                nowIso,
                JSON.stringify(next),
                latest.id
            );
            return { rowId: latest.id, detail: next, shouldNotify: notify };
        }

        const fresh: ExhaustedDetail = {
            roundId: crypto.randomUUID(),
            firstSeenAt: nowIso,
            lastSeenAt: nowIso,
            count: 1,
            lastOp: op,
            alertedAt: null,
            alertAttempts: 0,
            nextAlertRetryAt: waitUntil !== null ? new Date(waitUntil).toISOString() : null,
            lastAlertError: waitUntil !== null ? 'throttled_6h' : null,
            lastBalanceCheckAt: null,
            recoveredAt: null,
            recoveredBalance: null,
        };
        const res = db
            .prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)')
            .run(nowIso, AUDIT_EXHAUSTED, JSON.stringify(fresh));
        return { rowId: Number(res.lastInsertRowid), detail: fresh, shouldNotify: waitUntil === null };
    });

    if (shouldNotify) {
        trackNotification(sendExhaustedAlertMail(rowId, detail, nowIso));
    }
    return getPkulawCreditsAlertStatus();
}

/**
 * 依据北大法宝官方免费余额查询结果结束本轮故障或发送「已恢复」通知：
 * - 余额 > 0 且未冻结（`!info.frozen && info.availablePoints > 0`）即结束本轮故障、撤掉后台红条，
 *   避免充回底线以下（如 3000/5000）后本轮永远不结束导致下次用完无即时提醒；
 * - 仅当同时高于提醒底线（`info.availablePoints > floor`）且本轮曾发过告警邮件时，才发送 1 封「已恢复」通知
 *   （低于底线的提醒交由成本台账低余额预警处理）。
 * 单次法条检索成功不再触发恢复。
 */
export function applyPkulawBalanceCheck(
    info: PkulawBalanceInfo,
    nowIso = new Date().toISOString(),
    floor = pkulawLowBalanceFloorPoints()
): { recovered: boolean } {
    const recovered = withTransaction((db) => {
        const latest = db
            .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
            .get(AUDIT_EXHAUSTED) as { id: number; detail: string } | undefined;
        const parsed = latest ? parseExhaustedDetail(latest.detail) : null;
        if (!latest || !parsed || parsed.recoveredAt !== null) return null;

        const canCloseRound = !info.frozen && info.availablePoints > 0;
        if (!canCloseRound) {
            const touched: ExhaustedDetail = { ...parsed, lastBalanceCheckAt: nowIso };
            db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(touched), latest.id);
            return null;
        }

        const aboveFloor = info.availablePoints > floor;
        const closed: ExhaustedDetail = {
            ...parsed,
            lastBalanceCheckAt: nowIso,
            recoveredAt: nowIso,
            recoveredBalance: info.availablePoints,
            nextAlertRetryAt: null,
        };
        db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(closed), latest.id);

        const recDetail: RecoveredDetail = {
            roundId: closed.roundId,
            firstSeenAt: closed.firstSeenAt,
            lastSeenAt: closed.lastSeenAt,
            count: closed.count,
            recoveredAt: nowIso,
            recoveredBalance: info.availablePoints,
            floorPoints: floor,
            shouldNotify: closed.alertedAt !== null && aboveFloor,
            recoveryAlertedAt: null,
            recoveryAlertAttempts: 0,
            nextRecoveryRetryAt: null,
            lastRecoveryError: null,
        };
        const res = db
            .prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)')
            .run(nowIso, AUDIT_RECOVERED, JSON.stringify(recDetail));
        return {
            recoveredRowId: Number(res.lastInsertRowid),
            detail: recDetail,
        };
    });

    if (!recovered) return { recovered: false };
    if (recovered.detail.shouldNotify) {
        trackNotification(sendRecoveredMail(recovered.recoveredRowId, recovered.detail, nowIso));
    }
    return { recovered: true };
}

/** 余额查询失败时更新活跃故障轮的核验时间戳，确保即使持续失败也每小时最多查一次。 */
export function touchPkulawBalanceCheckTimestamp(nowIso = new Date().toISOString()): void {
    withTransaction((db) => {
        const latest = db
            .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
            .get(AUDIT_EXHAUSTED) as { id: number; detail: string } | undefined;
        const parsed = latest ? parseExhaustedDetail(latest.detail) : null;
        if (!latest || !parsed || parsed.recoveredAt !== null) return;
        parsed.lastBalanceCheckAt = nowIso;
        db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(parsed), latest.id);
    });
}

/**
 * 供 60 秒定时器调用：
 * 1. 补发未发成功的「用完」告警（带退避与 6 小时限频，支持服务重启后补发）；
 * 2. 补发未发成功的「已恢复」通知（带退避）；
 * 3. 若当前处于活跃 900001 故障且距上次余额核验（或首次故障）已满 1 小时，发起 1 次 0 积分余额查询。
 *    平时（无活跃故障）绝不查余额。
 */
export async function runPkulawCreditsMaintenance(options?: {
    nowMs?: number;
    onBalanceRefreshed?: (info: PkulawBalanceInfo, nowIso: string) => void;
    onBalanceError?: (message: string, nowIso: string) => void;
}): Promise<{
    exhaustedRetried: boolean;
    recoveryRetried: boolean;
    balanceProbed: boolean;
    recovered: boolean;
}> {
    const nowMs = options?.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let exhaustedRetried = false;
    let recoveryRetried = false;
    let balanceProbed = false;
    let recovered = false;

    const db = getDb();

    // 1) 检查未发成功的活跃「用完」告警（含发信失败退避到期 & 服务重启后未发）
    const activeRow = db
        .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
        .get(AUDIT_EXHAUSTED) as { id: number; detail: string } | undefined;
    const activeDetail = activeRow ? parseExhaustedDetail(activeRow.detail) : null;
    if (activeRow && activeDetail && activeDetail.recoveredAt === null && activeDetail.alertedAt === null) {
        const retryDue = activeDetail.nextAlertRetryAt === null || Date.parse(activeDetail.nextAlertRetryAt) <= nowMs;
        if (retryDue && cooldownReleaseMs(db, nowMs) === null) {
            exhaustedRetried = true;
            await sendExhaustedAlertMail(activeRow.id, activeDetail, nowIso);
        }
    }

    // 2) 检查未发成功的「已恢复」通知（最近 1 条需要发信但尚未发出的恢复记录）
    const recRow = db
        .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
        .get(AUDIT_RECOVERED) as { id: number; detail: string } | undefined;
    const recDetail = recRow ? parseRecoveredDetail(recRow.detail) : null;
    if (recRow && recDetail && recDetail.shouldNotify && recDetail.recoveryAlertedAt === null) {
        const retryDue =
            recDetail.nextRecoveryRetryAt === null || Date.parse(recDetail.nextRecoveryRetryAt) <= nowMs;
        if (retryDue) {
            recoveryRetried = true;
            await sendRecoveredMail(recRow.id, recDetail, nowIso);
        }
    }

    // 3) 仅在活跃故障期间，且距上次余额核验（或首次 900001）满 1 小时后，查一次 0 积分余额
    const state = runtimeState();
    const token = getVendorConfig().pkulawToken;
    if (activeRow && activeDetail && activeDetail.recoveredAt === null && token && !state.inFlightBalanceProbe) {
        const anchorIso = activeDetail.lastBalanceCheckAt ?? activeDetail.firstSeenAt;
        const anchorMs = Date.parse(anchorIso);
        if (Number.isFinite(anchorMs) && nowMs - anchorMs >= PKULAW_RECOVERY_PROBE_INTERVAL_MS) {
            state.inFlightBalanceProbe = true;
            // 先落时间戳，确保即使查询抛错或中途重启也每小时最多查 1 次
            touchPkulawBalanceCheckTimestamp(nowIso);
            balanceProbed = true;
            try {
                const info = await fetchPkulawPointsBalanceInfo(token);
                options?.onBalanceRefreshed?.(info, nowIso);
                const res = applyPkulawBalanceCheck(info, nowIso);
                recovered = res.recovered;
            } catch (e) {
                const rawMsg = e instanceof Error ? e.message : String(e);
                const safeMsg = token ? rawMsg.split(token).join('[redacted]') : rawMsg;
                options?.onBalanceError?.(safeMsg, nowIso);
            } finally {
                state.inFlightBalanceProbe = false;
            }
        }
    }

    return { exhaustedRetried, recoveryRetried, balanceProbed, recovered };
}

// ---------------------------------------------------------------------------
// 免费余额查询：pkulaw-account/mcp get_points_balance（0 积分消耗）
// ---------------------------------------------------------------------------

/**
 * 可用积分字段优先级。
 * 刻意不包含 `total_points` / `totalPoints`：总积分含已用/历史额度，不是当前可用余额。
 */
const BALANCE_FIELD_PRIORITY = [
    'available_points',
    'availablePoints',
    'points_balance',
    'pointsBalance',
    'remaining_points',
    'remainingPoints',
    'balance',
    'available',
    'remaining',
    'points',
];

const FROZEN_BOOL_KEYS = ['frozen', 'isFrozen', 'is_frozen', 'accountFrozen', 'account_frozen'];
const STATUS_KEYS = ['status', 'accountStatus', 'account_status', 'state', 'accountState', 'account_state', 'freezeStatus', 'freeze_status'];
const NOT_FROZEN_RE = /未冻结|没有冻结|非冻结|正常|unfrozen|not[\s_-]*frozen|normal|active/i;
const FROZEN_STATUS_RE = /(?:^|[\s_-])(?:frozen|freeze|suspended|locked|disabled)(?:$|[\s_-])|已?冻结|停用|封禁/i;
const FROZEN_TEXT_RE = /(?:账户|账号|积分(?:账户)?|状态)[^\n。；;]{0,12}(?:已?冻结|被冻结)|\baccount\b[^\n.]{0,20}\bfrozen\b|\bstatus\s*[:=]\s*frozen\b/i;

function parseNumeric(v: unknown): number | null {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
    if (typeof v === 'string') {
        const cleaned = v.replace(/,/g, '').trim();
        if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
            const n = Number(cleaned);
            if (Number.isFinite(n)) return Math.round(n);
        }
    }
    return null;
}

function detectFrozenInObject(v: unknown, depth = 0): boolean {
    if (depth > 4 || !v || typeof v !== 'object') return false;
    if (Array.isArray(v)) return v.some((item) => detectFrozenInObject(item, depth + 1));
    const o = v as Record<string, unknown>;
    for (const k of FROZEN_BOOL_KEYS) {
        if (o[k] === true) return true;
    }
    for (const k of STATUS_KEYS) {
        const val = o[k];
        if (typeof val === 'string' && !NOT_FROZEN_RE.test(val) && FROZEN_STATUS_RE.test(val)) {
            return true;
        }
    }
    for (const nestedKey of ['data', 'account', 'result', 'structuredContent']) {
        if (o[nestedKey] && typeof o[nestedKey] === 'object') {
            if (detectFrozenInObject(o[nestedKey], depth + 1)) return true;
        }
    }
    return false;
}

function detectFrozenInText(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (detectFrozenInObject(parsed)) return true;
    } catch {
        // 非纯 JSON，继续按自然语言判断
    }
    if (NOT_FROZEN_RE.test(trimmed) && !/已冻结|被冻结|\bfrozen\b/i.test(trimmed.replace(NOT_FROZEN_RE, ''))) {
        return false;
    }
    return FROZEN_TEXT_RE.test(trimmed);
}

function extractPointsFromObject(v: unknown, depth = 0): number | null {
    if (depth > 4 || v === null || v === undefined) return null;
    if (typeof v === 'number' || typeof v === 'string') return parseNumeric(v);
    if (Array.isArray(v)) {
        for (const item of v) {
            const n = extractPointsFromObject(item, depth + 1);
            if (n !== null) return n;
        }
        return null;
    }
    if (typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    for (const key of BALANCE_FIELD_PRIORITY) {
        if (key in o) {
            const n = parseNumeric(o[key]);
            if (n !== null) return n;
        }
    }
    for (const nestedKey of ['data', 'account', 'points', 'balance', 'result']) {
        if (o[nestedKey] && typeof o[nestedKey] === 'object') {
            const n = extractPointsFromObject(o[nestedKey], depth + 1);
            if (n !== null) return n;
        }
    }
    return null;
}

function extractPointsFromText(text: string): number | null {
    const trimmed = text.trim();
    if (!trimmed) return null;
    try {
        const parsed = JSON.parse(trimmed) as unknown;
        const n = extractPointsFromObject(parsed);
        if (n !== null) return n;
    } catch {
        // 非纯 JSON，尝试文本提取（例如「当前可用积分：5000」或「可用积分为 -50」）
    }
    const m = /(?:可用积分|剩余积分|当前积分|积分余额|points_balance|available_points|balance)\s*[：:=为是]?\s*(-?[0-9][0-9,]*(?:\.\d+)?)/i.exec(trimmed);
    if (m) return parseNumeric(m[1]);
    return null;
}

/** 从 pkulaw-account/mcp 的 JSON-RPC/SSE 响应解析可用积分与冻结状态。 */
export function parsePkulawBalanceInfo(rawText: string): PkulawBalanceInfo {
    const objs = parseCandidateObjects(rawText);
    let points: number | null = null;
    let frozen = false;

    for (const obj of objs) {
        if (!obj || typeof obj !== 'object') continue;
        const m = obj as Record<string, unknown>;
        if (m.error) {
            const msg = typeof (m.error as { message?: unknown }).message === 'string'
                ? (m.error as { message: string }).message
                : 'JSON-RPC error';
            throw new Error(`pkulaw-account 返回错误：${msg.slice(0, 120)}`);
        }
        if (detectFrozenInObject(m)) frozen = true;
        const result = m.result as Record<string, unknown> | undefined;
        if (result && typeof result === 'object') {
            if (result.isError === true) {
                throw new Error('pkulaw-account 工具调用返回 isError=true');
            }
            if (result.structuredContent !== undefined) {
                if (detectFrozenInObject(result.structuredContent)) frozen = true;
                if (points === null) {
                    const n = extractPointsFromObject(result.structuredContent);
                    if (n !== null) points = n;
                }
            }
            if (Array.isArray(result.content)) {
                for (const part of result.content) {
                    if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
                        const text = (part as { text: string }).text;
                        if (detectFrozenInText(text)) frozen = true;
                        if (points === null) {
                            const n = extractPointsFromText(text);
                            if (n !== null) points = n;
                        }
                    }
                }
            }
        }
        if (points === null) {
            const direct = extractPointsFromObject(m);
            if (direct !== null) points = direct;
        }
    }

    if (points === null) {
        throw new Error('无法从 pkulaw-account/mcp 响应中解析积分余额');
    }
    return {
        availablePoints: points,
        frozen,
        exhausted: points <= 0,
    };
}

/** 兼容入口：仅返回解析到的可用积分（允许为负）。 */
export function parsePkulawBalanceResponse(rawText: string): number {
    return parsePkulawBalanceInfo(rawText).availablePoints;
}

async function accountRpc(
    token: string,
    method: string,
    params: Record<string, unknown>,
    signal: AbortSignal
): Promise<string> {
    const res = await fetch(PKULAW_ACCOUNT_MCP_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', method, params, id: crypto.randomUUID() }),
        signal,
    });
    const text = await res.text();
    if (!res.ok) {
        throw new Error(`pkulaw-account 返回 HTTP ${res.status}`);
    }
    return text;
}

/**
 * 调用北大法宝 0 积分账户接口查询当前可用积分与冻结状态（不消耗积分）。
 * 凭证未配置时直接抛错，不发网络请求；错误信息绝不带密钥。
 */
export async function fetchPkulawPointsBalanceInfo(token = getVendorConfig().pkulawToken): Promise<PkulawBalanceInfo> {
    if (!token) {
        throw new Error('未配置北大法宝凭证（GW_PKULAW_TOKEN）');
    }
    const signal = AbortSignal.timeout(15_000);
    const call = (name: string) => accountRpc(token, 'tools/call', { name, arguments: {} }, signal);
    const raw = await call(PKULAW_BALANCE_TOOL);
    if (!/Unknown tool/i.test(raw)) {
        return parsePkulawBalanceInfo(raw);
    }
    // 若工具名带服务前缀/后缀，通过 0 积分 tools/list 自愈一次
    const listRaw = await accountRpc(token, 'tools/list', {}, signal);
    const objs = parseCandidateObjects(listRaw);
    const tools: string[] = [];
    for (const obj of objs) {
        const list = (obj as { result?: { tools?: unknown } })?.result?.tools;
        if (Array.isArray(list)) {
            for (const t of list) {
                if (t && typeof t === 'object' && typeof (t as { name?: unknown }).name === 'string') {
                    tools.push((t as { name: string }).name);
                }
            }
        }
    }
    const matches = tools.filter(
        (n) => n === PKULAW_BALANCE_TOOL || n.endsWith('.' + PKULAW_BALANCE_TOOL) || n.endsWith('_' + PKULAW_BALANCE_TOOL)
    );
    if (matches.length === 1 && matches[0] !== PKULAW_BALANCE_TOOL) {
        return parsePkulawBalanceInfo(await call(matches[0]));
    }
    throw new Error('pkulaw-account/mcp 未找到 get_points_balance 工具');
}

export async function fetchPkulawPointsBalance(token = getVendorConfig().pkulawToken): Promise<number> {
    return (await fetchPkulawPointsBalanceInfo(token)).availablePoints;
}
