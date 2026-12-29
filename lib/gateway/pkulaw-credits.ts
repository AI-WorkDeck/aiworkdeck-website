// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import crypto from 'crypto';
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
 *    同一轮故障只发一次提醒、不反复轰炸；后续有平台请求成功返回有效结果时，关闭本轮并写一条
 *    `pkulaw_credits_recovered`（已恢复）记录（若本轮曾发过告警邮件，同步补发一封已恢复通知）。
 * 2. **事前预警（免费余额查询）**：调用北大法宝官方 0 积分账户接口
 *    `POST https://apim-gateway.pkulaw.com/pkulaw-account/mcp`（tool `get_points_balance`，
 *    见 `@pkulaw/mcp-cli` 0.4.2 内置清单），供成本台账定时刷新并触发低余额预警。
 *
 * 隐私与安全硬红线：
 * - 审计记录与告警邮件一律**不带**用户的检索内容、请求参数、原始上游响应体或任何密钥/Token。
 * - 只记事件时间、本轮次数、受影响的固定网关 op 名与轮次编号。
 */

export const PKULAW_ACCOUNT_MCP_URL = 'https://apim-gateway.pkulaw.com/pkulaw-account/mcp';
export const PKULAW_BALANCE_TOOL = 'get_points_balance';
/** 默认低余额预警底线（积分）：约 200 次基础法条检索（25 积分/次）或 40 次语义检索（125 积分/次）。 */
export const DEFAULT_PKULAW_LOW_BALANCE_POINTS = 5_000;

export const AUDIT_EXHAUSTED = 'pkulaw_credits_exhausted';
export const AUDIT_RECOVERED = 'pkulaw_credits_recovered';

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
    /** 最近一轮发出告警邮件的时间（ISO）；未发过为 null */
    alertedAt: string | null;
    /** 最近一轮恢复时间（ISO）；仍在故障中为 null */
    recoveredAt: string | null;
}

interface ExhaustedDetail {
    roundId: string;
    firstSeenAt: string;
    lastSeenAt: string;
    count: number;
    lastOp: string;
    alertedAt: string | null;
    recoveredAt: string | null;
}

/** 进程内去重：防止并发请求在同一毫秒内重复触发同一轮告警邮件。 */
const inFlightAlertRounds = new Set<string>();
const pendingNotifications = new Set<Promise<unknown>>();

function trackNotification(p: Promise<unknown>): void {
    pendingNotifications.add(p);
    void p.finally(() => pendingNotifications.delete(p)).catch(() => undefined);
}

/** 仅供测试：等待当前已派发的告警/恢复邮件异步流程结束。 */
export async function waitForPkulawNotifications(): Promise<void> {
    while (pendingNotifications.size > 0) {
        await Promise.allSettled([...pendingNotifications]);
    }
}

/** 仅供测试：清空进程内并发防重集合。 */
export function resetPkulawAlertStateForTests(): void {
    inFlightAlertRounds.clear();
}

export function pkulawLowBalanceFloorPoints(env: Record<string, string | undefined> = process.env): number {
    const raw = (env.PKULAW_LOW_BALANCE_POINTS ?? '').trim();
    if (!raw) return DEFAULT_PKULAW_LOW_BALANCE_POINTS;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : DEFAULT_PKULAW_LOW_BALANCE_POINTS;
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
    // 先尝试整体或内嵌 JSON 对象解析（法宝常见形态：`Error from MCP server: {"code":900001,"message":"法宝 MCP 积分不足..."}`）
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
 * 覆盖全部已知形态：
 * - 非 200 HTTP 正文含 `{"code":900001,...}` 或 900001
 * - HTTP 200 裸网关错误 `{"code":900001,"message":"..."}`
 * - JSON-RPC `error` 对象（`error.code === 900001` 或 `error.message` 内嵌 900001）
 * - MCP `result`（无论 `isError` 是否为 true，只要 `structuredContent` 或 `content[].text` 含结构化 900001 错误）
 * - SSE `data:` 包装的以上任意形态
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
// 故障记录、内部通知与恢复
// ---------------------------------------------------------------------------

function parseDetail(raw: string): ExhaustedDetail | null {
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
            recoveredAt: typeof d.recoveredAt === 'string' ? d.recoveredAt : null,
        };
    } catch {
        return null;
    }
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
            recoveredAt: null,
        };
    }
    let totalCount = 0;
    let latest: ExhaustedDetail | null = null;
    for (const r of rows) {
        const d = parseDetail(r.detail);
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
            recoveredAt: null,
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
        recoveredAt: latest.recoveredAt,
    };
}

