/**
 * Verify the operating company of each site: mainland = Beijing Gongfu, international (and aiworkdeck.us) = the US company.
 * Run once with NEXT_PUBLIC_AWD_SITE=cn and once with intl; no database or network IO.
 */
import { longDate } from '@/lib/long-date';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { i18n } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import type { LegalDocument } from '@/content/legal/types';
import {
    CLIENT_VERSION_FROM, SITE_ID, siteConfig, siteConfigOf, isUsHost, publicEntityForHost,
    INTL_US_LEGAL_ENTITY, FREE_CREDIT_RULE_DATE, INTL_LAUNCH_DATE, MATTER_MEMORY_DATE, US_SITE_ORIGIN, SITE_LEGAL_EFFECTIVE_DATE, SITE_PRIVACY_EFFECTIVE_DATE,
} from '@/lib/site-config';
import { companyAboutCopy, CN_REGISTRY_URL, US_REGISTRY_URL, formatIncorporationDate } from '@/content/about/company';
import { mobileDeletionCopy } from '@/content/legal/mobile-account-deletion';
import { mobileAccountCopy } from '@/content/mobile-account';
import { brandTexts } from '@/lib/brand-text';
import { loadLegalDoc } from '@/content/legal';
import { laterUpdateOn } from '@/content/legal/later-updates-cn';
import legalLanguages from '@/lib/brand-legal.generated.json';
import { legalShownIn, legalShownNote } from '@/content/legal/shown-language';

const nameZh = '北京公富信息技术有限公司';
const nameEn = 'BEIJING GONG FU INFORMATION TECHNOLOGY LIMITED';
const uscc = '911101053483482356';
const usName = 'Zhen Shan Mei Grace Legacy US Limited';
const usNumber = '10745170';
const intl = SITE_ID === 'intl';
// Never on any page: the other companies' registration numbers.
const wrongNumber = /79530779|91110106MA003EM95R/;
const sameCompany = /同一公司|由同一|same company|same entity/i;
let passed = 0;
function ok(label: string) { passed++; console.log(`  ✓ ${label}`); }

console.log(`Company entity validation: ${SITE_ID}`);
{
    const cn = siteConfigOf('cn').legalEntity;
    assert.equal(cn.nameZh, nameZh);
    assert.equal(cn.nameEn, nameEn);
    assert.equal(cn.registrationNo, uscc);
    assert.equal(cn.registrationLabel.en, 'Unified Social Credit Code');
    assert.equal(cn.incorporatedOn, '2015-06-16');
    assert.equal(cn.registeredAddress.zh, '北京市朝阳区东三环中路1号1幢1单元15层1501内15单元');
    assert.equal(cn.legalRepresentative?.zh, '李楠');
    assert.equal(cn.registrationAuthority?.zh, '北京市朝阳区市场监督管理局');
}
for (const entity of [siteConfigOf('intl').legalEntity, INTL_US_LEGAL_ENTITY]) {
    assert.equal(entity.nameZh, '');
    assert.equal(entity.nameEn, usName);
    assert.equal(entity.registrationNo, usNumber);
    assert.equal(entity.registrationLabel.en, 'Delaware File Number');
    assert.equal(entity.incorporatedOn, '2026-08-24');
    assert.equal(entity.registeredAddress.en, '8 The Green, STE A, Dover, DE 19901, USA');
    assert.equal(entity.legalRepresentative, undefined);
    assert.equal(entity.postalAddress?.addressCountry, 'US');
}
assert.equal(siteConfigOf('cn').legalEntity.contactEmail, 'hi@aiworkdeck.com');
assert.equal(siteConfigOf('intl').legalEntity.contactEmail, process.env.NEXT_PUBLIC_AWD_INTL_CONTACT_EMAIL ?? 'hi@workdeck.ai');
assert.equal(INTL_US_LEGAL_ENTITY.contactEmail, 'legal@aiworkdeck.us');
assert.equal(US_SITE_ORIGIN, 'https://www.aiworkdeck.us');
assert.ok(!('forum' in INTL_US_LEGAL_ENTITY));
ok('Mainland is Beijing Gongfu, international and .us are the US company; contact emails kept');

for (const host of ['aiworkdeck.us', 'www.aiworkdeck.us', 'WWW.AIWORKDECK.US:443', ' www.aiworkdeck.us. ']) {
    assert.equal(isUsHost(host), true, host);
    assert.equal(publicEntityForHost(host), SITE_ID === 'intl' ? INTL_US_LEGAL_ENTITY : siteConfig.legalEntity);
}
for (const host of ['www.workdeck.ai', 'www.aiworkdeck.com', 'evil-aiworkdeck.us', 'aiworkdeck.us.evil.com', 'aiworkdeck.use', null, undefined, '']) {
    assert.equal(isUsHost(host), false, String(host));
    assert.equal(publicEntityForHost(host), siteConfig.legalEntity);
}
ok('Host matching preserves domain/contact routing ');

