import crypto from 'crypto';
import { promises as fsp } from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';
import { getDb, withTransaction } from '@/lib/db';
import { getCredits, isMgmtConfigured } from '@/lib/openrouter-mgmt';
import { getVendorConfig } from '@/lib/gateway/config';
import { findPricing } from '@/lib/gateway/pricing';
import {
    applyPkulawBalanceCheck,
    fetchPkulawPointsBalanceInfo,
    getPkulawCreditsAlertStatus,
    pkulawLowBalanceFloorPoints,
    runPkulawCreditsMaintenance,
    touchPkulawBalanceCheckTimestamp,
    type PkulawBalanceInfo,
    type PkulawCreditsAlertStatus,
} from '@/lib/gateway/pkulaw-credits';
import { signedForm } from '@/lib/sms-auth';
import { SITE_ID } from '@/lib/site-config';
import { brand, brandName } from '@/lib/brand';
import { deliver } from './mail-transport';

/**
 * 成本台账（dev-board#219）：外部服务的余额、日耗与「还能撑几天」。
 *
 * 它要防的事故只有一个：**用户把钱充进了我们平台，而我们没及时给上游充值，
 * 用户的服务断掉**。所以这里的一切取舍都以「预警可靠」优先于「数字精确」——
 * 日耗是估算、余额可能是手填的旧值，但「快见底了」这个信号必须尽早出现。
 *
 * ## 目录钉在代码里，账目落在库里
 *
 * 哪些服务、什么币种、余额从哪自动拉，这些是**产品事实**，随代码走（CATALOG）；
 * 余额数字、续费日期、预警阈值这些是**账目状态**，落 cost_account 表。
 * 手工 INSERT 一行目录出来的「服务」没有任何取数与推算逻辑对得上它，只能是死行。
 *
 * ## 日耗从哪来（按可信度排序）
 *
 * 1. 手动指定（burnOverrideMinorPerDay）——维护者说了算。
 * 2. OpenRouter 的累计用量差（快照存 total_usage，两点相减除以天数）——上游权威计量。
 * 3. 阿里云按量账单（最近 3 个完整自然日）——包年包月、升配补差这类一次性订单不算日耗，
 *    到期自动续费另行点名提醒。余额降幅分不清「天天花」和「买了一台服务器」，所以排在它后面。
 * 4. 余额快照的降幅和（相邻快照间只累计下降，充值造成的上升不冲抵消耗）。
 * 5. 网关流水推算（wallet_ledger 里 7 天的 units × 采购成本单价）——只覆盖经网关的部分，
 *    国际站的同名消耗、以及不走网关的开销（短信、服务器续费）都不在里面，所以排最后。
 */

export type CostKind = 'prepaid' | 'subscription';
/** POINT/CALL 是「点数/次数」型余额：minor 值就是整数个数，没有小数位 */
export type CostCurrency = 'CNY' | 'USD' | 'POINT' | 'CALL';
export type AutoSource = 'openrouter' | 'aliyun_bss' | 'aliyun_bss_gongfu' | 'pkulaw_account';

export interface CostCatalogEntry {
    service: string;
    name: string;
    kind: CostKind;
    currency: CostCurrency;
    autoSource: AutoSource | null;
    /** wallet_ledger 里映射到这个账户的网关 service 键（用于流水推算日耗） */
    gatewayServices: string[];
    /** 余额底线（minor）：余额到这个数或更低就预警，不管日耗推算还能撑几天 */
    balanceFloorMinor?: number;
    /** 去哪查真实余额 / 去哪充值，给维护者看的一句话 */
    checkHint: string;
}

/**
 * 服务目录。新接一家付费上游时**在这里加一行**（发版行为），别去改库。
 *
 * 两台服务器（阿里云余额、ECS 续费）也在册：它们的续费从阿里云余额里扣，
 * 所以它们的月成本只做分摊展示、不重复计入汇总——阿里云那行的余额降幅已经含了它们。
 */
export const COST_CATALOG: CostCatalogEntry[] = [
    {
        service: 'openrouter',
        name: 'OpenRouter（AI 模型）',
        kind: 'prepaid',
        currency: 'USD',
        autoSource: 'openrouter',
        gatewayServices: [],
        checkHint: '余额与用量自动拉取（Management Key）。充值：openrouter.ai/settings/credits',
    },
    {
        service: 'aliyun',
        name: '阿里云大陆站·资易（短信 / 服务器续费 / 下载 CDN）',
        kind: 'prepaid',
        currency: 'CNY',
        autoSource: 'aliyun_bss',
        gatewayServices: [],
        checkHint: '账户 1376368437491447：短信、ECS 续费、下载桶与 CDN 仍从此余额扣。充值：usercenter2.aliyun.com',
    },
    {
        service: 'aliyun-gongfu',
        name: `阿里云大陆站·${brand.company.shortName?.zh}（百炼 / 听悟 / OCR / 验证码 / OSS）`,
        kind: 'prepaid',
        currency: 'CNY',
        autoSource: 'aliyun_bss_gongfu',
        gatewayServices: ['asr', 'ocr'],
        // 新服务器按流量计费，账户一欠费就断网
        balanceFloorMinor: 30_000,
        checkHint: `账户 1325564230108790（北京${brand.company.shortName?.zh}）：百炼、听悟、OCR、验证码与中转/备份 OSS 从此余额扣。充值：usercenter2.aliyun.com`,
    },
    {
        service: 'pkulaw',
        name: '北大法宝（MCP 点数）',
        kind: 'prepaid',
        currency: 'POINT',
        autoSource: 'pkulaw_account',
        gatewayServices: ['pkulaw'],
        balanceFloorMinor: pkulawLowBalanceFloorPoints(),
        checkHint: '剩余积分通过 pkulaw-account/mcp（get_points_balance，0 积分消耗）自动拉取；充值与明细见 mcp.pkulaw.com 控制台',
    },
    {
        service: 'qichacha',
        name: '企查查（接口次数）',
        kind: 'prepaid',
        currency: 'CALL',
        autoSource: null,
        gatewayServices: ['qichacha'],
        checkHint: '剩余次数看企查查开放平台 / agent.qcc.com 控制台（需手动记录）',
    },
    {
        service: 'bocha',
        name: '博查搜索',
        kind: 'prepaid',
        currency: 'CNY',
        autoSource: null,
        gatewayServices: ['search'],
        checkHint: '余额看博查开放平台控制台（返回 403 通常就是余额见底，需手动记录）',
    },
    {
        service: 'tushare',
        name: 'Tushare（年度订阅）',
        kind: 'subscription',
        currency: 'CNY',
        autoSource: null,
        gatewayServices: ['tushare'],
        checkHint: '按年订阅，到期日看 tushare.pro 个人中心；这里只盯续费日期',
    },
    {
        service: 'server-bj',
        name: '北京 ECS（官网大陆源站 + 云后端）',
        kind: 'subscription',
        currency: 'CNY',
        autoSource: null,
        gatewayServices: [],
        checkHint: '包年包月，续费从阿里云余额扣；到期日看 ECS 控制台。月成本只做分摊展示',
    },
    {
        service: 'server-sg',
        name: '新加坡 ECS（国际站 + 镜像）',
        kind: 'subscription',
        currency: 'CNY',
        autoSource: null,
        gatewayServices: [],
        checkHint: '包年包月（国际站账号），到期日看国际站 ECS 控制台。月成本只做分摊展示',
    },
];

