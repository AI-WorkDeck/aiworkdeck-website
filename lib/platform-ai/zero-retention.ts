// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 国际站：发给 OpenRouter 的请求只用不留存内容的供应方。写法与供应方名单和主仓云端一致
 * （backend 的 application.yml `platform.intl`、PlatformIntlProperties），那边改了这里要跟着改。
 *
 * 「不留存」以 OpenRouter 自己的 `zdr` 开关为准，与桌面、云端同一标准。它按账户设置还可能包含「安全留存」的供应方
 * （为防滥用可能留存请求）；要更严的话三处一起改。能用的供应方全是「安全留存」的模型照常提供，菜单里加一句说明（safetyRetentionOnly）。
 * 同一家供应方常有几档价：标准、低优先级（便宜）、优先处理（常常贵一倍）。OpenRouter 默认可能分到优先处理档，所以带上
 * `max_price`（上限是标准档最高的价），并一律用 `service_tier: default` 指定标准档：标准档都走不到就报错，不会悄悄按贵的收。
 * 没有标准档的模型因此发不出去，也不放进菜单。被拒的请求不得去掉上限重发。
 * 没有不留存供应方的模型不放进菜单（lib/ai-models.ts）：发出去只会报错，也不能为了能用就放宽。
 * 国内站不走这里。
 */
import type { PlatformModel } from './catalog';
const ENDPOINTS_URL = 'https://openrouter.ai/api/v1/endpoints/zdr';
const FRESH_MS = 300_000;
/** 名单取不到以后，这么久之内不再去取。 */
const RETRY_MS = 45_000;

/** 从不使用的供应方。 */
const IGNORE = ['DeepSeek', 'Moonshot AI', 'Alibaba', 'Baidu', 'SiliconFlow', 'StreamLake'];
/** 这几个模型只用名单里的供应方。 */
const ONLY: Record<string, string[]> = {
  'deepseek/deepseek-v4-pro': ['DeepInfra', 'Azure'],
  'moonshotai/kimi-k3': ['Together', 'Fireworks', 'Amazon Bedrock', 'Nebius', 'DeepInfra', 'Parasail', 'BaseTen'],
  'x-ai/grok-4.3': ['xAI'],
  'deepseek/deepseek-v4-flash': ['DeepInfra', 'Azure'],
  'anthropic/claude-opus-5.5': ['Amazon Bedrock', 'Google'],
};

/** prompt / completion：可能用到的供应方里标准档最高的价，美元每百万 token。 */
interface Entry { prompt: number; completion: number }
/**
 * 上限封顶，名单怎么变、取不取得到都不超过它。Kimi K3：Fireworks 和 Together 另有更贵的美国端点（4.5 / 22.5、3.75 / 18.75），
 * 名单里没有标成别的档；上面几家的标准价都不超过 3.3 / 16.5。与主仓 OpenRouterStandardPrices 的 CEILINGS 一致。
 */
const CEILING: Record<string, Entry> = { 'moonshotai/kimi-k3': { prompt: 3.3, completion: 16.5 }, 'anthropic/claude-opus-5.5': { prompt: 4, completion: 20 } };
/**
 * 发给 App 的价目里，这几个模型的目录价来自我们不用的供应方，改用可用供应方标准档最常见的价（一样多时取低的）。
 * 这里的数只在名单一次都没取到过时用（2026-12-26 查）。
 */
