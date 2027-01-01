import { getAiConfig } from './ai-config';
import { brand } from './brand';
import { SITE_PRICING } from './saas-pricing';

/**
 * 固定 feature 商品目录（PR-W3）。
 *
 * 这些是桌面端本地小功能的一次性解锁 SKU（总 Spec §5）：购买后写 entitlements，
 * 桌面端 EntitlementService 按 feature 名放开免费额度限制。
 * 价格默认值在品牌目录的 pricing.json（没有 = 不卖，价格 0），管理后台「商品定价」可改（存 data/ai-config.json 的 featurePrices，
 * 与 AI 配置同一套文件层机制）。
 */

export interface FeatureProduct {
  /** entitlement feature 名，与桌面端 FeatureCatalog 对齐 */
  key: 'clipboard.unlimited' | 'stage.unlimited';
  /** 中文名是订单/账单里的规范名称，英文名仅用于 EN 页面展示 */
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  /** 0 = 本品牌不卖 */
  defaultPriceCents: number;
}

/** 定价上限：¥1999（与 Skill/插件定价同一上限） */
export const MAX_PRICE_CENTS = 199900;

export const FEATURE_PRODUCTS: FeatureProduct[] = [
  {
    key: 'clipboard.unlimited',
    name: '无线剪贴板无限版',
    nameEn: 'Unlimited Wireless Clipboard',
    description: '解除免费额度限制（最多回溯 20 条且保留 3 天），剪贴记录不限量、不过期。',
    descriptionEn: 'Removes the free-tier limit (last 20 entries, kept for 3 days): unlimited clipboard history that never expires.',
    defaultPriceCents: SITE_PRICING.unlocks?.['clipboard.unlimited'] ?? 0,
  },
  {
    key: 'stage.unlimited',
    name: 'Stage 文件缓存区无限版',
    nameEn: 'Unlimited Stage File Cache',
    description: '解除免费额度限制（最多 20 个文件、总量 500MB），缓存区容量不设上限。',
    descriptionEn: 'Removes the free-tier limit (up to 20 files, 500MB total): no cap on the cache area.',
    defaultPriceCents: SITE_PRICING.unlocks?.['stage.unlimited'] ?? 0,
  },
];

/**
 * 这两项对所有账户免费（业主 2026-12-26，item 722）；其他品牌照自己的价格卖。仍留在目录里：已发布的桌面端会照旧发起购买，
 * 服务端答「已拥有」、不扣款，桌面端随即刷新并解锁；已经买过的记录也还要显示名称。
 */
export const isFreeFeature = (feature: string): boolean => brand.isDefault && FEATURE_PRODUCTS.some(p => p.key === feature);

export function getFeatureProduct(key: string): (FeatureProduct & { priceCents: number }) | undefined {
  const product = FEATURE_PRODUCTS.find(p => p.key === key);
  if (!product) return undefined;
  return { ...product, priceCents: featurePriceCents(product) };
}

export function listFeatureProducts(): Array<FeatureProduct & { priceCents: number }> {
  return FEATURE_PRODUCTS.map(p => ({ ...p, priceCents: featurePriceCents(p) }));
}

/** 生效价格 = admin 覆盖价（合法时）否则默认价 */
function featurePriceCents(product: FeatureProduct): number {
  if (!product.defaultPriceCents) return 0;
  const override = getAiConfig().featurePrices?.[product.key];
  if (Number.isInteger(override) && (override as number) >= 1 && (override as number) <= MAX_PRICE_CENTS) {
    return override as number;
  }
  return product.defaultPriceCents;
}
