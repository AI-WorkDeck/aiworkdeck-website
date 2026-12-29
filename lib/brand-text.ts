// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Texts name the brand with tokens ([[brand]], [[company]], [[web.cn]], ... see brand/README.md in the main repo).
 * They are replaced here, once, before a text reaches a page or a mail; never in text a user typed.
 */
import { SITE_ID, siteConfig } from '@/lib/site-config';
import { SITE_PRICING, SAAS_PRICING } from '@/lib/saas-pricing';
import generated from './brand-tokens.generated.json';

type Values = Record<string, string>;
const { common, own } = (generated as unknown as Record<string, { common: Values; own: Record<string, Values> }>)[SITE_ID];

/** A private or staging deployment may have its own address and contact (lib/site-config.ts). */
const DEPLOYED: Values = { 'support.email': siteConfig.legalEntity.contactEmail, 'web.origin': siteConfig.origin, 'web.host': siteConfig.host };

/** Prices inside texts. The two texts with a plan price are shown on the mainland site only, so they are in yuan. */
const PRICES: Values = { 'price.intro': SAAS_PRICING.proIntroMonthly, 'price.standard': SAAS_PRICING.proMonthly.slice(1), 'share.author': String(SITE_PRICING.marketplace?.authorPercent ?? '') };

const TOKEN = /\[\[([a-z]+(?:\.[a-z]+)?(?::[a-z]+)?)\]\]/g;

/** The value of one token. An inflected form falls back to the plain name in a language the brand does not offer. */
/** What prices of skills are given in. A site that takes no paid submissions does not show these texts. */
function priceCurrency(lang: string): Values {
  const chinese = lang === 'zh' || lang === 'zh-hant';
  if (siteConfig.currency === 'USD' && siteConfig.allowPaidSubmissions) return { 'price.currency': chinese ? '美元' : 'USD' };
  // Arabic writes the yuan as a word, in two forms.
  return { 'price.currency': chinese ? '元' : 'CNY', 'price.currency:word': 'يوان صيني', 'price.currency:acc': 'يوانًا صينيًا' };
}

function tokenValue(key: string, lang: string): string {
  const table: Values = { ...common, ...(own[lang] ?? own.en), ...DEPLOYED, ...PRICES, ...priceCurrency(lang) };
  if (key === 'brand.upper') return table.brand.toUpperCase();
  const value = table[key] ?? table[key.split(':')[0]];
  if (value === undefined) throw new Error(`Unknown brand token [[${key}]]`);
  return value;
}

export function brandText(text: string, lang: string): string {
  return text.includes('[[') ? text.replace(TOKEN, (_, key: string) => tokenValue(key, lang)) : text;
}

/** A text that names a site the brand does not have would read "the international site ()". */
const namesMissingSite = (text: string): boolean =>
  [...text.matchAll(/\[\[(web\.(?:cn|intl|us))\]\]/g)].some(([, key]) => !tokenValue(key, 'en'));
/** One text in every language: { zh, en, ... }. */
const isText = (value: unknown): value is Record<string, string> =>
  value !== null && typeof value === 'object' && 'zh' in value && 'en' in value && Object.values(value).every(v => typeof v === 'string');
/** An entry of a list that is such a text, in one language or in all. */
const leftOut = (entry: unknown): boolean =>
  typeof entry === 'string' ? namesMissingSite(entry) : isText(entry) && Object.values(entry).some(namesMissingSite);

/**
 * The same for every string in nested objects and arrays. In a map by language ({ zh, en, ... }) each entry uses its
 * own; a list entry that names a missing site is left out.
 */
export function brandTexts<T>(value: T, lang: string): T {
  if (typeof value === 'string') return brandText(value, lang) as T;
  if (Array.isArray(value)) return value.filter(v => !leftOut(v)).map(v => brandTexts(v, lang)) as T;
  if (value !== null && typeof value === 'object') {
    const languages = 'zh' in value && 'en' in value ? own : {};
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, brandTexts(v, k in languages ? k : lang)])) as T;
  }
  return value;
}