function formatBjTime(iso: string): string {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return iso;
    return new Date(ms + 8 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ') + ' (北京时间)';
}

async function sendExhaustedAlertMail(rowId: number, detail: ExhaustedDetail, nowIso: string): Promise<void> {
    const to = process.env.AWD_COST_ALERT_EMAIL || '';
    if (!to) return;
    if (inFlightAlertRounds.has(detail.roundId)) return;
    inFlightAlertRounds.add(detail.roundId);
    try {
        const subject = `[${brandName('zh')}] 北大法宝平台积分不足（900001），法条检索已中断`;
        const text =
            `平台渠道调用北大法宝返回 900001（积分不足），当前用户侧法条与案例检索不可用（本次及后续失败均未向用户扣费）。\n\n` +
            `- 首次发生：${formatBjTime(detail.firstSeenAt)}\n` +
            `- 最近发生：${formatBjTime(detail.lastSeenAt)}\n` +
            `- 本轮已发生次数：${detail.count}\n` +
            `- 最近触发接口：pkulaw/${detail.lastOp}\n\n` +
            `请尽快前往 https://mcp.pkulaw.com/console 查看并补充积分。同一轮故障不会重复发送提醒，待检索恢复正常后将自动记录已恢复。\n` +
            `（可在官网后台「成本台账」查看实时状态。）\n`;
        const result = await deliver({ kind: 'alert', to, subject, text });
        if (!result.ok) return;
        withTransaction((db) => {
            const row = db
                .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
                .get(rowId, AUDIT_EXHAUSTED) as { detail: string } | undefined;
            if (!row) return;
            const current = parseDetail(row.detail);
            if (!current || current.roundId !== detail.roundId || current.alertedAt) return;
            current.alertedAt = nowIso;
            db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(current), rowId);
        });
    } catch {
        // 告警邮件失败不影响主请求路径，也不抛未处理异常
    } finally {
        inFlightAlertRounds.delete(detail.roundId);
    }
}

async function sendRecoveredMail(
    recoveredRowId: number,
    info: { roundId: string; firstSeenAt: string; lastSeenAt: string; count: number; recoveredAt: string; recoveryOp: string }
): Promise<void> {
    const to = process.env.AWD_COST_ALERT_EMAIL || '';
    if (!to) return;
    try {
        const subject = `[${brandName('zh')}] 北大法宝平台积分已恢复`;
        const text =
            `平台渠道调用北大法宝已恢复正常，法条与案例检索恢复可用。\n\n` +
            `- 故障开始：${formatBjTime(info.firstSeenAt)}\n` +
            `- 最后一次 900001：${formatBjTime(info.lastSeenAt)}\n` +
            `- 本轮累计受影响次数：${info.count}\n` +
            `- 恢复时间：${formatBjTime(info.recoveredAt)}\n` +
            `- 恢复验证接口：pkulaw/${info.recoveryOp}\n`;
        const result = await deliver({ kind: 'alert', to, subject, text });
        if (!result.ok) return;
        withTransaction((db) => {
            const row = db
                .prepare('SELECT detail FROM admin_audit WHERE id = ? AND action = ?')
                .get(recoveredRowId, AUDIT_RECOVERED) as { detail: string } | undefined;
            if (!row) return;
            try {
                const parsed = JSON.parse(row.detail) as Record<string, unknown>;
                parsed.recoveryAlertedAt = info.recoveredAt;
                db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(parsed), recoveredRowId);
            } catch {
                // ignore
            }
        });
    } catch {
        // 恢复通知失败不影响主路径
    }
}

/**
 * 记下一次 900001（积分不足），并在本轮尚未成功通知时异步发出内部告警邮件。
 * 注意：`op` 仅限固定网关操作名，严禁传入用户查询或密钥。
 */
export function recordPkulawCreditsExhausted(op: string, nowIso = new Date().toISOString()): PkulawCreditsAlertStatus {
    const { rowId, detail, shouldNotify } = withTransaction((db) => {
        const latest = db
            .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
            .get(AUDIT_EXHAUSTED) as { id: number; detail: string } | undefined;
        const parsed = latest ? parseDetail(latest.detail) : null;

        if (latest && parsed && parsed.recoveredAt === null) {
            const next: ExhaustedDetail = {
                ...parsed,
                lastSeenAt: nowIso,
                count: parsed.count + 1,
                lastOp: op,
            };
            db.prepare('UPDATE admin_audit SET ts = ?, detail = ? WHERE id = ?').run(
                nowIso,
                JSON.stringify(next),
                latest.id
            );
            return { rowId: latest.id, detail: next, shouldNotify: next.alertedAt === null };
        }

        const fresh: ExhaustedDetail = {
            roundId: crypto.randomUUID(),
            firstSeenAt: nowIso,
            lastSeenAt: nowIso,
            count: 1,
            lastOp: op,
            alertedAt: null,
            recoveredAt: null,
        };
        const res = db
            .prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)')
            .run(nowIso, AUDIT_EXHAUSTED, JSON.stringify(fresh));
        return { rowId: Number(res.lastInsertRowid), detail: fresh, shouldNotify: true };
    });

    if (shouldNotify) {
        trackNotification(sendExhaustedAlertMail(rowId, detail, nowIso));
    }
    return getPkulawCreditsAlertStatus();
}

