// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 国际站：发给 OpenRouter 的请求只用不留存内容的供应方。写法与供应方名单和主仓云端一致
 * （backend 的 application.yml `platform.intl`、PlatformIntlProperties），那边改了这里要跟着改。
 *
 * 「不留存」以 OpenRouter 自己的 `zdr` 开关为准，与桌面、云端同一标准。它按账户设置还可能包含「安全留存」的供应方
 * （为防滥用可能留存请求）；要更严的话三处一起改。
 * 同一家供应方常有几档价：标准、低优先级（便宜）、优先处理（常常贵一倍）。OpenRouter 默认可能分到优先处理档，所以带上
 * `max_price`，上限是标准档最高的价：标准档都走不到就报错，不会悄悄按贵的收。被拒的请求不得去掉上限重发。
 * 没有不留存供应方的模型不放进菜单（lib/ai-models.ts）：发出去只会报错，也不能为了能用就放宽。
 * 国内站不走这里。
 */
import type { PlatformModel } from './catalog';
const ENDPOINTS_URL = 'https://openrouter.ai/api/v1/endpoints/zdr';
const FRESH_MS = 300_000;

/** 从不使用的供应方。 */
const IGNORE = ['DeepSeek', 'Moonshot AI', 'Alibaba', 'Baidu', 'SiliconFlow', 'StreamLake'];
/** 这几个模型只用名单里的供应方。 */
const ONLY: Record<string, string[]> = {
  'deepseek/deepseek-v4-pro': ['DeepInfra', 'Azure'],
  'moonshotai/kimi-k3': ['Together', 'Fireworks', 'Amazon Bedrock', 'Nebius', 'DeepInfra', 'Parasail', 'BaseTen'],
  'x-ai/grok-4.3': ['xAI'],
  'deepseek/deepseek-v4-flash': ['DeepInfra', 'Azure'],
};

/** prompt / completion：可能用到的供应方里标准档最高的价，美元每百万 token。 */
interface Entry { prompt: number; completion: number }
/**
 * 上限封顶，名单怎么变、取不取得到都不超过它。Kimi K3：Fireworks 和 Together 另有更贵的美国端点（4.5 / 22.5、3.75 / 18.75），
 * 名单里没有标成别的档；上面几家的标准价都不超过 3.3 / 16.5。与主仓 OpenRouterStandardPrices 的 CEILINGS 一致。
 */
const CEILING: Record<string, Entry> = { 'moonshotai/kimi-k3': { prompt: 3.3, completion: 16.5 } };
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
let listed = new Map<string, Entry>();
let cache: { until: number; models: Map<string, Entry> } | undefined;
let pending: Promise<Map<string, Entry> | undefined> | undefined;
export function clearZeroRetentionCache() { cache = undefined; pending = undefined; listed = new Map(); }

const has = (names: string[], name: string) => names.some(n => n.toLowerCase() === name.toLowerCase());

/** 去掉浮点误差：上限差一丝低于标价，那家供应方就会被挡掉。 */
const perMillion = (price: unknown) => Number((Number(price) * 1e6).toPrecision(12));

function mostCommon(prices: Entry[]): Entry {
  const times = (p: Entry) => prices.filter(q => q.prompt === p.prompt && q.completion === p.completion).length;
  return [...prices].sort((a, b) => times(b) - times(a) || a.prompt - b.prompt || a.completion - b.completion)[0];
}

function parse(data: unknown): Map<string, Entry> {
  const models = new Map<string, Entry>(), standard = new Map<string, Entry[]>(), rows = (data as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return models;
  for (const e of rows) {
    const provider = e?.provider_name, id = e?.model_id, prompt = perMillion(e?.pricing?.prompt), completion = perMillion(e?.pricing?.completion);
    if (typeof id !== 'string' || typeof provider !== 'string' || !(prompt >= 0) || !(completion >= 0)) continue;
    if (has(IGNORE, provider) || (ONLY[id] && !has(ONLY[id], provider))) continue;
    if (e.service_tier === 'priority' || e.service_tier === 'ultrafast') continue;
    const known = models.get(id);
    models.set(id, { prompt: Math.max(prompt, known?.prompt ?? 0), completion: Math.max(completion, known?.completion ?? 0) });
    if (id in LISTED && e.service_tier !== 'flex') standard.set(id, [...standard.get(id) ?? [], { prompt, completion }]);
  }
  if (models.size) listed = new Map([...standard].map(([id, prices]) => [id, mostCommon(prices)]));
  return models;
}

/** 公开名单，五分钟一取。取不到时继续用上一次的；一次都没取到过返回 undefined。 */
async function endpoints(): Promise<Map<string, Entry> | undefined> {
  if (cache && cache.until > Date.now()) return cache.models;
  pending ??= (async () => {
    try {
      const res = await fetch(ENDPOINTS_URL, { signal: AbortSignal.timeout(10_000), cache: 'no-store', redirect: 'error' });
      const models = res.ok ? parse(await res.json()) : new Map<string, Entry>();
      if (models.size) cache = { until: Date.now() + FRESH_MS, models };
      else console.warn(`[zero-retention] provider list unavailable: status=${res.status}`);
    } catch (e) { console.warn(`[zero-retention] provider list unavailable: ${e instanceof Error ? e.name : 'error'}`); }
    return cache?.models;
  })().finally(() => { pending = undefined; });
  return pending;
}

/** 这个模型有没有不留存的供应方。名单一次都没取到过时，只认上面写死了供应方的几个。 */
export async function zeroRetentionFilter(): Promise<(modelId: string) => boolean> {
  const models = await endpoints();
  return id => models ? models.has(id) : id in ONLY;
}

async function priceCap(modelId: string): Promise<Entry | undefined> {
  const max = (await endpoints())?.get(modelId), top = CEILING[modelId];
  return max && top ? { prompt: Math.min(max.prompt, top.prompt), completion: Math.min(max.completion, top.completion) } : max ?? top;
}

/**
 * 请求体里的路由部分，展开到顶层。名单取不到、不知道标准价时，改为指定只用标准档（`service_tier`），同样不会走贵的。
 */
export async function zeroRetentionRouting(modelId: string) {
  const max = await priceCap(modelId);
  return {
    provider: { zdr: true, data_collection: 'deny', ...(ONLY[modelId] ? { only: ONLY[modelId] } : {}), ignore: IGNORE, ...(max ? { max_price: max } : {}) },
    ...(max ? {} : { service_tier: 'default' }),
  };
}

/** 预留额度用的最高单价；不知道就返回 null，由调用方按菜单价处理。 */
export async function zeroRetentionMaxPrice(modelId: string): Promise<{ prompt: number; completion: number } | null> {
  return await priceCap(modelId) ?? null;
}

/** 只给发往 App 的价目用。结算按 platformModels() 的价算，不能用这里的结果。 */
export async function withStandardPrices(models: PlatformModel[]): Promise<PlatformModel[]> {
  await endpoints();
  return models.map(m => {
    const p = listed.get(m.id) ?? LISTED[m.id];
    return p ? { ...m, inputPricePerMillion: p.prompt, outputPricePerMillion: p.completion,
      priceTiers: m.priceTiers.map(t => ({ ...t, input: p.prompt, output: p.completion, cache: p.prompt })) } : m;
  });
}
