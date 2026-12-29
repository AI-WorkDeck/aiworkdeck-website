// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { SITE_ID } from '@/lib/site-config';
import { cnVersionLinks } from './version-links-cn';
import { intlVersionLinks } from './version-links-intl';

export type LegalPage = 'terms' | 'privacy' | 'mobile-privacy';
export interface VersionLink { href: string; label: string }

/** 法律文本页顶部通往其他版本的链接。`base`：网站是 `/{lang}/legal`，应用内打开的是 `/mobile-account/{lang}`。 */
export function versionLinks(page: LegalPage, lang: Locale, base = `/${lang}/legal`): VersionLink[] {
    return SITE_ID === 'cn' ? cnVersionLinks(page, lang, base) : intlVersionLinks(page, lang, base);
}