const CATALOG_BY_SERVICE = new Map(COST_CATALOG.map((e) => [e.service, e]));

export function findCatalogEntry(service: string): CostCatalogEntry | null {
    return CATALOG_BY_SERVICE.get(service) ?? null;
}

// ---------------------------------------------------------------------------
// 库表读写
// ---------------------------------------------------------------------------

interface AccountRow {
    service: string;
    balanceMinor: number | null;
    balanceAt: string | null;
    balanceSource: 'auto' | 'manual' | null;
    monthlyCostCents: number | null;
    expiresAt: string | null;
    burnOverrideMinorPerDay: number | null;
    alertDays: number;
    note: string | null;
    billingJson: string | null;
    updatedAt: string;
}

const EMPTY_ROW: Omit<AccountRow, 'service' | 'updatedAt'> = {
    balanceMinor: null,
    balanceAt: null,
    balanceSource: null,
    monthlyCostCents: null,
    expiresAt: null,
    burnOverrideMinorPerDay: null,
    alertDays: 14,
    note: null,
    billingJson: null,
};

function readRow(d: Database.Database, service: string): AccountRow | null {
    const row = d.prepare('SELECT * FROM cost_account WHERE service = ?').get(service) as
        | AccountRow
        | undefined;
    return row ?? null;
}

function ensureRow(d: Database.Database, service: string, nowIso: string): AccountRow {
    const existing = readRow(d, service);
    if (existing) return existing;
    d.prepare('INSERT INTO cost_account (service, alertDays, updatedAt) VALUES (?, 14, ?)').run(
        service,
        nowIso
    );
    return readRow(d, service)!;
}

export interface SnapshotView {
    ts: string;
    balanceMinor: number;
    usageMinor: number | null;
    source: 'auto' | 'manual';
}

/**
 * 记一次余额快照并同步 cost_account 的现值。
 *
 * 自动快照做了去噪：余额没变且距上一条不足 20 小时就不落新行——cron 每天打一次，
 * 但手动点「立即刷新」可能一天点很多次，快照表不该被点成心电图。
 * 手动录入**永远落行**：维护者刚抄来的数字就是要留痕的那种数字。
 */
function recordBalance(
    d: Database.Database,
    service: string,
    balanceMinor: number,
    usageMinor: number | null,
    source: 'auto' | 'manual',
    nowIso: string
): void {
    ensureRow(d, service, nowIso);
    const last = d
        .prepare('SELECT ts, balanceMinor, usageMinor FROM cost_snapshot WHERE service = ? ORDER BY ts DESC LIMIT 1')
        .get(service) as { ts: string; balanceMinor: number; usageMinor: number | null } | undefined;
    const skip =
        source === 'auto' &&
        last &&
        last.balanceMinor === balanceMinor &&
        (last.usageMinor ?? null) === (usageMinor ?? null) &&
        Date.parse(nowIso) - Date.parse(last.ts) < 20 * 3_600_000;
    if (!skip) {
        d.prepare(
            'INSERT INTO cost_snapshot (service, ts, balanceMinor, usageMinor, source) VALUES (?, ?, ?, ?, ?)'
        ).run(service, nowIso, balanceMinor, usageMinor, source);
    }
    d.prepare(
        'UPDATE cost_account SET balanceMinor = ?, balanceAt = ?, balanceSource = ?, updatedAt = ? WHERE service = ?'
    ).run(balanceMinor, nowIso, source, nowIso, service);
}

export interface UpdateCostAccountInput {
    service: string;
    /** 手动录入的当前余额（minor 单位：分 / 美分 / 点 / 次）。undefined = 不动余额 */
    balanceMinor?: number;
    monthlyCostCents?: number | null;
    expiresAt?: string | null;
    burnOverrideMinorPerDay?: number | null;
    alertDays?: number;
    note?: string | null;
    nowIso?: string;
}

export function updateCostAccount(input: UpdateCostAccountInput): void {
    const entry = findCatalogEntry(input.service);
    if (!entry) throw new Error(`未知的成本账户：${input.service}`);
    const nowIso = input.nowIso ?? new Date().toISOString();
    withTransaction((d) => {
        ensureRow(d, input.service, nowIso);
        if (input.balanceMinor !== undefined) {
            recordBalance(d, input.service, input.balanceMinor, null, 'manual', nowIso);
        }
        const sets: string[] = [];
        const args: unknown[] = [];
        const assign = (col: string, value: unknown) => {
            sets.push(`${col} = ?`);
            args.push(value);
        };
        if (input.monthlyCostCents !== undefined) assign('monthlyCostCents', input.monthlyCostCents);
        if (input.expiresAt !== undefined) assign('expiresAt', input.expiresAt);
        if (input.burnOverrideMinorPerDay !== undefined)
            assign('burnOverrideMinorPerDay', input.burnOverrideMinorPerDay);
        if (input.alertDays !== undefined) assign('alertDays', input.alertDays);
        if (input.note !== undefined) assign('note', input.note);
        if (sets.length > 0) {
            assign('updatedAt', nowIso);
            args.push(input.service);
            d.prepare(`UPDATE cost_account SET ${sets.join(', ')} WHERE service = ?`).run(...args);
        }
    });
}

// ---------------------------------------------------------------------------
// 日耗推算
// ---------------------------------------------------------------------------

export type BurnBasis = 'override' | 'usage' | 'payg' | 'snapshots' | 'gateway';

interface BurnEstimate {
    minorPerDay: number;
    basis: BurnBasis;
}

const DAY_MS = 86_400_000;

/** cost_account.billingJson 的形状：阿里云 BSS 账单事实 + 各账户通用的刷新失败记录与法宝冻结状态 */
interface RefreshErrorInfo {
    at: string;
    message: string;
}

interface PkulawAccountStatusMeta {
    frozen: boolean;
    checkedAt: string;
}

interface AliyunBilling {
    at: string;
    /** 最近几个完整自然日（北京时间）的按量付费金额，由近到远，单位分 */
    paygDays: { date: string; minor: number }[];
    /** 开了自动续费的包年包月实例 */
    renewals: { name: string; id: string; endsAt: string }[];
    /** 没开自动续费的包年包月服务器与磁盘（旧数据没有这一项） */
    expiries?: { name: string; id: string; endsAt: string }[];
    refreshError?: RefreshErrorInfo | null;
    pkulawStatus?: PkulawAccountStatusMeta | null;
}

