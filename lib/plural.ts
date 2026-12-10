// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { LOCALE_META, type Locale } from '@/i18n-config';

/**
 * 计数文案的单复数（"1 install" / "2 installs"；阿拉伯语 6 种形式、俄语 4 种）。
 * 词典值可以是普通字符串（中日韩等无单复数的语言），也可以是按 CLDR 复数类别
 * （zero/one/two/few/many/other）分开的对象；{n} 会被替换成数字。
 */
export type PluralForms = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>);

const rules = new Map<Locale, Intl.PluralRules>();

export function plural(lang: Locale, n: number, forms: PluralForms): string {
    if (typeof forms === 'string') return forms.replace('{n}', String(n));
    let r = rules.get(lang);
    if (!r) rules.set(lang, (r = new Intl.PluralRules(LOCALE_META[lang].bcp47)));
    return (forms[r.select(n)] ?? forms.other).replace('{n}', String(n));
}
