/**
 * SaaS 订阅档位数字的单一来源（定稿 v2）。
 *
 * 金额来自品牌目录的 pricing.json；组件与词典模板用占位符（如 `{monthly}`）插值，不散写数字。
 * 「年付省 ¥298」等优惠算术在支付实扣确认前**不上稿**——本模块故意不导出
 * yearlySavings / showYearlySavings，避免误用。
 *
 * 商业授权询价档表（内部使用 / OEM / 人数年费）仍在 `lib/pricing.ts`，
 * 不在本页首屏渲染。
 */
import type { PluralForms } from './plural';
import { formatSiteAmount, siteConfig, type SiteId } from './site-config';
import { brand, REPO_URL, type SitePricing } from './brand';

export const PRO_INTRO_MONTHS = 3 as const;

const CNY = brand.pricing.cn ?? {};
const USD = brand.pricing.intl ?? {};
/** What this site sells; empty when the brand has no prices for it. */
export const SITE_PRICING: SitePricing = siteConfig.currency === 'USD' ? USD : CNY;

/** ¥9.9, ¥149, $1.99; empty for a price that does not exist. */
export function priceLabel(symbol: string, minor: number | undefined): string {
    if (minor === undefined) return '';
    return symbol + (symbol === '¥' || minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2));
}

/** 「¥10 大约能……」里的 10 元 / 10 美元，也是最小的充值按钮；其他品牌取它自己最小的一档。 */
export const TOP_UP_EXAMPLE_CENTS = SITE_PRICING.topUp?.amounts[0] ?? 1000;

/** TOP_UP_EXAMPLE_CENTS 大约能问几个问题。按 2026-12 两站实际用量算（10 元 30 个、10 美元 250 个）：四个问题里三个比这便宜，再往下取整。 */
const questions = (per1000: number) => Math.floor(per1000 * TOP_UP_EXAMPLE_CENTS / 1000);
export const QUESTIONS_PER_EXAMPLE: Record<SiteId, number> = { cn: questions(30), intl: questions(250) };

/**
 * 审一份 10 页左右的合同，用户付多少（分）。实测，取两次里贵的一次：2026-12-26，Qwen3.8-Max，按价目 × 1.2，14 条批注。
 * 程序或价目有大改动就重测。国际站没有实测，不写。
 */
export const CONTRACT_REVIEW_CENTS: Record<SiteId, number | null> = { cn: 443, intl: null };

