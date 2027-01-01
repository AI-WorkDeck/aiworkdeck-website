// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { LOCALE_META, type Locale } from '@/i18n-config';

/** YYYY-MM-DD，而且真有这一天。 */
export const isDate = (date: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const day = Date.parse(`${date}T00:00:00Z`);
    return !Number.isNaN(day) && new Date(day).toISOString().slice(0, 10) === date;
};

/** 正文里的日期写法；还没填的日期原样返回。 */
export function longDate(date: string, lang: Locale): string {
    if (!isDate(date)) return date;
    const [y, m, d] = date.split('-').map(Number);
    if (lang === 'zh' || lang === 'zh-hant') return `${y} 年 ${m} 月 ${d} 日`;
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : LOCALE_META[lang].bcp47, {
        year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`));
}