interface AccountMeta extends Partial<AliyunBilling> {
    refreshError?: RefreshErrorInfo | null;
    pkulawStatus?: PkulawAccountStatusMeta | null;
}

const PAYG_DAYS = 3;
/** 账单超过 3 天没刷新成功就不再采信，退回余额降幅推算 */
const BILLING_MAX_AGE_MS = 3 * DAY_MS;

function readAccountMeta(row: AccountRow | null): AccountMeta | null {
    if (!row?.billingJson) return null;
    try {
        const parsed = JSON.parse(row.billingJson) as unknown;
        return parsed && typeof parsed === 'object' ? (parsed as AccountMeta) : null;
    } catch {
        return null;
    }
}

function writeAccountMeta(
    d: Database.Database,
    service: string,
    patch: Partial<AccountMeta>,
    nowIso: string
): void {
    const row = ensureRow(d, service, nowIso);
    const current = readAccountMeta(row) ?? {};
    const next: AccountMeta = { ...current, ...patch };
    if (patch.refreshError === null) delete next.refreshError;
    d.prepare('UPDATE cost_account SET billingJson = ?, updatedAt = ? WHERE service = ?').run(
        JSON.stringify(next),
        nowIso,
        service
    );
}

function recordRefreshError(d: Database.Database, service: string, message: string, nowIso: string): void {
    writeAccountMeta(
        d,
        service,
        { refreshError: { at: nowIso, message: message.slice(0, 200) } },
        nowIso
    );
}

function readBilling(row: AccountRow | null, nowMs: number): AliyunBilling | null {
    const billing = readAccountMeta(row);
    if (!billing || typeof billing.at !== 'string' || !Array.isArray(billing.paygDays)) return null;
    return nowMs - Date.parse(billing.at) <= BILLING_MAX_AGE_MS ? (billing as AliyunBilling) : null;
}

/** 近几日均值与最近一日取大者：用量突然上涨时按新的速度报，不被前两天摊薄 */
function paygBurn(billing: AliyunBilling | null): number | null {
    const days = billing?.paygDays ?? [];
    if (days.length === 0) return null;
    return Math.max(days[0].minor, days.reduce((sum, d) => sum + d.minor, 0) / days.length);
}

/**
 * 从快照时间线推日耗。区间口径 30 天、至少两条快照且跨度过半天——
 * 一天里的两条快照相减放大到「每天」，噪声会大到没法看。
 *
 * 只累计**下降**：充值让余额上升，那不是负消耗；相邻快照间涨了就记 0。
 * 代价是「同一区间里既充了值又消耗了」的那一段会把消耗低估成 0，
 * 快照按天打的话这个窗口最多一天，可接受。
 */
function snapshotBurn(
    d: Database.Database,
    service: string,
    nowMs: number
): { balanceBurn: number | null; usageBurn: number | null } {
    const fromIso = new Date(nowMs - 30 * DAY_MS).toISOString();
    const rows = d
        .prepare(
            'SELECT ts, balanceMinor, usageMinor FROM cost_snapshot WHERE service = ? AND ts >= ? ORDER BY ts ASC'
        )
        .all(service, fromIso) as { ts: string; balanceMinor: number; usageMinor: number | null }[];
    if (rows.length < 2) return { balanceBurn: null, usageBurn: null };
    const first = rows[0];
    const last = rows[rows.length - 1];
    const spanDays = (Date.parse(last.ts) - Date.parse(first.ts)) / DAY_MS;
    if (spanDays < 0.5) return { balanceBurn: null, usageBurn: null };

    let decreases = 0;
    for (let i = 1; i < rows.length; i++) {
        decreases += Math.max(0, rows[i - 1].balanceMinor - rows[i].balanceMinor);
    }
    const balanceBurn = decreases / spanDays;

    let usageBurn: number | null = null;
    if (first.usageMinor !== null && last.usageMinor !== null && last.usageMinor >= first.usageMinor) {
        usageBurn = (last.usageMinor - first.usageMinor) / spanDays;
    }
    return { balanceBurn, usageBurn };
}

/**
 * 从网关流水推日耗（近 7 天）。CNY 账户推**采购成本**（units × costCentsPerUnit），
 * 点数/次数账户推**用量本身**（1 次调用按 1 点/1 次计——法宝的真实点数汇率
 * 我们拿不到，宁可让维护者用「手动指定日耗」覆盖，也不编一个假汇率）。
 */
function gatewayBurn(d: Database.Database, entry: CostCatalogEntry, nowMs: number): number | null {
    if (entry.gatewayServices.length === 0) return null;
    const fromIso = new Date(nowMs - 7 * DAY_MS).toISOString();
    const placeholders = entry.gatewayServices.map(() => '?').join(', ');
    const rows = d
        .prepare(
            `SELECT json_extract(meta, '$.service') AS service,
                    json_extract(meta, '$.op')      AS op,
                    SUM(json_extract(meta, '$.units')) AS units
               FROM wallet_ledger
              WHERE kind = 'service_spend'
                AND ts >= ?
                AND json_extract(meta, '$.service') IN (${placeholders})
                AND (json_extract(meta, '$.phase') IS NULL OR json_extract(meta, '$.phase') = 'settle')
              GROUP BY service, op`
        )
        .all(fromIso, ...entry.gatewayServices) as { service: string; op: string | null; units: number | null }[];
    if (rows.length === 0) return null;

    let total = 0;
    for (const r of rows) {
        const units = r.units ?? 0;
        if (units <= 0) continue;
        if (entry.currency === 'POINT' || entry.currency === 'CALL') {
            total += units;
        } else {
            const pricing = findPricing(r.service, r.op ?? '*', d);
            // 国际站折成美元的行：供应商账户仍按人民币走
            if (pricing) total += units * (pricing.vendorFenPerUnit ?? pricing.costCentsPerUnit);
        }
    }
    return total / 7;
}

function estimateBurn(
    d: Database.Database,
    entry: CostCatalogEntry,
    row: AccountRow | null,
    nowMs: number
): BurnEstimate | null {
    if (row?.burnOverrideMinorPerDay != null) {
        return { minorPerDay: row.burnOverrideMinorPerDay, basis: 'override' };
    }
    const { balanceBurn, usageBurn } = snapshotBurn(d, entry.service, nowMs);
    if (entry.autoSource === 'openrouter' && usageBurn !== null) {
        return { minorPerDay: usageBurn, basis: 'usage' };
    }
    const payg = paygBurn(readBilling(row, nowMs));
    if (payg !== null) return { minorPerDay: payg, basis: 'payg' };
    if (balanceBurn !== null) return { minorPerDay: balanceBurn, basis: 'snapshots' };
    const fromGateway = gatewayBurn(d, entry, nowMs);
    if (fromGateway !== null) return { minorPerDay: fromGateway, basis: 'gateway' };
    return null;
}

