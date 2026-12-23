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

const out = path.join(ROOT, 'lib/brand.generated.json');
if (process.argv.includes('--keep-in-build')) {
  fs.copyFileSync(out, path.join(ROOT, process.env.AWD_BUILD_DIST_DIR || '.next', 'brand.generated.json'));
  process.exit(0);
}

const { loadBrand, resolveBrand } = await import(pathToFileURL(path.join(ensureBrandKit(), 'brand/tools/lib/brand.mjs')));
const brand = resolveBrand(loadBrand());

// Only what the website uses: this file ends up in browser code.
const used = ['id', 'isDefault', 'name', 'company', 'contact', 'sites'];
const text = `${JSON.stringify(Object.fromEntries(used.map((k) => [k, brand[k]])), null, 2)}\n`;
if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== text) fs.writeFileSync(out, text);
console.log(`brand: ${brand.id}`);