export const SAAS_PRICING = {
    /** 个人 Pro 前 3 次的展示价 */
    proIntroMonthly: priceLabel('¥', CNY.pro?.intro),
    /** 个人 Pro 首 3 个月周期数 */
    proIntroMonths: PRO_INTRO_MONTHS,
    /** 个人 Pro 月付展示价 */
    proMonthly: priceLabel('¥', CNY.pro?.monthly),
    /** 个人 Pro 年付展示价：不售卖，只为旧单保留 */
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
 * 与上面的展示价同源（品牌目录的 pricing.json）——scripts/verify-pro-subscription.mts 会断言两者对得上。
 * undefined = 本品牌不卖。年付不售卖，金额只用于旧单履约。
 */
export const SAAS_PRICE_FEN = {
    proIntroMonthly: CNY.pro?.intro,
    proMonthly: CNY.pro?.monthly,
    proYearly: 149000,
} as const;

/**
 * 国际站（USD / Stripe Checkout）个人 Pro 展示价与实扣价（单位：美分）。
 * 前 3 次的规则与国内站相同（PRO_INTRO_MONTHS）；年付在两站都不售卖，故这里不定美元年付价。
 * scripts/verify-pro-subscription.mts 在国际站断言展示价与实扣价对得上。
 */
export const SAAS_PRICING_USD = {
    proIntroMonthly: priceLabel('$', USD.pro?.intro),
    proIntroMonths: PRO_INTRO_MONTHS,
    proMonthly: priceLabel('$', USD.pro?.monthly),
} as const;

export const SAAS_PRICE_CENTS_USD = {
    proIntroMonthly: USD.pro?.intro,
    proMonthly: USD.pro?.monthly,
} as const;

const IS_USD_SITE = siteConfig.currency === 'USD';

/** 本站（部署级币种）的 Pro 展示价：国内站 = SAAS_PRICING，国际站 = SAAS_PRICING_USD。页面一律用它。 */
export const SITE_SAAS_PRICING: { proIntroMonthly: string; proMonthly: string } = IS_USD_SITE ? SAAS_PRICING_USD : SAAS_PRICING;

/** 本站 Pro 月付实扣价（本站币种最小单位）：国内站 = SAAS_PRICE_FEN，国际站 = SAAS_PRICE_CENTS_USD。 */
export const SITE_PRO_PRICE_MINOR: { proIntroMonthly?: number; proMonthly?: number } = IS_USD_SITE ? SAAS_PRICE_CENTS_USD : SAAS_PRICE_FEN;

/** 商业授权说明 */
export const COMMERCIAL_LICENSE_URL = `${REPO_URL}/blob/master/legal/COMMERCIAL-LICENSE.md`;

/** Pro retail-value allowance; snapshotted per paid period, never wallet cash. Amounts are in the site currency's cents. */
const limits = ({ pro }: SitePricing) => ({ monthlyCents: pro?.credits.monthly ?? 0, weeklyCents: pro?.credits.weekly ?? 0, cloudStorageBytes: 3 * 1024 ** 3, relayBytes: 200 * 1024 ** 2 });
export const SUBSCRIPTION_LIMITS_CNY = limits(CNY);
export const SUBSCRIPTION_LIMITS_USD = limits(USD);
/** This deployment's allowance: CNY fen on the mainland site, USD cents on the international site. */
export const SUBSCRIPTION_LIMITS: { monthlyCents: number; weeklyCents: number; cloudStorageBytes: number; relayBytes: number } =
    IS_USD_SITE ? SUBSCRIPTION_LIMITS_USD : SUBSCRIPTION_LIMITS_CNY;
/** What Pro included before orders kept their own terms, for those orders only. Never change these numbers. */
export const SUBSCRIPTION_LIMITS_BEFORE_TERMS: { monthlyCents: number; weeklyCents: number } =
    IS_USD_SITE ? { monthlyCents: 10000, weeklyCents: 2700 } : { monthlyCents: 74500, weeklyCents: 20000 };
/** false when the weekly amount is the whole allowance: then no text names a week. */
export const hasWeeklyLimit = ({ monthlyCents, weeklyCents }: { monthlyCents: number; weeklyCents: number }): boolean => weeklyCents < monthlyCents;

/** 整数金额不带小数：¥10、¥4.43。 */
export const shortAmount = (cents: number): string => formatSiteAmount(cents).replace(/\.00$/, '');

export interface ServiceCount { text: PluralForms; count: number }
/** The lines for another amount: the example's numbers in proportion, rounded down; a line that comes to nothing is left out. */
export const countsFor = (counts: ServiceCount[], amountCents: number): ServiceCount[] =>
    counts.map(line => ({ ...line, count: Math.floor(line.count * amountCents / TOP_UP_EXAMPLE_CENTS) })).filter(line => line.count > 0);

/** Pro 的占位符 → 本站的数字。 */
export const PRO_VALUES: Record<string, string> = {
    months: String(PRO_INTRO_MONTHS),
    intro: SITE_SAAS_PRICING.proIntroMonthly,
    standard: SITE_SAAS_PRICING.proMonthly,
    monthly: shortAmount(SUBSCRIPTION_LIMITS.monthlyCents),
    weekly: shortAmount(SUBSCRIPTION_LIMITS.weeklyCents),
    size: `${SUBSCRIPTION_LIMITS.cloudStorageBytes / 1024 ** 3} GB`,
};
/** 占位符换成金额。阿拉伯语句子里金额要隔开，不然「¥149」会显示成「149¥」。 */
export const fillAmounts = (text: string, values: Record<string, string>): string => {
    const rtl = /[\u0600-\u06FF]/.test(text);
    return text.replace(/\{(\w+)\}/g, (all, key) => key in values ? (rtl ? `\u2066${values[key]}\u2069` : values[key]) : all);
};
export const proText = (text: string): string => fillAmounts(text, PRO_VALUES);
/** The answer about what Pro includes: the one without a week where Pro has no weekly limit. `p` = dict.pricingPage.saasFaq.allowance */
export const allowanceAnswer = (p: { a: string; aNoWeek: string }): string => proText(hasWeeklyLimit(SUBSCRIPTION_LIMITS) ? p.a : p.aNoWeek);

/** 我们自己的页面上只写「Pro」；其他品牌写它自己的套餐名。`p` = dict.pricingPage.pro */
export const proName = (p: { title: string }): string => brand.isDefault ? 'Pro' : p.title;
/** Pro 包含什么，一行一条。另卖两项功能的其他品牌多一行：我们这里两项功能对所有账户免费。`panes` = dict.pricingPage.panes */
export const proPerks = (p: { perk2: string }, panes: Record<'aiUse' | 'weekly' | 'storage', string>): string[] => {
    const unlocks = SITE_PRICING.unlocks;
    return [panes.aiUse, ...(hasWeeklyLimit(SUBSCRIPTION_LIMITS) ? [panes.weekly] : []), panes.storage, ...(!brand.isDefault && unlocks?.['clipboard.unlimited'] && unlocks['stage.unlimited'] ? [p.perk2] : [])];
};

/** 「不自动扣款。在 iPhone 上买的会自动续费。」App Store 订阅只在国内站有，国际站只说前一句。`p` = dict.pricingPage.pro */
export const proRenewal = (p: { trial: string; iphone: string }): string =>
    siteConfig.paymentChannel === 'wxpay' && brand.isDefault ? `${p.trial}${p.trial.endsWith('。') ? '' : ' '}${p.iphone}` : p.trial;

/** Sentences one after the other: no space after a Chinese or Japanese full stop */
export const sentences = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ').replace(/。 /g, '。');
