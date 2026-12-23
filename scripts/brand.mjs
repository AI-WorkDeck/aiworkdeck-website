// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run brand: writes the values of the brand being built to lib/brand.generated.json (ignored; read by lib/brand.ts).
// The brand is AWD_BRAND_DIR, or the default brand of the kit. Runs before dev, build and typecheck.
// After a build, --keep-in-build puts a copy next to the build output: the server gets that output from CI, builds
// nothing itself, and its maintenance scripts import lib/ (scripts/promote-next-artifact.sh copies the file back).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, ensureBrandKit } from './fetch-brand-kit.mjs';

const LIB = path.join(ROOT, 'lib');
if (process.argv.includes('--keep-in-build')) {
  const kept = path.join(ROOT, process.env.AWD_BUILD_DIST_DIR || '.next', 'brand');
  fs.mkdirSync(kept, { recursive: true });
  for (const f of fs.readdirSync(LIB).filter((f) => f.endsWith('.generated.json'))) fs.copyFileSync(path.join(LIB, f), path.join(kept, f));
  process.exit(0);
}

const { loadBrand, resolveBrand } = await import(pathToFileURL(path.join(ensureBrandKit(), 'brand/tools/lib/brand.mjs')));
const brand = resolveBrand(loadBrand());

function write(name, value) {
  const file = path.join(LIB, name);
  const text = `${JSON.stringify(value)}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
}
const pick = (object, ...keys) => object && Object.fromEntries(keys.filter((k) => object[k] !== undefined).map((k) => [k, object[k]]));

// This file ends up in browser code many times over, so it holds only what the website uses.
const site = (s) => s && { ...pick(s, 'enabled', 'displayName', 'contactEmail', 'web', 'filing', 'legal'), hosts: pick(s.hosts, 'cloudBackend') };
write('brand.generated.json', {
  ...pick(brand, 'id', 'isDefault', 'contact'),
  name: pick(brand.name, 'full', 'short', 'ascii'),
  company: pick(brand.company, 'legalName', 'registrationNo', 'registrationLabel', 'registeredAddress', 'incorporatedOn', 'registrationAuthority', 'legalRepresentative'),
  sites: { default: brand.sites.default, cn: site(brand.sites.cn), intl: site(brand.sites.intl) },
});
console.log(`brand: ${brand.id}`);
