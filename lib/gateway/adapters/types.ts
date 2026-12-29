import { GatewayError } from '../errors';
import { type GatewayVendorConfig } from '../config';
import { pickLangText } from '@/lib/api-locale';
import type { Locale } from '@/i18n-config';

/**
 * 供应商适配层的公共类型与参数校验。
 *
 * 每家上游一个 adapter 文件，adapter 只做两件事：**把参数翻译成上游请求**，
 * **把上游响应翻译成 `{units, data}`**。它不碰 Credits、不碰幂等、不碰定价——
 * 那三样在 route 里统一处理，否则每接一家就要重抄一遍记账逻辑，抄到第三家必然漏。
 *
 * `units` 是**上游返回的真实计量**，是唯一的计价依据。
 * adapter 拿不到真实计量时（例如一次企业工商查询就是一次调用）返回 1，
 * 与该服务 `service_pricing.unit = 'call'` 对应。
 *
 * `estimateUnits` 是**客户端申报值的解释**，只用于预扣估算与余额闸，
 * 且在 route 里受 `maxUnitsPerCall` 硬约束。默认与 units 无关，恒为 1。
 */

export interface AdapterResult {
    /** 上游真实计量。计价只认这个值。 */
    units: number;
    /** 原样回给桌面端的数据 */
    data: unknown;
}

export interface AdapterContext {
    userId: string;
    vendor: GatewayVendorConfig;
    signal: AbortSignal;
    /** 请求语言，用于返回给用户的错误文案 */
    lang: Locale;
}

export type AdapterOp = (params: Record<string, unknown>, ctx: AdapterContext) => Promise<AdapterResult>;

export interface ServiceAdapter {
    service: string;
    ops: Record<string, AdapterOp>;
    /** 按客户端申报的参数估一个计量，用于预扣与余额闸。默认 1。 */
    estimateUnits?: (op: string, params: Record<string, unknown>) => number;
    /** 各 op 的上游超时（毫秒）。缺省 30 秒。 */
    timeoutMs?: (op: string) => number;
}

export function requireString(params: Record<string, unknown>, name: string, lang: Locale = 'zh'): string {
    const v = params[name];
    if (typeof v !== 'string' || v.trim() === '') {
        throw new GatewayError('bad_request', pickLangText(lang, `缺少参数 ${name}`, `Missing parameter: ${name}`));
    }
    return v;
}

export function optionalString(params: Record<string, unknown>, name: string): string | undefined {
    const v = params[name];
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

export function objectParam(params: Record<string, unknown>, name: string): Record<string, unknown> {
    const v = params[name];
    if (v === undefined || v === null) return {};
    if (typeof v !== 'object' || Array.isArray(v)) {
        throw new GatewayError('bad_request', `参数 ${name} 必须是对象`);
    }
    return v as Record<string, unknown>;
}

/**
 * 缺凭证时**一律 not_configured，绝不半残执行**。
 *
 * 半残执行的形态是「少一项凭证也照发请求」：上游回一个我们没预料到的 4xx，
 * 被归成 upstream_failed，用户看到的是「供应商挂了」，而真实原因是我们没配好。
 * 缺哪几项一并带回去，运维才知道该补什么。
 */
export function requireVendorFields<K extends keyof GatewayVendorConfig>(
    vendor: GatewayVendorConfig,
    service: string,
    fields: K[]
): { [P in K]: string } {
    const missing = fields.filter((f) => !vendor[f]);
    if (missing.length > 0) {
        throw new GatewayError('not_configured', `平台尚未配置「${service}」服务的凭证`, {
            missing,
        });
    }
    return Object.fromEntries(fields.map((f) => [f, String(vendor[f])])) as { [P in K]: string };
}

export interface McpMessage {
    id?: unknown;
    method?: unknown;
    error?: unknown;
    result?: { isError?: unknown; content?: unknown; structuredContent?: unknown } | null;
}

/** 正文里的全部 JSON-RPC 消息。正文可能是 JSON，也可能是 SSE（`data: {...}` 行，一个事件可以分多行），两种都认。 */
function mcpMessages(text: string): McpMessage[] {
    const candidates: string[] = [text];
    for (const event of text.split(/(?:\r?\n){2,}/)) {
        const data = event.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
        candidates.push(...data);
        if (data.length > 1) candidates.push(data.join('\n'));
    }
    const messages: McpMessage[] = [];
    for (const c of candidates) {
        try {
            const v = JSON.parse(c) as unknown;
            messages.push(...(Array.isArray(v) ? v : [v]).filter((m) => m && typeof m === 'object'));
        } catch {
            // 不是 JSON，试下一个候选
        }
    }
    return messages;
}

const isErrorMessage = (m: McpMessage) => !!m.error || m.result?.isError === true;

/** 明确成功的工具结果：是响应而不是通知，没有错误，且 result 里真有内容字段（空列表也算）。 */
function isSuccessMessage(m: McpMessage): boolean {
    const r = m.result;
    return m.method === undefined && !isErrorMessage(m) && !!r && typeof r === 'object'
        && (Array.isArray(r.content) || (!!r.structuredContent && typeof r.structuredContent === 'object'));
}

/**
 * MCP 供应商（法宝 / 企查查 MCP）的响应是否是 MCP 层错误：
 * JSON-RPC `error` 对象，或 `result.isError === true`（如 "Unknown tool: xxx"）。
 */
export function isMcpErrorBody(text: string): boolean {
    return mcpMessages(text).some(isErrorMessage);
}

/** 上游回了 200，却没有能交付的结果：抛错，不扣费、不记成功，同一个幂等键可以重试。 */
export function noMcpResult(lang: Locale): GatewayError {
    return new GatewayError('upstream_failed', pickLangText(lang,
        '数据服务没有返回有效结果，这次没有扣费，请稍后重试',
        'The data service returned no valid result. You were not charged. Please try again later.'));
}

/** 正文里算数的那条消息：有错误取错误，否则取成功结果；两样都没有就抛 {@link noMcpResult}。 */
export function mcpOutcome(text: string, lang: Locale): { message: McpMessage; failed: boolean } {
    const messages = mcpMessages(text);
    const error = messages.find(isErrorMessage);
    const message = error ?? messages.find(isSuccessMessage);
    if (!message) throw noMcpResult(lang);
    return { message, failed: !!error };
}

/**
 * MCP 供应商的结果。只有明确成功的结果才计 1 次；MCP 层错误时 units=0 → 不计费，
 * 但正文仍原样放在 data.raw，桌面端解析器照常把错误文本展示给用户。
 */
export function mcpRawResult(text: string, lang: Locale): AdapterResult {
    return { units: mcpOutcome(text, lang).failed ? 0 : 1, data: { raw: text } };
}
