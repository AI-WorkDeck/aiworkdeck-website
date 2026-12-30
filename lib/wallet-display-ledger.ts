// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getDb } from './db';
import { rowToEntry, type LedgerEntry, type LedgerKind } from './credits';

/**
 * 账户页余额流水展示层聚合（事项 543）。
 *
 * 原始账本（`wallet_ledger`）与桌面端/导出接口（`listLedger`、`/api/account/ledger`）保持逐笔原始记录不变；
 * 仅在账户页展示（`/api/account/wallet`）时，把同一次 AI 使用（`platform_ai` / `web_ai`）的
 * 预扣（`reserve`）、退回（`unreserve` / `release` / `incident_refund`）与实扣（`settle`）合并成一行实际扣费。
 *
 * 不变量：
 * 1. 所有展示行的 `amountCents` 之和与原始账本完全一致（与账户余额对得上）。
 * 2. 尚未结清的 AI 预扣（仅有 `reserve`，尚无退回或结算）标记 `settling: true`（页面显示「结算中」），
 *    金额保持当前已预扣额，保证合计仍与当前余额一致。
 * 3. 已完全退回或不足一分结转（净变动 0 且未扣订阅额度）的 AI 预扣组合不生成 0 元噪声行。
 * 4. 展示行按完成顺序重算连续余额（`balanceAfterCents`），即使并发请求穿插也不会出现余额倒跳。
 */

interface LedgerRow {
    id: number;
    userId: string;
    ts: string;
    kind: LedgerKind;
    amountCents: number;
    balanceAfterCents: number;
    refOrderId: string | null;
    meta: string | null;
}

export interface DisplayLedgerEntry {
    id: number;
    ts: string;
    kind: LedgerKind;
    note?: 'searchPriceCorrection' | 'backgroundModelRefund';
    amountCents: number;
    balanceAfterCents: number;
    subscriptionCents: number;
    /** 本笔记录的后付费净欠款金额（分）；0 表示未记欠款 */
    debtCents: number;
    billedCents: number;
    /** 预扣尚未结清（仅有 reserve，尚无 unreserve/release/incident_refund/settle） */
    settling?: boolean;
}

const MERGEABLE_SERVICES = new Set(['platform_ai', 'web_ai']);
const MERGEABLE_PHASES = new Set(['reserve', 'unreserve', 'settle', 'release', 'incident_refund']);
const REFUND_PHASES = new Set(['unreserve', 'release', 'incident_refund']);

function aiGroupKey(entry: LedgerEntry): { key: string; phase: string } | null {
    const meta = entry.meta;
    if (!meta) return null;
    const service = typeof meta.service === 'string' ? meta.service : '';
    const phase = typeof meta.phase === 'string' ? meta.phase : '';
    const requestId = typeof meta.requestId === 'string' ? meta.requestId : '';
    if (!MERGEABLE_SERVICES.has(service) || !MERGEABLE_PHASES.has(phase) || !requestId) return null;
    return { key: `${service}:${requestId}`, phase };
}

function subCentsOf(entry: LedgerEntry): number {
    const raw = entry.meta?.subscriptionCents;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
}

function debtCentsOf(entry: LedgerEntry): number {
    const raw = entry.meta?.debtCents;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
}

function billedCentsOf(entry: LedgerEntry): number {
    const raw = entry.meta?.billedCents;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : Math.abs(entry.amountCents);
}

function noteOf(entry: LedgerEntry): DisplayLedgerEntry['note'] {
    if (entry.meta?.reason === 'price_correction') return 'searchPriceCorrection';
    if (entry.meta?.reason === 'background_model_refund') return 'backgroundModelRefund';
    return undefined;
}

function isHiddenZeroSpend(entry: LedgerEntry): boolean {
    return entry.amountCents === 0 && (entry.meta?.billedCents ?? 1) === 0 && debtCentsOf(entry) === 0;
}

