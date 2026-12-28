// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Questions people type on the video page, and the video each one must bring up first.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { i18n } from '@/i18n-config';
import { EPISODES } from '@/lib/videos';
import { searchVideos } from '@/lib/video-search';

const root = process.env.REPO ?? process.cwd();
const page = (lang: string) => JSON.parse(fs.readFileSync(`${root}/dictionaries/${lang}.json`, 'utf8')).videosPage;
const search = (lang: string, query: string) => {
    const t = page(lang);
    const videos = EPISODES.map(e => ({ id: e.id, title: t.episodes[e.id] as string, words: `${t.searchWords[e.id] ?? ''} ${t.series[e.series]}` }));
    return searchVideos(videos, query, lang).map(v => v.id);
};

const FIRST: [string, string, string][] = [
    ['zh', '怎么录音', 'ep-lit-03'],
    ['zh', '录音转文字', 'ep-lit-03'],
    ['zh', '手机同步', 'ep-lit-01'],
    ['zh', '怎么恢复以前的版本', 'ep-lit-10'],
    ['zh', '脱敏', 'ep-lit-09'],
    ['zh-hant', '手機照片怎麼傳到電腦', 'ep-lit-01'],
    ['en', 'how do I record a meeting', 'ep-lit-03'],
    ['en', 'How do I restore an old version?', 'ep-lit-10'],
    ['en', 'phone photos', 'ep-lit-01'],
    ['en', 'transcribing recordings', 'ep-lit-03'],
    ['ja', '録音を文字起こししたい', 'ep-lit-03'],
    ['de', 'Wie kann ich eine Aufnahme transkribieren?', 'ep-lit-03'],
    ['fr', 'telephone', 'ep-lit-01'],
    ['ru', 'расшифровка записи', 'ep-lit-03'],
    ['th', 'ถอดเสียงบันทึก', 'ep-lit-03'],
    ['ar', 'هاتف', 'ep-lit-01'],
];
for (const [lang, query, id] of FIRST) assert.equal(search(lang, query)[0], id, `${lang}: ${query} -> ${search(lang, query).slice(0, 4)}`);

for (const lang of i18n.locales) {
    const t = page(lang);
    // The example in the field itself must work, and every language has words for the same videos
    const example = t.searchPlaceholder.split(/[?？:：]|E\.g\.|เช่น/).pop();
    assert.equal(search(lang, example)[0], 'ep-lit-03', `${lang}: ${example} -> ${search(lang, example).slice(0, 4)}`);
    assert.deepEqual(Object.keys(t.searchWords), Object.keys(page('en').searchWords), lang);
}
assert.ok(search('en', 'how do I record a meeting').every(id => ['ep-lit-03', 'ep-ext-02'].includes(id)), 'no videos that only share "how" or "do"');
assert.deepEqual(search('en', 'zzzz'), []);
assert.deepEqual(search('zh', '  '), []);
console.log('video search: ok');
