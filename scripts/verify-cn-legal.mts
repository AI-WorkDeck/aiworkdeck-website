/**
 * The mainland legal texts in two versions: the one in force until the effective date, and the new one.
 * Run once with NEXT_PUBLIC_AWD_SITE=cn and once with intl, where nothing may change; no database or network IO.
 */
import assert from 'node:assert/strict';
import { fillOpen } from '@/content/legal/open-values';
import fs from 'node:fs';
import { i18n } from '@/i18n-config';
import type { LegalDocument } from '@/content/legal/types';
import { loadLegalDoc } from '@/content/legal';
import { brandTexts } from '@/lib/brand-text';
import { AI_MODELS_ABROAD, AI_MODELS_MAINLAND, aiModels, aiModelsPath } from '@/content/legal/ai-models-cn';
import { BAILIAN_CHAT_MODELS } from '@/lib/platform-ai/config';
import { CN_ADDED, CN_FAQ_LOCAL, CN_FAQ_RETENTION, CN_FAQ_TRAINING, CN_TERMS_CHANGES, cnFaq, RETURNED_CONTENT } from '@/content/legal/returned-content-cn';
import { legalShownIn, legalShownNote } from '@/content/legal/shown-language';
import { checkAiLabelDates } from '@/content/legal/ai-label-cn';
import { cnCorrections, cnUpdateNote } from '@/content/legal/update-note-cn';
import { versionLinks } from '@/content/legal/version-links';
import { communityFaq } from '@/lib/community-faq';
import { addDays, CN_AI_LABEL, CN_LEGAL_PUBLISHED_DATE, CN_PRIVACY_NEW_DATE, SITE_ID } from '@/lib/site-config';

const cn = SITE_ID === 'cn';
assert.ok(CN_PRIVACY_NEW_DATE >= addDays(CN_LEGAL_PUBLISHED_DATE, 1), 'in force the day after publication at the earliest');
const part = (d: LegalDocument, where: string) => JSON.stringify(where === 'highlights' || where === 'summaryLead' ? d[where] : d.sections.find(s => s.id === where));
const count = (d: LegalDocument, where: string, text: string) => part(d, where).split(JSON.stringify(text).slice(1, -1)).length - 1;
const rows = (d: LegalDocument, where: string) => d.sections.find(s => s.id === where)!.blocks.flatMap(b => b.type === 'table' ? b.rows : []);

const labelDates = { ...CN_AI_LABEL };
checkAiLabelDates(labelDates);
// The clause on AI labels (dev-board#3046): without its dates nothing of it shows; the rest of this file checks that state.
Object.assign(CN_AI_LABEL, { published: '', effective: '' });

