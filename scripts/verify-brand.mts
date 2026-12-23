// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A build for another brand carries no address, name or number of the default brand. Needs AWD_BRAND_DIR and
 * `npm run brand` first. That the default brand is unchanged is checked by the kit: .brand-kit/brand/tools/snapshot.mjs.
 */
import assert from 'node:assert/strict';

const { brand } = await import('@/lib/brand');
const m = await import('@/lib/site-config');
assert.equal(brand.isDefault, false, 'run this with AWD_BRAND_DIR set to another brand');

const clean = (value: unknown) =>
  assert.doesNotMatch(JSON.stringify(value), /aiworkdeck|workdeck\.ai|AI ?WorkDeck|公富|GONG FU|15041282/i);

clean([m.siteConfig, m.siteOrigins, m.US_SITE_ORIGIN, m.INTL_US_LEGAL_ENTITY]);
const nextConfig = (await import('../next.config')).default;
clean([await nextConfig.headers!(), await nextConfig.redirects!()]);
clean([
  await import('@/lib/mobile-stores'), await import('@/lib/mobile-release'), await import('@/lib/videos'),
  await import('@/lib/wx-mini'), (await import('@/lib/plugin-platform-guide')).PLATFORM_COMMANDS,
  (await import('@/lib/wish-link')).WISH_URL, (await import('@/lib/structured-data')).REPO_URL,
  m.brandOrigins('cn'), m.brandOrigins('intl'), m.siteDomain('cn'), m.siteDomain('intl'),
]);
assert.equal(m.isUsHost('www.aiworkdeck.us'), false, 'the default brand\'s US domain means nothing here');
assert.equal(!!m.siteConfig.otherSite, !!(brand.sites.cn?.enabled && brand.sites.intl?.enabled));
console.log(`brand ${brand.id}, site ${m.SITE_ID}: OK`);
