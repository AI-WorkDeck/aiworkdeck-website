// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locale } from '@/i18n-config';

/** 出境告知的地址；告知本身在 cross-border-intl.ts。 */
export const crossBorderPath = (lang: Locale): string => `/${lang}/legal/cross-border`;
