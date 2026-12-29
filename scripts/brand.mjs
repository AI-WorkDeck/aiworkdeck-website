// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run brand: writes the values of the brand being built to lib/*.generated.json (ignored; read by lib/brand.ts) and
// its colours, fonts and pictures (scripts/brand-look.mjs).
// The brand is AWD_BRAND_DIR, or the default brand of the kit. Runs before dev, build and typecheck.
// lib/operator-change.generated.ts and lib/changes-cn.generated.ts lead to the default brand's texts about its own
// change of operator and its mainland changes, or to nothing.
// After a build, --keep-in-build puts a copy next to the build output: the server gets that output from CI, builds
// nothing itself, and its maintenance scripts import lib/ (scripts/promote-next-artifact.sh copies the file back).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { workbenchColours, workbenchMark, writeLook } from './brand-look.mjs';
import { ROOT, ensureBrandKit } from './fetch-brand-kit.mjs';
import { parseLegal } from './legal-markdown.mjs';

const LIB = path.join(ROOT, 'lib');
if (process.argv.includes('--keep-in-build')) {
  const kept = path.join(ROOT, process.env.AWD_BUILD_DIST_DIR || '.next', 'brand');
  fs.mkdirSync(kept, { recursive: true });
  for (const f of fs.readdirSync(LIB).filter((f) => f.endsWith('.generated.json') || ['operator-change.generated.ts', 'changes-cn.generated.ts'].includes(f))) fs.copyFileSync(path.join(LIB, f), path.join(kept, f));
  process.exit(0);
}

const { LOCALES, assetPath, loadBrand, lockupPath, resolveBrand, tokenValues } = await import(pathToFileURL(path.join(ensureBrandKit(), 'brand/tools/lib/brand.mjs')));
const loaded = loadBrand();
const brand = resolveBrand(loaded);

// Values that brand.json may leave out, but not for a website: the footer and the company page show them.
const siteWanted = process.env.NEXT_PUBLIC_AWD_SITE === 'intl' ? 'intl' : 'cn';
const ownCompany = brand.sites[siteWanted]?.company;
const missing = ['registrationNo', 'registrationLabel.zh', 'registrationLabel.en', 'registeredAddress.zh', 'registeredAddress.en']
  .filter((key) => !key.split('.').reduce((value, part) => value?.[part], ownCompany ?? brand.company)).map((key) => `${ownCompany ? `sites.${siteWanted}.` : ''}company.${key}`);
if (!brand.sites[siteWanted]?.enabled) missing.push(`sites.${siteWanted} (enabled), or set NEXT_PUBLIC_AWD_SITE to a site the brand has`);
if (missing.length) throw new Error(`The website needs these values. Add them to ${path.join(loaded.dir, 'brand.json')}:\n  ${missing.join('\n  ')}`);