// ---------------------------------------------------------------------------
// 汇总视图
// ---------------------------------------------------------------------------

export interface CostAccountView extends CostCatalogEntry {
    balanceMinor: number | null;
    balanceAt: string | null;
    balanceSource: 'auto' | 'manual' | null;
    monthlyCostCents: number | null;
    expiresAt: string | null;
    burnOverrideMinorPerDay: number | null;
    alertDays: number;
    note: string | null;
    /** 估算日耗（minor/天）与推算依据；null = 没有任何依据可推 */
    burnMinorPerDay: number | null;
    burnBasis: BurnBasis | null;
    /** 预付：余额 / 日耗；订阅：距到期日的天数。null = 缺数据算不出 */
    daysLeft: number | null;
    alerting: boolean;
    /** 余额到了 balanceFloorMinor 或更低 */
    belowFloor: boolean;
    /** 预警窗口（alertDays）内将自动续费、或到期后仍未续上的实例；续费从本账户余额扣 */
    renewals: { name: string; id: string; endsAt: string }[];
    /** 自动取数是否已配好（openrouter：Management Key；aliyun：账单子用户 AK；pkulaw：平台 Token） */
    autoConfigured: boolean;
    /** 最近一次自动刷新失败的时间与原因；刷新成功后清空 */
    lastRefreshError: { at: string; message: string } | null;
    /** 预付账户余额 <= 0（含负数），按已用尽处理 */
    balanceExhausted: boolean;
    /** 仅 pkulaw：账户是否已冻结（冻结时有余额也不可用） */
    accountFrozen?: boolean;
    /** 仅 pkulaw：最近一次 900001 积分用尽告警状态 */
    creditAlert?: PkulawCreditsAlertStatus;
    snapshots: SnapshotView[];
}

function autoConfigured(entry: CostCatalogEntry): boolean {
    if (entry.autoSource === 'openrouter') return isMgmtConfigured();
    if (entry.autoSource === 'aliyun_bss') {
        const cfg = getVendorConfig();
        return !!(cfg.billingAccessKeyId && cfg.billingAccessKeySecret);
    }
    if (entry.autoSource === 'aliyun_bss_gongfu') {
        const cfg = getVendorConfig();
        return !!(cfg.billingGongfuAccessKeyId && cfg.billingGongfuAccessKeySecret);
    }
    if (entry.autoSource === 'pkulaw_account') {
        return !!getVendorConfig().pkulawToken;
    }
    return false;
}

export function listCostAccounts(nowMs = Date.now()): CostAccountView[] {
    const d = getDb();
    const pkulawAlert = getPkulawCreditsAlertStatus();
    return COST_CATALOG.map((entry) => {
        const row = readRow(d, entry.service);
        const meta = readAccountMeta(row);
        const burn = estimateBurn(d, entry, row, nowMs);
        const balanceMinor = row?.balanceMinor ?? null;
        const balanceExhausted = entry.kind === 'prepaid' && balanceMinor !== null && balanceMinor <= 0;
        const accountFrozen = entry.service === 'pkulaw' ? Boolean(meta?.pkulawStatus?.frozen) : false;
        const lastRefreshError = meta?.refreshError ?? null;

        let daysLeft: number | null = null;
        if (entry.kind === 'subscription') {
            const expires = row?.expiresAt ? Date.parse(row.expiresAt) : NaN;
            if (Number.isFinite(expires)) daysLeft = (expires - nowMs) / DAY_MS;
        } else if (balanceExhausted) {
            daysLeft = 0;
        } else if (balanceMinor !== null && burn && burn.minorPerDay > 0) {
            daysLeft = balanceMinor / burn.minorPerDay;
        }

        const alertDays = row?.alertDays ?? EMPTY_ROW.alertDays;
        const floorMinor = entry.service === 'pkulaw' ? pkulawLowBalanceFloorPoints() : entry.balanceFloorMinor;
        const belowFloor =
            floorMinor !== undefined && balanceMinor !== null && balanceMinor <= floorMinor;
        const creditExhausted = entry.service === 'pkulaw' && pkulawAlert.active;
        const snapshots = d
            .prepare(
                'SELECT ts, balanceMinor, usageMinor, source FROM cost_snapshot WHERE service = ? ORDER BY ts DESC LIMIT 12'
            )
            .all(entry.service) as SnapshotView[];

        return {
            ...entry,
            ...(floorMinor !== undefined ? { balanceFloorMinor: floorMinor } : {}),
            balanceMinor,
            balanceAt: row?.balanceAt ?? null,
            balanceSource: row?.balanceSource ?? null,
            monthlyCostCents: row?.monthlyCostCents ?? null,
            expiresAt: row?.expiresAt ?? null,
            burnOverrideMinorPerDay: row?.burnOverrideMinorPerDay ?? null,
            alertDays,
            note: row?.note ?? null,
            burnMinorPerDay: burn?.minorPerDay ?? null,
            burnBasis: burn?.basis ?? null,
            daysLeft,
            alerting:
                creditExhausted ||
                accountFrozen ||
                balanceExhausted ||
                belowFloor ||
                (daysLeft !== null && daysLeft <= alertDays),
            belowFloor,
            balanceExhausted,
            lastRefreshError,
            renewals: (readBilling(row, nowMs)?.renewals ?? []).filter(
                (r) => Date.parse(r.endsAt) - nowMs <= alertDays * DAY_MS
            ),
            autoConfigured: autoConfigured(entry),
            ...(entry.service === 'pkulaw' ? { accountFrozen, creditAlert: pkulawAlert } : {}),
            snapshots,
        };
    });
}

/** 近 7 天平台代采明细（按网关 service 聚合）：调用量、采购成本、Credits 实收 */
export interface GatewayCostRow {
    service: string;
    calls: number;
    units: number;
    unit: string | null;
    /** 本站币种（与 chargedCents 同一口径，可直接相减） */
    rawCostCents: number | null;
    /** 供应商账单的币种：人民币分。国际站折成美元的行用原价 */
    vendorCostFen: number | null;
    chargedCents: number;
}

/**
 * 任意 `[from, to)` 窗口内的网关代采明细。
 *
 * 抽出来是给账目公开用的（lib/transparency-auto.ts 要按半年期次取数），
 * `gatewayCostDetail()` 变成它的一个调用点——「近 N 天」。两处共用同一条 SQL
 * 与同一套成本推算：复制一份的话，改了计价规则只改一处，两个界面的数字就会打架。
 *
 * @param toIso 窗口右端（**不含**）。null = 一直到现在。
 */