/**
 * 当平台渠道法宝检索重新成功（units > 0）时调用。
 * 若当前存在未恢复的 900001 故障轮次，关闭该轮、写一条 `pkulaw_credits_recovered` 记录，
 * 并在本轮曾发过告警邮件时发一封「已恢复」通知；无活跃故障时直接返回 false。
 */
export function recordPkulawCreditsRecovered(op: string, nowIso = new Date().toISOString()): boolean {
    const recovered = withTransaction((db) => {
        const latest = db
            .prepare('SELECT id, detail FROM admin_audit WHERE action = ? ORDER BY id DESC LIMIT 1')
            .get(AUDIT_EXHAUSTED) as { id: number; detail: string } | undefined;
        const parsed = latest ? parseDetail(latest.detail) : null;
        if (!latest || !parsed || parsed.recoveredAt !== null) return null;

        const closed: ExhaustedDetail = { ...parsed, recoveredAt: nowIso };
        db.prepare('UPDATE admin_audit SET detail = ? WHERE id = ?').run(JSON.stringify(closed), latest.id);

        const recDetail = {
            roundId: closed.roundId,
            firstSeenAt: closed.firstSeenAt,
            lastSeenAt: closed.lastSeenAt,
            count: closed.count,
            recoveredAt: nowIso,
            recoveryOp: op,
        };
        const res = db
            .prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)')
            .run(nowIso, AUDIT_RECOVERED, JSON.stringify(recDetail));
        return {
            recoveredRowId: Number(res.lastInsertRowid),
            shouldNotify: closed.alertedAt !== null || inFlightAlertRounds.has(closed.roundId),
            info: recDetail,
        };
    });

    if (!recovered) return false;
    if (recovered.shouldNotify) {
        trackNotification(sendRecoveredMail(recovered.recoveredRowId, recovered.info));
    }
    return true;
}

// ---------------------------------------------------------------------------
// 免费余额查询：pkulaw-account/mcp get_points_balance（0 积分消耗）
// ---------------------------------------------------------------------------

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
    'total_points',
    'totalPoints',
    'points',
];

function parseNumeric(v: unknown): number | null {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return Math.round(v);
    if (typeof v === 'string') {
        const cleaned = v.replace(/,/g, '').trim();
        if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
            const n = Number(cleaned);
            if (Number.isFinite(n) && n >= 0) return Math.round(n);
        }
    }
    return null;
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
        // 非纯 JSON，尝试文本提取（例如「当前可用积分：5000」或「可用积分为 0」）
    }
    const m = /(?:可用积分|剩余积分|当前积分|积分余额|points_balance|available_points|balance)\s*[：:=为是]?\s*([0-9][0-9,]*(?:\.\d+)?)/i.exec(trimmed);
    if (m) return parseNumeric(m[1]);
    return null;
}

/** 从 pkulaw-account/mcp 的 JSON-RPC/SSE 响应解析剩余积分（整数）。 */
export function parsePkulawBalanceResponse(rawText: string): number {
    const objs = parseCandidateObjects(rawText);
    for (const obj of objs) {
        if (!obj || typeof obj !== 'object') continue;
        const m = obj as Record<string, unknown>;
        if (m.error) {
            const msg = typeof (m.error as { message?: unknown }).message === 'string'
                ? (m.error as { message: string }).message
                : 'JSON-RPC error';
            throw new Error(`pkulaw-account 返回错误：${msg.slice(0, 120)}`);
        }
        const result = m.result as Record<string, unknown> | undefined;
        if (result && typeof result === 'object') {
            if (result.isError === true) {
                throw new Error('pkulaw-account 工具调用返回 isError=true');
            }
            if (result.structuredContent !== undefined) {
                const n = extractPointsFromObject(result.structuredContent);
                if (n !== null) return n;
            }
            if (Array.isArray(result.content)) {
                for (const part of result.content) {
                    if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
                        const n = extractPointsFromText((part as { text: string }).text);
                        if (n !== null) return n;
                    }
                }
            }
        }
        const direct = extractPointsFromObject(m);
        if (direct !== null) return direct;
    }
    throw new Error('无法从 pkulaw-account/mcp 响应中解析积分余额');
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
 * 调用北大法宝 0 积分账户接口查询当前剩余积分（不消耗积分）。
 * 凭证未配置时直接抛错，不发网络请求；错误信息绝不带密钥。
 */
export async function fetchPkulawPointsBalance(token = getVendorConfig().pkulawToken): Promise<number> {
    if (!token) {
        throw new Error('未配置北大法宝凭证（GW_PKULAW_TOKEN）');
    }
    const signal = AbortSignal.timeout(15_000);
    const call = (name: string) => accountRpc(token, 'tools/call', { name, arguments: {} }, signal);
    const raw = await call(PKULAW_BALANCE_TOOL);
    if (!/Unknown tool/i.test(raw)) {
        return parsePkulawBalanceResponse(raw);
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
        return parsePkulawBalanceResponse(await call(matches[0]));
    }
    throw new Error('pkulaw-account/mcp 未找到 get_points_balance 工具');
}
