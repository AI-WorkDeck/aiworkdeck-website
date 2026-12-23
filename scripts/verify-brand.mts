// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * What the brand folder decides on the website. Run `npm run brand` first; the result depends on the brand it read.
 *   default brand      the values equal scripts/fixtures/brand-golden, recorded before the brand folder was read
 *   any other brand    no address, name or number of the default brand is left in them
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const { brand } = await import('@/lib/brand');
const m = await import('@/lib/site-config');

const siteValues = {
  siteConfig: m.siteConfig, siteOrigins: m.siteOrigins, usOrigin: m.US_SITE_ORIGIN, usEntity: m.INTL_US_LEGAL_ENTITY,
  termsEffective: m.SITE_LEGAL_EFFECTIVE_DATE, privacyEffective: m.SITE_PRIVACY_EFFECTIVE_DATE,
  hosts: ['www.aiworkdeck.us', 'AIWORKDECK.US:443', 'x.aiworkdeck.us', 'evilaiworkdeck.us', 'www.workdeck.ai', null].map(h => [h, m.isUsHost(h)]),
};

if (brand.isDefault) {
  const golden = JSON.parse(fs.readFileSync(path.join(repo, `scripts/fixtures/brand-golden/site-config.${m.SITE_ID}.json`), 'utf8'));
  assert.deepEqual(JSON.parse(JSON.stringify(siteValues)), golden);
} else {
  const { hosts, ...own } = siteValues;
  assert.ok(hosts.every(([, us]) => us === false), 'the default brand\'s US domain means nothing to another brand');
  assert.doesNotMatch(JSON.stringify(own), /aiworkdeck|workdeck\.ai|AI ?WorkDeck|公富|GONG FU|15041282/i);
  assert.equal(!!m.siteConfig.otherSite, !!(brand.sites.cn?.enabled && brand.sites.intl?.enabled));
}
console.log(`brand ${brand.id}, site ${m.SITE_ID}: OK`);