export function gatewayCostWindow(fromIso: string, toIso: string | null): GatewayCostRow[] {
    const d = getDb();
    const rows = d
        .prepare(
            `SELECT json_extract(meta, '$.service') AS service,
                    json_extract(meta, '$.op')      AS op,
                    json_extract(meta, '$.unit')    AS unit,
                    SUM(json_extract(meta, '$.units')) AS units,
                    COUNT(*)           AS calls,
                    SUM(-amountCents)  AS chargedCents
               FROM wallet_ledger
              WHERE kind = 'service_spend'
                AND ts >= ?
                AND (? IS NULL OR ts < ?)
                AND (json_extract(meta, '$.phase') IS NULL OR json_extract(meta, '$.phase') = 'settle')
              GROUP BY service, op`
        )
        .all(fromIso, toIso, toIso) as {
        service: string | null;
        op: string | null;
        unit: string | null;
        units: number | null;
        calls: number;
        chargedCents: number;
    }[];

    const byService = new Map<string, GatewayCostRow>();
    for (const r of rows) {
        const service = r.service ?? 'other';
        const agg = byService.get(service) ?? {
            service,
            calls: 0,
            units: 0,
            unit: r.unit,
            rawCostCents: 0,
            vendorCostFen: 0,
            chargedCents: 0,
        };
        agg.calls += r.calls;
        agg.units += r.units ?? 0;
        agg.chargedCents += r.chargedCents;
        // 成本单价查不到定价行时整行成本记为未知（null），而不是把查得到的部分加一加
        // 冒充总成本——半个成本比没有成本更会误导毛利判断
        if (agg.rawCostCents !== null) {
            const pricing = r.service ? findPricing(r.service, r.op ?? '*', d) : null;
            agg.rawCostCents = pricing ? agg.rawCostCents + (r.units ?? 0) * pricing.costCentsPerUnit : null;
            agg.vendorCostFen = pricing ? (agg.vendorCostFen ?? 0) + (r.units ?? 0) * (pricing.vendorFenPerUnit ?? pricing.costCentsPerUnit) : null;
        }
        byService.set(service, agg);
    }
    return [...byService.values()].sort((a, b) => b.chargedCents - a.chargedCents);
}

export function gatewayCostDetail(nowMs = Date.now(), days = 7): GatewayCostRow[] {
    return gatewayCostWindow(new Date(nowMs - days * DAY_MS).toISOString(), null);
}

// ---------------------------------------------------------------------------
// 自动取数
// ---------------------------------------------------------------------------

type AliyunAccount = 'primary' | 'gongfu';