function write(name, value) {
  const file = path.join(LIB, name);
  const text = `${JSON.stringify(value)}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
}
// Where the build takes the fonts from. next/font needs its calls at the top of a module, so the choice is a file.
const fonts = process.env.AWD_WEB_FONTS || 'google';
if (!['google', 'npm'].includes(fonts)) throw new Error(`AWD_WEB_FONTS is ${fonts}: use npm, or leave it out for Google Fonts`);
fs.writeFileSync(path.join(LIB, 'fonts.generated.ts'), `export { fontClasses } from './fonts/${fonts}';\n`);
// Which company ran the default brand's sites before, its mainland changes and list of AI models: no other brand ships them.
for (const texts of ['operator-change', 'changes-cn']) fs.writeFileSync(path.join(LIB, `${texts}.generated.ts`), `export * from '@/content/legal/${texts}${loaded.isDefault ? '' : '-none'}';\n`);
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
const company = (c) => pick(c, 'legalName', 'shortName', 'registrationNo', 'registrationLabel', 'registeredAddress', 'postalAddress', 'incorporatedOn', 'registrationAuthority', 'legalRepresentative');
const site = (s) => s && {
  company: company(s.company),
  ...pick(s, 'enabled', 'displayName', 'contactEmail', 'web', 'filing'),
  hosts: pick(s.hosts, 'cloudBackend', 'downloads'),
  legal: pick(s.legal, 'forum', 'governingLaw', 'termsEffective', 'privacyEffective', 'crossBorderConsent'),
};
const { ids } = brand;
// A language may have its own picture of the logo with the name (assets.logo.locales).
const logos = LOCALES.filter((l) => brand.features.locales.includes(l.code) && lockupPath(loaded, l.code) !== lockupPath(loaded, 'zz-ZZ')).map((l) => [l.website, lockupPath(loaded, l.code)]);
const edition = (lang) => { const e = brand.copy.edition; return lang === 'zh-hant' ? e?.['zh-Hant'] || e?.zh : lang === 'zh' ? e?.zh : e?.en; };
write('brand.generated.json', {
  ...pick(brand, 'id', 'isDefault', 'contact', 'source', 'links'),
  name: pick(brand.name, 'full', 'short', 'ascii'),
  // The product name in the languages where it differs.
  names: Object.fromEntries(LOCALES.map((l) => [l.website, brand.name.locales[l.code]?.full]).filter(([, name]) => name && name !== brand.name.full)),
  // The words next to the logo in the header: the second line of the name, else the brand's edition. The default brand has
  // its edition in every language in the dictionaries.
  besideLogo: Object.fromEntries(LOCALES.map((l) => [l.website, brand.name.locales[l.code]?.secondLine || (loaded.isDefault ? '' : edition(l.website))]).filter(([, line]) => line)),
  locales: LOCALES.filter((l) => brand.features.locales.includes(l.code)).map((l) => l.website),
  company: company(brand.company),
  sites: { default: brand.sites.default, cn: site(brand.sites.cn), intl: site(brand.sites.intl) },
  ids: {
    ...pick(ids, 'dataDirName', 'android'),
    desktop: pick(ids.desktop, 'artifactBaseName'),
    miniprogram: pick(ids.miniprogram, 'appId'),
  },
  features: pick(brand.features, 'marketingContent', 'donations', 'openSourceCards', 'community', 'chatRoom', 'quiz', 'membershipTiers'),
  // What the brand sells, per site (pricing.json); without that file nothing.
  pricing: loaded.pricing ?? {},
  // Colour of the code in the built-in emails.
  mailColour: (loaded.palette.web ?? loaded.palette).logo['mark-deep'],
  sms: pick(brand.messaging.sms, 'signName', 'templateCode'),
  // The browser editor (/web) is a separate build, docs/self-hosting.md. The default brand always has it.
  logoLocales: logos.map(([lang]) => lang),
  upstreamNotice: loaded.isDefault ? '' : brand.upstreamNotice,
  webEditor: loaded.isDefault || fs.existsSync(path.join(ROOT, 'public/web/index.html')),
  // owner/name of the GitHub repository whose releases carry the installers, read from the update addresses.
  releasesRepo: brand.update.manifestUrls?.default?.map((url) => /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\//.exec(url)?.[1]).find(Boolean),
});
await writeLook(loaded, assetPath, logos);

write('brand-workbench.generated.json', {
  id: brand.id, isDefault: loaded.isDefault, name: brand.name.full, aiAuthor: ids.documentAiAuthor,
  locales: LOCALES.filter((l) => brand.features.locales.includes(l.code)).map((l) => l.website),
  names: Object.fromEntries(LOCALES.map((l) => [l.website, brand.name.locales[l.code]?.full]).filter(([, name]) => name)),
  ...(loaded.isDefault ? {} : { colours: workbenchColours(loaded.palette), mark: await workbenchMark(loaded, assetPath) }),
});

// Lists that belong to the default brand's pages. A brand without those pages does not ship them.
const list = (file, wanted) => fs.writeFileSync(path.join(ROOT, 'brand-assets', path.basename(file)), wanted ? fs.readFileSync(path.join(ROOT, file)) : '[]\n');
list('data/articles.json', brand.features.marketingContent === 'default');
list('data/code-contributors.json', brand.features.openSourceCards);

// The website's code for zh-Hant is zh-hant.
write('brand-copy.generated.json', JSON.parse(JSON.stringify(pick(brand.copy, 'edition', 'tagline', 'lead', 'sources', 'sourcesCaption', 'valueStatement')).replaceAll('"zh-Hant":', '"zh-hant":')));

// Legal texts: brand-assets/legal/<site>/<kind>.<language>.json, and the list of what exists.
const legal = {};
for (const siteId of ['cn', 'intl'].filter((id) => brand.sites[id]?.enabled)) {
  const texts = path.join(loaded.dir, brand.sites[siteId].legal.textsDir);
  const out = path.join(ROOT, 'brand-assets/legal', siteId);
  fs.mkdirSync(out, { recursive: true });
  legal[siteId] = Object.fromEntries(['terms', 'privacy', 'mobile-privacy'].map((kind) => [kind, LOCALES.filter((l) => {
    const file = path.join(texts, l.code, `${kind}.md`);
    if (!fs.existsSync(file)) return false;
    fs.writeFileSync(path.join(out, `${kind}.${l.website}.json`), JSON.stringify(parseLegal(fs.readFileSync(file, 'utf8'), file)));
    return true;
  }).map((l) => l.website)]));
  // The kit's rule (validate.mjs): each site has its terms and privacy text in the site's main language.
  const main = LOCALES.find((l) => l.code === (siteId === 'cn' ? 'zh-CN' : 'en-US'));
  for (const kind of ['terms', 'privacy']) if (!legal[siteId][kind].includes(main.website)) throw new Error(`The brand has no ${kind} text in ${main.code} for its "${siteId}" site. Add ${path.join(texts, main.code, `${kind}.md`)}`);
}
write('brand-legal.generated.json', legal);

// Emails the brand brings itself.
const mailDir = path.join(loaded.dir, brand.messaging.mail.templatesDir ?? 'templates/email');
const mails = {};
for (const f of fs.existsSync(mailDir) ? fs.readdirSync(mailDir) : []) {
  const [, name, code] = /^([\w-]+)\.([a-z]{2}-[A-Z]{2})\.html$/.exec(f) ?? [];
  const lang = LOCALES.find((l) => l.code === code)?.website;
  if (lang) (mails[name] ??= {})[lang] = fs.readFileSync(path.join(mailDir, f), 'utf8');
}
write('brand-mail.generated.json', mails);
console.log(`brand: ${brand.id}`);
