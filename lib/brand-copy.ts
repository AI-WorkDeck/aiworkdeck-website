// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The brand's own short lines (copy.json), for a language: Chinese (Traditional too if the brand has it) or English. */
import { pickLocale, type Locale } from '@/i18n-config';
import { brandTexts } from '@/lib/brand-text';
import generated from './brand-copy.generated.json';

interface Line { zh: string; en: string; 'zh-hant'?: string }
const lines = generated as { edition?: Line; tagline: Line; lead: Line; sources?: Line[]; sourcesCaption?: Line; valueStatement?: Line };

export function brandCopy(lang: Locale) {
  const line = (value?: Line) => (value ? brandTexts(pickLocale(value, lang), lang) : '');
  return {
    edition: line(lines.edition), tagline: line(lines.tagline), lead: line(lines.lead),
    sources: (lines.sources ?? []).map(line), sourcesCaption: line(lines.sourcesCaption), valueStatement: line(lines.valueStatement),
  };
}
