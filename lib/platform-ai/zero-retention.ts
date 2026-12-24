// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 国际站：发给 OpenRouter 的请求只用不留存内容的供应方。写法与供应方名单和主仓云端一致
 * （backend 的 application.yml `platform.intl`、PlatformIntlProperties），那边改了这里要跟着改。
 *
 * OpenRouter 的 `zdr: true` 默认还包含「安全留存」的供应方：它们为防滥用可能留存任何一次请求。这里也排除掉。
 * 没有不留存供应方的模型不放进菜单（lib/ai-models.ts）：发出去只会报错，也不能为了能用就放宽。
 * 国内站不走这里。
 */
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

/** prompt / completion：可能用到的供应方里最高的价，美元每百万 token。 */
interface Entry { prompt: number; completion: number; avoid: string[] }
let cache: { until: number; models: Map<string, Entry> } | undefined;
let pending: Promise<Map<string, Entry> | undefined> | undefined;
export function clearZeroRetentionCache() { cache = undefined; pending = undefined; }

const has = (names: string[], name: string) => names.some(n => n.toLowerCase() === name.toLowerCase());

function parse(data: unknown): Map<string, Entry> {
  const models = new Map<string, Entry>(), rows = (data as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return models;
  const byModel = new Map<string, { provider: string; slug: string; prompt: number; completion: number; safety: boolean }[]>();
  for (const e of rows) {
    const provider = e?.provider_name, id = e?.model_id, prompt = Number(e?.pricing?.prompt) * 1e6, completion = Number(e?.pricing?.completion) * 1e6;
    if (typeof id !== 'string' || typeof provider !== 'string' || !(prompt >= 0) || !(completion >= 0)) continue;
    if (has(IGNORE, provider) || (ONLY[id] && !has(ONLY[id], provider))) continue;
    const list = byModel.get(id) ?? []; byModel.set(id, list);
    // 没写明是不是安全留存的，按「是」处理
    list.push({ provider, slug: String(e.tag ?? provider).split('/')[0], prompt, completion, safety: e.safety_retention !== false });
  }
  for (const [id, list] of byModel) {
    const avoid = [...new Set(list.filter(e => e.safety).map(e => e.slug))], usable = list.filter(e => !avoid.includes(e.slug));
    if (usable.length) models.set(id, { avoid, prompt: Math.max(...usable.map(e => e.prompt)), completion: Math.max(...usable.map(e => e.completion)) });
  }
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

/** 请求体里的 `provider`。名单取不到也照样带硬性限制，不放宽。 */
export async function zeroRetentionRouting(modelId: string): Promise<{ zdr: true; data_collection: 'deny'; only?: string[]; ignore: string[] }> {
  const avoid = (await endpoints())?.get(modelId)?.avoid ?? [];
  return { zdr: true, data_collection: 'deny', ...(ONLY[modelId] ? { only: ONLY[modelId] } : {}), ignore: [...IGNORE, ...avoid] };
}

/** 预留额度用的最高单价；不知道就返回 null，由调用方按菜单价处理。 */
export async function zeroRetentionMaxPrice(modelId: string): Promise<{ prompt: number; completion: number } | null> {
  const e = (await endpoints())?.get(modelId);
  return e ? { prompt: e.prompt, completion: e.completion } : null;
}
