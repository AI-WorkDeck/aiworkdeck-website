/**
 * SaaS 订阅档位数字的单一来源（定稿 v2）。
 *
 * 调价只改这里；组件与词典模板用占位符（如 `{monthly}`）插值，不散写数字。
 * 「年付省 ¥298」等优惠算术在支付实扣确认前**不上稿**——本模块故意不导出
 * yearlySavings / showYearlySavings，避免误用。
 *
 * 商业授权询价档表（内部使用 / OEM / 人数年费）仍在 `lib/pricing.ts`，
 * 不在本页首屏渲染。
 */
import { formatSiteAmount, siteConfig, type SiteId } from './site-config';

export const PRO_INTRO_MONTHS = 3 as const;

/** 「¥10 大约能……」里的 10 元 / 10 美元，也是最小的充值按钮。 */
export const TOP_UP_EXAMPLE_CENTS = 1000;

/**
 * 审一份 10 页左右的合同，用户付多少（分）。实测，取两次里贵的一次：2026-12-26，Qwen3.8-Max，按价目 × 1.2，14 条批注。
 * 程序或价目有大改动就重测。国际站没有实测，不写。
 */
export const CONTRACT_REVIEW_CENTS: Record<SiteId, number | null> = { cn: 443, intl: null };

export const SAAS_PRICING = {
    /** 个人 Pro 首 3 个月特惠展示价 */
    proIntroMonthly: '¥9.9',
    /** 个人 Pro 首 3 个月周期数 */
    proIntroMonths: PRO_INTRO_MONTHS,
    /** 个人 Pro 月付展示价 */
    proMonthly: '¥149',
    /** 个人 Pro 年付展示价 */
    proYearly: '¥1490',
    /**
     * Team 席位参考带（仅小字；大字永远是「按席位计费 · 联系我们」）。
     * 首屏不锁死唯一席位价。
     */
    teamSeatReference: '¥399–799',
} as const;

export type SaasPricing = typeof SAAS_PRICING;

/**
 * 个人 Pro 实扣价（单位：分，CNY）。微信 Native 建单与回调校验的唯一金额来源。
 * 必须与上面的展示价一致——scripts/verify-pro-subscription.mts 会断言两者对得上。
 */
export const SAAS_PRICE_FEN = {
    proIntroMonthly: 990,
    proMonthly: 14900,
    proYearly: 149000,
} as const;

/**
 * 国际站（USD / Stripe Checkout）个人 Pro 展示价与实扣价（单位：美分）。
 * 首 3 个月特惠规则与国内站相同（PRO_INTRO_MONTHS）；年付在两站都不售卖，故这里不定美元年付价。
 * scripts/verify-pro-subscription.mts 在国际站断言展示价与实扣价对得上。
 */
export const SAAS_PRICING_USD = {
    proIntroMonthly: '$1.99',
    proIntroMonths: PRO_INTRO_MONTHS,
    proMonthly: '$19.99',
} as const;

export const SAAS_PRICE_CENTS_USD = {
    proIntroMonthly: 199,
    proMonthly: 1999,
} as const;

const IS_USD_SITE = siteConfig.currency === 'USD';

/** 本站（部署级币种）的 Pro 展示价：国内站 = SAAS_PRICING，国际站 = SAAS_PRICING_USD。页面一律用它。 */
export const SITE_SAAS_PRICING: { proIntroMonthly: string; proMonthly: string } = IS_USD_SITE ? SAAS_PRICING_USD : SAAS_PRICING;

/** 本站 Pro 月付实扣价（本站币种最小单位）：国内站 = SAAS_PRICE_FEN，国际站 = SAAS_PRICE_CENTS_USD。 */
export const SITE_PRO_PRICE_MINOR: { proIntroMonthly: number; proMonthly: number } = IS_USD_SITE ? SAAS_PRICE_CENTS_USD : SAAS_PRICE_FEN;

/** 商业授权说明 */
export const COMMERCIAL_LICENSE_URL =
    'https://github.com/AI-WorkDeck/aiworkdeck/blob/master/legal/COMMERCIAL-LICENSE.md';

/** Pro retail-value allowance; snapshotted per paid period, never wallet cash. Amounts are in the site currency's cents. */
export const SUBSCRIPTION_LIMITS_CNY = { monthlyCents: 74500, weeklyCents: 20000, cloudStorageBytes: 3 * 1024 ** 3, relayBytes: 200 * 1024 ** 2 } as const;
export const SUBSCRIPTION_LIMITS_USD = { monthlyCents: 10000, weeklyCents: 2700, cloudStorageBytes: 3 * 1024 ** 3, relayBytes: 200 * 1024 ** 2 } as const;
/** This deployment's allowance: CNY fen on the mainland site, USD cents on the international site. */
export const SUBSCRIPTION_LIMITS: { monthlyCents: number; weeklyCents: number; cloudStorageBytes: number; relayBytes: number } =
    IS_USD_SITE ? SUBSCRIPTION_LIMITS_USD : SUBSCRIPTION_LIMITS_CNY;

/** 把「{monthly} 的 AI 用量，每周最多 {weekly}」填成金额。 */
export const aiUseLine = (text: string): string => text
    .replace('{monthly}', formatSiteAmount(SUBSCRIPTION_LIMITS.monthlyCents).replace(/\.00$/, ''))
    .replace('{weekly}', formatSiteAmount(SUBSCRIPTION_LIMITS.weeklyCents).replace(/\.00$/, ''));
