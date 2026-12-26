// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { siteConfig } from '@/lib/site-config';

/** 国际站原文本入口页的地址。网站是 `/{lang}/legal/previous`，应用内打开的是 `/mobile-account/{lang}/previous`。 */
export const previousTextsPath = (lang: Locale, base = `/${lang}/legal`): string => `${base}/previous`;

/** 法律文本里指向站内一页的行内链接，显示完整网址，由 LegalDoc 渲染。 */
export const siteLink = (path: string): string => `[${siteConfig.host}${path}](${path})`;

/** 应用内打开的法律文本：把原文本入口换成应用内的地址。 */
export function inAppLinks<T>(doc: T, lang: Locale): T {
    return JSON.parse(JSON.stringify(doc).replaceAll(previousTextsPath(lang), previousTextsPath(lang, `/mobile-account/${lang}`)));
}
