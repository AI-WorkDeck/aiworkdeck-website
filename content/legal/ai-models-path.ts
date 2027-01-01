// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locale } from '@/i18n-config';

/** On its own, so that a component in the browser can link to the list without loading it. */
export const aiModelsPath = (lang: Locale): string => `/${lang}/legal/ai-models`;