/** 阿里云 BSS 只读接口（V1 RPC 签名，与短信同一套配方）。返回 Data */
async function callBss<T>(account: AliyunAccount, action: string, query: Record<string, string> = {}): Promise<T> {
    const vendor = getVendorConfig();
    const cfg = account === 'gongfu'
        ? { billingAccessKeyId: vendor.billingGongfuAccessKeyId, billingAccessKeySecret: vendor.billingGongfuAccessKeySecret }
        : vendor;
    if (!cfg.billingAccessKeyId || !cfg.billingAccessKeySecret) {
        throw new Error(account === 'gongfu'
            ? '未配置账单查询凭证（GW_BILLING_GF_AK_ID / GW_BILLING_GF_AK_SECRET）'
            : '未配置账单查询凭证（GW_BILLING_AK_ID / GW_BILLING_AK_SECRET）');
    }
    const params: Record<string, string> = {
        ...query,
        Action: action,
        Version: '2017-12-14',
        Format: 'JSON',
        AccessKeyId: cfg.billingAccessKeyId,
        SignatureMethod: 'HMAC-SHA1',
        SignatureVersion: '1.0',
        SignatureNonce: crypto.randomUUID(),
        Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const res = await fetch('https://business.aliyuncs.com/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: signedForm(params, cfg.billingAccessKeySecret),
        signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as {
        Code?: string;
        Message?: string;
        Data?: T;
    } | null;
    // BSS 的成功信封：余额接口是 Code:"200"，账单与实例接口是 Code:"Success"；失败时 Code 是错误码字符串（HTTP 状态也非 200）
    if (!res.ok || !json || (json.Code !== '200' && json.Code !== 'Success') || !json.Data) {
        throw new Error(`${action} 失败：${json?.Code ?? res.status} ${json?.Message ?? ''}`.trim());
    }
    return json.Data;
}

/** 可用余额。返回：分 */
async function fetchAliyunBalanceCents(account: AliyunAccount): Promise<number> {
    const data = await callBss<{ AvailableAmount?: string }>(account, 'QueryAccountBalance');
    // 金额是字符串且可能带千分位逗号（"1,234.56"）
    const amount = Number(String(data.AvailableAmount ?? '').replace(/,/g, ''));
    if (!Number.isFinite(amount)) {
        throw new Error(`QueryAccountBalance 返回的金额无法解析：${data.AvailableAmount ?? '(空)'}`);
    }
    return Math.round(amount * 100);
}

const PRODUCT_NAMES: Record<string, string> = {
    ecs: '云服务器 ECS',
    ace_eweb: '轻量应用服务器',
    alimail: '企业邮箱',
};

/** 账单接口只给实例 ID，邮件里要写得出是哪台。表外的实例显示产品名、地域和 ID */
const INSTANCE_NAMES: Record<string, string> = {
    '42613050dcd54240a6ddf7696eeb2ad4': 'gongfu-sg-prod',
    '576409cc9f1341ec9ae4f821c387ad5e': 'wechat-assistants-sg',
    'i-2zebbz0n0u31jndixttv': 'gongfu-icp-bj',
    '6acbc0cb86554436aae3e9197d62aa93': 'primary-sg-relay',
    '2737d2cb8bbd4575a3f1011e16748f55': '新加坡旧机 8.219.94.204',
    'i-2ze5osyniuy9tm7inqqh': 'launch-advisor（北京 8.152.169.44）',
    'i-2ze1eu5m5seolwrk97ga': 'apps-misc-bj',
};

/** 已经有意停掉、等它自然到期的服务器：不提醒。只放确认停用的，写明原因 */
const EXPIRY_IGNORED = new Set([
    'i-j6c32yxnkay2xgg5cneb', // 香港中转 awd-cn-relay，2026-12-22 停机，不续
    'i-2ze5wkc2mmlyec67fol6', // bqt-business-staging，已停机退役，不续
]);

interface AliyunInstance {
    ProductCode?: string;
    InstanceID: string;
    Region?: string;
    RenewStatus?: string;
    EndTime: string;
}

/** 账户下全部包年包月实例 */
async function fetchPrepaidInstances(account: AliyunAccount): Promise<AliyunInstance[]> {
    const all: AliyunInstance[] = [];
    for (let page = 1; ; page++) {
        const data = await callBss<{ TotalCount?: number; InstanceList?: AliyunInstance[] }>(
            account,
            'QueryAvailableInstances',
            { SubscriptionType: 'Subscription', PageNum: String(page), PageSize: '100' }
        );
        const list = data.InstanceList ?? [];
        all.push(...list);
        if (list.length === 0 || all.length >= (data.TotalCount ?? 0)) return all;
    }
}

/** 最近 3 个完整自然日的按量账单 + 包年包月实例的到期日。任一请求失败就整体失败，不拿半份账单推日耗 */
async function fetchAliyunBilling(account: AliyunAccount, nowMs: number): Promise<AliyunBilling> {
    const paygDays: AliyunBilling['paygDays'] = [];
    for (let i = 1; i <= PAYG_DAYS; i++) {
        // 账单日按北京时间切
        const date = new Date(nowMs + 8 * 3_600_000 - i * DAY_MS).toISOString().slice(0, 10);
        const bill = await callBss<{
            Items?: { Item?: { SubscriptionType?: string; PretaxAmount?: number }[] };
        }>(account, 'QueryAccountBill', {
            BillingCycle: date.slice(0, 7),
            BillingDate: date,
            Granularity: 'DAILY',
            IsGroupByProduct: 'true',
            PageSize: '300',
        });
        const amount = (bill.Items?.Item ?? [])
            .filter((x) => x.SubscriptionType === 'PayAsYouGo')
            .reduce((sum, x) => sum + (x.PretaxAmount ?? 0), 0);
        paygDays.push({ date, minor: Math.round(amount * 100) });
    }
    const instances = await fetchPrepaidInstances(account);
    const view = (x: AliyunInstance) => ({
        name: [INSTANCE_NAMES[x.InstanceID], PRODUCT_NAMES[x.ProductCode ?? ''] ?? x.ProductCode ?? '未知产品', x.Region]
            .filter(Boolean)
            .join(' '),
        id: x.InstanceID,
        endsAt: x.EndTime,
    });
    return {
        at: new Date(nowMs).toISOString(),
        paygDays,
        renewals: instances.filter((x) => x.RenewStatus === 'AutoRenewal').map(view),
        // 服务器和磁盘都带地域；短信包、企业邮箱、资源包没有，不在提醒范围
        expiries: instances.filter((x) => x.RenewStatus !== 'AutoRenewal' && x.Region).map(view),
    };
}

export interface RefreshResult {
    refreshed: { service: string; balanceMinor: number }[];
    errors: { service: string; message: string }[];
}

function savePkulawBalanceSnapshot(info: PkulawBalanceInfo, nowIso: string): void {
    withTransaction((d) => {
        recordBalance(d, 'pkulaw', info.availablePoints, null, 'auto', nowIso);
        writeAccountMeta(
            d,
            'pkulaw',
            { pkulawStatus: { frozen: info.frozen, checkedAt: nowIso }, refreshError: null },
            nowIso
        );
    });
}

function sanitizeErrorMessage(e: unknown): string {
    const raw = e instanceof Error ? e.message : String(e);
    const token = getVendorConfig().pkulawToken;
    return token ? raw.split(token).join('[redacted]') : raw;
}

/**
 * 供 instrumentation.ts 既有 60 秒定时器调用：
 * - 补发未发成功的北大法宝 900001 / 已恢复提醒（带退避与 6 小时限频，支持重启后补发）；
 * - 仅在活跃 900001 故障期间，每小时最多查 1 次免费余额，确认未冻结且高于底线后自动消红条并发已恢复通知。
 */
export async function tickPkulawCreditsMonitor(nowMs = Date.now()) {
    return runPkulawCreditsMaintenance({
        nowMs,
        onBalanceRefreshed: (info, nowIso) => {
            savePkulawBalanceSnapshot(info, nowIso);
        },
        onBalanceError: (message, nowIso) => {
            withTransaction((d) => recordRefreshError(d, 'pkulaw', message, nowIso));
        },
    });
}

/**
 * 拉一轮自动余额并落快照。**一家失败不拖累另一家**——错误逐家收进 errors 并持久化到
 * `lastRefreshError`（保留旧余额与旧时间），cron 日志与后台页都能看到具体是哪家、何时刷新失败。
 */
export async function refreshAutoBalances(nowMs = Date.now()): Promise<RefreshResult> {
    const nowIso = new Date(nowMs).toISOString();
    const refreshed: RefreshResult['refreshed'] = [];
    const errors: RefreshResult['errors'] = [];

    for (const entry of COST_CATALOG) {
        if (!entry.autoSource) continue;
        try {
            if (entry.autoSource === 'pkulaw_account') {
                const info = await fetchPkulawPointsBalanceInfo();
                savePkulawBalanceSnapshot(info, nowIso);
                applyPkulawBalanceCheck(info, nowIso);
                refreshed.push({ service: entry.service, balanceMinor: info.availablePoints });
                continue;
            }
            let balanceMinor: number;
            let usageMinor: number | null = null;
            if (entry.autoSource === 'openrouter') {
                const credits = await getCredits();
                balanceMinor = Math.round(credits.remainingUsd * 100);
                usageMinor = Math.round(credits.totalUsageUsd * 100);
            } else {
                balanceMinor = await fetchAliyunBalanceCents(entry.autoSource === 'aliyun_bss_gongfu' ? 'gongfu' : 'primary');
            }
            withTransaction((d) => {
                recordBalance(d, entry.service, balanceMinor, usageMinor, 'auto', nowIso);
                writeAccountMeta(d, entry.service, { refreshError: null }, nowIso);
            });
            refreshed.push({ service: entry.service, balanceMinor });
            if (entry.autoSource === 'aliyun_bss' || entry.autoSource === 'aliyun_bss_gongfu') {
                const billing = await fetchAliyunBilling(entry.autoSource === 'aliyun_bss_gongfu' ? 'gongfu' : 'primary', nowMs);
                withTransaction((d) => writeAccountMeta(d, entry.service, { ...billing, refreshError: null }, nowIso));
            }
        } catch (e) {
            const safeMsg = sanitizeErrorMessage(e);
            withTransaction((d) => recordRefreshError(d, entry.service, safeMsg, nowIso));
            if (entry.autoSource === 'pkulaw_account') {
                touchPkulawBalanceCheckTimestamp(nowIso);
            }
            errors.push({ service: entry.service, message: safeMsg });
        }
    }
    return { refreshed, errors };
}

// ---------------------------------------------------------------------------
// 预警邮件
// ---------------------------------------------------------------------------

const ALERT_THROTTLE_MS = 72 * 3_600_000;

const yuan = (minor: number | null | undefined) => (minor == null ? '未知' : `¥${(minor / 100).toFixed(2)}`);

function formatAccountBalance(minor: number | null | undefined, currency: CostCurrency): string {
    if (minor == null) return '未知';
    if (currency === 'CNY') return yuan(minor);
    if (currency === 'USD') return `US$${(minor / 100).toFixed(2)}`;
    if (currency === 'POINT') return `${minor} 点`;
    return `${minor} 次`;
}

/**
 * 有账户跌破阈值时给维护者发一封提醒（与邮箱验证码同通道，见 lib/mail-transport.ts）。
 *
 * 未配 AWD_COST_ALERT_EMAIL 或本站没配好发信就静默跳过——预警的主战场是
 * cron + 邮件，但后台页上的红色行不依赖这里，邮件只是「没人开后台也能知道」的兜底。
 * 同一项 72 小时内不重发：余额见底后每天一封只会被当垃圾邮件屏蔽，反而错过真正的变化。
 * 但新冒出来的一项不受别家刚发过的那封压制，立刻发。
 */
export async function maybeSendCostAlert(
    accounts: CostAccountView[],
    nowMs = Date.now()
): Promise<{ sent: boolean; reason: string }> {
    const alerting = accounts.filter((a) => a.alerting);
    const renewing = accounts.filter((a) => a.renewals.length > 0);
    if (alerting.length === 0 && renewing.length === 0) return { sent: false, reason: 'no_alerts' };

    const d = getDb();
    const services = alerting.map((a) => a.service);
    const renewals = renewing.flatMap((a) => a.renewals.map((r) => r.id));
    const recent = d
        .prepare("SELECT detail FROM admin_audit WHERE action = 'cost_alert_emailed' AND ts > ?")
        .all(new Date(nowMs - ALERT_THROTTLE_MS).toISOString()) as { detail: string }[];
    const mailed = new Set(
        recent.flatMap((r) => {
            const detail = JSON.parse(r.detail) as { services?: string[]; renewals?: string[] };
            return [...(detail.services ?? []), ...(detail.renewals ?? [])];
        })
    );
    if ([...services, ...renewals].every((id) => mailed.has(id))) return { sent: false, reason: 'throttled' };

    const lines = alerting.map((a) => {
        const days = a.daysLeft === null ? '?' : String(Math.max(0, Math.floor(a.daysLeft)));
        const what = a.kind === 'subscription' ? '距到期' : '按当前日耗预计可用';
        if (a.accountFrozen) {
            return `- ${a.name}：账户已冻结（当前显示余额 ${formatAccountBalance(a.balanceMinor, a.currency)}，但无法使用）。${a.checkHint}`;
        }
        if (a.creditAlert?.active) {
            return `- ${a.name}：已返回 900001（积分不足），本轮累计 ${a.creditAlert.count} 次，最近发生于 ${a.creditAlert.lastSeenAt ?? '未知'}。${a.checkHint}`;
        }
        if (a.balanceExhausted) {
            return `- ${a.name}：余额已用尽（当前 ${formatAccountBalance(a.balanceMinor, a.currency)}）。${a.checkHint}`;
        }
        if (a.belowFloor) {
            const estimate = a.daysLeft === null ? '' : `，${what}约 ${days} 天`;
            return `- ${a.name}：余额 ${formatAccountBalance(a.balanceMinor, a.currency)}，已到底线 ${formatAccountBalance(a.balanceFloorMinor, a.currency)} 或更低${estimate}。${a.checkHint}`;
        }
        return `- ${a.name}：${what}约 ${days} 天（阈值 ${a.alertDays} 天）。${a.checkHint}`;
    });
    const renewalLines = renewing.flatMap((a) =>
        a.renewals.map((r) => {
            const left = (Date.parse(r.endsAt) - nowMs) / DAY_MS;
            const date = new Date(Date.parse(r.endsAt) + 8 * 3_600_000).toISOString().slice(0, 10);
            const when = left < 0 ? `已于 ${date} 到期仍未续上` : `${date} 到期（约 ${Math.floor(left)} 天后），将自动续费`;
            return `- ${r.name} ${r.id}：${when}，从「${a.name}」余额扣（现有 ${yuan(a.balanceMinor)}）`;
        })
    );
    const subject =
        alerting.length > 0
            ? `[${brandName('zh')}] 外部服务余额预警：${alerting.length} 项需要充值/续费`
            : `[${brandName('zh')}] 即将自动续费：${renewalLines.length} 项，请确认余额够扣`;
    const text =
        (lines.length > 0
            ? `以下外部服务即将见底或到期，请尽快充值/续费，避免用户侧服务中断：\n\n${lines.join('\n')}\n\n`
            : '') +
        (renewalLines.length > 0 ? `即将自动续费（未计入上面的日耗）：\n\n${renewalLines.join('\n')}\n\n` : '') +
        `明细与手动记账：官网后台「成本台账」页。\n`;

    return mailMaintainer(subject, text, 'cost_alert_emailed', { services, renewals }, nowMs);
}

/** 发一封给维护者的提醒；发成功才写审计行（去重就靠它），没发出去下次还会再试 */
export async function mailMaintainer(
    subject: string,
    text: string,
    action: string,
    detail: Record<string, unknown>,
    nowMs: number
): Promise<{ sent: boolean; reason: string }> {
    const to = process.env.AWD_COST_ALERT_EMAIL || '';
    if (!to) return { sent: false, reason: 'not_configured' };

    const result = await deliver({ kind: 'alert', to, subject, text });
    if (!result.ok) return { sent: false, reason: result.reason === 'not_configured' ? 'not_configured' : `send_failed_${result.status ?? result.reason}` };
    getDb().prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(
        new Date(nowMs).toISOString(),
        action,
        JSON.stringify({ to, ...detail })
    );
    return { sent: true, reason: 'sent' };
}

/** 到期前第 14 天、第 3 天各提醒一次 */
const EXPIRY_NOTICE_DAYS = [3, 14];

/**
 * 没开自动续费的服务器与磁盘快到期时提醒。每个实例在每个提醒点只发一次，不天天发；
 * 某天 cron 没跑或邮件没发出去，下次补发。同一天要提醒的合在一封里。
 *
 * 只由国内站发：两站都跑这个 cron、都能读资易账户，各发一封就重复了；运营公司的账户只有国内站读得到。
 */
export async function maybeSendExpiryAlert(
    nowMs = Date.now(),
    site = SITE_ID
): Promise<{ sent: boolean; reason: string }> {
    if (site !== 'cn') return { sent: false, reason: 'cn_site_only' };
    const d = getDb();
    const mailed = new Set(
        (d.prepare("SELECT detail FROM admin_audit WHERE action = 'cost_expiry_emailed'").all() as { detail: string }[])
            .flatMap((r) => (JSON.parse(r.detail) as { notices: string[] }).notices)
    );
    const due = COST_CATALOG.flatMap((entry) => {
        // 到期日不会过时：账单接口断了几天，也照最后一次读到的日期提醒（不走 readBilling 的 3 天时效）
        const json = readRow(d, entry.service)?.billingJson;
        return ((json && (JSON.parse(json) as AliyunBilling).expiries) || []).flatMap((x) => {
            const left = (Date.parse(x.endsAt) - nowMs) / DAY_MS;
            const point = EXPIRY_NOTICE_DAYS.find((days) => left <= days);
            // 键里带到期日：续费后到期日变了，下一轮照常提醒
            const notice = `${x.id}|${x.endsAt}|${point}`;
            if (left < 0 || point === undefined || EXPIRY_IGNORED.has(x.id) || mailed.has(notice)) return [];
            return [{ ...x, left, notice, account: entry.name }];
        });
    }).sort((a, b) => a.left - b.left);
    if (due.length === 0) return { sent: false, reason: 'no_alerts' };

    const lines = due.map((x) => {
        const date = new Date(Date.parse(x.endsAt) + 8 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
        return `- ${x.name} ${x.id}：北京时间 ${date} 到期（还有约 ${Math.floor(x.left)} 天），账户「${x.account}」`;
    });
    return mailMaintainer(
        `[${brandName('zh')}] ${due.length} 台服务器/磁盘即将到期，没有开自动续费`,
        `以下包年包月服务器或磁盘不会自动续费，到期就停机。随服务器一起买的磁盘与它同日到期。\n\n${lines.join('\n')}\n\n` +
            `要继续用，请在到期前到阿里云控制台续费；不再用的可以不管。到期前 14 天和 3 天各提醒一次。\n`,
        'cost_expiry_emailed',
        { notices: due.map((x) => x.notice) },
        nowMs
    );
}

// ---------------------------------------------------------------------------
// 存储用量（手机端云中转，纯展示，不入账目）
// ---------------------------------------------------------------------------

/**
 * 手机端现场影像/录音走云中转，blob 落在 ECS 本地盘（桌面端 ACK 即删 + 30 天 TTL 兜底），
 * 不走 OSS——这里只是让维护者看到磁盘占用没有失控增长，不是账目行，不进 COST_CATALOG。
 */
export interface RelayStorageUsage {
    bytes: number;
    fileCount: number;
    diskFreeBytes: number;
    diskTotalBytes: number;
    measuredAt: string;
}

const RELAY_DEFAULT_DIR = '/opt/aiworkdeck/cloud/data/mobile-relay';
const RELAY_CACHE_MS = 10 * 60_000;
let relayCache: { at: number; value: RelayStorageUsage | null } | null = null;

/** 递归汇总目录下所有文件的字节数与件数；子路径读取失败（文件在统计期间被删等）直接跳过 */
async function walkDirUsage(dir: string): Promise<{ bytes: number; fileCount: number }> {
    let bytes = 0;
    let fileCount = 0;
    let entries: import('fs').Dirent[];
    try {
        entries = await fsp.readdir(dir, { withFileTypes: true, encoding: 'utf8' });
    } catch {
        return { bytes, fileCount };
    }
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        try {
            if (entry.isDirectory()) {
                const sub = await walkDirUsage(full);
                bytes += sub.bytes;
                fileCount += sub.fileCount;
            } else if (entry.isFile()) {
                const st = await fsp.stat(full);
                bytes += st.size;
                fileCount += 1;
            }
        } catch {
            // 桌面端 ACK 即删是常态，统计途中文件消失属预期，跳过即可
        }
    }
    return { bytes, fileCount };
}

/**
 * 中转目录用量 + 所在卷的磁盘余量/总量。目录不存在或无权限（本机没部署云后端）返回
 * null，不抛错——这一项缺失不该拖垮整个成本台账接口。模块级缓存 10 分钟，
 * admin 页每次刷新不必都全盘 walk 一遍。
 */
export async function relayStorageUsage(nowMs = Date.now()): Promise<RelayStorageUsage | null> {
    if (relayCache && nowMs - relayCache.at < RELAY_CACHE_MS) {
        return relayCache.value;
    }
    const dir = process.env.AWD_RELAY_DATA_DIR || RELAY_DEFAULT_DIR;
    let value: RelayStorageUsage | null = null;
    try {
        const { bytes, fileCount } = await walkDirUsage(dir);
        const stat = await fsp.statfs(dir);
        value = {
            bytes,
            fileCount,
            diskFreeBytes: stat.bavail * stat.bsize,
            diskTotalBytes: stat.blocks * stat.bsize,
            measuredAt: new Date(nowMs).toISOString(),
        };
    } catch {
        value = null;
    }
    relayCache = { at: nowMs, value };
    return value;
}

/**
 * 手机影像云中转的 OSS 桶用量（dev-board#236：中转 blob 已从 ECS 本地盘迁 OSS）。
 * 走 OSS GetBucketStat（V1 header 签名），凭证 = 与云后端同一个 RAM 子用户
 * awd-mobile-relay（策略里带 oss:GetBucketStat）。env 未配（国际站 OSS 未开通）
 * 或请求失败返回 null。缓存 10 分钟，口径同 relayStorageUsage。
 */
export interface RelayOssUsage {
    bucket: string;
    bytes: number;
    objectCount: number;
    measuredAt: string;
}

let relayOssCache: { at: number; value: RelayOssUsage | null } | null = null;

export async function relayOssUsage(nowMs = Date.now()): Promise<RelayOssUsage | null> {
    if (relayOssCache && nowMs - relayOssCache.at < RELAY_CACHE_MS) {
        return relayOssCache.value;
    }
    const endpoint = process.env.AWD_RELAY_OSS_ENDPOINT || '';
    const bucket = process.env.AWD_RELAY_OSS_BUCKET || '';
    const akId = process.env.AWD_RELAY_OSS_AK_ID || '';
    const akSecret = process.env.AWD_RELAY_OSS_AK_SECRET || '';
    let value: RelayOssUsage | null = null;
    if (endpoint && bucket && akId && akSecret) {
        try {
            const date = new Date(nowMs).toUTCString();
            const toSign = `GET\n\n\n${date}\n/${bucket}/?stat`;
            const sig = crypto.createHmac('sha1', akSecret).update(toSign).digest('base64');
            const res = await fetch(`https://${bucket}.${endpoint}/?stat`, {
                headers: { Date: date, Authorization: `OSS ${akId}:${sig}` },
                signal: AbortSignal.timeout(8000),
            });
            if (res.ok) {
                const xml = await res.text();
                const storage = /<Storage>(\d+)<\/Storage>/.exec(xml);
                const count = /<ObjectCount>(\d+)<\/ObjectCount>/.exec(xml);
                if (storage && count) {
                    value = {
                        bucket,
                        bytes: Number(storage[1]),
                        objectCount: Number(count[1]),
                        measuredAt: new Date(nowMs).toISOString(),
                    };
                }
            }
        } catch {
            value = null;
        }
    }
    relayOssCache = { at: nowMs, value };
    return value;
}
