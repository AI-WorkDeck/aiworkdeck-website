/**
 * Fixed copies of the international texts that people agree to, one per version and language, so that a record in
 * terms_agreement (version, textLang) leads to exactly what was shown.
 *   NEXT_PUBLIC_AWD_SITE=intl npx tsx --tsconfig tsconfig.json scripts/snapshot-terms.mts          checks the copy of the current version
 *   ... scripts/snapshot-terms.mts --write                                                        makes it, once, on the day it goes live
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import enDictionary from '@/dictionaries/en.json';
import zhDictionary from '@/dictionaries/zh.json';
import type { Dictionary } from '@/get-dictionary';
import { loadLegalDoc } from '@/content/legal';
import { mobilePrivacy } from '@/content/legal/mobile-privacy';
import { INTL_TERMS_VERSION, SITE_ID } from '@/lib/site-config';

assert.equal(SITE_ID, 'intl');
const dir = new URL(`../content/legal/agreed-intl/${INTL_TERMS_VERSION}/`, import.meta.url);
const texts = { zh: zhDictionary as unknown as Dictionary, en: enDictionary as unknown as Dictionary };
for (const lang of ['zh', 'en'] as const) {
    const now = `${JSON.stringify({ terms: (await loadLegalDoc('terms', lang)).doc, privacy: (await loadLegalDoc('privacy', lang)).doc, 'mobile-privacy': mobilePrivacy(lang, texts[lang]) }, null, 1)}\n`;
    const file = new URL(`${lang}.json`, dir);
    if (process.argv.includes('--write')) {
        assert.ok(!fs.existsSync(file), `${INTL_TERMS_VERSION} ${lang} already has its copy; a changed text needs a new INTL_TERMS_VERSION`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, now);
    } else if (fs.existsSync(file)) {
        assert.equal(now, fs.readFileSync(file, 'utf8'), `${lang}: the text on the page is no longer version ${INTL_TERMS_VERSION}; give it a new INTL_TERMS_VERSION`);
    } else {
        console.log(`NOT YET: no fixed copy of version ${INTL_TERMS_VERSION} (${lang}); make it on the day it goes live`);
    }
}
console.log(`PASS agreed texts, version ${INTL_TERMS_VERSION}`);
