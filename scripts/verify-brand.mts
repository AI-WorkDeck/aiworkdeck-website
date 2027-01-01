// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A build for another brand carries no address, name or number of the default brand. Needs AWD_BRAND_DIR and
 * `npm run brand` first. That the default brand is unchanged is checked by the kit: .brand-kit/brand/tools/snapshot.mjs.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const serverOnly = req.resolve('server-only');
req.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {} } as unknown as NodeJS.Module;

const { brand } = await import('@/lib/brand');
const m = await import('@/lib/site-config');
assert.equal(brand.isDefault, false, 'run this with AWD_BRAND_DIR set to another brand');

const OURS = /aiworkdeck|workdeck\.ai|AI ?WorkDeck|公富|GONG ?FU|15041282|Zhen Shan Mei|承澤|10745170/i; // brand-ok: what must be absent
function clean(value: unknown) {
  const text = JSON.stringify(value);
  const hit = OURS.exec(text);
  assert.ok(!hit, `the default brand is named here: ${text.slice(Math.max(0, hit?.index! - 80), hit?.index! + 80)}`);
}

clean([m.siteConfig, m.siteOrigins, m.US_SITE_ORIGIN, m.INTL_US_LEGAL_ENTITY]);
const nextConfig = (await import('../next.config')).default;
clean([await nextConfig.headers!(), await nextConfig.redirects!()]);
clean([
  await import('@/lib/mobile-stores'), await import('@/lib/mobile-release'), await import('@/lib/videos'),
  await import('@/lib/wx-mini'), (await import('@/lib/plugin-platform-guide')).PLATFORM_COMMANDS,
  (await import('@/lib/wish-link')).WISH_URL, (await import('@/lib/structured-data')).REPO_URL,
  m.brandOrigins('cn'), m.brandOrigins('intl'), m.siteDomain('cn'), m.siteDomain('intl'),
]);
const { i18n } = await import('@/i18n-config');
const { getDictionary } = await import('@/get-dictionary');
const { communityFaq } = await import('@/lib/community-faq');
const { RELEASES } = await import('@/content/releases');
assert.deepEqual(i18n.locales, brand.locales, 'the site offers the languages of the brand');
for (const lang of i18n.locales) {
  const { updatesPage: _releaseNotes, ...dictionary } = await getDictionary(lang);
  const texts = { dictionary, faq: communityFaq(lang) };
  assert.doesNotMatch(JSON.stringify(texts), /\[\[(brand|company|web|support|source)/, `${lang}: a token was not replaced`);
  clean(texts);
}
const { hasLegalDoc, loadLegalDoc } = await import('@/content/legal');
for (const kind of ['terms', 'privacy', 'mobile-privacy'] as const) if (hasLegalDoc(kind)) for (const lang of i18n.locales) clean(await loadLegalDoc(kind, lang));
// The default brand's own changes to its mainland texts and its list of AI models are not in this build.
const cnChanges = await import('@/lib/changes-cn.generated');
for (const lang of i18n.locales) {
  for (const kind of ['terms', 'privacy', 'mobile-privacy'] as const) if (hasLegalDoc(kind)) {
    const text = await loadLegalDoc(kind, lang);
    clean(await loadLegalDoc(kind, lang, 'current'));
    if (!text.doc.shownIn) assert.deepEqual(text, await loadLegalDoc(kind, lang, 'current'), `${lang} ${kind}: the text of the brand folder, unchanged`);
  }
  assert.equal(cnChanges.labelTermsVersion(), null);
  assert.deepEqual(cnChanges.labelTermsVersions(), []);
  assert.ok(!cnChanges.cnCurrentVersionLabel(lang) && !cnChanges.cnUpdateNote('terms', lang));
}
for (const lang of ['zh', 'en'] as const) assert.ok(!cnChanges.cnCorrections(lang) && !cnChanges.cnFaq(lang) && !cnChanges.aiModels(lang));
assert.equal((await import('@/lib/features')).MODEL_LIST, false);
clean(RELEASES);
assert.equal(m.isUsHost('www.aiworkdeck.us'), false, 'the default brand\'s US domain means nothing here'); // brand-ok: must be unknown
assert.equal(!!m.siteConfig.otherSite, !!(brand.sites.cn?.enabled && brand.sites.intl?.enabled));
console.log(`brand ${brand.id}, site ${m.SITE_ID}: OK`);
