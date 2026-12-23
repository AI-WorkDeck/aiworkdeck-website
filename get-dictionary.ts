// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'server-only';
import type { Locale } from '@/i18n-config';
import { i18n, isLocale } from '@/i18n-config';
import { brandTexts } from '@/lib/brand-text';

const baseDictionaries = {
    en: () => import('@/dictionaries/en.json').then((module) => module.default),
    zh: () => import('@/dictionaries/zh.json').then((module) => module.default),
};

export type Dictionary = Awaited<ReturnType<typeof baseDictionaries.en>>;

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

async function build(locale: Locale): Promise<Dictionary> {
    if (locale === 'en') return brandTexts(await baseDictionaries.en(), 'en');
    if (locale === 'zh') return brandTexts(await baseDictionaries.zh(), 'zh') as unknown as Dictionary;
    const base = await getDictionary(locale === 'zh-hant' ? 'zh' : 'en');
    // import() puts every dictionary into the build output. Reading the files from the checkout would let a running
    // server show the texts of a newer commit with older code while a deployment is under way.
    const override: { default: unknown } = await import(`./dictionaries/${locale}.json`);
    return deepMergeDictionary(base, brandTexts(override.default, locale));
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
    if (!dictionary) built.set(resolved, (dictionary = build(resolved)));
    return dictionary;
};