const LISTED: Record<string, Entry> = {
  'moonshotai/kimi-k3': { prompt: 3, completion: 15 },
  'deepseek/deepseek-v4-pro': { prompt: 1.3, completion: 2.6 },
  'z-ai/glm-5.2': { prompt: 1.4, completion: 4.4 },
  'moonshotai/kimi-k3.1-pro': { prompt: 2, completion: 10 },
};
/** 只用来算预留：长文本等加价（从多少输入 token 起），以及每次调用另收的钱（美元）。 */
interface Extra { overrides: (Entry & { from: number })[]; perCall: number }
interface State {
  /** 上面四个模型从名单里算出来的价。 */
  listed: Map<string, Entry>;
  extras: Map<string, Extra>;
  /** 能用的供应方全是「安全留存」的模型。与 extras 一样，取不到名单时用上一次的。 */
  safetyOnly: Set<string>;
  cache?: { until: number; models: Map<string, Entry> };
  pending?: Promise<Map<string, Entry> | undefined>;
  retryAfter: number;
}
const empty = (): State => ({ listed: new Map(), extras: new Map(), safetyOnly: new Set(), cache: undefined, pending: undefined, retryAfter: 0 });
/** 放在 globalThis 上：各个接口打包后各有一份模块，名单、在途请求和失败后的等待要整个进程共用。 */
const state = ((globalThis as unknown as Record<symbol, State | undefined>)[Symbol.for('awd.zero-retention')] ??= empty());
export function clearZeroRetentionCache() { Object.assign(state, empty()); }

const has = (names: string[], name: string) => names.some(n => n.toLowerCase() === name.toLowerCase());

/** 去掉浮点误差：上限差一丝低于标价，那家供应方就会被挡掉。 */
const perMillion = (price: unknown) => Number((Number(price) * 1e6).toPrecision(12));

function mostCommon(prices: Entry[]): Entry {
  const times = (p: Entry) => prices.filter(q => q.prompt === p.prompt && q.completion === p.completion).length;
  return [...prices].sort((a, b) => times(b) - times(a) || a.prompt - b.prompt || a.completion - b.completion)[0];
}