for (const lang of i18n.locales) {
    // The brand's own texts. The international ones exist in Chinese and English; every other language shows one of these.
    const files = (['terms', 'privacy'] as const).map(kind => {
        const file = new URL(`../brand-assets/legal/${SITE_ID}/${kind}.${lang}.json`, import.meta.url);
        assert.ok(fs.existsSync(file) || (!cn && legalShownIn(lang)), `${kind} ${lang}: the brand has this text`);
        return fs.existsSync(file) ? brandTexts(JSON.parse(fs.readFileSync(file, 'utf8')) as LegalDocument, lang) : undefined;
    });
    for (const [i, kind] of (['terms', 'privacy'] as const).entries()) {
        const { doc, referenceNotice } = await loadLegalDoc(kind, lang);
        const label = `${kind} ${lang}`;
        if (files[i]) assert.deepEqual((await loadLegalDoc(kind, lang, 'current')).doc, files[i], `${label}: the version in force is the file itself`);
        if (!cn) {
            const as = legalShownIn(lang);
            assert.deepEqual(doc, as ? { ...(await loadLegalDoc(kind, as)).doc, shownIn: as } : files[i], `${label}: the international site shows its own text`);
            assert.equal(cnUpdateNote(kind, lang), undefined);
            assert.ok(versionLinks(kind, lang).every(l => !l.href.endsWith('/current')), `${label}: no link to the mainland version`);
            continue;
        }
        const shownIn = legalShownIn(lang);
        if (shownIn) {
            assert.deepEqual(doc, { ...(await loadLegalDoc(kind, shownIn)).doc, shownIn }, `${label}: shown in ${shownIn}`);
            assert.equal(referenceNotice, legalShownNote(lang));
        }
        assert.ok(doc.effectiveLabel.includes(CN_PRIVACY_NEW_DATE) && !files[i]!.effectiveLabel.includes(CN_PRIVACY_NEW_DATE), `${label}: dates`);
        const note = cnUpdateNote(kind, lang)!;
        assert.ok(!/[{}]|undefined/.test(note + JSON.stringify(cnCorrections('zh').blocks.map(b => 'text' in b && b.text))) && note.includes(`(/${lang}/legal/privacy#corrections)`) && note.includes(`(/${lang}/legal/${kind}/current)`), `${label}: note`);
        assert.equal(versionLinks(kind, lang)[0].href, `/${lang}/legal/${kind}/current`);
        assert.ok(/云端使用记录|cloud usage records/.test(note), `${label}: the note names the cloud usage records`);
        if (lang !== 'zh' && lang !== 'en') continue;

        const old = files[i]!;
        if (kind === 'terms') {
            let expected = JSON.stringify(old.sections);
            for (const [from, to] of CN_TERMS_CHANGES[lang]!) {
                assert.equal((expected + JSON.stringify(old.highlights)).split(from).length, 2, `${label}: replaced text is in the old version once: ${from}`);
                expected = expected.replace(from, () => to);
            }
            assert.equal(JSON.stringify(doc.sections), expected, 'only the listed sentences change');
            assert.ok(!expected.includes('OpenRouter'), `${label}: the mainland platform AI is Bailian`);
            assert.ok(old.highlights.every((h, n) => CN_TERMS_CHANGES[lang]!.reduce((t, [from, to]) => t.replace(from, () => to), h) === doc.highlights[n]));
            assert.ok(/第二类模型|Group 2 models/.test(doc.highlights[1]));
            continue;
        }
        for (const [where, from, to] of RETURNED_CONTENT[lang]!) {
            assert.equal(count(old, where, from), 1, `${label}: replaced text is in the old version once: ${from}`);
            assert.ok((to.includes(from) || count(doc, where, from) === 0) && (!to || count(doc, where, to) > 0), `${label}: ${from}`);
        }
        const added = fillOpen(CN_ADDED[lang]!);
        for (const id of ['collect', 'retention'] as const) {
            assert.deepEqual(rows(doc, id).slice(-added[id].length), added[id], `${label}: added rows in ${id}`);
            assert.equal(rows(doc, id).length, rows(old, id).length + added[id].length + (id === 'retention' ? 2 : 0));
        }
        const recipients = rows(doc, 'third-parties'), extra = Object.values(added.recipients).flat();
        assert.equal(recipients.length, rows(old, 'third-parties').length + extra.length);
        for (const row of extra) assert.ok(recipients.some(r => r.join() === row.join()), `${label}: ${row[0]}`);
        assert.deepEqual(recipients.slice(-6), rows(old, 'third-parties').slice(-6), `${label}: the text speaks of the last six rows`);
        assert.ok(!/弹性区|北京接入不代表|Elastic Zone|Beijing access does not/.test(JSON.stringify(doc)), `${label}: the earlier wording on processing places is gone`);
        assert.ok(JSON.stringify(doc).split(`](${aiModelsPath(lang)})`).length > 3, `${label}: links to the model list`);
        assert.equal(count(doc, 'cross-border', added.afterTransfers), 1);
        const collect = doc.sections.find(s => s.id === 'collect')!.blocks, usage = collect.findIndex(b => 'text' in b && b.text === added.cloudUsage), telemetry = collect[usage - 1];
        assert.ok('text' in telemetry && /^\*\*(关于桌面端遥测：|About desktop telemetry:)\*\*/.test(telemetry.text) && count(doc, 'collect', added.cloudUsage) === 1, `${label}: cloud usage records follow desktop telemetry`);
        assert.ok(!/匿名遥测|遥测是匿名|关于遥测|anonymous telemetry|telemetry is anonymous|About telemetry/i.test(JSON.stringify(doc)), `${label}: telemetry is not called anonymous`);
        const cases = doc.sections.find(s => s.id === 'cross-border')!.blocks.flatMap(b => b.type === 'ul' ? b.items : []);
        assert.equal(cases.length, 6, `${label}: as many cross-border cases as the clause says`);
        assert.ok(cases.slice(1, -1).every(c => /[；;]$/.test(c)) && /[。.]$/.test(cases.at(-1)!), `${label}: punctuation of the list`);
        for (const id of ['collect', 'third-parties']) assert.equal(count(doc, id, added.catalogue), 1);
        assert.deepEqual(doc.sections.at(-1), cnCorrections(lang));
        assert.ok(!/新加坡缓存|Singapore cache/.test(JSON.stringify(doc)));

        const mobile = [(await loadLegalDoc('mobile-privacy', lang, 'current')).doc, (await loadLegalDoc('mobile-privacy', lang)).doc].map(d => JSON.stringify(d));
        const catalogue = JSON.stringify(added.catalogue).slice(1, -1);
        assert.ok(!mobile[0].includes(catalogue) && mobile[1].includes(catalogue) && mobile[1].includes(CN_PRIVACY_NEW_DATE));
        assert.ok(/自动分类|automated triage/.test(mobile[0]) && !/自动分类|automated triage/.test(mobile[1]));
        const answers = communityFaq(lang).sections.flatMap(s => s.items);
        assert.equal(answers.find(a => a.id === 'retention')!.a, CN_FAQ_RETENTION[lang]);
        const training = answers.find(a => a.id === 'training')!;
        assert.ok(CN_FAQ_TRAINING[lang]!.every(([, to]) => training.a.includes(to)) && !/OpenRouter/.test(training.a) && training.href === aiModelsPath(lang));
        assert.ok(answers.find(a => a.id === 'local-storage')!.a.includes(CN_FAQ_LOCAL[lang]![1]));
    }
}
// The public list: every model of the menu has its place, and the first group holds only models Alibaba Cloud confirmed in writing.
{
    const confirmed = ['qwen3.8-max', 'deepseek-v4-pro-0813', 'glm-5.3', 'qwen3.8-flash', 'qwen3.8-omni-flash', 'qwen-image-3.0', 'qwen4-max', 'deepseek-v4.1-flash'];
    assert.ok(AI_MODELS_MAINLAND.every(id => confirmed.includes(id)) && !AI_MODELS_ABROAD.some(id => confirmed.includes(id)));
    for (const id of BAILIAN_CHAT_MODELS) assert.equal([...AI_MODELS_MAINLAND, ...AI_MODELS_ABROAD].filter(x => x === id).length, 1, `${id}: listed once`);
    for (const lang of ['zh', 'en'] as const) for (const id of [...AI_MODELS_MAINLAND, ...AI_MODELS_ABROAD]) assert.ok(JSON.stringify(aiModels(lang).blocks).includes(id), `${lang} ${id}`);
}
// The three answers that differ on the mainland site, in every language: each replaced sentence was there, and nothing of it is left.
for (const lang of i18n.locales) {
    const change = cnFaq(lang), answers = communityFaq(lang).sections.flatMap(s => s.items), a = (id: string) => answers.find(x => x.id === id)!;
    if (SITE_ID !== 'cn') { assert.ok(/OpenRouter/.test(a('training').a) && a('training').href!.endsWith('/legal/privacy'), `${lang}: international answers stay`); continue; }
    assert.ok(change.training.every(([from, to]) => from && a('training').a.includes(to)) && a('local-storage').a.includes(change.local[1]) && a('retention').a === change.retention, `${lang}: new sentences are in`);
    assert.ok(!/OpenRouter/.test(a('training').a + a('retention').a) && /MiniMax/.test(a('training').a) && a('training').a.split('\n\n').length === 2, `${lang}: training`);
    assert.ok(/2026/.test(change.retention) && /24/.test(change.retention) && /Model Studio|百炼|百煉/.test(change.retention) && change.retention.split('\n\n').length === 2, `${lang}: retention`);
    assert.equal(a('training').href, aiModelsPath(lang)); assert.ok(a('training').linkLabel);
}
// With its dates, the terms get the clause and nothing else changes; the version in force until then is the text without it.
{
    const [published, effective] = ['2027-01-11', '2027-01-20'];
    for (const bad of [[published, ''], ['', effective], [published, addDays(published, 7)], [CN_LEGAL_PUBLISHED_DATE, effective]]) {
        assert.throws(() => checkAiLabelDates({ published: bad[0], effective: bad[1] }), /CN_AI_LABEL/, `refused dates: ${bad}`);
    }
    checkAiLabelDates({ published, effective: addDays(published, 8) });
    const kinds = ['terms', 'privacy', 'mobile-privacy'] as const;
    const all = async (lang: (typeof i18n.locales)[number]) => ({
        docs: Object.fromEntries(await Promise.all(kinds.flatMap(k => (['new', 'current'] as const).map(async v => [`${k} ${v}`, await loadLegalDoc(k, lang, v)] as const)))),
        notes: kinds.map(k => cnUpdateNote(k, lang)), links: kinds.map(k => versionLinks(k, lang)),
    });
    for (const lang of i18n.locales) {
        Object.assign(CN_AI_LABEL, { published: '', effective: '' });
        const off = await all(lang);
        assert.ok(!/标识的含义|read these labels/.test(JSON.stringify(off)), `${lang}: no dates, no clause`);
        Object.assign(CN_AI_LABEL, { published, effective });
        const on = await all(lang);
        if (!cn) { assert.deepEqual(on, off, `${lang}: the international site does not change`); continue; }
        const doc = on.docs['terms new'].doc, before = off.docs['terms new'].doc, zh = (legalShownIn(lang) ?? lang) === 'zh';
        assert.deepEqual(on.docs['terms current'].doc, before, `${lang}: in force until then is the text without the clause`);
        assert.deepEqual({ ...doc, effectiveLabel: '', sections: doc.sections.map(s => s.id === 'ai' ? { ...s, blocks: s.blocks.slice(0, -9) } : s) }, { ...before, effectiveLabel: '' }, `${lang}: only clause 4 gets text, at its end`);
        assert.equal(doc.effectiveLabel, before.effectiveLabel.replace(CN_PRIVACY_NEW_DATE, effective));
        assert.ok(doc.effectiveLabel.includes(effective));
        const added = JSON.stringify(doc.sections.find(s => s.id === 'ai')!.blocks.slice(-9));
        for (const words of zh ? ['AI生成内容', 'AI 生成内容，请核实后使用。', 'AI生成内容仅供参考，不构成正式意见，请自负责任使用。', '服务提供者名称和内容编号', '请您仔细阅读'] : ['AI-generated content', 'Verify before use.', 'Use at your own risk.', 'a content number', 'Please read these labels carefully']) assert.ok(added.includes(words), `${lang}: ${words}`);
        assert.ok(!added.includes('京微资易'), `${lang}: no second company in the terms`);
        assert.ok(on.notes[0]!.includes(`(/${lang}/legal/terms/current)`) && on.notes[0]!.includes(zh ? '2027 年 1 月 20 日' : '20 January 2027') && on.notes[0]!.includes(zh ? '2027 年 1 月 11 日' : '11 January 2027') && !/[{}]/.test(on.notes[0]!), `${lang}: note`);
        assert.ok(cnUpdateNote('terms', lang, `/mobile-account/${lang}`)!.includes(`(/mobile-account/${lang}/terms/current)`), `${lang}: note inside the apps`);
        assert.ok(on.links[0][0].label.includes('2027-01-19'), `${lang}: last day of the version in force`);
        for (const k of ['privacy', 'mobile-privacy']) for (const v of ['new', 'current']) assert.deepEqual(on.docs[`${k} ${v}`], off.docs[`${k} ${v}`], `${lang}: ${k} ${v} does not change`);
        assert.deepEqual([on.notes.slice(1), on.links.slice(1)], [off.notes.slice(1), off.links.slice(1)], `${lang}: privacy notes and links do not change`);
    }
    Object.assign(CN_AI_LABEL, labelDates);
}
console.log(`PASS mainland legal texts (${SITE_ID}): published ${CN_LEGAL_PUBLISHED_DATE}, in force ${CN_PRIVACY_NEW_DATE}`);
