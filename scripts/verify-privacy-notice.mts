/**
 * The privacy notice on each site: every date comes from lib/site-config.ts and nothing is left unfilled.
 * Run once with NEXT_PUBLIC_AWD_SITE=cn and once with intl; no database or network IO.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIENT_VERSION_FROM } from '@/lib/site-config';
import { i18n } from '@/i18n-config';
import { privacyNotice, PRIVACY_NOTICES } from '@/content/legal/privacy-notice';
import { loadLegalDoc } from '@/content/legal';
import { mobileAssistantPrivacy } from '@/content/legal/mobile-assistant-privacy';
import { operatorAnnouncement } from '@/content/legal/announcement-intl';
import { addDays, CLOUD_BACKUP_NOTE_DATE, INTL_GONGFU_MOVE, INTL_LAUNCH_DATE, MATTER_MEMORY_DATE, SITE_ID } from '@/lib/site-config';

assert.equal(addDays('2026-12-25', 31), '2027-01-25', 'sent on the evening of 25 December, 30 full days end on 25 January');
assert.equal(addDays('2027-01-01', -1), '2026-12-31');
assert.equal(addDays('YYYY-MM-DD', 31), 'YYYY-MM-DD');
for (const site of ['cn', 'intl'] as const) {
    for (const text of Object.values(PRIVACY_NOTICES[site].text)) {
        assert.ok(!/2027|\d\d December|12 月 \d\d 日/.test(text), `${site}: publication and launch dates come from the constants`);
    }
}
// Word for word the app's legal/PRIVACY.md.
assert.equal(mobileAssistantPrivacy.zh.matterMemory, "AI 在案件里记住的习惯和事项，存在你的电脑上；项目在团队服务器上的，存在那台服务器上。对话时会发给你选用的 AI 模型。你让 AI 记住的个人习惯里如果写有该案件的名称或编号，会存进该案件的记忆，不进你的个人记忆，项目里除客户外的其他成员都能看到。其中多数可以在该案件的记忆页查看、修改和删除；少数没有对应的页面：旧版本从对话中自动整理的当事人、日期和法条引用，以及 AI 直接填写的项目名称、类型、相关公司、交易结构和金额。");
assert.equal(mobileAssistantPrivacy.en.matterMemory, "The habits and matter details the AI remembers in a matter are stored on your computer; for projects on a team server, on that server. They are sent to the AI model you chose when you chat. If a personal habit you ask the AI to remember names the matter or its numbers, it is saved in that matter's memory instead of your personal memory, and the other members of the project, except clients, can see it. Most of them can be viewed, changed and deleted on the matter's memory page. A few items have no page: parties, dates and cited provisions that older versions collected from chats by themselves, and the project name, type, related companies, transaction structure and amount that the AI fills in directly.");
for (const lang of i18n.locales) {
    // What the AI remembers in a matter: right after the assistants' memory, in the same words as the app.
    const { assistantContext, matterMemory } = mobileAssistantPrivacy[lang];
    const texts = (await loadLegalDoc('privacy', lang)).doc.sections.flatMap(s => s.blocks.map(b => 'text' in b ? b.text : ''));
    const shown = texts.includes(matterMemory) ? { assistantContext, matterMemory } : mobileAssistantPrivacy[lang === 'zh-hant' ? 'zh' : 'en'];
    assert.equal(texts.indexOf(shown.matterMemory), texts.indexOf(shown.assistantContext) + 1, `${SITE_ID} ${lang}`);
    assert.ok(texts.includes(shown.matterMemory));
    const notice = privacyNotice(lang);
    assert.equal(notice !== null, PRIVACY_NOTICES[SITE_ID].text.zh !== '', `${SITE_ID} ${lang}`);
    if (notice) assert.ok(!/[{}]|undefined|Invalid/.test(notice.text), `${SITE_ID} ${lang}: dates filled in`);
}
// How the server finds the country or region: the international site only, right after the note on where AI content goes.
for (const lang of ['zh', 'en'] as const) {
    const { doc } = await loadLegalDoc('privacy', lang), old = (await loadLegalDoc('privacy', lang, 'current')).doc;
    const texts = doc.sections.flatMap(s => s.blocks.map(b => 'text' in b ? b.text : ''));
    const at = texts.findIndex(t => /^\*\*(怎样决定可以提供哪些 AI 模型。|How we decide which AI models to offer\.)\*\*/.test(t));
    assert.equal(at > 0, SITE_ID === 'intl', `${SITE_ID} ${lang}: region paragraph`);
    if (at > 0) {
        assert.match(texts[at - 1], /^\*\*(AI 内容的流向需要特别说明。|Where AI content actually goes deserves a note\.)\*\*/);
        assert.ok(/只把国家代码.*最多 6 小时/.test(texts[at]) || /only the country code.*up to 6 hours/.test(texts[at]));
        assert.match(texts[at], /不会为此保存完整的 IP 地址|do not store the full IP address/);
        assert.equal(doc.effectiveLabel, old.effectiveLabel.replace(INTL_LAUNCH_DATE, MATTER_MEMORY_DATE));
    }
    const count = (d: typeof doc) => d.sections.reduce((n, s) => n + s.blocks.length, 0);
    if (SITE_ID === 'intl') assert.equal(count(doc), count(old) + 2);
    const privacyDate = SITE_ID === 'cn' ? CLIENT_VERSION_FROM : MATTER_MEMORY_DATE;
    assert.ok(doc.effectiveLabel.includes(privacyDate) && !old.effectiveLabel.includes(privacyDate));
}
// The announcement: everyone reads it, so while Beijing Gongfu accounts cannot move it says so and speaks of moving only for the other company.
for (const allowed of [false, true]) {
    INTL_GONGFU_MOVE.allowed = allowed;
    for (const lang of i18n.locales) {
        const a = operatorAnnouncement(lang);
        assert.equal(a !== null, SITE_ID === 'intl');
        if (!a) continue;
        const text = a.paragraphs.join('\n'), zh = a.textLang === 'zh';
        assert.ok(!/[{}【】]|undefined|内部|应用商店|app store/i.test(text), `${lang}: filled in`);
        const choice = a.paragraphs.filter(p => /\*\*(你什么都不做|你想转到|If you do nothing|If you want to move)/.test(p));
        assert.equal(choice.length, 2);
        assert.equal(choice.every(p => p.startsWith(zh ? '原签约方是香港公司的账户：' : 'For accounts whose original contracting party is the Hong Kong company:')), !allowed, lang);
        assert.equal(/网页上暂不能新付款|New payments on the website are not available/.test(text), !allowed, lang);
    }
}
INTL_GONGFU_MOVE.allowed = false;
// A production build of the mainland site: our own brand must have the day the server starts recording versions; other brands leave it empty.
{
    const { build } = await import('esbuild');
    const load = async (from: string, isDefault: boolean) => {
        const out = await build({
            entryPoints: [new URL('../content/legal/privacy-notice.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node',
            define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_AWD_SITE': '"cn"', 'process.env.NEXT_PUBLIC_AWD_DRAFT': '""' },
            footer: { js: `// ${from} ${isDefault}` },
            plugins: [{ name: 'values', setup(b) {
                b.onLoad({ filter: /\/lib\/site-config\.ts$/ }, a => {
                    const source = readFileSync(a.path, 'utf8'), line = /(export const CLIENT_VERSION_FROM: string = ).*;/;
                    assert.match(source, line);
                    return { contents: source.replace(line, `$1'${from}';`), loader: 'ts' };
                });
                b.onLoad({ filter: /\/lib\/brand\.generated\.json$/ }, a => ({ contents: JSON.stringify({ ...JSON.parse(readFileSync(a.path, 'utf8')), isDefault }), loader: 'json' }));
            } }],
        });
        return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`);
    };
    await load('2027-01-02', true);
    await load('', false);
    await assert.rejects(load('', true), /还没有填写/);
}
// The update note about deleted cloud backups is for the international site only (dev-board#3025).
assert.match(CLOUD_BACKUP_NOTE_DATE, SITE_ID === 'intl' ? /^\d{4}-\d{2}-\d{2}$/ : /^$/);
console.log(`PASS privacy notice (${SITE_ID}): ${privacyNotice('en')?.date ?? 'no notice'}`);
