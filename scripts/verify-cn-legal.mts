/**
 * The mainland legal texts in two versions: the one in force until the effective date, and the new one.
 * Run once with NEXT_PUBLIC_AWD_SITE=cn and once with intl, where nothing may change; no database or network IO.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fillOpen } from '@/content/legal/open-values';
import fs from 'node:fs';
import { i18n } from '@/i18n-config';
import type { LegalDocument } from '@/content/legal/types';
import { loadLegalDoc } from '@/content/legal';
import { brandTexts } from '@/lib/brand-text';
import { CONTENT_CHECK_MODEL } from '@/lib/platform-ai/content-check';
import { AI_MODELS_ABROAD, AI_MODELS_MAINLAND, aiModels, aiModelsPath } from '@/content/legal/ai-models-cn';
import { BAILIAN_CHAT_MODELS } from '@/lib/platform-ai/config';
import { CN_ADDED, CN_FAQ_LOCAL, CN_FAQ_RETENTION, CN_FAQ_TRAINING, CN_TERMS_CHANGES, cnFaq, RETURNED_CONTENT } from '@/content/legal/returned-content-cn';
import { DELETED_BACKUPS, withDeletedBackups } from '@/content/legal/deleted-backups';
import { WECHAT_PAY } from '@/content/legal/wechat-pay';
import { CLIENT_VERSION } from '@/content/legal/client-version';
import { privacyNotice } from '@/content/legal/privacy-notice';
import { longDate } from '@/lib/long-date';
import { legalShownIn, legalShownNote } from '@/content/legal/shown-language';
import { checkAiLabelDates } from '@/content/legal/ai-label-cn';
import { checkLabelChoiceDates, labelTermsVersion } from '@/content/legal/label-choice-cn';
import { cnAnnouncements } from '@/content/legal/later-updates-cn';
import { checkModelCheckDates } from '@/content/legal/model-check-cn';
import { cnCorrections, cnUpdateNote } from '@/content/legal/update-note-cn';
import { FREE_CREDIT_RULE, withFreeCreditRule } from '@/content/legal/free-credit-rule';
import { withPrivacyAdditions } from '@/content/legal/privacy-additions';
import { versionLinks } from '@/content/legal/version-links';
import { communityFaq } from '@/lib/community-faq';
import { addDays, CLIENT_VERSION_FROM, CLIENT_VERSION_PUBLISHED_DATE, CN_AI_LABEL, CN_LABEL_CHOICE, CN_LEGAL_PUBLISHED_DATE, CN_MODEL_CHECK, CN_PRIVACY_NEW_DATE, FREE_CREDIT_RULE_DATE, MATTER_MEMORY_DATE, SITE_ID, WECHAT_PAY_DATE, WECHAT_PAY_PUBLISHED_DATE } from '@/lib/site-config';

const cn = SITE_ID === 'cn';
// The pages are read here outside Next, where this guard would refuse to load.
const require = createRequire(import.meta.url), guard = require.resolve('server-only');
require.cache[guard] = Object.assign(new (require('node:module'))(guard), { exports: {}, loaded: true, filename: guard });
assert.ok(CN_PRIVACY_NEW_DATE >= addDays(CN_LEGAL_PUBLISHED_DATE, 1), 'in force the day after publication at the earliest');
const part = (d: LegalDocument, where: string) => JSON.stringify(where === 'highlights' || where === 'summaryLead' ? d[where] : d.sections.find(s => s.id === where));
const count = (d: LegalDocument, where: string, text: string) => part(d, where).split(JSON.stringify(text).slice(1, -1)).length - 1;
const rows = (d: LegalDocument, where: string) => d.sections.find(s => s.id === where)!.blocks.flatMap(b => b.type === 'table' ? b.rows : []);

const laterDates = [CN_AI_LABEL, CN_MODEL_CHECK, CN_LABEL_CHOICE].map(d => ({ ...d }));
checkAiLabelDates(); checkModelCheckDates(); checkLabelChoiceDates();
// The later updates (dev-board#3046): without their dates nothing of them shows; the first part of this file checks that state.
for (const d of [CN_AI_LABEL, CN_MODEL_CHECK, CN_LABEL_CHOICE]) Object.assign(d, { published: '', effective: '' });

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
            assert.deepEqual(doc, as ? { ...(await loadLegalDoc(kind, as)).doc, shownIn: as } : kind === 'privacy' ? withPrivacyAdditions(files[i]!, lang) : withFreeCreditRule(files[i]!, lang), `${label}: the international site shows its own text, and the additions`);
            assert.equal(cnUpdateNote(kind, lang), undefined);
            assert.ok(versionLinks(kind, lang).every(l => !l.href.endsWith('/current')), `${label}: no link to the mainland version`);
            continue;
        }
        const shownIn = legalShownIn(lang);
        if (shownIn) {
            assert.deepEqual(doc, { ...(await loadLegalDoc(kind, shownIn)).doc, shownIn }, `${label}: shown in ${shownIn}`);
            assert.equal(referenceNotice, legalShownNote(lang));
        }
        assert.ok(doc.effectiveLabel.includes(kind === 'privacy' ? CLIENT_VERSION_FROM : FREE_CREDIT_RULE_DATE) && !files[i]!.effectiveLabel.includes(CN_PRIVACY_NEW_DATE), `${label}: dates`);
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
            const { before, text } = FREE_CREDIT_RULE[lang];
            assert.equal(expected.split(before).length, 2, `${label}: the free-credit rule has its place`);
            expected = expected.replace(before, () => text + before);
            assert.ok(text.includes(FREE_CREDIT_RULE_DATE) && /赠送的 Credits|given to new users/.test(note), `${label}: the note names the rule`);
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
            assert.deepEqual(rows(doc, id).slice(-added[id].length - 1), [...added[id], CLIENT_VERSION[lang][id]], `${label}: added rows in ${id}`);
            assert.equal(rows(doc, id).length, rows(old, id).length + added[id].length + (id === 'retention' ? 2 : 0) + 1);
            assert.equal(CLIENT_VERSION[lang][id].length, rows(old, id)[0].length, `${label}: as many cells as the table has`);
        }
        // The desktop version on account keys: in the general policy only, announced before it takes effect.
        {
            const [published, effective] = [CLIENT_VERSION_PUBLISHED_DATE, CLIENT_VERSION_FROM].map(d => longDate(d, lang)), named = /账户 Key 上记下最近一次的软件版本|records the latest software version on the account key/;
            for (const text of [note.split('\n')[0], privacyNotice(lang)!.text]) assert.ok(text.includes(published) && text.includes(effective) && named.test(text), `${label}: software version`);
            assert.ok(CLIENT_VERSION_FROM >= addDays(CLIENT_VERSION_PUBLISHED_DATE, 1) && privacyNotice(lang)!.text.includes(`(/${lang}/legal/privacy)`));
            assert.ok(!named.test(cnUpdateNote('terms', lang)! + cnUpdateNote('mobile-privacy', lang)), `${label}: only the general policy has it`);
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
        assert.ok(!mobile[0].includes(catalogue) && mobile[1].includes(catalogue) && mobile[1].includes(WECHAT_PAY_DATE));
        // Files deleted on the computer stay in the cloud for up to 30 more days: one paragraph, one table cell, and nothing twice once the brand's own text has them.
        const { before, text, row: [from, to] } = DELETED_BACKUPS[lang], blocks = doc.sections.find(s => s.id === 'retention')!.blocks;
        const at = blocks.findIndex(b => 'text' in b && b.text === text), next = blocks[at + 1];
        assert.ok(at >= 0 && 'text' in next && next.text.startsWith(before) && count(doc, 'retention', text) === 1, `${label}: deleted backup files`);
        assert.ok(mobile[0].split(from).length === 2 && !mobile[1].includes(from) && mobile[1].split(to).length === 2, `${label}: deleted backup files on the mobile page`);
        assert.deepEqual(withDeletedBackups(doc, lang), doc, `${label}: added once`);
        assert.ok([note, cnUpdateNote('mobile-privacy', lang)!, cnUpdateNote('terms', lang)!].map(n => /保留 30 天|30 more days/.test(n)).join() === 'true,true,false', `${label}: the note names it`);
        // Paying with WeChat in the mainland Android app: the same words as the general policy, on the mobile page only, announced before it takes effect.
        const phone = (await loadLegalDoc('mobile-privacy', lang)).doc, wechat = WECHAT_PAY[lang], recipientTexts = phone.sections.find(s => s.id === 'recipients')!.blocks.map(b => 'text' in b ? b.text : '');
        assert.deepEqual(rows(phone, 'data').at(-1), wechat.row, `${label}: WeChat Pay data on the mobile page`);
        assert.deepEqual(wechat.row.slice(1), rows(old, 'collect').find(r => /openid/.test(r[1]))!.slice(1, 3), `${label}: the same data as in the general policy`);
        const tenpay = rows(old, 'third-parties').find(r => /微信支付|WeChat Pay/.test(r[0]))!;
        for (const cell of tenpay) assert.ok(wechat.recipients[0].toLowerCase().includes(cell.toLowerCase()), `${label}: the same recipient as in the general policy: ${cell}`);
        assert.deepEqual(recipientTexts.slice(1, 3), wechat.recipients, `${label}: WeChat Pay paragraphs follow the hosting and mail providers`);
        assert.ok(/检查手机是否安装了微信|checks whether WeChat is installed/.test(wechat.recipients[1]) && wechat.recipients[1].endsWith('https://support.weixin.qq.com/cgi-bin/mmsupportacctnodeweb-bin/pages/RYiYJkLOrQwu0nb8'));
        assert.ok(!/Open SDK/.test(mobile[0] + JSON.stringify(doc)), `${label}: not in the version in force, nor in the general policy`);
        assert.ok(WECHAT_PAY_DATE >= addDays(WECHAT_PAY_PUBLISHED_DATE, 1), 'announced before it takes effect');
        const [published, effective] = [WECHAT_PAY_PUBLISHED_DATE, WECHAT_PAY_DATE].map(d => longDate(d, lang)), announced = privacyNotice(lang)!;
        for (const text of [cnUpdateNote('mobile-privacy', lang)!.split('\n')[0], announced.text]) assert.ok(text.includes(published) && text.includes(effective) && /Open SDK/.test(text) && !/[{}]/.test(text), `${label}: what changed and from when`);
        assert.ok(announced.date === CLIENT_VERSION_PUBLISHED_DATE && announced.text.includes(`(/${lang}/legal/mobile-privacy)`), `${label}: announcement on the updates page`);
        assert.ok(!/Open SDK/.test(note + cnUpdateNote('terms', lang)), `${label}: only the mobile page has the note`);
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
// What the pages show at a given time.
const realNow = Date.now, at = (iso: string, ms = 0) => { Date.now = () => Date.parse(iso) + ms; };
const kinds = ['terms', 'privacy', 'mobile-privacy'] as const;
// What the pages themselves show, so that a page which asks for the wrong text or label is noticed.
const pages = {
    terms: await import('@/app/[lang]/legal/terms/page'), 'terms/current': await import('@/app/[lang]/legal/terms/current/page'),
    'mobile-privacy': await import('@/app/[lang]/legal/mobile-privacy/page'), 'mobile-privacy/current': await import('@/app/[lang]/legal/mobile-privacy/current/page'),
    'app terms': await import('@/app/mobile-account/[lang]/terms/page'), 'app terms/current': await import('@/app/mobile-account/[lang]/terms/current/page'),
    'app privacy': await import('@/app/mobile-account/[lang]/privacy/page'), 'app privacy/current': await import('@/app/mobile-account/[lang]/privacy/current/page'),
    privacy: await import('@/app/[lang]/legal/privacy/page'), 'privacy/current': await import('@/app/[lang]/legal/privacy/current/page'),
    updates: await import('@/app/[lang]/updates/page'), 'ai-models': await import('@/app/[lang]/legal/ai-models/page'),
};
for (const [name, page] of Object.entries(pages)) assert.equal((page as { dynamic?: string }).dynamic, 'force-dynamic', `${name}: rendered for every request, or it would stay as it was at build time`);
interface Shown { doc: LegalDocument; notice?: string; referenceNotice?: string }
const shows = async (name: Exclude<keyof typeof pages, 'updates' | 'ai-models'>, lang: (typeof i18n.locales)[number], scope?: string): Promise<Shown | 'none'> => {
    try {
        const element = await (pages[name].default as (p: object) => Promise<{ props: Shown }>)({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ scope }) });
        return { doc: element.props.doc, notice: element.props.notice, referenceNotice: element.props.referenceNotice };
    } catch (e) { if (/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(String((e as { digest?: string }).digest))) return 'none'; throw e; }
};
const names = Object.keys(pages).filter(n => n !== 'updates' && n !== 'ai-models') as Exclude<keyof typeof pages, 'updates' | 'ai-models'>[];
const all = async (lang: (typeof i18n.locales)[number]) => ({
    docs: Object.fromEntries(await Promise.all(kinds.flatMap(k => (['new', 'current'] as const).map(async v => [`${k} ${v}`, await loadLegalDoc(k, lang, v)] as const)))),
    notes: kinds.map(k => cnUpdateNote(k, lang)), links: kinds.map(k => versionLinks(k, lang)), announcement: cnAnnouncements(lang)[0] ?? null,
    pages: Object.fromEntries(await Promise.all(names.map(async n => [n, await shows(n, lang)] as const))) as Record<string, Shown>,
    general: await shows('app privacy/current', lang, 'general'),
});
// The update with the clause on AI labels, by Beijing time: nothing before its publication, then a notice period, then in force.
{
    const [published, effective] = ['2027-01-11', '2027-01-20'];
    for (const [bad, message] of [[[published, ''], /同时填写/], [['', effective], /同时填写/], [[published, addDays(published, 7)], /完整的七天/], [[CN_LEGAL_PUBLISHED_DATE, effective], /不能早于/], [[addDays(WECHAT_PAY_DATE, -1), effective], /不能早于/],
        ...['2027/01/11', '2027-1-11', '2027-02-30', '2027-02-29', '2027-04-31', '2027-13-40', '20270111'].flatMap(date => [[[date, '2027-12-01'], /有效的/], [[published, date], /有效的/]])] as [[string, string], RegExp][]) {
        assert.throws(() => checkAiLabelDates({ published: bad[0], effective: bad[1] }), (e: Error) => /CN_AI_LABEL/.test(e.message) && message.test(e.message), `refused dates: ${bad}`);
    }
    checkAiLabelDates({ published, effective: addDays(published, 8) });
    checkAiLabelDates({ published: '2028-02-20', effective: '2028-02-29' });
    // Wrong dates stop the build: the module itself checks them when it is loaded.
    Object.assign(CN_AI_LABEL, { published: '2027-02-30', effective: '2027-03-20' });
    const loading = import(new URL('../content/legal/ai-label-cn.ts?wrong-dates', import.meta.url).href);
    await (cn ? assert.rejects(loading, /CN_AI_LABEL/, 'wrong dates are refused when the module is loaded') : loading);

    const set = (dates: { published: string; effective: string }) => Object.assign(CN_AI_LABEL, dates);
    const added = {
        zh: { app: '移动应用、微信小程序、Office 插件', adult: '仅面向年满十八周岁的成年专业用户', paid: '有效订阅或已开通的按量使用权限', training: '我们不将个人助理的提问、回答及项目摘要用于模型训练。' },
        en: { app: 'the mobile apps, the WeChat mini program, the Office add-ins', adult: 'only for professional users aged 18 or over', paid: 'an active subscription or enabled pay-as-you-go access', training: 'We do not use the questions, answers or project summaries of the assistant to train models.' },
    };
    for (const lang of i18n.locales) {
        set({ published: '', effective: '' }); at('2027-06-01T00:00:00Z');
        const off = await all(lang);
        assert.ok(!/标识的方法、样式|how AI-generated content is labelled|仅面向年满十八周岁|aged 18 or over|按量使用权限|pay-as-you-go access/.test(JSON.stringify(off)), `${lang}: no dates, nothing of the update`);
        assert.equal(off.announcement, null);
        set({ published, effective });
        // 0:00 in Beijing is 16:00 UTC of the day before.
        at('2027-01-10T16:00:00Z', -1); const before = await all(lang);
        at('2027-01-10T16:00:00Z'); const on = await all(lang);
        at('2027-01-19T16:00:00Z', -1); const last = await all(lang);
        at('2027-01-19T16:00:00Z'); const after = await all(lang);
        at('2030-01-01T00:00:00Z'); const later = await all(lang);
        assert.deepEqual(before, off, `${lang}: until its publication everything is as without the update`);
        if (!cn) { for (const x of [on, last, after, later]) assert.deepEqual(x, off, `${lang}: the international site does not change`); assert.equal(off.pages['terms/current'], 'none'); continue; }
        assert.deepEqual(last, on, `${lang}: the notice period lasts to the last millisecond`);
        assert.deepEqual(later, after, `${lang}: in force from the first millisecond on`);
        assert.deepEqual(after.docs, on.docs, `${lang}: the texts themselves are the same in the notice period and in force`);

        const as = legalShownIn(lang) ?? lang as 'zh' | 'en', zh = as === 'zh', words = added[as];
        const doc = on.docs['terms new'].doc, was = off.docs['terms new'].doc, blocksOf = (d: LegalDocument, id: string) => d.sections.find(s => s.id === id)!.blocks;
        assert.deepEqual(on.docs['terms current'].doc, was, `${lang}: in force until then are the terms without the update`);
        const label = blocksOf(doc, 'ai').slice(blocksOf(was, 'ai').length), strip = (d: LegalDocument) => ({ ...d, effectiveLabel: '', sections: d.sections.map(s => ({ ...s, blocks: ['parties', 'eligibility', 'ai'].includes(s.id) ? [] : s.blocks })) });
        assert.deepEqual(strip(doc), strip(was), `${lang}: only clauses 1, 2 and 4 change`);
        assert.deepEqual(blocksOf(doc, 'ai').slice(0, -label.length), blocksOf(was, 'ai'), `${lang}: clause 4 gets text at its end`);
        assert.equal(label.length, 10);
        const undo = (text: string, ...pairs: [string, string][]) => pairs.reduce((t, [to, from]) => { assert.equal(t.split(to).length, 2, `${lang}: added once: ${to}`); return t.replace(to, () => from); }, text);
        assert.equal(undo(JSON.stringify(blocksOf(doc, 'parties')), zh ? ['移动应用、微信小程序、', ''] : ['the mobile apps, the WeChat mini program, ', '']), JSON.stringify(blocksOf(was, 'parties')), `${lang}: clause 1`);
        assert.equal(undo(JSON.stringify(blocksOf(doc, 'eligibility')), zh ? ['其中，移动应用、微信小程序及个人助理仅面向年满十八周岁的成年专业用户，不面向未满十八周岁的未成年人。', ''] : [' The mobile apps, the WeChat mini program and the personal assistant are only for professional users aged 18 or over and are not offered to anyone under 18.', '']), JSON.stringify(blocksOf(was, 'eligibility')), `${lang}: clause 2`);
        const labels = JSON.stringify(label);
        for (const text of zh ? ['AI生成内容', 'AI 生成内容，请核实后使用。', 'AI生成内容仅供参考，不构成正式意见，请自负责任使用。', '服务提供者名称和内容编号', '请你仔细阅读并理解本条关于生成合成内容标识的方法、样式和相关管理要求', '你使用自己的 API 密钥接入的模型或者在本机运行的模型时，我们不为其回答添加第（1）、（2）、（3）、（5）项标识']
            : ['AI-generated content', 'Verify before use.', 'Use at your own risk.', 'a content number', 'Please read this clause carefully', 'through your own API key or a model that runs on your own computer, we do not add']) assert.ok(labels.includes(text), `${lang}: ${text}`);
        const item1 = label.map(b => 'text' in b ? b.text : '').filter(t => /^(（1）|\(1\))/.test(t));
        assert.deepEqual(item1, [zh ? '（1）苹果和安卓客户端个人助理的每条回答附有“AI生成内容”字样；' : '(1) every answer of the personal assistant in the iOS and Android apps carries the words "AI-generated content";'], `${lang}: item 1 names only the apps in the stores that show the words`);
        assert.ok(!/小程序|鸿蒙|mini program|HarmonyOS/.test(labels), `${lang}: not the mini program and HarmonyOS, whose public versions do not show the words or cannot be checked`);
        assert.ok(!labels.includes('京微资易') && !JSON.stringify(on).includes('您'), `${lang}: no second company in the terms, one form of address`);

        const mobile = on.docs['mobile-privacy new'].doc, mobileWas = off.docs['mobile-privacy new'].doc;
        assert.deepEqual(on.docs['mobile-privacy current'].doc, mobileWas, `${lang}: in force until then is the phone text without the update`);
        assert.equal(undo(JSON.stringify(mobile.sections), zh ? ['有效订阅或已开通的按量使用权限', '有效订阅'] : [words.paid, 'an active subscription'], zh ? [words.training, ''] : [` ${words.training}`, '']), JSON.stringify(mobileWas.sections), `${lang}: only two places of the phone text change`);
        assert.ok(JSON.stringify(blocksOf(mobile, 'assistant')).includes(words.paid) && JSON.stringify(doc).includes(words.app) && JSON.stringify(doc).includes(words.adult));
        assert.deepEqual({ ...mobile, effectiveLabel: '', sections: [] }, { ...mobileWas, effectiveLabel: '', sections: [] });
        for (const [a, b, from] of [[doc, was, FREE_CREDIT_RULE_DATE], [mobile, mobileWas, WECHAT_PAY_DATE]] as const) { assert.ok(b.effectiveLabel.includes(from)); assert.equal(a.effectiveLabel, b.effectiveLabel.replace(from, effective)); assert.ok(a.effectiveLabel.includes(effective)); }

        for (const v of ['new', 'current']) assert.deepEqual(on.docs[`privacy ${v}`], off.docs[`privacy ${v}`], `${lang}: the general privacy text does not change`);
        for (const x of [on, after]) assert.deepEqual([x.notes[1], x.links[1], x.general], [off.notes[1], off.links[1], off.general], `${lang}: nor do its note, link and earlier version`);
        const day = zh ? ['2027 年 1 月 11 日', '2027 年 1 月 20 日'] : ['11 January 2027', '20 January 2027'], until = zh ? '生效前适用' : 'until then';
        for (const [n, kind] of [[0, 'terms'], [2, 'mobile-privacy']] as const) {
            const path = `(/${lang}/legal/${kind}/current)`;
            for (const note of [on.notes[n]!, after.notes[n]!]) assert.ok(day.every(d => note.includes(d)) && !/[{}]|undefined/.test(note), `${lang}: ${kind} note`);
            assert.ok(on.notes[n]!.includes(path) && on.notes[n]!.includes(until) && !after.notes[n]!.includes(path) && !after.notes[n]!.includes(until), `${lang}: ${kind}: once in force the note no longer says that the old version applies`);
            const [now, old] = [on.links[n][0], after.links[n][0]];
            assert.equal(now.href, old.href);
            assert.ok(now.label.includes('2027-01-19') && old.label.includes('2027-01-19') && (zh ? /^现行版本/ : /^Current/).test(now.label) && (zh ? /^上一版本/ : /^Previous/).test(old.label), `${lang}: ${kind} link`);
            // The pages of the old version: the same words as the link to them, and in the visitor's language that the text is not in it.
            for (const [page, x, link] of [[`${kind}/current`, on, now], [`${kind}/current`, after, old], [`app ${n ? 'privacy' : 'terms'}/current`, on, now], [`app ${n ? 'privacy' : 'terms'}/current`, after, old]] as const) {
                assert.equal(x.pages[page].referenceNotice, legalShownNote(lang) ? `${link.label} ${legalShownNote(lang)}` : link.label, `${lang}: ${page}: label`);
                assert.deepEqual(x.pages[page].doc, off.docs[`${kind} new`].doc, `${lang}: ${page}: text`);
            }
            assert.deepEqual(on.pages[kind].doc, on.docs[`${kind} new`].doc);
            assert.deepEqual([on.pages[kind].notice, after.pages[kind].notice], [on.notes[n], after.notes[n]]);
        }
        assert.ok(on.pages['app terms'].notice!.includes(`(/mobile-account/${lang}/terms/current)`) && on.pages['app privacy'].notice!.includes(`(/mobile-account/${lang}/privacy/current)`), `${lang}: notes inside the apps`);
        const [news, newsAfter] = [on.announcement!, after.announcement!], text = news.paragraphs.join();
        assert.ok(news.date === published && news.textLang === as && text.includes(`(/${lang}/legal/terms)`) && text.includes(`(/${lang}/legal/mobile-privacy)`) && text.includes(day[1]) && !/[{}]|undefined/.test(text), `${lang}: announcement`);
        assert.ok(/现行版本|current versions/.test(text) && !/现行版本|current versions/.test(newsAfter.paragraphs.join()), `${lang}: announcement once in force`);
    }
    // The announcement is really on the page.
    if (cn) for (const [iso, there] of [['2027-01-10T15:59:59.999Z', false], ['2027-01-10T16:00:00Z', true]] as const) {
        at(iso);
        const seen = new WeakSet<object>();
        const html = JSON.stringify(await pages.updates.default({ params: Promise.resolve({ lang: 'zh' }) }), (_, v) => typeof v === 'object' && v !== null && (seen.has(v) || !seen.add(v)) ? undefined : v);
        assert.equal(html.includes('《服务条款》和《移动端隐私政策》更新'), there, `updates at ${iso}`);
    }
    Date.now = realNow;
    set({ published: '', effective: '' });
}
// The update on the model check of the phone assistant: the same three phases, only the listed places, and never mixed up with the other update.
{
    const [published, effective] = ['2027-01-06', '2027-01-07'];
    assert.throws(() => checkModelCheckDates({ published, effective: published }), /CN_MODEL_CHECK.*晚于/);
    assert.throws(() => checkModelCheckDates({ published, effective: '' }), /同时填写/);
    assert.throws(() => checkModelCheckDates({ published: CN_LEGAL_PUBLISHED_DATE, effective }), /不能早于/);
    checkModelCheckDates({ published, effective });
    // Published after the paragraph on what the AI remembers in a matter, also when that date moves.
    for (const memory of [MATTER_MEMORY_DATE, WECHAT_PAY_DATE, addDays(MATTER_MEMORY_DATE, 11)]) {
        const check = (days: number) => checkModelCheckDates({ published: addDays(memory, days), effective: addDays(memory, days + 1) }, memory);
        for (const days of [-1, 0]) assert.throws(() => check(days), (e: Error) => e.message.includes(`CN_MODEL_CHECK 的发布日（${addDays(memory, days)}）`) && e.message.includes(`MATTER_MEMORY_DATE（${memory}）`), `${days} days from ${memory}`);
        if (cn && memory >= WECHAT_PAY_DATE && addDays(memory, 1) <= CLIENT_VERSION_FROM) assert.throws(() => check(1), /CLIENT_VERSION_FROM/, 'the day after, but not after the software version update is in force');
        else if (memory >= WECHAT_PAY_DATE) check(1);
        else assert.throws(() => check(1), /WECHAT_PAY_DATE/, 'the day after, but before the WeChat Pay update is in force');
    }
    // Published after the day the software version update takes effect: the note at the top then names only this update.
    if (cn) {
        const check = (days: number) => checkModelCheckDates({ published: addDays(CLIENT_VERSION_FROM, days), effective: addDays(CLIENT_VERSION_FROM, days + 1) });
        for (const days of [-1, 0]) assert.throws(() => check(days), (e: Error) => e.message.includes(`CN_MODEL_CHECK 的发布日（${addDays(CLIENT_VERSION_FROM, days)}）`) && e.message.includes(`CLIENT_VERSION_FROM（${CLIENT_VERSION_FROM}）`), `${days} days from ${CLIENT_VERSION_FROM}`);
        check(1);
    }
    Object.assign(CN_MODEL_CHECK, { published, effective: published });
    const loading = import(new URL('../content/legal/model-check-cn.ts?wrong-dates', import.meta.url).href);
    await (cn ? assert.rejects(loading, /CN_MODEL_CHECK/, 'wrong dates are refused when the module is loaded') : loading);

    const set = (check: string[], label: string[] = ['', '']) => { Object.assign(CN_MODEL_CHECK, { published: check[0], effective: check[1] }); Object.assign(CN_AI_LABEL, { published: label[0], effective: label[1] }); };
    const state = async (lang: (typeof i18n.locales)[number]) => ({ ...await all(lang), models: SITE_ID === 'cn' ? aiModels(lang) : null });
    // Every new piece, and what stood there before. Taking them out again must give back the old text to the letter.
    const undo = {
        zh: {
            privacy: [['、回答的内容编号（如有）、处置结果', '、处置结果'], ['、由规则还是模型作出判断', ''], ['提问先按规则检查，规则已能确定应当拦截的直接拦截；其余提问和助理的全部回答，我们会将该条正文经阿里云百炼发送给平台使用的大模型，由其判断是否违法，不另外附带历史对话、账户信息、项目资料或文件。', ''],
                ['提问命中规则，或提问、回答经平台使用的大模型判断为违法内容时，会', '提问或回答命中规则时，会'], ['只处理单条内容：提问先按规则、再由大模型判断，规则已能确定应当拦截的不再交给大模型；回答由大模型判断。检查不用于', '只按规则处理单条内容，不用于'],
                ['；判断个人助理内容是否违法时，为该条提问或回答的正文', ''], ['（包括生成回答，以及判断个人助理的提问和回答是否违法）', ''], ['收件箱连不上或暂时限制接收时，', '收件箱连不上时，']],
            mobile: [['为履行法定的内容安全义务，我们还会将你的当次提问和助理的该条回答的正文分别发送至阿里云百炼，由平台使用的大模型判断是否违法，不另外附带历史对话、账户信息、项目摘要或文件；提问按规则已能确定应当拦截的不再发送。', '']],
        },
        en: {
            privacy: [['the content number of the answer (if it has one), outcome', 'outcome'], ['whether a rule or a model decided, ', ''], ['Questions are first checked by rules, and a question the rules already settle must be blocked is blocked directly. We send the text of every other question and of every answer through Alibaba Cloud Model Studio to the large language model used by the platform, which judges whether it is illegal; we do not attach conversation history, account information, project materials or files. ', ''],
                ['Questions that match a rule, and questions or answers that this model judges to be illegal, are', 'Questions or answers that match a rule are'], ['look at individual messages only: a question first by rules and then by a large language model, unless the rules already settle that it must be blocked; an answer by the model. The checks are not used', 'apply rules to individual messages only and are not used'],
                ['; to judge whether personal assistant content is illegal, the text of that question or answer', ''], [' (including generating answers and judging whether questions and answers of the personal assistant are illegal)', ''], ['cannot be reached or is limiting submissions, the content', 'cannot be reached, the content']],
            mobile: [[" To meet our legal content-safety obligations, we also send the text of your current question and, separately, the text of the assistant's answer to Alibaba Cloud Model Studio, where the large language model used by the platform judges whether it is illegal. We do not attach conversation history, account information, project summaries or files, and we do not send a question that the rules already settle must be blocked.", '']],
        },
    };
    const without = (d: LegalDocument, pairs: string[][], name: string) => JSON.parse(pairs.reduce((t, [to, from]) => { assert.equal(t.split(to).length, 2, `${name}: once: ${to}`); return t.replace(to, () => from); }, JSON.stringify(d)));
    for (const lang of i18n.locales) {
        set(['', '']); at('2027-06-01T00:00:00Z'); const off = await state(lang);
        assert.ok(!/大模型判断|大模型处理|内容检查|language model used by|judges? whether|content checks/.test(JSON.stringify(off)), `${lang}: no dates, nothing of the update`);
        set([published, effective]);
        at('2027-01-05T16:00:00Z', -1); const before = await state(lang);
        at('2027-01-05T16:00:00Z'); const on = await state(lang);
        at('2027-01-06T16:00:00Z', -1); const last = await state(lang);
        at('2027-01-06T16:00:00Z'); const after = await state(lang);
        assert.deepEqual(before, off, `${lang}: nothing before its publication`);
        if (!cn) { for (const x of [on, last, after]) assert.deepEqual(x, off, `${lang}: the international site does not change`); continue; }
        assert.deepEqual(last, on); assert.deepEqual(after.docs, on.docs); assert.deepEqual(after.models, on.models);
        const as = legalShownIn(lang) ?? lang as 'zh' | 'en', zh = as === 'zh';
        for (const [kind, pairs, n] of [['privacy', undo[as].privacy, 1], ['mobile-privacy', undo[as].mobile, 2]] as const) {
            const now = on.docs[`${kind} new`].doc, was = off.docs[`${kind} new`].doc;
            assert.equal(now.effectiveLabel, was.effectiveLabel.replace(kind === 'privacy' ? CLIENT_VERSION_FROM : WECHAT_PAY_DATE, effective)); assert.ok(now.effectiveLabel.includes(effective));
            assert.deepEqual(without({ ...now, effectiveLabel: was.effectiveLabel }, pairs, `${lang} ${kind}`), was, `${lang}: ${kind}: only the listed places change`);
            assert.deepEqual(on.docs[`${kind} current`].doc, was, `${lang}: ${kind}: the old version`);
            const path = `(/${lang}/legal/${kind}/current)`;
            assert.ok(on.notes[n]!.includes(path) && !after.notes[n]!.includes(path) && !/[{}]|undefined|\n/.test(on.notes[n]! + after.notes[n]!), `${lang}: ${kind} note`);
            assert.ok(on.links[n][0].label.includes(published) && (zh ? /^现行版本/ : /^Current/).test(on.links[n][0].label) && (zh ? /^上一版本/ : /^Previous/).test(after.links[n][0].label), `${lang}: ${kind} link`);
            for (const x of [on, after]) {
                assert.deepEqual(x.pages[kind].doc, now); assert.equal(x.pages[kind].notice, x.notes[n]);
                assert.equal(x.pages[`${kind}/current`].referenceNotice, legalShownNote(lang) ? `${x.links[n][0].label} ${legalShownNote(lang)}` : x.links[n][0].label, `${lang}: ${kind}/current label`);
                assert.deepEqual(x.pages[`${kind}/current`].doc, was);
            }
        }
        for (const x of [on, after]) assert.deepEqual([x.docs['terms new'], x.docs['terms current'], x.notes[0], x.links[0]], [off.docs['terms new'], off.docs['terms current'], off.notes[0], off.links[0]], `${lang}: the terms do not change`);
        // The list: one paragraph, one more use of the default model, and the date.
        const list = on.models!, old = off.models!, day = zh ? '2027 年 1 月 7 日' : '7 January 2027';
        assert.ok(list.updated.includes(zh ? '2027 年 1 月 6 日' : '6 January 2027') && 'text' in list.blocks[2] && list.blocks[2].text.includes(day) && list.blocks[2].text.includes('Qwen3.8-Flash') && AI_MODELS_MAINLAND.includes(CONTENT_CHECK_MODEL));
        assert.deepEqual(JSON.parse(JSON.stringify(list.blocks.filter((_, i) => i !== 2)).replace(zh ? `；个人助理内容检查（自 ${day}起）` : `; content checks of the personal assistant (from ${day})`, '')), old.blocks, `${lang}: the rest of the list`);
        const news = on.announcement!, text = news.paragraphs.join();
        assert.ok(news.date === published && text.includes(day) && ['privacy', 'mobile-privacy', 'ai-models'].every(p => text.includes(`(/${lang}/legal/${p})`)) && !/[{}]|undefined/.test(text) && /现行版本|current versions/.test(text) && !/现行版本|current versions/.test(after.announcement!.paragraphs.join()), `${lang}: announcement`);

        // Until it takes effect, no text that everyone reads may say that the check is already running.
        for (const n of [1, 2]) assert.ok(on.notes[n]!.includes(zh ? '写明自生效日起，' : 'from the effective date'), `${lang}: note ${n} says from when`);
        assert.ok(on.notes[1]!.includes(zh ? '检查日志自生效日起增加' : 'From the same date, the check logs') && text.includes(zh ? `自 ${day}起，手机端个人助理` : `from ${day} a large language model`), `${lang}: the check starts on its date`);

        // Both updates change the phone text. The model check may take effect while the other one is still announced.
        const label = ['2027-01-04', '2027-01-20'], only = async (iso: string) => { at(iso); return (await state(lang)); };
        set(['', ''], label); const labelOnly = await only('2027-02-01T00:00:00Z');
        set([published, effective]); const checkOnly = await only('2027-02-01T00:00:00Z');
        set([published, effective], label);
        const phone = (x: typeof off, v: string) => x.docs[`mobile-privacy ${v}`].doc, stages = [
            ['2027-01-06T00:00:00Z', phone(off, 'new'), published, /^现行版本|^Current/, 2, 2], ['2027-01-10T00:00:00Z', phone(checkOnly, 'new'), '2027-01-19', /^现行版本|^Current/, 2, 1],
            ['2027-02-01T00:00:00Z', phone(checkOnly, 'new'), '2027-01-19', /^上一版本|^Previous/, 2, 0]] as const;
        for (const [iso, inForce, until, word, notes, links] of stages) {
            const x = await only(iso), newest = phone(x, 'new');
            assert.deepEqual(phone(x, 'current'), inForce, `${lang} ${iso}: the version in force`);
            assert.deepEqual(without({ ...newest, effectiveLabel: '' }, undo[as].mobile, `${lang} ${iso}`), { ...phone(labelOnly, 'new'), effectiveLabel: '' }, `${lang} ${iso}: the newest text has both updates`);
            assert.ok(newest.effectiveLabel.includes('2027-01-20') && word.test(x.links[2][0].label) && x.links[2][0].label.includes(until), `${lang} ${iso}: dates`);
            assert.equal(x.notes[2]!.split('\n\n').length, notes); assert.ok(x.notes[2]!.split('\n\n')[0].includes(zh ? '2027 年 1 月 6 日' : '6 January 2027'), `${lang} ${iso}: the note published last comes first`); assert.equal(x.notes[2]!.split('/mobile-privacy/current)').length - 1, links, `${lang} ${iso}: a note names the version in force only until its own date`);
            assert.deepEqual([x.docs['privacy new'], x.docs['terms new']], [checkOnly.docs['privacy new'], labelOnly.docs['terms new']], `${lang} ${iso}: the other two texts have one update each`);
        }
        assert.equal(cnAnnouncements(lang).length, 2);
    }
    Date.now = realNow;
    set(Object.values(laterDates[1]), Object.values(laterDates[0]));
}
// The update on asking for no visible label (dev-board#3062): it follows the clause on AI labels, so it is compared with the texts that have that one.
{
    const label = ['2027-01-01', '2027-01-09'], choice = ['2027-01-10', '2027-01-18'], dates = (d: string[]) => ({ published: d[0], effective: d[1] });
    checkAiLabelDates(dates(label)); checkLabelChoiceDates(dates(choice), dates(label)); checkLabelChoiceDates(dates(['', '']), dates(['', '']));
    for (const [bad, first, message] of [[[choice[0], ''], label, /同时填写/], [[choice[0], addDays(choice[0], 7)], label, /完整的七天/], [choice, ['', ''], /CN_AI_LABEL/], [choice, [addDays(choice[0], 1), choice[1]], /CN_AI_LABEL/], [choice, [label[0], addDays(choice[1], 1)], /CN_AI_LABEL/]] as const)
        assert.throws(() => checkLabelChoiceDates(dates([...bad]), dates([...first])), (e: Error) => /CN_LABEL_CHOICE/.test(e.message) && message.test(e.message), `refused dates: ${bad} after ${first}`);
    for (const days of [-1, 0]) assert.throws(() => checkLabelChoiceDates(dates(choice), dates(label), addDays(choice[0], -days)), /MATTER_MEMORY_DATE/);
    checkLabelChoiceDates(dates(choice), dates(label), addDays(choice[0], -1));
    // It changes the privacy policy too, so it is published after the day the software version update takes effect, like the model check.
    if (cn) {
        const check = (days: number) => checkLabelChoiceDates(dates([addDays(CLIENT_VERSION_FROM, days), addDays(CLIENT_VERSION_FROM, days + 8)]), dates(label), addDays(CLIENT_VERSION_FROM, -2));
        for (const days of [-1, 0]) assert.throws(() => check(days), (e: Error) => e.message.includes(`CN_LABEL_CHOICE 的发布日（${addDays(CLIENT_VERSION_FROM, days)}）`) && e.message.includes(`CLIENT_VERSION_FROM（${CLIENT_VERSION_FROM}）`), `${days} days from ${CLIENT_VERSION_FROM}`);
        check(1);
    }
    // The versions it has replaced
    const replaced = (list: string[], own: string[] = choice) => checkLabelChoiceDates(dates(own), dates(label), addDays(choice[0], -1), list);
    for (const list of [[], ['2027-01-14', addDays(choice[1], -1)]]) replaced(list);
    replaced(['2027-01-14'], ['', '']);
    for (const list of [['2027-1-14'], ['2027-02-30'], [''], ['2027-01-14', '2027-01-15', '2027-01-14'], [choice[1]], ['2027-01-14', addDays(choice[1], 1)]]) assert.throws(() => replaced(list), /CN_LABEL_CHOICE_EARLIER/, `refused earlier versions: ${list}`);
    for (const list of [['2027-1-14'], ['2027-01-14', '2027-01-14']]) assert.throws(() => replaced(list, ['', '']), /CN_LABEL_CHOICE_EARLIER/);
    Object.assign(CN_LABEL_CHOICE, dates([choice[0], choice[0]]));
    const loading = import(new URL('../content/legal/label-choice-cn.ts?wrong-dates', import.meta.url).href);
    await (cn ? assert.rejects(loading, /CN_LABEL_CHOICE/, 'wrong dates are refused when the module is loaded') : loading);

    const set = (own: string[], first: string[] = label, check: string[] = ['', '']) => { Object.assign(CN_LABEL_CHOICE, dates(own)); Object.assign(CN_AI_LABEL, dates(first)); Object.assign(CN_MODEL_CHECK, dates(check)); };
    const state = async (lang: (typeof i18n.locales)[number]) => ({ ...await all(lang), version: labelTermsVersion() });
    for (const lang of i18n.locales) {
        set(['', '']); at('2027-06-01T00:00:00Z'); const off = await state(lang);
        assert.ok(!/不加 AI 可见标识|申请不添加|visible AI label|ask us not to add/.test(JSON.stringify(off)) && off.version === null, `${lang}: no dates, nothing of the update`);
        set(choice);
        at('2027-01-09T16:00:00Z', -1); const before = await state(lang);
        at('2027-01-09T16:00:00Z'); const on = await state(lang);
        at('2027-01-17T16:00:00Z', -1); const last = await state(lang);
        at('2027-01-17T16:00:00Z'); const after = await state(lang);
        assert.deepEqual(before, off, `${lang}: nothing before its publication`);
        if (!cn) { for (const x of [on, last, after]) assert.deepEqual(x, off, `${lang}: the international site does not change`); continue; }
        assert.deepEqual(last, on); assert.deepEqual(after.docs, on.docs);
        assert.deepEqual([on.version, after.version], [null, choice[1]], `${lang}: the version counts once the terms are in force`);
        const as = legalShownIn(lang) ?? lang as 'zh' | 'en', zh = as === 'zh';
        const doc = (x: typeof off, name: string) => x.docs[name].doc, blocks = (d: LegalDocument, id: string) => d.sections.find(s => s.id === id)!.blocks;
        // Taking the added paragraphs and the two rows out again gives back the old texts to the letter.
        const terms = doc(on, 'terms new'), termsWas = doc(off, 'terms new'), added = blocks(terms, 'ai').slice(blocks(termsWas, 'ai').length).map(b => 'text' in b ? b.text : '');
        assert.deepEqual({ ...terms, effectiveLabel: '', sections: terms.sections.map(s => s.id === 'ai' ? { ...s, blocks: s.blocks.slice(0, -added.length) } : s) }, { ...termsWas, effectiveLabel: '' }, `${lang}: clause 4 gets text at its end, nothing else changes`);
        assert.equal(added.length, 6); assert.deepEqual(added.map(p => p.match(/^(\d\.|（\d）|\(\d\))/)?.[0] ?? ''), zh ? ['4.', '（1）', '（2）', '（3）', '', '5.'] : ['4.', '(1)', '(2)', '(3)', '', '5.']);
        const was = blocks(termsWas, 'ai').map(b => 'text' in b ? b.text : '');
        assert.ok(was.some(p => p.startsWith('3. ')) && !was.some(p => p.startsWith('4. ')) && was.some(p => p.startsWith('2. ') && (zh ? /声明/ : /state that/).test(p)), `${lang}: the numbers go on, and item 2 is the one on declaring`);
        assert.ok(added.join().includes('AI生成内容') && added[5].includes(`(/${as}/legal/privacy)`) && !/您|[{}]|undefined|每次提供/.test(added.join()));
        const privacy = doc(on, 'privacy new'), privacyWas = doc(off, 'privacy new'), two = [rows(privacy, 'collect').at(-1)!, rows(privacy, 'retention').at(-1)!];
        const cut = { ...privacy, effectiveLabel: '', sections: privacy.sections.map(s => ['collect', 'retention'].includes(s.id) ? { ...s, blocks: s.blocks.map(b => b.type === 'table' ? { ...b, rows: b.rows.slice(0, -1) } : b) } : s) };
        assert.deepEqual(cut, { ...privacyWas, effectiveLabel: '' }, `${lang}: one row in each of the two tables`);
        assert.deepEqual(two.map(r => r.length), [4, 2]); assert.ok(two[1][1].includes('184') && /IP/.test(two[0][1]), `${lang}: rows`);
        for (const [n, kind] of [[0, 'terms'], [1, 'privacy']] as const) {
            const path = `(/${lang}/legal/${kind}/current)`;
            assert.ok(doc(on, `${kind} new`).effectiveLabel.includes(choice[1])); assert.deepEqual(doc(on, `${kind} current`), doc(off, `${kind} new`), `${lang}: ${kind}: the old version`);
            assert.ok(on.notes[n]!.includes(path) && !after.notes[n]!.includes(path) && !/[{}]|undefined/.test(on.notes[n]! + after.notes[n]!), `${lang}: ${kind} note`);
            assert.ok((zh ? /^现行版本/ : /^Current/).test(on.links[n][0].label) && (zh ? /^上一版本/ : /^Previous/).test(after.links[n][0].label), `${lang}: ${kind} link`);
            assert.deepEqual([on.pages[kind].doc, on.pages[kind].notice, on.pages[`${kind}/current`].doc], [doc(on, `${kind} new`), on.notes[n], doc(off, `${kind} new`)]);
        }
        for (const x of [on, after]) assert.deepEqual([x.docs['mobile-privacy new'], x.docs['mobile-privacy current'], x.notes[2], x.links[2]], [off.docs['mobile-privacy new'], off.docs['mobile-privacy current'], off.notes[2], off.links[2]], `${lang}: the phone text does not change`);
        const news = on.announcement!, text = news.paragraphs.join();
        assert.ok(news.date === choice[0] && text.includes(zh ? '2027 年 1 月 18 日' : '18 January 2027') && ['terms', 'privacy'].every(p => text.includes(`(/${lang}/legal/${p})`)) && !/[{}]|undefined/.test(text), `${lang}: announcement`);

        // Announced while the clause on labels is announced too, together with the model check: each comes into force on its own date.
        const [first, own, check] = [['2027-01-04', '2027-01-12'], ['2027-01-06', '2027-01-14'], ['2027-01-05', '2027-01-06']];
        const see = async (iso: string) => { at(iso); return state(lang); }, body = (x: typeof off, name: string) => ({ ...doc(x, name), effectiveLabel: '' });
        set(['', ''], ['', ''], check); const checkOnly = await see('2027-02-01T00:00:00Z');
        set(own, first, check);
        const [during, middle, done] = [await see('2027-01-07T00:00:00Z'), await see('2027-01-13T00:00:00Z'), await see('2027-01-15T00:00:00Z')];
        for (const x of [during, middle, done]) assert.deepEqual(body(x, 'terms new'), { ...terms, effectiveLabel: '' }, `${lang}: the newest terms have both`);
        assert.deepEqual(body(during, 'terms current'), body(checkOnly, 'terms new'), `${lang}: neither is in force`);
        assert.deepEqual(body(middle, 'terms current'), { ...termsWas, effectiveLabel: '' }, `${lang}: only the clause on labels is in force`);
        assert.deepEqual(body(middle, 'privacy current'), body(checkOnly, 'privacy new'), `${lang}: the model check is in force, the new rows are not`);
        assert.deepEqual([rows(doc(done, 'privacy new'), 'collect').at(-1), rows(doc(done, 'privacy new'), 'retention').at(-1)], two);
        assert.deepEqual([during.version, middle.version, done.version], [null, null, own[1]]);
        assert.equal(cnAnnouncements(lang).length, 3);
    }
    Date.now = realNow;
    set(...[2, 0, 1].map(i => Object.values(laterDates[i])) as [string[], string[], string[]]);
}
console.log(`PASS mainland legal texts (${SITE_ID}): published ${CN_LEGAL_PUBLISHED_DATE}, in force ${CN_PRIVACY_NEW_DATE}`);
