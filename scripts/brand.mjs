// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run brand: writes the values of the brand being built to lib/*.generated.json (ignored; read by lib/brand.ts) and
// its colours, fonts and pictures (scripts/brand-look.mjs).
// The brand is AWD_BRAND_DIR, or the default brand of the kit. Runs before dev, build and typecheck.
// After a build, --keep-in-build puts a copy next to the build output: the server gets that output from CI, builds
// nothing itself, and its maintenance scripts import lib/ (scripts/promote-next-artifact.sh copies the file back).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeLook } from './brand-look.mjs';
import { ROOT, ensureBrandKit } from './fetch-brand-kit.mjs';

const LIB = path.join(ROOT, 'lib');
if (process.argv.includes('--keep-in-build')) {
  const kept = path.join(ROOT, process.env.AWD_BUILD_DIST_DIR || '.next', 'brand');
  fs.mkdirSync(kept, { recursive: true });
  for (const f of fs.readdirSync(LIB).filter((f) => f.endsWith('.generated.json'))) fs.copyFileSync(path.join(LIB, f), path.join(kept, f));
  process.exit(0);
}

const { LOCALES, assetPath, loadBrand, resolveBrand, tokenValues } = await import(pathToFileURL(path.join(ensureBrandKit(), 'brand/tools/lib/brand.mjs')));
const loaded = loadBrand();
const brand = resolveBrand(loaded);

function write(name, value) {
  const file = path.join(LIB, name);
  const text = `${JSON.stringify(value)}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
}
const pick = (object, ...keys) => object && Object.fromEntries(keys.filter((k) => object[k] !== undefined).map((k) => [k, object[k]]));

// Token values per site and website language (lib/brand-text.ts). Most are the same in every language: written once.
const tokens = Object.fromEntries(['cn', 'intl'].map((site) => {
  const tables = Object.fromEntries(LOCALES.map((l) => [l.website, tokenValues(loaded, l.code, site)]));
  const common = Object.fromEntries(Object.entries(tables.en).filter(([k, v]) => Object.values(tables).every((t) => t[k] === v)));
  const own = Object.fromEntries(Object.entries(tables).map(([l, t]) => [l, Object.fromEntries(Object.entries(t).filter(([k]) => !(k in common)))]));
  return [site, { common, own }];
}));
write('brand-tokens.generated.json', tokens);

// This file ends up in browser code many times over, so it holds only what the website uses.
const site = (s) => s && {
  ...pick(s, 'enabled', 'displayName', 'contactEmail', 'web', 'filing'),
  hosts: pick(s.hosts, 'cloudBackend', 'downloads'),
  legal: pick(s.legal, 'forum', 'governingLaw', 'termsEffective', 'privacyEffective'),
};
const { ids } = brand;
write('brand.generated.json', {
  ...pick(brand, 'id', 'isDefault', 'contact', 'source', 'links'),
  name: pick(brand.name, 'full', 'short', 'ascii'),
  // The product name in the languages where it differs.
  names: Object.fromEntries(LOCALES.map((l) => [l.website, brand.name.locales[l.code]?.full]).filter(([, name]) => name && name !== brand.name.full)),
  locales: LOCALES.filter((l) => brand.features.locales.includes(l.code)).map((l) => l.website),
  company: pick(brand.company, 'legalName', 'shortName', 'registrationNo', 'registrationLabel', 'registeredAddress', 'incorporatedOn', 'registrationAuthority', 'legalRepresentative'),
  sites: { default: brand.sites.default, cn: site(brand.sites.cn), intl: site(brand.sites.intl) },
  ids: {
    ...pick(ids, 'dataDirName', 'android'),
    desktop: pick(ids.desktop, 'artifactBaseName'),
    miniprogram: pick(ids.miniprogram, 'appId'),
  },
  sms: pick(brand.messaging.sms, 'signName', 'templateCode'),
  // owner/name of the GitHub repository whose releases carry the installers, read from the update addresses.
  releasesRepo: brand.update.manifestUrls.default.map((url) => /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\//.exec(url)?.[1]).find(Boolean),
});
await writeLook(loaded, assetPath);
console.log(`brand: ${brand.id}`);
