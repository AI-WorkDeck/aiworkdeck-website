// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'server-only';
import type { Locale } from '@/i18n-config';
import { i18n, isLocale, pickLocale } from '@/i18n-config';
import { brand } from '@/lib/brand';
import { SITE_PRICING } from '@/lib/saas-pricing';
import { brandTexts } from '@/lib/brand-text';
import type ownTexts from '@/content/legal/operator-change-texts/en.json';
import { operatorChangeTexts } from '@/lib/operator-change.generated';

const baseDictionaries = {
    en: () => import('@/dictionaries/en.json').then((module) => module.default),
    zh: () => import('@/dictionaries/zh.json').then((module) => module.default),
};

/** The entries of operator-change-texts are there for the default brand only. */
export type Dictionary = Awaited<ReturnType<typeof baseDictionaries.en>> & typeof ownTexts;

const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Recursively merges `override` over `base`, preserving `base` keys when missing or empty in `override`.
 */
export function deepMergeDictionary<T>(base: T, override: unknown): T {
    if (override === undefined || override === null) {
        return base;
    }
    if (typeof base === 'string') {
        return (typeof override === 'string' && override.length > 0 ? override : base) as T;
    }
    if (Array.isArray(base)) {
        if (!Array.isArray(override) || override.length === 0) {
            return base;
        }
        if (base.some((item) => isPlainObject(item))) {
            return base.map((item, idx) =>
                idx < override.length ? deepMergeDictionary(item, override[idx]) : item
            ) as T;
        }
        return override as T;
    }
    if (isPlainObject(base) && isPlainObject(override)) {
        const result: Record<string, unknown> = { ...base };
        for (const key of Object.keys(override)) {
            if (key in base) {
                result[key] = deepMergeDictionary(
                    (base as Record<string, unknown>)[key],
                    override[key]
                );
            } else {
                result[key] = override[key];
            }
        }
        return result as T;
    }
    // 复数对象（lib/plural.ts）在没有单复数的语言里可以写成一个字符串（日/韩/越……），用它，不回退英文
    if (isPlainObject(base) && 'other' in base && Object.keys(base).every(k => PLURAL_CATEGORIES.has(k)) && typeof override === 'string' && override.length > 0) {
        return override as T;
    }
    return (typeof override === typeof base ? override : base) as T;
}

/** "Pro" with the word for "personal" that a language puts before or after it. */
const PLAN = /(?:(?:Personal|Personnel|Personale|Persoonlijke?|Pessoal|Kişisel|Личный|προσωπικό|व्यक्तिगत|个人|個人|個人向け|개인) ?)?(?<![A-Za-z])Pro(?![A-Za-z])(?: (?:Pribadi|Peribadi|personal|personale|pessoal|individuel|für Einzelpersonen|الشخصي|ส่วนบุคคล|cá nhân))?/g;

/** Another brand's plan has its own name (pricing.json), and its terms have their own numbering. */
function ownOffer(dictionary: Dictionary, locale: Locale): Dictionary {
    if (brand.isDefault) return dictionary;
    const name = SITE_PRICING.pro && pickLocale(SITE_PRICING.pro.name, locale);
    const terms = dictionary.common.footer.terms;
    const walk = (value: unknown, key = ''): unknown =>
        typeof value === 'string' ? (key === 'termsLink' ? terms : name ? value.replace(PLAN, () => name) : value)
            : Array.isArray(value) ? value.map(v => walk(v))
                : isPlainObject(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'updatesPage' ? v : walk(v, k)])) : value;
    return walk(dictionary) as Dictionary;
}

async function build(locale: Locale): Promise<Dictionary> {
    // import() puts every dictionary into the build output. Reading the files from the checkout would let a running
    // server show the texts of a newer commit with older code while a deployment is under way.
    const [texts, own] = await Promise.all([
        locale === 'en' || locale === 'zh' ? baseDictionaries[locale]()
            : import(`./dictionaries/${locale}.json`).then((module: { default: unknown }) => module.default),
        operatorChangeTexts(locale),
    ]);
    const merged = deepMergeDictionary(brandTexts(texts, locale), brandTexts(own, locale)) as Dictionary;
    return locale === 'en' || locale === 'zh' ? merged : deepMergeDictionary(await build(locale === 'zh-hant' ? 'zh' : 'en'), merged);
}

/** Dictionaries cannot change while the server runs, so each is built once, when its language is first asked for. */
const built = new Map<Locale, Promise<Dictionary>>();

/**
 * Loads the dictionary for any of the 20 supported locales, with the brand's names filled in.
 * - `zh-hant` deep-merges `dictionaries/zh-hant.json` over `zh.json`.
 * - All other locales deep-merge `dictionaries/<slug>.json` over `en.json`.
 * - Unknown locale strings fall back to `i18n.defaultLocale`.
 */
export const getDictionary = (locale: Locale): Promise<Dictionary> => {
    const resolved: Locale = isLocale(locale) ? locale : i18n.defaultLocale;
    let dictionary = built.get(resolved);
    if (!dictionary) built.set(resolved, (dictionary = build(resolved).then(d => ownOffer(d, resolved))));
    return dictionary;
};