assert.equal(SITE_LEGAL_EFFECTIVE_DATE, SITE_ID === 'intl' ? INTL_LAUNCH_DATE : '2026-08-08');
// The privacy policy carries its own date since the 2026-12 content revision (item 361); the brand's terms keep the original, and the page shows the date of the free-credit rule (dev-board#2796).
assert.equal(SITE_PRIVACY_EFFECTIVE_DATE, SITE_ID === 'intl' ? INTL_LAUNCH_DATE : '2026-12-22');
assert.equal(siteConfigOf('cn').icpFiling, '京ICP备15041282号-3');
assert.equal(siteConfigOf('intl').icpFiling, '');
assert.equal(siteConfigOf('cn').paymentChannel, 'wxpay');
assert.equal(siteConfigOf('intl').paymentChannel, 'stripe');
assert.equal(siteConfigOf('cn').legalEntity.forum.en, 'Beijing Arbitration Commission');
assert.equal(siteConfigOf('intl').legalEntity.forum.en, 'the Hong Kong International Arbitration Centre (HKIAC)');
assert.equal(siteConfigOf('intl').legalEntity.governingLaw.en, 'the laws of Hong Kong SAR');
if (process.env.NEXT_PUBLIC_AWD_DRAFT !== '1') assert.match(INTL_LAUNCH_DATE, /^\d{4}-\d{2}-\d{2}$/, 'INTL_LAUNCH_DATE is not filled in');
ok('Mainland dates, filing values, payment routes and dispute provisions remain intact');

const operator = intl ? usName : nameEn;
const number = intl ? usNumber : uscc;
const shape = (doc: LegalDocument) => [doc.highlights.length, ...doc.sections.map(s => [s.id, ...s.blocks.map(b =>
    'rows' in b ? [b.type, b.head.length, ...b.rows.map(r => r.length)] : 'items' in b ? [b.type, b.items.length] : b.type)])];
