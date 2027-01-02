// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The notice about case names in transcription says the same things in every language: seven texts, its own
// translation, and the figures and names a reader needs (the limit of 100 terms, who receives them).
//   npx tsx --tsconfig tsconfig.json scripts/verify-transcription-names.mts
import assert from 'node:assert/strict';
import { i18n } from '@/i18n-config';
import { transcriptionNames } from '@/content/legal/transcription-names';

const seen = new Map<string, string>();
for (const lang of i18n.locales) {
    const texts = transcriptionNames[lang];
    assert.equal(texts?.length, 7, `${lang}: number of texts`);
    texts.forEach((text, i) => {
        assert.ok(text.trim(), `${lang}[${i}] is empty`);
        assert.doesNotMatch(text, /\[\[|\{|TODO|undefined/, `${lang}[${i}] has a placeholder`);
        assert.doesNotMatch(text, /\bOCR\b/, `${lang}[${i}] has a technical term`);
        assert.ok(!seen.has(text), `${lang}[${i}] repeats ${seen.get(text)}`);
        seen.set(text, lang);
    });
    assert.match(texts[2], /100/, `${lang}: limit of 100 terms`);
    assert.match(texts[3], /Tingwu|听悟|聽悟/i, `${lang}: who receives the terms`);
    assert.match(texts[3], /第六条|第六條|6/, `${lang}: section 6 of the Privacy Policy says where they are processed`);
}
console.log(`${i18n.locales.length} languages, 7 texts each`);
