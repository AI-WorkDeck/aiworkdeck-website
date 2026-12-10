// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// 计数文案按语言的复数规则取形（lib/plural.ts）："1 install" 而不是 "1 installs"。
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { plural } = await import('@/lib/plural');
const dict = (l: string) => JSON.parse(fs.readFileSync(`dictionaries/${l}.json`, 'utf8'));
const [en, ar, ru, fr, zh] = ['en', 'ar', 'ru', 'fr', 'zh'].map(dict);

assert.equal(plural('en', 1, en.skillsPage.downloads), 'install');
assert.equal(plural('en', 2, en.skillsPage.downloads), 'installs');
assert.equal(plural('en', 1, en.skillsPage.statContributors), 'contributor');
assert.equal(plural('en', 1, en.chartsPage.worksCount), '1 work');
assert.equal(plural('en', 30, en.chartsPage.installsCount), '30 installs');
assert.equal(plural('ru', 1, ru.skillsPage.statSkills), 'навык');
assert.equal(plural('ru', 3, ru.skillsPage.statSkills), 'навыка');
assert.equal(plural('ru', 27, ru.skillsPage.statSkills), 'навыков');
assert.equal(plural('ar', 2, ar.skillsPage.statSkills), 'مهارتان');
assert.equal(plural('ar', 5, ar.skillsPage.statSkills), 'مهارات');
assert.equal(plural('ar', 27, ar.skillsPage.statSkills), 'مهارةً');
assert.equal(plural('fr', 0, fr.pluginsPage.installsSuffix), 'installation');
assert.equal(plural('zh', 1, zh.skillsPage.downloads), zh.skillsPage.downloads); // no plural forms
assert.equal(plural('en', 1, en.contributorsPage.mergedContributions), '1 commit');
assert.equal(plural('en', 1756, en.contributorsPage.mergedContributions, '1,756'), '1,756 commits'); // formatted number shown
assert.equal(plural('ar', 2, ar.contributorsPage.mergedContributions), '2 عمليتا commit');
assert.equal(plural('en', 1, en.videosPage.episodeCount), '1 episode');
assert.equal(plural('en', 1, en.quizPage.remain), '1 question left');
assert.equal(plural('fr', 1, fr.submitPage.tools.viewTools), 'Voir 1 outil');
assert.equal(plural('ru', 5, ru.contributorsPage.mergedContributions), 'Коммитов: 5'); // label-colon form stays a string

// every plural object in every dictionary has "other" and only CLDR categories
const CATS = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
for (const f of fs.readdirSync('dictionaries')) {
  const walk = (o: unknown, p: string) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    const keys = Object.keys(o);
    if (keys.length > 0 && keys.every(k => CATS.has(k))) {
      assert.ok(Object.values(o).every(v => typeof v === 'string') && typeof (o as Record<string, unknown>).other === 'string', `${f} ${p}: plural object needs string forms and "other"`);
      return;
    }
    for (const [k, v] of Object.entries(o)) walk(v, p ? `${p}.${k}` : k);
  };
  walk(JSON.parse(fs.readFileSync(`dictionaries/${f}`, 'utf8')), '');
}
console.log('PASS plural counts: en/ru/ar/fr forms pick by count; plural objects well-formed');
