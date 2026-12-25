// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { toBaseLocale, type Locale } from '@/i18n-config';
import notice from './cross-border-intl.json';
import type { LegalBlock } from './types';

/** 国际站的出境告知：原签约方是北京公富的老账户换约前看。改内容时同时改 lib/site-config.ts 的 INTL_CROSS_BORDER_VERSION。 */
export const crossBorderPath = (lang: Locale): string => `/${lang}/legal/cross-border`;

export function crossBorderNotice(lang: Locale): { title: string; textLang: 'zh' | 'en'; blocks: LegalBlock[] } {
    const textLang = toBaseLocale(lang) === 'zh' ? 'zh' : 'en';
    return { title: textLang === 'zh' ? '出境告知' : 'Cross-border notice', textLang, blocks: notice[textLang] as LegalBlock[] };
}
