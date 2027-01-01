// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { cnCurrentVersionLabel } from './records-cn';
import type { LegalPage, VersionLink } from './version-links';

/** 新文字生效前的旧版地址。`base`：网站是 `/{lang}/legal`，应用内打开的是 `/mobile-account/{lang}`。 */
export function currentVersionPath(page: LegalPage, base: string): string {
    // 应用内的地址只有一个 /privacy，网站及桌面端那份用 ?scope=general 区分
    const inApp = base.startsWith('/mobile-account/');
    return !inApp || page === 'terms' ? `${base}/${page}/current` : `${base}/privacy/current${page === 'privacy' ? '?scope=general' : ''}`;
}

/** 国内站法律文本页顶部通往旧版的链接。 */
export function cnVersionLinks(page: LegalPage, lang: Locale, base: string): VersionLink[] {
    const label = cnCurrentVersionLabel(lang, page);
    return label ? [{ href: currentVersionPath(page, base), label }] : [];
}
