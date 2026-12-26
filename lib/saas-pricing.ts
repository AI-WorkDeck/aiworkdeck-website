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
import type { PluralForms } from './plural';
import { formatSiteAmount, siteConfig, type SiteId } from './site-config';

export const PRO_INTRO_MONTHS = 3 as const;

/** 「¥10 大约能……」里的 10 元 / 10 美元，也是最小的充值按钮。 */
export const TOP_UP_EXAMPLE_CENTS = 1000;

/** 10 元 / 10 美元大约能问几个问题。按 2026-12 两站实际用量算：四个问题里三个比这便宜，再往下取整。 */
export const QUESTIONS_PER_EXAMPLE: Record<SiteId, number> = { cn: 30, intl: 250 };

/**
 * 审一份 10 页左右的合同，用户付多少（分）。实测，取两次里贵的一次：2026-12-26，Qwen3.8-Max，按价目 × 1.2，14 条批注。
 * 程序或价目有大改动就重测。国际站没有实测，不写。
 */
export const CONTRACT_REVIEW_CENTS: Record<SiteId, number | null> = { cn: 443, intl: null };

export const SAAS_PRICING = {
    /** 个人 Pro 前 3 次的展示价 */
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
 * 前 3 次的规则与国内站相同（PRO_INTRO_MONTHS）；年付在两站都不售卖，故这里不定美元年付价。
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

/** 「不自动扣款。在 iPhone 上买的会自动续费。」App Store 订阅只在国内站有，国际站只说前一句。`p` = dict.pricingPage.pro */
export const proRenewal = (p: { trial: string; iphone: string }): string =>
    siteConfig.paymentChannel === 'wxpay' ? `${p.trial}${p.trial.endsWith('。') ? '' : ' '}${p.iphone}` : p.trial;

/** Sentences one after the other: no space after a Chinese or Japanese full stop */
export const sentences = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ').replace(/。 /g, '。');
