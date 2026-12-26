// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { toBaseLocale, type Locale } from '@/i18n-config';
import { longDate } from '@/lib/long-date';
import { gongfuCanMove, INTL_LAUNCH_DATE, INTL_LOGS_ALL_STOPPED, INTL_NOTICE_DATE, SITE_ID } from '@/lib/site-config';
import texts from './announcement-intl.json';

const LOGS = {
    zh: INTL_LOGS_ALL_STOPPED ? '现已停止' : '现在大部分已停止',
    en: INTL_LOGS_ALL_STOPPED ? 'this has stopped' : 'this has mostly stopped',
};

/** 国际站换运营公司的公告，显示在更新页；北京公富的老账户能不能换约，各有一版。国内站返回 null。 */
export function operatorAnnouncement(lang: Locale): { title: string; date: string; textLang: 'zh' | 'en'; paragraphs: string[] } | null {
    if (SITE_ID !== 'intl') return null;
    const textLang = toBaseLocale(lang) === 'zh' ? 'zh' : 'en';
    const { title, paragraphs } = texts[gongfuCanMove() ? 'move' : 'stay'][textLang];
    const values: Record<string, string> = { base: `/${lang}/legal`, launch: longDate(INTL_LAUNCH_DATE, textLang), logs: LOGS[textLang] };
    return { title, date: INTL_NOTICE_DATE, textLang, paragraphs: paragraphs.map(p => p.replace(/\{(\w+)\}/g, (_, key: string) => values[key])) };
}
