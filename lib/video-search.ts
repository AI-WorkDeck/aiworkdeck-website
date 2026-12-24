// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface SearchableVideo { id: string; title: string; words: string }

/** Lower case, without accents or Arabic vowel signs, so "resume" finds "résumé". */
const fold = (text: string, lang: string) => text.toLocaleLowerCase(lang).normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '');

const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Hangul}]/u;

/** Words of a question. Chinese, Japanese and Thai have no spaces, so the browser's own word list cuts them. */
function wordsOf(query: string, lang: string): string[] {
    const text = fold(query, lang);
    const parts = typeof Intl.Segmenter === 'function'
        ? [...new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)].filter(s => s.isWordLike).map(s => s.segment)
        : text.split(/[\s,.;:?!，。；：？！、]+/).filter(Boolean);
    const words = parts.filter(w => w.length > 1 || UNSPACED.test(w));
    // Long words lose their ending: "transcribing" also finds "transcribe"
    return [...new Set(words.map(w => (w.length > 6 ? w.slice(0, Math.max(6, Math.floor(w.length * 0.75))) : w)))];
}

/** Short words count only at the start of a word: "un" is not in "réunion". */
function has(text: string, word: string): boolean {
    if (word.length > 3 || UNSPACED.test(word)) return text.includes(word);
    return text.split(/[^\p{L}\p{M}\p{N}]+/u).some(part => part.startsWith(word));
}

/**
 * Videos that answer a question, best first. A word counts by how few videos have it, so in "how do I record"
 * the word "record" decides, not "how". Words no video has are ignored.
 */
export function searchVideos<T extends SearchableVideo>(videos: T[], query: string, lang: string): T[] {
    const texts = videos.map(v => fold(`${v.title} ${v.words}`, lang));
    const scores = videos.map(() => 0);
    for (const word of wordsOf(query, lang)) {
        const hits = texts.flatMap((text, i) => (has(text, word) ? [i] : []));
        // Short words such as "how" and "do" say little
        const weight = UNSPACED.test(word) ? 1 : Math.min(word.length, 6) / 6;
        for (const i of hits) scores[i] += weight / hits.length;
    }
    const best = Math.max(0, ...scores);
    return videos
        .map((video, i) => ({ video, score: scores[i] }))
        .filter(r => r.score > 0 && r.score >= best / 2)
        .sort((a, b) => b.score - a.score)
        .map(r => r.video);
}
