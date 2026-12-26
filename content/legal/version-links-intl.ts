// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { previousTitle } from './previous-intl';
import { previousTextsPath } from './previous-link';
import type { LegalPage, VersionLink } from './version-links';

/** 国际站法律文本其他版本的链接：此前适用文本的入口，两版原文本和各自的更正说明都从那里打开。 */
export function intlVersionLinks(_page: LegalPage, lang: Locale, base: string): VersionLink[] {
    return [{ href: previousTextsPath(lang, base), label: previousTitle(lang) }];
}
