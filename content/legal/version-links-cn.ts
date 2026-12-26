// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import type { LegalPage, VersionLink } from './version-links';

/** 国内站法律文本其他版本的链接；没有就返回空。 */
export function cnVersionLinks(_page: LegalPage, _lang: Locale, _base: string): VersionLink[] {
    return [];
}
