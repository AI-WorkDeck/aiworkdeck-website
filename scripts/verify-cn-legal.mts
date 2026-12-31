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
import { DELETED_BACKUPS, withDeletedBackups } from '@/content/legal/deleted-backups';
import { WECHAT_PAY } from '@/content/legal/wechat-pay';
import { CLIENT_VERSION } from '@/content/legal/client-version';
import { privacyNotice } from '@/content/legal/privacy-notice';
import { longDate } from '@/lib/long-date';
import { legalShownIn, legalShownNote } from '@/content/legal/shown-language';
import { cnCorrections, cnUpdateNote } from '@/content/legal/update-note-cn';
import { FREE_CREDIT_RULE, withFreeCreditRule } from '@/content/legal/free-credit-rule';
import { withPrivacyAdditions } from '@/content/legal/privacy-additions';
import { versionLinks } from '@/content/legal/version-links';
import { communityFaq } from '@/lib/community-faq';
import { addDays, CLIENT_VERSION_FROM, CLIENT_VERSION_PUBLISHED_DATE, CN_LEGAL_PUBLISHED_DATE, CN_PRIVACY_NEW_DATE, FREE_CREDIT_RULE_DATE, MATTER_MEMORY_DATE, SITE_ID, WECHAT_PAY_DATE, WECHAT_PAY_PUBLISHED_DATE } from '@/lib/site-config';

const cn = SITE_ID === 'cn';
assert.ok(CN_PRIVACY_NEW_DATE >= addDays(CN_LEGAL_PUBLISHED_DATE, 1), 'in force the day after publication at the earliest');
const part = (d: LegalDocument, where: string) => JSON.stringify(where === 'highlights' || where === 'summaryLead' ? d[where] : d.sections.find(s => s.id === where));
const count = (d: LegalDocument, where: string, text: string) => part(d, where).split(JSON.stringify(text).slice(1, -1)).length - 1;
const rows = (d: LegalDocument, where: string) => d.sections.find(s => s.id === where)!.blocks.flatMap(b => b.type === 'table' ? b.rows : []);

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
console.log(`PASS mainland legal texts (${SITE_ID}): published ${CN_LEGAL_PUBLISHED_DATE}, in force ${CN_PRIVACY_NEW_DATE}`);
