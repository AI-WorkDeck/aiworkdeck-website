import { INTL_DEFAULT_MODEL, platformModels } from './platform-ai/catalog';
import { BAILIAN_CHOICE_ONLY, platformProvider } from './platform-ai/config';
import { modelAllowed, type AiRegion } from './platform-ai/ai-region';
import { safetyRetentionOnly, zeroRetentionFilter } from './platform-ai/zero-retention';
import { getAiConfig } from '@/lib/ai-config';

/** Skill menu: domestic models follow workspace grants and the live Bailian price catalog.
 * International models follow OpenRouter’s text-capable catalog, limited to those with a zero-retention provider
 * and to those offered in the requester's region (lib/platform-ai/ai-region.ts). */
export interface AiModelOption {
  id: string;
  /** 展示名：真实模型名（用户拍板：不做档位化抽象） */
  label: string;
  /** 速度标注（约多少秒出全稿），进词典没必要——模型名本身就不翻译 */
  note: { zh: string; en: string };
  /** 深推理模型：先长时间输出 reasoning 再落笔，前端构思期要显示思考进度 */
  deep?: boolean;
  /** 供应方可能为安全审查保留部分内容：菜单里加一句说明 */
  safetyRetention?: boolean;
  /** 上游总时限（毫秒）。深推理模型给足 5 分钟，普通模型 2 分钟兜底。 */
  timeoutMs: number;
}

const NORMAL_TIMEOUT_MS = 120_000;
const DEEP_TIMEOUT_MS = 300_000;


export async function listAiModels(region: AiRegion): Promise<AiModelOption[]> {
  const cn = platformProvider() === 'bailian';
  const kept = cn ? () => true : await zeroRetentionFilter(), safety = cn ? () => false : await safetyRetentionOnly();
  return (await platformModels()).filter(m => kept(m.id) && modelAllowed(m.id, region)).map(m => ({ id:m.id,label:m.name,note:{zh:'',en:''},deep:m.supportsReasoning,safetyRetention:safety(m.id),timeoutMs:m.supportsReasoning?DEEP_TIMEOUT_MS:NORMAL_TIMEOUT_MS }));
}

/**
 * 默认模型：后台配置（ai-config.json 的 model）优先，但必须在菜单内；
 * 不在菜单（配错/已下线/没有不留存的供应方）时，国际站先用平台默认模型，再落回菜单里第一个允许作默认的模型（只供用户自选的型号除外，目录顺序由供应商决定），绝不把请求发给菜单外的模型。
 * 国际站的后台配置模型只给有闭源模型可用的地区，其余地区用平台默认模型。
 */
export async function defaultAiModel(region: AiRegion): Promise<AiModelOption> {
  const models = await listAiModels(region);
  const useConfigured = platformProvider() === 'bailian' || Object.values(region.closedWeight).some(Boolean);
  const configured = useConfigured ? getAiConfig().model : undefined;
  const model = models.find(m => m.id === configured) || models.find(m => m.id === INTL_DEFAULT_MODEL) || models.find(m => !BAILIAN_CHOICE_ONLY.has(m.id));
  if (!model) throw new Error('catalog_unavailable');
  return model;
}

/** 校验用户点选的模型；非法值一律折回默认，不给前端拼 id 直通任意模型的口子。 */
export async function resolveAiModel(requested: unknown, region: AiRegion): Promise<AiModelOption> {
  if (typeof requested === 'string' && requested) {
    const hit = (await listAiModels(region)).find(m => m.id === requested);
    if (hit) return hit;
  }
  return defaultAiModel(region);
}