function parse(data: unknown): Map<string, Entry> {
  const models = new Map<string, Entry>(), standard = new Map<string, Entry[]>(), added = new Map<string, Extra>(), clean = new Set<string>(), rows = (data as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return models;
  for (const e of rows) {
    const provider = e?.provider_name, id = e?.model_id, prompt = perMillion(e?.pricing?.prompt), completion = perMillion(e?.pricing?.completion);
    if (typeof id !== 'string' || typeof provider !== 'string' || !(prompt >= 0) || !(completion >= 0)) continue;
    if (has(IGNORE, provider) || (ONLY[id] && !has(ONLY[id], provider))) continue;
    if (e.service_tier && e.service_tier !== 'default' && e.service_tier !== 'standard') continue;
    if (e.safety_retention !== true) clean.add(id);
    const known = models.get(id);
    models.set(id, { prompt: Math.max(prompt, known?.prompt ?? 0), completion: Math.max(completion, known?.completion ?? 0) });
    if (id in LISTED) standard.set(id, [...standard.get(id) ?? [], { prompt, completion }]);
    const extra = added.get(id) ?? { overrides: [], perCall: 0 };
    for (const o of Array.isArray(e.pricing.overrides) ? e.pricing.overrides : [])
      extra.overrides.push({ from: Number(o?.min_prompt_tokens) || 0, prompt: perMillion(o?.prompt) || 0, completion: perMillion(o?.completion) || 0 });
    // Perplexity 的模型每次都自己搜索，按一次算；别的模型只有调用方要求才搜索，这里不会发生
    const search = id.startsWith('perplexity/') ? Number(e.pricing.web_search) || 0 : 0;
    extra.perCall = Math.max(extra.perCall, (Number(e.pricing.request) || 0) + search);
    added.set(id, extra);
  }
  if (models.size) {
    state.extras = added;
    state.safetyOnly = new Set([...models.keys()].filter(id => !clean.has(id)));
    state.listed = new Map([...standard].map(([id, prices]) => [id, mostCommon(prices)]));
  }
  return models;
}

/** 公开名单，五分钟一取。取不到时继续用上一次的，等 RETRY_MS 再取；一次都没取到过返回 undefined。 */
async function endpoints(): Promise<Map<string, Entry> | undefined> {
  if (Date.now() < Math.max(state.cache?.until ?? 0, state.retryAfter)) return state.cache?.models;
  state.pending ??= (async () => {
    try {
      const res = await fetch(ENDPOINTS_URL, { signal: AbortSignal.timeout(10_000), cache: 'no-store', redirect: 'error' });
      const models = res.ok ? parse(await res.json()) : new Map<string, Entry>();
      if (models.size) { state.cache = { until: Date.now() + FRESH_MS, models }; return models; }
      console.warn(`[zero-retention] provider list unavailable: status=${res.status}`);
    } catch (e) { console.warn(`[zero-retention] provider list unavailable: ${e instanceof Error ? e.name : 'error'}`); }
    state.retryAfter = Date.now() + RETRY_MS;
    return state.cache?.models;
  })().finally(() => { state.pending = undefined; });
  return state.pending;
}

/** 这个模型有没有不留存的供应方。名单一次都没取到过时，只认上面写死了供应方的几个。 */
export async function zeroRetentionFilter(): Promise<(modelId: string) => boolean> {
  const models = await endpoints();
  return id => models ? models.has(id) : id in ONLY;
}

/** 这个模型是不是只有「安全留存」的供应方：能用，菜单里要说明供应商可能为安全审查保留部分内容。 */
export async function safetyRetentionOnly(): Promise<(modelId: string) => boolean> {
  await endpoints();
  return id => state.safetyOnly.has(id);
}

/** 同一份判断的完整清单，给直连 OpenRouter 的桌面用（/api/ai/offered-models）。一次都没取到过返回 null，不拿写死的几个充数。 */
export async function offeredModels(): Promise<{ id: string; note?: 'safety_retention' }[] | null> {
  const models = await endpoints();
  return models ? [...models.keys()].map(id => state.safetyOnly.has(id) ? { id, note: 'safety_retention' } : { id }) : null;
}

async function priceCap(modelId: string): Promise<Entry | undefined> {
  const max = (await endpoints())?.get(modelId), top = CEILING[modelId];
  return max && top ? { prompt: Math.min(max.prompt, top.prompt), completion: Math.min(max.completion, top.completion) } : max ?? top;
}

/**
 * 请求体里的路由部分，展开到顶层。一律只用标准档；名单取不到时除了封顶的模型没有价格上限，仍有这一条。
 * 网页版 AI 只取 `provider`：它带 `require_parameters`，而供应方都没有声明支持 `service_tier`，带上可能一家都选不中；它有自己更低的价格上限。
 */
export async function zeroRetentionRouting(modelId: string) {
  const max = await priceCap(modelId);
  return {
    provider: { zdr: true, data_collection: 'deny', ...(ONLY[modelId] ? { only: ONLY[modelId] } : {}), ignore: IGNORE, ...(max ? { max_price: max } : {}) },
    service_tier: 'default',
  };
}

/** 预留额度用的最高单价；不知道就返回 null，由调用方按菜单价处理。 */
export async function zeroRetentionMaxPrice(modelId: string): Promise<{ prompt: number; completion: number } | null> {
  return await priceCap(modelId) ?? null;
}

/** 只给发往 App 的价目用。结算按报回的实际成本，不看这里的价。 */
export async function withStandardPrices(models: PlatformModel[]): Promise<PlatformModel[]> {
  await endpoints();
  return models.map(m => {
    const p = state.listed.get(m.id) ?? LISTED[m.id];
    return p ? { ...m, inputPricePerMillion: p.prompt, outputPricePerMillion: p.completion,
      priceTiers: m.priceTiers.map(t => ({ ...t, input: p.prompt, output: p.completion, cache: p.prompt })) } : m;
  });
}

/** 同上，再算上这么长的输入可能适用的加价和每次调用另收的钱。搜索次数事先不知道，实际超出时由结算补扣。 */
export async function zeroRetentionCallPrice(modelId: string, inputTokens: number) {
  const base = await zeroRetentionMaxPrice(modelId), extra = base && state.extras.get(modelId);
  if (!base || !extra) return base && { ...base, perCall: 0 };
  const reached = extra.overrides.filter(o => o.from <= inputTokens);
  return { prompt: Math.max(base.prompt, ...reached.map(o => o.prompt)), completion: Math.max(base.completion, ...reached.map(o => o.completion)), perCall: extra.perCall };
}