/** 纯函数：将按 `id ASC` 排列的原始账本行合并为账户页展示行（同样返回 `id ASC` 顺序）。 */
export function mergeLedgerForDisplay(rawAsc: LedgerEntry[]): DisplayLedgerEntry[] {
    if (rawAsc.length === 0) return [];

    // 原始第一行之前的基线余额（新账户恒为 0；存量迁移账户亦能对齐）
    const initialBalance = rawAsc[0].balanceAfterCents - rawAsc[0].amountCents;

    const byId = new Map<number, LedgerEntry>();
    for (const entry of rawAsc) {
        byId.set(entry.id, entry);
    }

    const groups = new Map<string, { entries: LedgerEntry[]; phases: string[]; lastIndex: number }>();
    const items: Array<{ sortIndex: number; kind: 'single'; entry: LedgerEntry } | { sortIndex: number; kind: 'group'; key: string }> = [];

    for (let i = 0; i < rawAsc.length; i++) {
        const entry = rawAsc[i];
        const g = aiGroupKey(entry);
        if (!g) {
            if (!isHiddenZeroSpend(entry)) {
                items.push({ sortIndex: i, kind: 'single', entry });
            }
            continue;
        }
        let bucket = groups.get(g.key);
        if (!bucket) {
            bucket = { entries: [], phases: [], lastIndex: i };
            groups.set(g.key, bucket);
        }
        bucket.entries.push(entry);
        bucket.phases.push(g.phase);
        bucket.lastIndex = i;
    }

    for (const [key, bucket] of groups) {
        items.push({ sortIndex: bucket.lastIndex, kind: 'group', key });
    }
    items.sort((a, b) => a.sortIndex - b.sortIndex);

    const asc: DisplayLedgerEntry[] = [];
    let runningBalance = initialBalance;

    for (const item of items) {
        if (item.kind === 'single') {
            const e = item.entry;
            runningBalance += e.amountCents;
            const note = noteOf(e);
            asc.push({
                id: e.id,
                ts: e.ts,
                kind: e.kind,
                ...(note ? { note } : {}),
                amountCents: e.amountCents,
                balanceAfterCents: runningBalance,
                subscriptionCents: subCentsOf(e),
                debtCents: debtCentsOf(e),
                billedCents: billedCentsOf(e),
            });
            continue;
        }

        const bucket = groups.get(item.key)!;
        let netAmountCents = 0;
        let netSubCents = 0;
        let netDebtCents = 0;
        let hasReserve = false;
        let hasRefund = false;
        let hasSettle = false;
        let reserveEntry: LedgerEntry | undefined;
        let settleEntry: LedgerEntry | undefined;

        for (let i = 0; i < bucket.entries.length; i++) {
            const e = bucket.entries[i];
            const phase = bucket.phases[i];
            netAmountCents += e.amountCents;
            const sub = subCentsOf(e);
            if (REFUND_PHASES.has(phase)) {
                hasRefund = true;
                netSubCents -= sub;
                // 退回行本身没有 debtCents 字段：优先按 refundOf 对应原始预扣行减去，缺省退回首个预扣行
                const directDebt = debtCentsOf(e);
                if (directDebt > 0) {
                    netDebtCents -= directDebt;
                } else {
                    const refundOf = typeof e.meta?.refundOf === 'number' ? e.meta.refundOf : null;
                    const origin = refundOf !== null ? byId.get(refundOf) : reserveEntry;
                    if (origin) netDebtCents -= debtCentsOf(origin);
                }
            } else {
                if (phase === 'reserve') {
                    hasReserve = true;
                    reserveEntry ??= e;
                } else if (phase === 'settle') {
                    hasSettle = true;
                    settleEntry = e;
                }
                netSubCents += sub;
                netDebtCents += debtCentsOf(e);
            }
        }

        const settling = hasReserve && !hasRefund && !hasSettle;
        const subscriptionCents = Math.max(0, netSubCents);
        const debtCents = Math.max(0, netDebtCents);

        // 已退清或不足一分结转（净余额变动、订阅额度、后付费欠款均为 0）：不展示 0 元噪声行
        if (!settling && netAmountCents === 0 && subscriptionCents === 0 && debtCents === 0) {
            continue;
        }

        runningBalance += netAmountCents;
        const lastEntry = bucket.entries[bucket.entries.length - 1];
        const rep = settleEntry ?? reserveEntry ?? lastEntry;
        asc.push({
            id: lastEntry.id,
            ts: rep.ts,
            kind: rep.kind,
            amountCents: netAmountCents,
            balanceAfterCents: runningBalance,
            subscriptionCents,
            debtCents,
            billedCents: Math.abs(netAmountCents) + subscriptionCents + debtCents,
            ...(settling ? { settling: true } : {}),
        });
    }

    return asc;
}

/** 账户页展示用余额流水（新的在前），不影响原始账本与导出接口。 */
export function listDisplayLedger(
    userId: string,
    opts: { limit?: number; offset?: number } = {}
): { entries: DisplayLedgerEntry[]; total: number } {
    const db = getDb();
    const limit = Math.min(Math.max(opts.limit ?? 10, 1), 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const rows = db
        .prepare('SELECT * FROM wallet_ledger WHERE userId = ? ORDER BY id ASC')
        .all(userId) as LedgerRow[];
    const mergedDesc = mergeLedgerForDisplay(rows.map(rowToEntry)).reverse();
    return {
        entries: mergedDesc.slice(offset, offset + limit),
        total: mergedDesc.length,
    };
}