// loadLegalDoc looks for translations under the working directory and falls back to zh/en when there is none.
// npm and CI start this script in an empty directory, so go to the repository first.
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const behind: string[] = []; // draft only: translations that do not have every clause and paragraph yet
let legalCount = 0;
for (const lang of i18n.locales) {
    const dictionary = await getDictionary(lang);
    const about = companyAboutCopy(dictionary, lang, siteConfig.legalEntity);
    assert.ok(about.intro.includes(intl ? usName : lang === 'zh' || lang === 'zh-hant' ? nameZh : nameEn));
    assert.ok(!/\{company\}/.test(about.intro));
    assert.ok(formatIncorporationDate('2015-06-16', lang).length > 0);

    for (const kind of ['terms', 'privacy'] as const) {
        // What the site renders, not the source files.
        const { doc, referenceNotice } = await loadLegalDoc(kind, lang);
        const shownIn = legalShownIn(lang);
        if (shownIn) {
            // Translations are not ready: the page is the English text (Traditional Chinese: the Simplified one), and says so.
            assert.deepEqual(doc, { ...(await loadLegalDoc(kind, shownIn)).doc, shownIn });
            assert.ok(referenceNotice && referenceNotice === legalShownNote(lang));
            legalCount++;
            continue;
        }
        const label = `${kind} ${SITE_ID} ${lang}`;
        assert.ok(legalLanguages[SITE_ID][kind].includes(lang), `${label}: the page shows this language's own text, not a fallback`);
        // On the mainland site the page adds the new texts to this file; until a later update is published, the version in force is the file itself.
        const own = (await loadLegalDoc(kind, lang, 'current')).doc;
        const file = JSON.parse(fs.readFileSync(`brand-assets/legal/${SITE_ID}/${kind}.${lang}.json`, 'utf8')) as LegalDocument;
        const later = laterUpdateOn(kind);
        if (!later) assert.deepEqual(own, brandTexts(file, lang), `${label}: the version in force is the brand's own text`);
        const text = JSON.stringify(doc);
        const section = doc.sections.find(s => s.id === (kind === 'terms' ? 'parties' : 'controller'));
        assert.ok(section, label);
        const first = JSON.stringify(section.blocks[0]);
        assert.ok(first.includes(operator) && first.includes(number), `${label}: operator is populated`);
        assert.ok(!intl || doc.intro.includes(usName), `${label}: intro names the operator`);
        assert.ok(!wrongNumber.test(text), `${label}: no other company number`);
        assert.ok(!sameCompany.test(text), `${label}: no "same company" sentence`);
        assert.ok(!/\{__T_|\{(?:role|company|mainlandCompany|intlCompany|number|address|email|site|otherSite|date)\}/.test(text), `${label}: placeholders resolved`);
        if (intl) {
            assert.ok(text.includes(nameEn) || text.includes(nameZh), `${label}: still discloses Beijing Gongfu`);
            assert.ok(!/匿名遥测|遥测是匿名的|anonymous telemetry|telemetry is anonymous/i.test(text), `${label}: usage statistics are not called anonymous`);
            // Same clauses, blocks, rows and list items as the text it was translated from (zh and en differ in two places by design).
            const base = (await loadLegalDoc(kind, lang.startsWith('zh') ? 'zh' : 'en')).doc;
            if (process.env.NEXT_PUBLIC_AWD_DRAFT === '1' && !isDeepStrictEqual(shape(doc), shape(base))) behind.push(`${kind} ${lang}`);
            else assert.deepEqual(shape(doc), shape(base), `${label}: same structure`);
            for (const link of [siteConfig.host, siteConfig.otherSite!.host, siteConfig.legalEntity.contactEmail, ...(kind === 'terms' ? ['HKIAC'] : ['openrouter.ai/providers', 'openrouter.ai/privacy'])]) {
                assert.ok(text.includes(link), `${label}: ${link}`);
            }
            assert.ok(text.includes('Beijing Gongfu') || text.includes('北京公富'), `${label}: defined short name`);
            assert.ok(!text.includes(uscc), `${label}: no Unified Social Credit Code`);
            assert.ok(doc.effectiveLabel.includes(kind === 'terms' ? FREE_CREDIT_RULE_DATE : MATTER_MEMORY_DATE) && doc.effectiveLabel.includes(INTL_LAUNCH_DATE), `${label}: date of the text and of the company information`);
            // Clause 1 of the privacy policy: earlier accounts change over only when they select the button the card shows.
            if (kind === 'privacy' && !/有效换约|valid change of contract/.test(JSON.stringify(section.blocks))) {
                assert.ok(process.env.NEXT_PUBLIC_AWD_DRAFT === '1' && lang !== 'zh' && lang !== 'en', `${label}: when earlier accounts change over`);
                behind.push(`privacy clause 1 ${lang}`);
            }
            assert.ok(!/28 天内|within 28 days|商号与未注册|are our marks/.test(text), `${label}: superseded sentences are gone`);
            if (lang !== 'zh' && lang !== 'en') assert.ok(referenceNotice, `${label}: reference notice`);
        } else {
            assert.ok(!text.includes(usNumber), `${label}: mainland text does not carry the US file number`);
            const baseDate = kind === 'privacy' ? CLIENT_VERSION_FROM : FREE_CREDIT_RULE_DATE;
            if (later) {
                const ownDate = own.effectiveLabel.match(/20\d\d-\d\d-\d\d/)?.[0];
                const docDate = doc.effectiveLabel.match(/20\d\d-\d\d-\d\d/)?.[0];
                assert.ok(ownDate && docDate && ownDate >= baseDate && docDate > ownDate && doc.effectiveLabel.includes('2026-11-16'), `${label}: dates of current and updated mainland texts`);
            } else {
                assert.ok(own.effectiveLabel.includes(kind === 'privacy' ? '2026-12-22' : '2026-08-08') && doc.effectiveLabel.includes(baseDate) && doc.effectiveLabel.includes('2026-11-16'));
            }
        }
        legalCount++;
    }
    const mobile = JSON.stringify([(await loadLegalDoc('mobile-privacy', lang)).doc, mobileDeletionCopy(lang), mobileAccountCopy(lang)]);
    assert.ok(mobile.includes(operator) && mobile.includes(number), `mobile ${lang}: operator`);
    assert.ok(!sameCompany.test(mobile) && !wrongNumber.test(mobile), `mobile ${lang}`);
    if (intl) assert.ok(!mobile.includes(uscc) && mobile.includes(INTL_LAUNCH_DATE), `mobile ${lang}: launch date`);
    // The mobile policy describes the same records as clause 8 of the privacy policy.
    if (intl && !JSON.stringify((await loadLegalDoc('mobile-privacy', lang)).doc.sections.at(-1)).includes('180')) {
        assert.ok(process.env.NEXT_PUBLIC_AWD_DRAFT === '1' && lang !== 'zh' && lang !== 'en', `mobile ${lang}: safety-check records`);
        behind.push(`mobile ${lang}`);
    }
}
assert.equal(CN_REGISTRY_URL, 'https://www.gsxt.gov.cn/');
assert.ok(US_REGISTRY_URL.startsWith('https://icis.corp.delaware.gov/'));
// The dictionaries write the launch date out; it has to move with INTL_LAUNCH_DATE.
for (const lang of ['zh', 'en'] as const) assert.ok((await getDictionary(lang)).companyEntity.separateServicesIntl.includes(longDate(INTL_LAUNCH_DATE, lang)), `${lang}: launch date in companyEntity.separateServicesIntl`);
ok(`All ${i18n.locales.length} company/mobile locales and ${legalCount} rendered legal documents name the right operator`);

if (behind.length) console.log(`  NOT READY, translation is behind zh/en (allowed in a draft only): ${behind.join(', ')}`);

const page = fs.readFileSync(new URL('../app/[lang]/about/page.tsx', import.meta.url), 'utf8');
assert.ok(!/Hong Kong|Founder and Director|Founder and Incorporator|founder:|employee:/.test(page));
assert.ok(page.includes('...(entity.postalAddress ??'));
assert.ok(page.includes('name: entity.registrationLabel.en'));
ok('Company structured data uses the same registration record and no personnel roles');
console.log(`Passed: ${passed} groups`);
