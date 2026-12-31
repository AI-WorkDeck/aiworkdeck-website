// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brands that leave something out, or offer fewer languages or sites, than the test brands of the kit. Each case changes
 * a copy of a test brand, checks it with the kit's validator, runs `npm run brand` on it and reads the real modules.
 *   npx tsx --tsconfig tsconfig.json scripts/verify-brand-variants.mts [case ...]
 * It works in a copy of the site, and every case has an empty folder of its own for data: your files stay as they are.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locale } from '@/i18n-config';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Case {
  base: 'aiworkdeck' | 'acme' | 'onesite'; site: 'cn' | 'intl';
  change?: (brand: Json, dir: string) => void;
  /** Not ready for release: the validator asks for more. The build still has to cope with it. */
  draft?: boolean;
  /** Texts of the error that `npm run brand` must stop with. */
  refused?: string[];
  check?: () => Promise<void> | void;
}
const SELF = fileURLToPath(import.meta.url);
const ROOT = path.dirname(path.dirname(SELF));
const KIT = path.join(ROOT, '.brand-kit/brand');
const chineseOnly = (b: Json) => { b.features.locales = ['zh-CN']; };
const englishOnly = (b: Json) => { b.features.locales = ['en-US']; };
const unknownBrand = (b: Json, dir: string) => { b.id = 'unknown'; fs.rmSync(path.join(dir, 'pricing.json')); };
const marketing = (b: Json) => { b.features.marketingContent = 'default'; };
const urlOf = (site: 'cn' | 'intl') => (site === 'cn' ? 'https://www.acmedesk.example' : 'https://www.acmedesk.test');

/** The session that the pages see. */
const cookie: { value?: string } = {};

const CASES: Record<string, Case> = {
  'Traditional Chinese tagline of the default brand': { base: 'aiworkdeck', site: 'cn', check: () => taglines({ 'zh-hant': '律師的 IDE', zh: '律师的 IDE', en: 'The IDE for lawyers.' }) },
  'brand without a Traditional Chinese tagline': { base: 'acme', site: 'cn', change: (_, dir) => {
    const file = path.join(dir, 'copy.json');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/,\s*"zh-Hant":\s*"[^"]*"/g, ''));
  }, async check() {
    const { brandCopy } = await import('@/lib/brand-copy');
    await taglines({ 'zh-hant': brandCopy('zh').tagline });
  } },
  'no filing number': { base: 'onesite', site: 'cn', change: b => { delete b.sites.cn.filing; }, async check() {
    const { siteConfig } = await import('@/lib/site-config');
    assert.equal(siteConfig.icpFiling, ''); assert.equal(siteConfig.publicSecurityFiling, '');
  } },
  'updates off': { base: 'onesite', site: 'cn', change: b => { b.update = { enabled: false }; }, async check() {
    assert.equal((await import('@/lib/brand')).RELEASES_REPO, undefined);
    assert.ok((await import('@/lib/site-config')).siteConfig.origin);
  } },

  'international site in Chinese only': { base: 'acme', site: 'intl', change: chineseOnly, check: () => links('zh', 'en') },
  'mainland site in English only': { base: 'onesite', site: 'cn', change: englishOnly, check: () => links('en', 'zh') },

  'each site has its own downloads': { base: 'acme', site: 'intl', check: () => downloads('https://www.acmedesk.test', 'https://files.acmedesk.test') },
  'one site shares its downloads': { base: 'acme', site: 'intl', change: b => { delete b.sites.intl.hosts.downloads; }, check: () => downloads('https://www.acmedesk.example', 'https://files.acmedesk.example') },
  'no downloads': { base: 'onesite', site: 'cn', change: b => { delete b.sites.cn.hosts.downloads; }, check: () => downloads(null, null) },
  'update files are not pages': { base: 'onesite', site: 'cn', async check() {
    const go = await middlewareOf();
    for (const p of ['/update/desktop/manifest.json', '/update/desktop/installers/latest.json']) assert.equal(go(p).location, null, `${p} is not sent to a language`);
    assert.ok(go('/updates').location, '/updates is a page');
    const { GET } = await import('@/app/api/download/route');
    const { NextRequest } = await import('next/server');
    globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
    const res = await GET(new NextRequest('https://www.solodesk.example/api/download?target=mac'));
    assert.equal(res.headers.get('location'), 'https://www.solodesk.example/zh/start', 'without an installer the visitor stays on the download page');
  } },

  'notices of the mainland site': { base: 'acme', site: 'cn', check: () => notices(urlOf('cn')) },
  'notices of the international site': { base: 'acme', site: 'intl', check: () => notices(urlOf('intl')) },

  'terms not in the main language': { base: 'onesite', site: 'cn', change: (_, dir) => {
    fs.mkdirSync(path.join(dir, 'legal/cn/en-US'), { recursive: true });
    fs.renameSync(path.join(dir, 'legal/cn/zh-CN/terms.md'), path.join(dir, 'legal/cn/en-US/terms.md'));
  }, refused: ['terms', 'legal/cn/zh-CN/terms.md'] },
  'legal text in another language': { base: 'acme', site: 'intl', async check() {
    const { loadLegalDoc } = await import('@/content/legal');
    const { doc } = await loadLegalDoc('terms', 'zh');
    assert.deepEqual(doc, (await loadLegalDoc('terms', 'en')).doc, 'the English text keeps the English names');
    assert.doesNotMatch(JSON.stringify(doc), /顶点/);
  } },

  'one site, admin address of the other': { base: 'onesite', site: 'cn', async check() {
    const { renderToStaticMarkup } = await react();
    const admin = await import('@/app/[lang]/admin/page'), telemetry = await import('@/app/[lang]/admin/telemetry/page');
    for (const adminSite of ['intl', 'bqt', 'circle', 'cn']) {
      const props = { params: Promise.resolve({ lang: 'en' }), searchParams: Promise.resolve({ adminSite, circleSite: 'intl' }) };
      assert.ok(renderToStaticMarkup(await (admin.default as Json)(props)).length > 100, adminSite);
      // The old address of the statistics leads to the admin page, never to a site the brand does not have.
      await assert.rejects((telemetry.default as Json)(props), { message: `redirect /en/admin?tab=telemetry${adminSite === 'cn' ? '&adminSite=cn' : ''}` });
    }
  } },
  'one site, admin tools for the other': { base: 'onesite', site: 'cn', async check() {
    process.env.AWD_ADMIN_TOKEN = 'offline-admin-token-0123456789'; process.env.AWD_ADMIN_RELAY_TOKEN = 'offline-relay-token-0123456789'; process.env.AWD_TRANSPARENCY_SYNC_TOKEN = 'offline-sync-token-0123456789';
    const { collectAutoFigures, remoteOrigin } = await import('@/lib/transparency-auto');
    assert.equal(remoteOrigin(), undefined);
    assert.equal((await collectAutoFigures('2026H1', { includeRemote: true, skipDownloads: true })).remote.ok, false);
    const { NextRequest } = await import('next/server');
    const { relayAdmin } = await import('@/lib/admin-relay');
    const res = await relayAdmin(new NextRequest('https://www.solodesk.example/api/admin/sites/intl/admin/overview', { headers: { 'x-awd-admin-token': process.env.AWD_ADMIN_TOKEN! } }), 'intl', ['admin', 'overview']);
    assert.equal(res.status, 400);
  } },
  'one site with our marketing pages': { base: 'onesite', site: 'cn', change: marketing, async check() {
    const text = await (await (await import('@/app/llms.txt/route')).GET()).text();
    assert.match(text, /www\.solodesk\.example/); assert.doesNotMatch(text, /Two independent deployments|undefined/);
  } },
  'marketing pages in English only': { base: 'onesite', site: 'cn', change: b => { marketing(b); englishOnly(b); }, async check() {
    const text = await (await (await import('@/app/llms.txt/route')).GET()).text();
    assert.doesNotMatch(text, /\/zh\b/);
  } },
  'marketing pages in Chinese only': { base: 'onesite', site: 'cn', change: b => { marketing(b); chineseOnly(b); }, async check() {
    const text = await (await (await import('@/app/llms.txt/route')).GET()).text();
    assert.doesNotMatch(text, /\/en\b/);
  } },

  'marketing pages without a source address': { base: 'onesite', site: 'cn', change: b => { marketing(b); b.features.openSourceCards = true; delete b.source; }, check: () => sourceLinks('') },
  'marketing pages without the open source cards': { base: 'onesite', site: 'cn', change: b => { marketing(b); b.features.openSourceCards = false; b.source = { url: 'https://github.com/solo/desk' }; }, check: () => sourceLinks('https://github.com/solo/desk') },

  'one site, our marketing pages, no open source cards': { base: 'onesite', site: 'cn', change: marketing, check: allPages },
  'first copy of the desktop files': { base: 'onesite', site: 'cn', check() {
    // The copy commands of the guide, into a folder that does not exist yet; its parent, /srv, always does.
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-feed-')); fs.mkdirSync(path.join(work, 'server'));
    for (const f of ['manifest.json', 'manifest.json.sig', 'assets/patch.tar.gz', 'installers/latest.json', 'installers/Desk.dmg']) {
      fs.mkdirSync(path.dirname(path.join(work, 'feed', f)), { recursive: true }); fs.writeFileSync(path.join(work, 'feed', f), f);
    }
    const guide = fs.readFileSync(path.join(ROOT, 'docs/self-hosting.md'), 'utf8');
    const commands = [...guide.matchAll(/```bash\n([\s\S]*?)```/g)].map(m => m[1]).find(b => b.includes('cp -R assets'))!;
    const tree = (dir: string) => (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[]).filter(f => f.isFile()).map(f => path.relative(dir, path.join(f.parentPath, f.name))).sort();
    for (const time of ['first', 'second']) {
      const r = spawnSync('bash', ['-euo', 'pipefail', '-c', commands.replaceAll('/srv/desktop-updates', path.join(work, 'server/desktop-updates'))], { cwd: path.join(work, 'feed'), encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(tree(path.join(work, 'server/desktop-updates')), tree(path.join(work, 'feed')), `${time} copy`);
    }
  } },
  'second line under the name': { base: 'acme', site: 'cn', check: async () => {
    assert.match(await header('zh'), /虚构的测试品牌/); assert.doesNotMatch(await header('en'), /虚构的测试品牌/);
  } },
  'edition when there is no second line': { base: 'onesite', site: 'cn', check: async () => {
    assert.equal(besideLogo(await header('zh')), '单站版'); assert.equal(besideLogo(await header('en')), 'One-site Edition');
  } },
  'edition in the languages without a second line': { base: 'acme', site: 'cn', check: async () => {
    assert.equal(besideLogo(await header('zh')), '虚构的测试品牌'); assert.equal(besideLogo(await header('en')), 'Test Edition');
  } },
  'neither second line nor edition': { base: 'onesite', site: 'cn', draft: true, change: (_, dir) => {
    const file = path.join(dir, 'copy.json'); const copy = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete copy.copy.edition; fs.writeFileSync(file, JSON.stringify(copy));
  }, check: async () => { for (const lang of ['zh', 'en'] as const) assert.equal(besideLogo(await header(lang)), null); } },
  'header of the default brand': { base: 'aiworkdeck', site: 'cn', check: async () => {
    const { getDictionary } = await import('@/get-dictionary');
    const { i18n } = await import('@/i18n-config');
    for (const lang of i18n.locales) assert.equal(besideLogo(await header(lang)), (await getDictionary(lang)).common.nav.communityEdition, lang);
    assert.equal(besideLogo(await header('zh')), '社区版');
  } },
  'logo mark in the browser editor (acme)': { base: 'acme', site: 'cn', check: () => editorMark(true) },
  'logo mark in the browser editor (onesite)': { base: 'onesite', site: 'cn', check: () => editorMark(true) },
  'letter in the browser editor of the default brand': { base: 'aiworkdeck', site: 'cn', check: () => editorMark(false) },

  'prices of the default brand': { base: 'aiworkdeck', site: 'cn', async check() {
    // What AI WorkDeck sells is a file now; these are its prices from before.
    const p = await import('@/lib/saas-pricing');
    assert.deepEqual([p.SAAS_PRICING.proIntroMonthly, p.SAAS_PRICING.proMonthly, p.SAAS_PRICING_USD.proIntroMonthly, p.SAAS_PRICING_USD.proMonthly], ['¥9.9', '¥149', '$1.99', '$19.99']);
    assert.deepEqual([p.SAAS_PRICE_FEN.proIntroMonthly, p.SAAS_PRICE_FEN.proMonthly, p.SAAS_PRICE_CENTS_USD.proIntroMonthly, p.SAAS_PRICE_CENTS_USD.proMonthly], [990, 14900, 199, 1999]);
    assert.deepEqual([p.SUBSCRIPTION_LIMITS_CNY.monthlyCents, p.SUBSCRIPTION_LIMITS_CNY.weeklyCents, p.SUBSCRIPTION_LIMITS_USD.monthlyCents, p.SUBSCRIPTION_LIMITS_USD.weeklyCents], [74500, 20000, 10000, 2700]);
    const { APPSTORE_PRODUCTS } = await import('@/lib/payments/appstore-catalog');
    const { GOOGLEPLAY_CATALOG } = await import('@/lib/payments/googleplay-catalog');
    const cny = { 'credits.cny.50': 5000, 'credits.cny.100': 10000, 'credits.cny.300': 30000 };
    assert.deepEqual({ ...APPSTORE_PRODUCTS }, cny); assert.deepEqual(GOOGLEPLAY_CATALOG, { CNY: cny, USD: { 'credits.usd.10': 1000, 'credits.usd.20': 2000, 'credits.usd.50': 5000 } });
    assert.equal((await import('@/lib/appstore-subscription')).APPSTORE_PRO_MONTHLY, 'pro.monthly.cny.149');
    const { brand } = await import('@/lib/brand');
    assert.deepEqual(brand.pricing.cn!.topUp!.products!.wxvp, { credits_cny_10: 1000, credits_cny_50: 5000, credits_cny_100: 10000 });
    assert.deepEqual([brand.pricing.cn!.topUp!.amounts, brand.pricing.intl!.topUp!.amounts], [[1000, 5000, 10000, 30000], [1000, 2000, 5000]]);
    assert.deepEqual([brand.pricing.cn!.marketplace, brand.pricing.intl!.marketplace], [{ authorPercent: 70, paidSubmissions: true }, { authorPercent: 70, paidSubmissions: false }]);
    assert.deepEqual((await import('@/lib/products')).listFeatureProducts().map(f => f.priceCents), [1990, 1990]);
    const { computeSplit } = await import('@/lib/purchases');
    for (let cents = 0; cents <= 199900; cents += 1) assert.equal(computeSplit(cents, true).creatorShareCents, Math.floor((cents * 7) / 10));
  } },
  'own prices, mainland site': { base: 'acme', site: 'cn', check: () => ownPrices({ price: '¥', plan: ['顶点专业包', 'Acme Plus'] }) },
  'own prices, international site': { base: 'acme', site: 'intl', check: () => ownPrices({ price: '$', plan: ['顶点专业包', 'Acme Plus'] }) },
  'nothing for sale': { base: 'onesite', site: 'cn', check: nothingForSale },
  'top-up only': { base: 'onesite', site: 'cn', change: (_, dir) => fs.writeFileSync(path.join(dir, 'pricing.json'), JSON.stringify({ cn: { topUp: { amounts: [3000] } } })), async check() {
    const user = await signedIn();
    const html = await render('pricing', 'zh', user);
    none(html, /解锁/, 'pricing page');
    assert.ok(html.includes('<bdi>¥30</bdi>') && html.includes('href="/zh/account?recharge=1&amp;amount=30"'), 'the smallest amount, and the way to pay it'); assert.doesNotMatch(html, /Pro(?![a-z])|undefined|剪贴板与暂存区可单独解锁/);
    const account = await render('account', 'zh', user);
    assert.match(account, />充值</); assert.doesNotMatch(account, /id="subscription"/);
  } },
  'our own sections are off': { base: 'onesite', site: 'cn', async check() {
    const { middleware } = await import('@/middleware');
    const { NextRequest } = await import('next/server');
    const status = (p: string) => { const r = middleware(new NextRequest(`https://www.solodesk.example${p}`)); return r?.headers.get('x-middleware-request-x-awd-not-offered') ? 404 : r?.status; };
    for (const p of ['/quiz', '/membership', '/community', '/community/chat', '/community/new', '/community/post/1', '/pricing', '/pricing/pro/success']) assert.equal(status(`/zh${p}`), 404, p);
    for (const p of ['/api/quiz/save', '/api/community/posts', '/api/community/chat', '/api/community/chat/stream']) assert.equal(status(p), 404, p);
    assert.doesNotMatch(JSON.stringify((await import('@/app/sitemap')).default()), /quiz|membership|community|pricing/);
    const { brand } = await import('@/lib/brand');
    for (const lang of ['zh', 'en'] as const) {
      const html = `${await header(lang)}${await footer(lang)}`;
      assert.doesNotMatch(html, /\/(quiz|membership|community|pricing)\b|法人格|会员等级|聊天室|社区版|Community Edition/);
      assert.ok(html.includes(`© ${new Date().getFullYear()} ${lang === 'zh' ? brand.company.legalName.zh ?? brand.company.legalName.en : brand.company.legalName.en}`) && !/贡献者|contributors/i.test(html.slice(html.indexOf('©'))), 'the copyright names the company only');
      none(await render('start', lang), /社区版|Community Edition/, `${lang}: download page`);
      assert.ok((await render('about', lang)).includes('Based on AI WorkDeck.'), 'the line about the original project');
      assert.ok(html.includes(lang === 'zh' ? '单站版' : 'One-site Edition'), 'the edition stands in the footer');
    }
  } },
  'our own sections switched on': { base: 'onesite', site: 'cn', change: b => { Object.assign(b.features, { quiz: true, membershipTiers: true, chatRoom: true, community: true }); }, async check() {
    const { isOffered } = await import('@/lib/features');
    for (const p of ['/quiz', '/membership', '/community', '/community/chat', '/community/post/1']) assert.ok(isOffered(p), p);
    assert.match(await footer('zh'), /\/zh\/quiz/);
    assert.match(await render('community', 'zh'), /\/zh\/community\/chat/);
  } },
  'community without the chat room': { base: 'onesite', site: 'cn', change: b => { b.features.community = true; }, async check() {
    const { isOffered } = await import('@/lib/features');
    assert.ok(isOffered('/community')); assert.ok(!isOffered('/community/chat'));
    assert.doesNotMatch(await render('community', 'zh'), /\/community\/chat/);
  } },
  'texts of the international site go abroad': { base: 'acme', site: 'intl', change: b => { b.sites.intl.legal.crossBorderConsent = true; }, check: () => asksCrossBorder(true) },
  'nothing said about abroad means ask': { base: 'acme', site: 'intl', change: b => { delete b.sites.intl.legal.crossBorderConsent; }, check: () => asksCrossBorder(true) },
  'the international site does not ask': { base: 'acme', site: 'intl', check: () => asksCrossBorder(false) },
  'the mainland site asks too': { base: 'onesite', site: 'cn', change: b => { b.sites.cn.legal.crossBorderConsent = true; }, check: () => asksCrossBorder(true) },
  'the mainland site does not ask': { base: 'onesite', site: 'cn', change: b => { b.sites.cn.legal.crossBorderConsent = false; }, check: () => asksCrossBorder(false) },
  'amounts to the cent (cn)': { base: 'acme', site: 'cn', check: () => exactAmounts({ intro: '¥12', monthly: '¥88', offered: [['10.50', 1050, '¥10.50'], ['70', 7000, '¥70.00']], first: 7000 }) },
  'amounts to the cent (intl)': { base: 'acme', site: 'intl', check: () => exactAmounts({ intro: '', monthly: '$13', offered: [['1.99', 199, '$1.99'], ['16', 1600, '$16.00'], ['44', 4400, '$44.00']], first: 1600 }) },
  'orders in a copied store (no prices)': { base: 'onesite', site: 'cn', check: copiedOrders },
  'orders in a copied store (own prices)': { base: 'acme', site: 'cn', check: copiedOrders },
  'an order from elsewhere is not offered again (no prices)': { base: 'onesite', site: 'cn', check: repeatedOrders },
  // Orders without a record name no brand. A brand may choose any id that the schema allows, also this one.
  'a brand with the id "unknown" (repeated orders)': { base: 'acme', site: 'cn', change: unknownBrand, check: repeatedOrders },
  'a brand with the id "unknown" (copied store)': { base: 'acme', site: 'cn', change: unknownBrand, check: copiedOrders },
  'old orders name no possible brand': { base: 'acme', site: 'cn', async check() {
    const { SOLD_BEFORE_TERMS } = await import('@/lib/order-terms');
    const { pattern } = JSON.parse(fs.readFileSync(path.join(KIT, 'schema/brand-schema.json'), 'utf8')).properties.id;
    assert.ok(new RegExp(pattern).test('acme')); assert.ok(!new RegExp(pattern).test(SOLD_BEFORE_TERMS.brand), SOLD_BEFORE_TERMS.brand);
  } },
  'an order from elsewhere is not offered again (own prices)': { base: 'acme', site: 'cn', check: repeatedOrders },
  'an order from elsewhere is not offered again (dollars)': { base: 'acme', site: 'intl', check: repeatedOrders },
  'an order from elsewhere is not offered again (default brand, cn)': { base: 'aiworkdeck', site: 'cn', check: repeatedOrders },
  'an order from elsewhere is not offered again (default brand, intl)': { base: 'aiworkdeck', site: 'intl', check: repeatedOrders },
  'an order outlives the price list': { base: 'acme', site: 'cn', change: (_, dir) => fs.rmSync(path.join(dir, 'pricing.json')), check: outlivesPrices },
  'a price per skill in dollars': { base: 'acme', site: 'intl', change: (_, dir) => editPrices(dir, p => { p.intl.marketplace.paidSubmissions = true; }), async check() {
    const { getDictionary } = await import('@/get-dictionary');
    const { i18n } = await import('@/i18n-config');
    for (const lang of i18n.locales) {
      const d = await getDictionary(lang) as Json;
      for (const text of [d.submitPage.fields.price, d.submitPage.fields.priceHint, d.submitPage.errors.invalid_price]) { assert.match(text, /USD|美元/, `${lang}: ${text}`); none(text, /CNY|人民币|يوان|(?<!美)元/, lang); }
    }
    const { createSkill } = await import('@/lib/skills-store');
    await signedIn(); assert.equal(createSkill(paidSkill, 'u1').error, undefined);
  } },
  'no paid submissions on a site that sells skills': { base: 'acme', site: 'intl', async check() {
    await signedIn();
    const { createSkill, updateSkill } = await import('@/lib/skills-store');
    assert.equal(createSkill(paidSkill, 'u1').error, 'invalid_price');
    assert.ok(createSkill({ ...paidSkill, priceCents: 0 }, 'u1').skill);
    assert.equal(updateSkill('paid', paidSkill, 'u1').error, 'invalid_price');
  } },
  'own plugins carry the name of the brand': { base: 'acme', site: 'cn', check: ownPlugins },
  'own plugins with a price, without paid submissions': { base: 'acme', site: 'cn', change: (_, dir) => editPrices(dir, p => { p.cn.marketplace.paidSubmissions = false; }), check: ownPlugins },
  'own plugins of the default brand': { base: 'aiworkdeck', site: 'cn', check: ownPlugins },
  'one order has one Stripe checkout': { base: 'acme', site: 'intl', check: oneCheckout },
  'plugins without paid submissions': { base: 'acme', site: 'cn', change: (_, dir) => editPrices(dir, p => { p.cn.marketplace.paidSubmissions = false; }), check: () => pluginPrices(false) },
  'plugins with paid submissions': { base: 'acme', site: 'cn', check: () => pluginPrices(true) },
  'paid items when nothing is for sale': { base: 'onesite', site: 'cn', async check() {
    const user = await signedIn();
    fs.writeFileSync('data/skills.json', JSON.stringify([{ ...paidSkill, version: '1.0.0', authorId: 'someone', downloads: 0, createdAt: '2026-01-01', updatedAt: '2026-01-01', pricingModel: 'once' }]));
    const html = await render('skills/[id]', 'zh', user, { id: 'paid' });
    none(html, /¥|购买|免费</, 'skill page'); none(html, /secret prompt/, 'the content stays closed');
    const { GET } = await import('@/app/api/account/membership/route');
    const { NextRequest } = await import('next/server');
    assert.equal((await GET(new NextRequest('https://www.solodesk.example/api/account/membership'))).status, 404, 'no tiers, no bonus to advertise');
  } },
  'unlocks only': { base: 'onesite', site: 'cn', change: (_, dir) => fs.writeFileSync(path.join(dir, 'pricing.json'), JSON.stringify({ cn: { unlocks: { 'clipboard.unlimited': 900 } } })), async check() {
    const html = await render('pricing', 'zh', await signedIn());
    none(html, /充值|暂存区|{topup}|undefined/, 'pricing page'); assert.match(html, /\/zh\/marketplace\/plugins/);
    assert.match(await render('marketplace/plugins', 'zh'), /¥9\.00/);
  } },
  'the default brand asks on its international site too': { base: 'aiworkdeck', site: 'intl', check: () => asksCrossBorder(true) },
  'logo of a language': { base: 'acme', site: 'cn', async check() {
    const { GET } = await import('@/app/brand/logo/[file]/route');
    const get = async (file: string) => { const r = await GET(new Request('https://x.example'), { params: Promise.resolve({ file }) }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; };
    const own = fs.readFileSync(path.join(process.env.AWD_BRAND_DIR!, 'logo/lockup-en.png'));
    assert.ok((await get('en.png'))!.equals(own)); assert.equal(await get('zh.png'), null); assert.equal(await get('../logo.png'), null);
    for (const part of [header, footer]) {
      assert.match(await part('en'), /src="\/brand\/logo\/en\.png"/); assert.match(await part('zh'), /src="\/brand\/logo\.png"/);
    }
  } },
  'every setting is in the guide': { base: 'aiworkdeck', site: 'cn', check() {
    const guide = fs.readFileSync(path.join(ROOT, 'docs/self-hosting.md'), 'utf8');
    const names = new Set<string>();
    const read = (file: string) => { for (const [, a, b] of fs.readFileSync(file, 'utf8').matchAll(/\benv(?:\.|\[')([A-Z][A-Z0-9_]{4,})|'((?:AWD|GW|WXPAY|WXVP|WX|PRO|MOBILE|AUTH|APPSTORE|GOOGLEPLAY|STRIPE|OPENROUTER|BAILIAN|DASHSCOPE)_[A-Z0-9_]{4,})'/g)) names.add(a ?? b); };
    for (const dir of ['app', 'lib', 'components']) for (const f of fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[]) if (/\.tsx?$/.test(f)) read(path.join(ROOT, dir, f));
    for (const f of ['middleware.ts', 'i18n-config.ts']) read(path.join(ROOT, f));
    // Set by Node and Next, or a name inside a text for plugin authors.
    for (const f of ['NODE_ENV', 'NEXT_PHASE', 'NEXT_RUNTIME', 'NEXT_PUBLIC_X', 'AWD_PLUGIN_TOKEN', 'AWD_PLUGIN_SESSION_COOKIE', 'AWD_SESSION_ID']) names.delete(f);
    assert.ok(names.size > 120);
    assert.deepEqual([...names].filter(n => !guide.includes(`\`${n}\``)), []);
    assert.doesNotMatch(guide, /DEPLOY\.md[^.]*(describes|section)/);
  } },
  'lights behind the first screen': { base: 'onesite', site: 'cn', async check() {
    const own = fs.readFileSync(path.join(ROOT, 'app/brand.generated.css'), 'utf8');
    for (const file of ['app/glass-home.css', 'app/glass-site.css']) {
      const css = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[^]*?\*\//g, '');
      for (const [, name] of css.matchAll(/var\((--glow-\d+)\)/g)) assert.ok(own.includes(`${name}: `), `${name} of ${file} is the brand's`);
      // White, black and grey light and shade are the same for every brand.
      for (const [rule, r, g, b] of css.matchAll(/radial-gradient\([^;]*?rgba\((\d+), (\d+), (\d+)/g)) assert.ok(Math.max(+r, +g, +b) - Math.min(+r, +g, +b) <= 8, `${file}: a colour of ours in ${rule.slice(-60)}`);
    }
  } },

  'browser editor': { base: 'onesite', site: 'cn', async check() {
    const { WEB_EDITOR } = await import('@/lib/features');
    assert.equal(WEB_EDITOR, fs.existsSync(path.join(ROOT, 'public/web/index.html')), 'the link follows the build');
    const values = JSON.parse(fs.readFileSync(path.join(ROOT, 'lib/brand-workbench.generated.json'), 'utf8'));
    const { initialLocale } = await import('../web-workbench/src/project-locales.js' as string);
    assert.deepEqual(values.locales, ['zh', 'en']);
    const first = (languages: string[], query?: string) => initialLocale({ languages, query, offered: values.locales });
    assert.equal(first(['pt-BR']), 'zh'); assert.equal(first(['pt-BR', 'en-US']), 'en'); assert.equal(first([], 'pt'), 'zh');
    assert.equal(first(['zh-TW']), 'zh'); assert.equal(initialLocale({ languages: ['zh-CN'], offered: ['en'] }), 'en');
  } },

  'page check': { base: 'onesite', site: 'cn', async check() {
    const { isOffered } = await import('@/lib/features');
    const { hasLegalDoc } = await import('@/content/legal');
    const there = (p: string) => isOffered(p) && (p !== '/legal/mobile-privacy' || hasLegalDoc('mobile-privacy'));
    const run = async (status: (p: string) => number) => {
      const server = http.createServer((req, res) => { res.statusCode = status(req.url!.replace(/^\/\w+/, '')); res.end('<p>text</p>'); });
      await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
      const { spawn } = await import('node:child_process');
      const child = spawn(path.join(ROOT, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(ROOT, 'tsconfig.json'), path.join(ROOT, 'scripts/verify-brand-pages.mts'), `http://127.0.0.1:${(server.address() as Json).port}`, 'zh'], { cwd: ROOT, stdio: 'ignore' });
      const code = await new Promise(done => child.on('exit', done));
      server.close();
      return code;
    };
    const [none, all, right] = [await run(() => 404), await run(() => 200), await run(p => (there(p) ? 200 : 404))];
    assert.deepEqual({ none, all, right }, { none: 1, all: 1, right: 0 }, 'a site without pages and one with pages the brand leaves out both fail');
  } },
};

/** What the home page and the footer show. */
async function taglines(expected: Json) {
  const { getDictionary } = await import('@/get-dictionary');
  const { brandCopy } = await import('@/lib/brand-copy');
  for (const [lang, text] of Object.entries(expected)) {
    const dict = await getDictionary(lang as Json) as Json;
    assert.deepEqual([dict.home.ide.hero.title, brandCopy(lang as Json).tagline], [text, text], lang);
    if (lang === 'zh-hant') assert.ok(dict.common.productTagline.startsWith(text), dict.common.productTagline);
  }
}

/** Every address the site hands out starts with a language it offers. */
async function links(offered: 'zh' | 'en', not: 'zh' | 'en') {
  const { siteConfig } = await import('@/lib/site-config');
  const o = siteConfig.origin;
  const go = await middlewareOf();
  assert.equal(siteConfig.defaultLocale, offered);
  assert.equal(go('/start').location, `${o}/${offered}/start`);
  assert.equal(go(`/${not}/account?checkout=success`).location, `${o}/${offered}/account?checkout=success`, 'an old link in a language that is not offered');
  assert.equal(go(`/${not}`).location, `${o}/${offered}`);
  for (const tag of ['en-US', 'zh-TW', 'EN-us', 'zh_HK', 'zh-Hant-TW', 'pt-BR', 'es-419', not.toUpperCase()]) {
    assert.equal(go(`/${tag}/account?tab=billing`).location, `${o}/${offered}/account?tab=billing`, `/${tag} is a language, not a page`);
    assert.equal(go(`/${tag}`).location, `${o}/${offered}`, `/${tag} alone`);
  }
  // Pages whose name only starts like a language keep their whole address.
  for (const page of ['it-support', 'it-guide/setup', 'id-card', 'ms-word', 'ms-office/addin', 'de-facto', 'de-dup', 'hi-fi', 'ar-vr', 'ko-fi', 'tr-2026', 'fr-101', 'nl-query', offered === 'zh' ? 'en-route' : 'zh-guide']) {
    assert.equal(go(`/${page}`).location, `${o}/${offered}/${page}`, `/${page} is a page, not a language`);
  }
  assert.equal(go('/pt/pricing').location, `${o}/${offered}/pricing`);
  assert.equal(go(`/${offered}/account`).location, null);

  const wrong = new RegExp(`/${not}(?![\\w-])`);
  const { pageAlternates } = await import('@/lib/page-metadata');
  const seen = [pageAlternates(offered, '/start'), pageAlternates(offered, '/start', { crossSite: true }), (await import('@/app/sitemap')).default()];
  assert.doesNotMatch(JSON.stringify(seen), wrong);

  // The buyer comes back from paying.
  if (siteConfig.paymentChannel === 'stripe') {
    process.env.STRIPE_SECRET_KEY = 'sk_test_offline'; process.env.STRIPE_WEBHOOK_SECRET = 'whsec_offline';
    const sent: string[] = [];
    const Stripe = createRequire(path.join(ROOT, 'package.json'))('stripe') as Json;
    Stripe.StripeResource.prototype._makeRequest = async (_: string, __: string, p: Json) => { sent.push(p.success_url, p.cancel_url); return { id: 'cs_1', url: 'https://pay.example' }; };
    const { stripeAdapter } = await import('@/lib/payments/stripe-adapter');
    await stripeAdapter.createCharge({ outTradeNo: 'T1', amountMinor: 100, description: 'x', baseUrl: o } as Json);
    assert.equal(sent.length, 2);
    for (const url of sent) { assert.ok(url.startsWith(`${o}/${offered}/account?`), url); assert.equal(go(url.slice(o.length)).location, null); }
  }
}

async function downloads(index: string | null, files: string | null) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => { asked.push(String(url)); return Response.json({ tag: 'v1.2.3', assets: [{ name: 'Desk-1.2.3-arm64.dmg', size: 1048576 }] }); }) as typeof fetch;
  const release = await (await import('@/lib/latest-release')).getLatestRelease();
  assert.deepEqual(asked, index ? [`${index}/update/desktop/installers/latest.json`] : []);
  assert.equal(release?.mac?.url, files ? `${files}/update/desktop/installers/Desk-1.2.3-arm64.dmg` : undefined);
}

/** Comments and badges are stored on the site where they were made; the other site has no such page. */
async function notices(origin: string) {
  const users = ['a', 'b'].map(id => ({ id, username: id, displayName: id, email: `${id}@example.org`, passwordHash: '', createdAt: '2026-01-01' }));
  fs.writeFileSync('data/users.json', JSON.stringify(users));
  const mails: string[] = [];
  process.env.AWD_MAIL_RESEND_KEY = 'offline'; process.env.AWD_MAIL_FROM = 'x@example.org';
  globalThis.fetch = (async (_: string, init: RequestInit) => { mails.push(String(init.body)); return Response.json({ id: '1' }); }) as typeof fetch;
  const { badgeMail } = await import('@/lib/badges');
  const { postUrl } = await import('@/lib/forum');
  const { profileUrl } = await import('@/lib/profile-comments');
  const mail = badgeMail({ id: 'cert1', userId: 'a', badgeId: Object.keys((await import('@/lib/badges')).BADGE_DEFS)[0] } as Json);
  const urls = [postUrl('p1'), profileUrl('a'), ...JSON.stringify(mail).match(/https:\/\/[^\s"\\]+/g)!];
  assert.ok(urls.length >= 5, String(urls));
  for (const url of urls) assert.equal(new URL(url).origin, origin, url);
}

/** Links to the public repository appear only with an address, and the cards only when the brand wants them. */
async function sourceLinks(repo: string) {
  const { createElement } = await react();
  const { prerender } = await import('react-dom/static');
  const { getDictionary } = await import('@/get-dictionary');
  const dict = await getDictionary('zh');
  globalThis.fetch = (async () => Response.json({ tag: 'v1.2.3', assets: [{ name: 'Desk-1.2.3-arm64.dmg', size: 1048576 }] })) as typeof fetch;
  const pages = {
    home: await import('@/app/[lang]/page'), updates: await import('@/app/[lang]/updates/page'), faq: await import('@/app/[lang]/faq/page'),
    community: await import('@/app/[lang]/community/page'), pricing: await import('@/app/[lang]/pricing/page'), deployment: await import('@/app/[lang]/deployment/page'), start: await import('@/app/[lang]/start/page'),
  };
  for (const [name, page] of Object.entries(pages)) {
    const { prelude } = await prerender(createElement(page.default as Json, { params: Promise.resolve({ lang: 'zh' }), searchParams: Promise.resolve({}) }));
    const html = await new Response(prelude).text();
    const hrefs = [...html.matchAll(/<a\b[^>]*?href="([^"]*)"/g)].map(m => m[1]);
    assert.ok(hrefs.length, `${name} was rendered`);
    for (const href of hrefs) assert.ok(/^(https:\/\/|mailto:|#|\/zh|\/web|\/api\/)/.test(href), `${name}: broken link "${href}"`);
    if (!repo) assert.doesNotMatch(hrefs.join('\n'), /github\.com/, `${name}: names the repository`);
    if (name === 'home') assert.ok(!html.includes('git clone') && !html.includes(dict.home.ide.hero.star), 'the home page has no repository card or star button');
    if (name === 'home' || name === 'start') assert.equal(html.includes('href="/web?'), fs.existsSync(path.join(ROOT, 'public/web/index.html')), `${name}: link to the browser editor`);
  }
}

/** Serves the real pages from their modules and runs the page check of the guide on them, links included. */
async function allPages() {
  const { prerender } = await import('react-dom/static');
  const { NextRequest } = await import('next/server');
  const { middleware } = await import('@/middleware');
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
  /** The page module for an address, by the folders under app/[lang]. */
  const find = (rest: string[], dir = path.join(ROOT, 'app/[lang]'), params: Json = {}): { file: string; params: Json } | null => {
    if (!rest.length) return fs.existsSync(path.join(dir, 'page.tsx')) ? { file: path.join(dir, 'page.tsx'), params } : null;
    const [first, ...more] = rest;
    if (fs.existsSync(path.join(dir, first))) return find(more, path.join(dir, first), params);
    const slot = fs.readdirSync(dir).find(d => /^\[\w+\]$/.test(d));
    return slot ? find(more, path.join(dir, slot), { ...params, [slot.slice(1, -1)]: decodeURIComponent(first) }) : null;
  };
  const server = http.createServer((req, res) => {
    void (async () => {
      const { pathname } = new URL(req.url!, 'http://x');
      // Mirror next.config.ts rewrite: /web (and legacy /web/) serve public/web/index.html when built, else 404.
      if (pathname === '/web' || pathname === '/web/') {
        const webIndex = path.join(ROOT, 'public/web/index.html');
        if (!fs.existsSync(webIndex)) { res.statusCode = 404; res.end(); return; }
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(fs.readFileSync(webIndex));
        return;
      }
      if (path.extname(pathname) && fs.existsSync(path.join(ROOT, 'public', pathname))) { res.end(); return; }
      const [, lang, ...rest] = pathname.split('/');
      const page = middleware(new NextRequest(`https://www.solodesk.example${pathname}`))?.headers.get('x-middleware-request-x-awd-not-offered') ? null : find(rest);
      if (!page) { res.statusCode = 404; res.end(); return; }
      const { default: Page } = await import(page.file);
      // The page's own function first: it says notFound() or redirect() by throwing.
      const { prelude } = await prerender(await Page({ params: Promise.resolve({ lang, ...page.params }), searchParams: Promise.resolve({}) }));
      res.end(await new Response(prelude).text());
    })().catch((e: Error) => { res.statusCode = e.message === 'notFound' ? 404 : e.message.startsWith('redirect ') ? 200 : 500; if (res.statusCode === 500) console.error(`Error: ${req.url}: ${e.message}`); res.end(); });
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const { spawn } = await import('node:child_process');
  const child = spawn(path.join(ROOT, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(ROOT, 'tsconfig.json'), path.join(ROOT, 'scripts/verify-brand-pages.mts'), `http://127.0.0.1:${(server.address() as Json).port}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { out += d; });
  const code = await new Promise(done => child.on('exit', done));
  server.close();
  assert.equal(code, 0, out.split('\n').filter(l => /FAIL|problem/.test(l)).slice(0, 12).join('\n'));
}

/** What the corner of the browser editor shows, from the values its build gets. */
async function editorMark(picture: boolean) {
  const { brandPlugin, readBrand } = await import('../web-workbench/scripts/brand.mjs' as string);
  const values = JSON.parse(brandPlugin(await readBrand(path.join(ROOT, 'web-workbench'))).load('\0brand').replace('export default ', ''));
  const { brandMark } = await import('../web-workbench/src/brand-mark.js' as string);
  const html: string = brandMark(values);
  if (!picture) { assert.equal(html, '<span class="brand-mark">W<span>·</span></span>'); return; }
  const png = Buffer.from(/^<img [^>]*src="data:image\/png;base64,([^"]+)"/.exec(html)![1], 'base64');
  const sharp = (await import('sharp')).default;
  const expected = await sharp(path.join(process.env.AWD_BRAND_DIR!, 'logo/mark.png')).resize(96, 96).raw().ensureAlpha().toBuffer();
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [96, 96]);
  assert.ok(data.every((v, i) => Math.abs(v - expected[i]) <= 2), 'the picture is the mark of the brand');
}

/** The text has nothing of this; says where it stands if it does. */
function none(text: string, what: RegExp, where: string) {
  const found = [...text.matchAll(new RegExp(what.source, 'g'))].map(m => text.slice(Math.max(0, m.index - 50), m.index + 50));
  if (found.length) throw new Error(`${where}: ${found.slice(0, 5).join(' | ')}`);
}

/** A page as the server makes it, on empty data. */
async function render(page: string, lang: Locale, user?: string, params: object = {}) {
  const { prerender } = await import('react-dom/static');
  cookie.value = user;
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
  const { default: Page } = await import(path.join(ROOT, 'app/[lang]', page, 'page.tsx'));
  const { prelude } = await prerender(await Page({ params: Promise.resolve({ lang, ...params }), searchParams: Promise.resolve({}) }));
  return (await new Response(prelude).text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
}

/** The session of a new account in the data folder of this case. */
async function signedIn() {
  process.env.AWD_KEY_ENCRYPTION_SECRET = 'offline-secret'; process.env.GW_SIGNUP_GRANT_CENTS = '0';
  fs.writeFileSync('data/users.json', JSON.stringify([{ id: 'u1', username: 'u1', displayName: 'u1', email: 'u1@example.org', phone: '13900000000', passwordHash: 'x:y', createdAt: '2026-01-01' }]));
  return (await import('@/lib/sessions')).createSession('u1').token;
}

async function order(user: string, body: object) {
  const { NextRequest } = await import('next/server');
  const { POST } = await import('@/app/api/payment/create/route');
  cookie.value = user;
  const res = await POST(new NextRequest('https://www.example.org/api/payment/create', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, ...(await res.json()) as Json };
}

/** Every price, share and plan name on the pages is the brand's; an order with another amount is refused. */
async function ownPrices({ price, plan }: { price: string; plan: [string, string] }) {
  const { i18n, pickLocale } = await import('@/i18n-config');
  const { getDictionary } = await import('@/get-dictionary');
  const { SITE_PRICING, priceLabel, shortAmount, TOP_UP_EXAMPLE_CENTS } = await import('@/lib/saas-pricing');
  const { brandCopy } = await import('@/lib/brand-copy');
  const pro = SITE_PRICING.pro!;
  assert.deepEqual([pro.name.zh, pro.name.en], plan);
  const user = await signedIn();
  for (const lang of i18n.locales) {
    const dict = await getDictionary(lang) as Json;
    const name = pickLocale(pro.name, lang);
    const texts = JSON.stringify({ ...dict, updatesPage: null });
    none(texts, /(?<![A-Za-z])Pro(?![A-Za-z])/, `${lang}: the plan has the brand's name`);
    const html = await render('pricing', lang, user) + await render('account', lang, user) + await render('marketplace/plugins', lang, user) + await render('start', lang, user);
    let text = html;
    for (let before = ''; before !== text;) { before = text; text = text.replace(/<(script|style)\b[^]*?<\/\1>/g, ''); }
    text = text.replace(/<[^>]*>/g, ' ');
    assert.ok(text.includes(name), `${lang}: names the plan`);
    assert.ok(text.includes(priceLabel(price, pro.monthly)), `${lang}: ${priceLabel(price, pro.monthly)}`);
    if (pro.intro) assert.ok(text.includes(priceLabel(price, pro.intro)), `${lang}: ${priceLabel(price, pro.intro)}`);
    assert.ok(text.includes(brandCopy(lang).edition), `${lang}: the edition`);
    // The smallest top-up is on the pricing page once. The brand's may equal a price of ours; anywhere else that price is a mistake.
    const topUp = shortAmount(TOP_UP_EXAMPLE_CENTS);
    assert.ok(html.includes(`<bdi>${topUp}</bdi>`), `${lang}: the smallest top-up`);
    text = text.replace(topUp, '');
    none(text, /[¥$](?:9\.90?|149|1490|1\.99|19\.99|19\.90)(?!\d)|745|社区版|社群版|Community Edition|undefined|NaN|\{\w+\}/, lang);
    if (SITE_PRICING.marketplace?.paidSubmissions) assert.ok(text.includes(String(SITE_PRICING.marketplace.authorPercent)) && !/(?<!\d)70 ?%|%70/.test(text), `${lang}: the author's share`);
    if (!pro.intro) assert.ok(!html.includes('line-through'), `${lang}: no struck price without an intro price`);
  }
  if (SITE_PRICING.marketplace) assert.equal((await import('@/lib/purchases')).computeSplit(999, true).creatorShareCents, Math.floor(999 * SITE_PRICING.marketplace.authorPercent / 100));

  const sku = pro.intro ? 'pro_monthly_intro' : 'pro_monthly';
  const amount = pro.intro ?? pro.monthly;
  // 503: everything is right, but no payment account is set up in this test.
  assert.equal((await order(user, { kind: 'subscription', skuId: sku, amount, lang: 'en' })).status, 503);
  assert.equal((await order(user, { kind: 'subscription', skuId: 'pro_monthly', amount: pro.monthly, lang: 'en' })).status, 503);
  for (const wrong of [990, 14900, 199, 1999]) assert.equal((await order(user, { kind: 'subscription', skuId: 'pro_monthly', amount: wrong, lang: 'en' })).status, 400);
  if (!pro.intro) assert.equal((await order(user, { kind: 'subscription', skuId: 'pro_monthly_intro', amount: 199, lang: 'en' })).status, 400);
  assert.equal((await order(user, { kind: 'recharge', amount: 1500, lang: 'en' })).status, 503);
  const { PRO_PRODUCTS } = await import('@/lib/pro-products');
  assert.ok(PRO_PRODUCTS.every(p => p.name.includes(plan[0]) && p.nameEn.includes(plan[1])), 'the order names the plan');
}

/** Without pricing.json there is nothing to buy: not on a page, not in an answer of the server. */
async function nothingForSale() {
  const { i18n } = await import('@/i18n-config');
  const user = await signedIn();
  for (const lang of i18n.locales) {
    const html = await render('account', lang, user) + await render('marketplace/plugins', lang, user) + await render('marketplace', lang, user) + await render('skills/submit', lang, user) + await render('plugins/submit', lang, user);
    none(html, /id="subscription"|\/pricing|[¥$]\d*[1-9]|(?<![A-Za-z])Pro(?![A-Za-z])|70 ?%|%70|#marketplace/, lang);
    const { getDictionary } = await import('@/get-dictionary');
    const t = (await getDictionary(lang) as Json).accountPage;
    assert.ok(html.includes(t.walletTitle), `${lang}: the balance stays`);
    for (const word of [t.recharge, t.purchasesTitle, t.developerCenterDesc, (await getDictionary(lang)).pluginsPage.featureTitle]) assert.ok(!html.includes(`>${word}<`), `${lang}: ${word}`);
  }
  for (const body of [{ kind: 'recharge', amount: 5000 }, { kind: 'subscription', skuId: 'pro_monthly', amount: 14900 }, { kind: 'subscription', skuId: 'pro_monthly_intro', amount: 990 },
    { kind: 'purchase', skuId: 'feature:clipboard.unlimited', amount: 1990 }, { kind: 'subscription', skuId: 'plugin_sub:aifirm-partner:monthly', amount: 19900 }]) {
    const res = await order(user, { ...body, lang: 'en' });
    assert.ok([400, 403].includes(res.status), `${JSON.stringify(body)}: ${res.status}`);
  }
  const { getDb } = await import('@/lib/db');
  assert.equal((getDb().prepare('SELECT COUNT(*) AS n FROM orders').get() as Json).n, 0);
  const { createSkill } = await import('@/lib/skills-store');
  assert.equal(createSkill({ id: 'paid', name: 'paid', description: 'paid skill', triggers: ['paid'], allowedTools: [], output: 'text', prompt: 'x'.repeat(200), priceCents: 100 } as Json, 'u1').error, 'invalid_price');
  assert.equal((await import('@/lib/mobile-pro')).mobileProQuote(getDb(), 'u1', { MOBILE_WXPAY_PRO_ENABLED: 'true' }).available, false);
}

const paidSkill = { id: 'paid', name: 'paid', description: 'paid skill', triggers: ['paid'], allowedTools: [], output: 'text', prompt: 'secret prompt'.repeat(20), priceCents: 1000 } as Json;
function editPrices(dir: string, change: (p: Json) => void) { const f = path.join(dir, 'pricing.json'); const p = JSON.parse(fs.readFileSync(f, 'utf8')); change(p); fs.writeFileSync(f, JSON.stringify(p)); }

/** Written out by hand, not made with the code that is tested. */
async function exactAmounts({ intro, monthly, offered, first }: { intro: string; monthly: string; offered: [string, number, string][]; first: number }) {
  const { SITE_SAAS_PRICING } = await import('@/lib/saas-pricing');
  assert.deepEqual([SITE_SAAS_PRICING.proIntroMonthly, SITE_SAAS_PRICING.proMonthly], [intro, monthly]);
  const { amountMinor, amountText, TOP_UP_AMOUNTS, TOP_UP_DEFAULT } = await import('@/lib/top-up');
  const { formatSiteAmount } = await import('@/lib/site-config');
  assert.deepEqual(TOP_UP_AMOUNTS.map(minor => [amountText(minor), amountMinor(amountText(minor)), formatSiteAmount(minor)]), offered);
  assert.equal(TOP_UP_DEFAULT, first);
  assert.deepEqual(['25', '25.00', '25.5', '0', '-3', '1e3', '', '7.777', '٣'].map(amountMinor), [2500, 2500, null, null, null, null, null, null, null]);
  const user = await signedIn();
  for (const [, minor] of offered) assert.equal((await order(user, { kind: 'recharge', amount: minor, lang: 'en' })).status, 503, 'the server takes the offered amount');
}

/** Pays an order as the payment service would. */
async function payOrder(id: string, amountMinor: number) {
  const { settleFromChannel } = await import('@/lib/payments');
  return settleFromChannel({ outTradeNo: id, paid: true, amountMinor, currency: 'CNY', channel: 'wxpay', transactionId: `tx-${id}` } as Json);
}
async function newOrder(id: string, kind: Json, skuId: string | null, amount: number, terms?: object | null) {
  const { createOrder } = await import('@/lib/orders');
  const { getDb } = await import('@/lib/db');
  createOrder({ id, outTradeNo: id, description: id, amount, status: 'pending', userId: 'u1', kind, skuId, channel: 'wxpay', currency: 'CNY' });
  if (terms !== undefined) getDb().prepare('UPDATE orders SET terms = ? WHERE id = ?').run(terms && JSON.stringify(terms), id);
}
const rows = async (sql: string) => ((await import('@/lib/db')).getDb().prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get() as Json).n as number;

/** Orders of AI WorkDeck, old ones without a record and new ones with it, are reported and not given out by another brand. */
async function copiedOrders() {
  await signedIn();
  const { getDb } = await import('@/lib/db'); getDb();
  const theirs = { brand: 'aiworkdeck', site: 'cn', days: 30, plan: 'monthly', credits: { monthlyCents: 74500, weeklyCents: 20000 }, authorPercent: 70 };
  const sold: [string, string, string | null, number, string][] = [['topup', 'recharge', null, 1000, 'top-up'], ['unlock', 'purchase', 'feature:clipboard.unlimited', 600, 'feature'], ['skill', 'purchase', 'skill:paid', 1000, 'skill'],
    ['month', 'subscription', 'pro_monthly', 14900, 'pro'], ['year', 'purchase', 'pro:yearly', 149000, 'pro']];
  for (const [id, kind, sku, amount, product] of sold) for (const [suffix, terms] of [['-old', null], ['-new', { ...theirs, product }]] as const) {
    await newOrder(id + suffix, kind, sku, amount, terms);
    for (let i = 0; i < 2; i++) assert.deepEqual(await payOrder(id + suffix, amount), { ok: false, reason: 'sold_elsewhere' }, id + suffix);
  }
  assert.deepEqual([await rows('wallet_ledger'), await rows('entitlements'), await rows('pro_payment'), await rows('purchases'), await rows("orders WHERE status = 'paid'")], [0, 0, 0, 0, 0]);
  assert.equal(await rows("admin_audit WHERE action = 'paid_order_sold_elsewhere'"), 10, 'each is reported once');
  const { mobileProQuote } = await import('@/lib/mobile-pro');
  const test = { MOBILE_WXPAY_PRO_TEST_ACCOUNTS: 'u1', WXPAY_APP_APPID: 'x', WXPAY_MCHID: 'x', WXPAY_APIV3_KEY: 'x', WXPAY_SERIAL_NO: 'x', WXPAY_PRIVATE_KEY_PATH: 'x' };
  Object.assign(process.env, test);
  assert.equal(mobileProQuote(getDb(), 'u1', { ...process.env, ...test }).available, false, "no payment test of AI WorkDeck");
  const { appstoreFaceValue } = await import('@/lib/payments/appstore-catalog');
  const { googleplayFaceValue } = await import('@/lib/payments/googleplay-catalog');
  const { brand } = await import('@/lib/brand');
  const long = 'a'.repeat(41);
  for (const shop of Object.values(brand.pricing.cn?.topUp?.products ?? {})) shop![long] = 700;
  assert.deepEqual([appstoreFaceValue(long), googleplayFaceValue('CNY', long)], [undefined, null], 'one rule for product ids of new orders');
}

/**
 * The same request again, for an order that exists: payment is offered only for an order that this brand sold on this
 * site, in this currency and through this channel. What was paid under the terms of the order still counts.
 */
async function repeatedOrders() {
  const user = await signedIn();
  (await import('./agreed-account.mjs' as string)).agreed('u1');
  const { getDb } = await import('@/lib/db');
  const { getOrder } = await import('@/lib/orders');
  const pay = await import('@/lib/payments');
  const { brand } = await import('@/lib/brand');
  const { siteConfig } = await import('@/lib/site-config');
  const { SELLS_TOP_UP, SELLS_PRO } = await import('@/lib/features');
  const { NextRequest } = await import('next/server');
  const { POST } = await import('@/app/api/internal/account/route');
  const main = pay.getPaymentAdapter();
  const cn = siteConfig.id === 'cn';
  const offered: string[] = [];
  for (const adapter of [main, pay.wxpayAppAdapter, pay.wxvpAdapter, pay.appstoreAdapter, pay.googleplayAdapter]) {
    adapter.isConfigured = () => true;
    adapter.createCharge = async ({ outTradeNo }: Json) => {
      offered.push(outTradeNo);
      return { channel: adapter.id, present: adapter.id === 'stripe' ? 'redirect' : 'qrcode', redirectUrl: 'https://pay.example', codeUrl: 'x', qrCode: 'x', providerRef: 'ref', appAccountToken: 'ref', appPay: {} } as Json;
    };
  }
  Object.assign(process.env, { AWD_MOBILE_BILLING_SECRET: 'offline', MOBILE_WXPAY_PRO_ENABLED: 'true', PRO_PURCHASE_ENABLED: 'true' });
  const phone = async (body: object) => {
    const res = await POST(new NextRequest('https://www.example.org/api/internal/account', { method: 'POST', headers: { 'x-internal-secret': 'offline' }, body: JSON.stringify({ accountId: 'u1', ...body }) }));
    return { status: res.status, ...(await res.json()) as Json };
  };

  const quote = (await import('@/lib/mobile-pro')).mobileProQuote(getDb(), 'u1') as Json;
  assert.equal(quote.available, cn && !!brand.pricing.cn?.pro);
  // kind, SKU, amount, channel, product in the shop, and the request a customer repeats
  type Way = { name: string; kind: string; sku: string | null; amount: number; channel: string; product?: string; again: (key: string) => Promise<Json> };
  const ways: Way[] = [
    ...[['purchase', 'feature:clipboard.unlimited', 700], ['subscription', 'pro_monthly', 8700], ['subscription', 'plugin_sub:aifirm-partner:monthly', 900], ['recharge', null, 1234]].map(([kind, sku, amount]) => ({
      name: `website ${kind} ${sku}`, kind, sku, amount, channel: main.id, again: (key: string) => order(user, { kind, amount, lang: 'en', idempotencyKey: key, ...(sku ? { skuId: sku } : {}) }) } as Way)),
    { name: 'phone, website channel', kind: 'recharge', sku: null, amount: 1234, channel: main.id, again: key => phone({ action: 'create-recharge', amountCents: 1234, idempotencyKey: key }) },
    ...(cn ? ['appstore', 'googleplay'] : ['googleplay']).map(channel => ({ name: `phone, ${channel}`, kind: 'recharge', sku: 'credits.old', amount: 1234, channel, product: 'credits.old', again: (key: string) => phone({ action: 'create-recharge', amountCents: 1234, idempotencyKey: key, channel, productId: 'credits.old' }) })),
    ...(cn ? [{ name: 'phone, mini program', kind: 'recharge', sku: null, amount: 1234, channel: 'wxvp', product: 'credits_old', again: (key: string) => phone({ action: 'create-recharge', amountCents: 1234, idempotencyKey: key, channel: 'wxvp', productId: 'credits_old', wxCode: 'x' }) },
      { name: 'phone, WeChat app', kind: 'recharge', sku: null, amount: 1234, channel: 'wxpay-app', again: (key: string) => phone({ action: 'create-recharge', amountCents: 1234, idempotencyKey: key, channel: 'wxpay-app' }) }] : []),
    ...(quote.available ? [{ name: 'phone, Pro', kind: 'subscription', sku: quote.skuId, amount: quote.amountCents, channel: 'wxpay-app', again: (key: string) => phone({ action: 'create-pro', skuId: quote.skuId, amountCents: quote.amountCents, idempotencyKey: key }) }] : []),
  ];
  let n = 0;
  const make = async (way: Way, change: Json = {}) => {
    const id = `again-${++n}`;
    await newOrder(id, way.kind, way.sku, way.amount);
    const terms = change.terms === null ? null : JSON.stringify({ ...getOrder(id)!.terms, ...(way.product ? { shopProductId: way.product } : {}), ...change.terms });
    // providerRef: the shop orders have been handed to the shop once already.
    getDb().prepare('UPDATE orders SET description = ?, terms = ?, idempotencyKey = ?, channel = ?, currency = ?, providerRef = ? WHERE id = ?')
      .run('Wallet top-up', terms, `key-${id}`, change.channel ?? way.channel, change.currency ?? siteConfig.currency, ['appstore', 'googleplay'].includes(way.channel) ? `token-${id}` : null, id);
    return id;
  };
  const terms = (id: string) => getOrder(id)!.terms;
  const elsewhere: Record<string, Json> = {
    'another brand': { terms: { brand: brand.isDefault ? 'acme' : 'aiworkdeck' } }, 'the other site': { terms: { site: cn ? 'intl' : 'cn' } },
    'another currency': { currency: cn ? 'USD' : 'CNY' }, 'another channel': { channel: 'elsewhere' },
    ...(brand.isDefault ? {} : { 'before the record': { terms: null } }),
  };
  for (const way of ways) for (const [what, change] of Object.entries(elsewhere)) {
    const id = await make(way, change);
    const before = JSON.stringify(getOrder(id));
    const res = await way.again(`key-${id}`);
    assert.ok([400, 403, 409, 503].includes(res.status) && !('qrCode' in res) && !('redirectUrl' in res) && !('appAccountToken' in res), `${way.name}, ${what}: ${JSON.stringify(res)}`);
    // Refused for what it is, not by chance: only a brand that sells nothing says no before it looks at the order.
    if (way.kind === 'recharge' ? SELLS_TOP_UP && terms(id) : SELLS_PRO || way.sku !== 'pro_monthly') assert.equal(res.status, 409, `${way.name}, ${what}: ${JSON.stringify(res)}`);
    assert.deepEqual(offered, [], `${way.name}, ${what}: no payment is started`);
    assert.equal(JSON.stringify(getOrder(id)), before, 'the order stays as it is');
  }
  // Our own orders go on, at the price and for the product of their day. AI WorkDeck's orders from before the record too.
  for (const way of ways) for (const change of brand.isDefault && !way.product ? [{}, { terms: null }] : [{}]) {
    if (way.kind === 'recharge' ? !SELLS_TOP_UP : way.sku === 'pro_monthly' && !SELLS_PRO) continue;
    const id = await make(way, change);
    const res = await way.again(`key-${id}`);
    // Clipboard and staging are free at AI WorkDeck: nobody is asked to pay an old order for them. If it is paid anyway, see below.
    if (brand.isDefault && way.sku?.startsWith('feature:')) {
      assert.ok([400, 409].includes(res.status), `${way.name}: ${JSON.stringify(res)}`); assert.deepEqual(offered, [], `${way.name}: free now, no payment is started`);
      continue;
    }
    assert.equal(res.status, 200, `${way.name}: ${JSON.stringify(res)}`); assert.equal(res.outTradeNo, id);
    if (res.present === 'native') assert.equal(res.appAccountToken, `token-${id}`); else assert.deepEqual(offered.splice(0), [id], way.name);
  }
  assert.equal(await rows("orders WHERE id NOT LIKE 'again-%'"), 0, 'no second order');
  // The payment service calls about each of them: ours count once, under their terms; the others are for a person.
  const { settleFromChannel } = pay;
  for (const { id } of getDb().prepare("SELECT id FROM orders WHERE channel <> 'elsewhere'").all() as Json[]) {
    const o = getOrder(id)!;
    const paid = () => settleFromChannel({ outTradeNo: id, paid: true, amountMinor: o.amount, currency: o.currency, channel: o.channel, transactionId: `tx-${id}` } as Json);
    const ours = !!(o.terms ?? brand.isDefault) && (!o.terms || (o.terms.brand === brand.id && o.terms.site === siteConfig.id));
    assert.deepEqual([paid(), paid()], ours ? [{ ok: true, alreadyPaid: false }, { ok: true, alreadyPaid: true }] : Array(2).fill({ ok: false, reason: 'sold_elsewhere' }), `${o.kind} ${id}`);
  }
}

/** Publishes with the script of the maintainers and reads the list that the desktop app gets. */
async function ownPlugins() {
  const crypto = await import('node:crypto');
  const { brand } = await import('@/lib/brand');
  const AdmZip = createRequire(path.join(ROOT, 'package.json'))('adm-zip') as Json;
  const key = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  // The script runs as one bundled file.
  const built = spawnSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(ROOT, 'scripts/publish-plugin.mts'), '--bundle', '--platform=node', '--format=cjs', '--external:better-sqlite3', `--tsconfig=${path.join(ROOT, 'tsconfig.json')}`, `--outfile=${path.resolve('publish.cjs')}`, '--log-level=error'], { encoding: 'utf8' });
  assert.equal(built.status, 0, `Error: ${built.stderr}`);
  const publish = (version: string, ...args: string[]) => {
    const zip = new AdmZip();
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ id: 'own', name: 'own', version, permissions: [], frontendEntry: 'web/index.html' })));
    zip.addFile('web/index.html', Buffer.from('<!doctype html><title>x</title>'));
    zip.writeZip('own.zip');
    const r = spawnSync(process.execPath, ['publish.cjs', 'own.zip', ...args], { encoding: 'utf8', env: { ...process.env, NODE_PATH: path.join(ROOT, 'node_modules'), BRAND_VARIANT: '', AWD_PLUGIN_SIGNING_KEY: key } });
    assert.equal(r.status, 0, `Error: ${r.stdout}${r.stderr}`);
    return r.stdout;
  };
  const listed = async () => {
    const { GET } = await import('@/app/api/registry/plugins/route');
    const { NextRequest } = await import('next/server');
    const [p] = await (await GET(new NextRequest('https://www.example.org/api/registry/plugins'))).json() as Json[];
    return [p.version, p.author, p.authorDisplayName, p.priceCents];
  };
  const name = brand.isDefault ? 'AI WorkDeck' : brand.names.en ?? brand.name.full;
  assert.ok(publish('1.0.0', '--price-cents=500').includes(name));
  assert.deepEqual(await listed(), ['1.0.0', name, name, 500]);
  publish('1.1.0');
  assert.deepEqual(await listed(), ['1.1.0', name, name, 500], 'an update without a price keeps the old one');
  // Published before the brand had its own name here; AI WorkDeck's old entries stay as they are.
  fs.writeFileSync('data/plugins.json', fs.readFileSync('data/plugins.json', 'utf8').replaceAll(`"author": "${name}"`, '"author": "AI WorkDeck old"'));
  const old = brand.isDefault ? 'AI WorkDeck old' : name;
  assert.deepEqual(await listed(), ['1.1.0', old, old, 500]);
}

/** The cases of verify-intl-pro.mts [4b] for another brand, at its prices: a retry never loses a payment and never asks for a second one. */
async function oneCheckout() {
  const user = await signedIn();
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_offline', STRIPE_WEBHOOK_SECRET: 'whsec_offline', AWD_MOBILE_BILLING_SECRET: 'offline', PRO_PURCHASE_ENABLED: 'true' });
  const Stripe = createRequire(path.join(ROOT, 'package.json'))('stripe') as Json;
  const remote = new Map<string, Json>(); const byKey = new Map<string, Json>();
  let down = false;
  Stripe.StripeResource.prototype._makeRequest = async (method: string, endpoint: string, p: Json, options: Json) => {
    await new Promise(done => setTimeout(done, 5));
    if (down) throw new Error('fixture: no connection');
    if (method === 'GET') { const found = remote.get(endpoint.split('/').pop()!); if (!found) throw Object.assign(new Error('none'), { code: 'resource_missing' }); return { ...found }; }
    const key = options?.idempotencyKey ?? `none-${remote.size}`; const known = byKey.get(key);
    if (known && known.params !== JSON.stringify(p)) throw new Stripe.errors.StripeIdempotencyError({ message: 'other parameters' });
    if (known) return { ...remote.get(known.id) };
    const id = `cs_${remote.size + 1}`;
    remote.set(id, { id, url: `https://pay.example/${id}`, status: 'open', payment_status: 'unpaid', client_reference_id: p.client_reference_id, metadata: p.metadata, amount_total: p.line_items[0].price_data.unit_amount, currency: 'usd', payment_intent: `pi_${id}` });
    byKey.set(key, { params: JSON.stringify(p), id });
    return { ...remote.get(id) };
  };
  const { NextRequest } = await import('next/server');
  const { getOrder } = await import('@/lib/orders');
  const { getDb } = await import('@/lib/db');
  const webhook = (await import('@/app/api/payment/stripe/webhook/route')).POST;
  const internal = (await import('@/app/api/internal/account/route')).POST;
  const paid = async (id: string, extra: object = {}) => {
    const payload = JSON.stringify({ id: `evt_${id}`, type: 'checkout.session.async_payment_succeeded', data: { object: { ...remote.get(id), payment_status: 'paid', ...extra } } });
    const res = await webhook(new NextRequest('https://www.acmedesk.test/api/payment/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_offline' }) }, body: payload }));
    assert.equal(res.status, 200); return (await res.json() as Json).settled;
  };
  const ask = (key: string, amount = 1300) => order(user, { kind: 'subscription', skuId: 'pro_monthly', amount, lang: 'en', idempotencyKey: key });
  const topUp = async () => { const res = await internal(new NextRequest('http://127.0.0.1/api/internal/account', { method: 'POST', headers: { 'x-internal-secret': 'offline' }, body: JSON.stringify({ action: 'create-recharge', accountId: 'u1', amountCents: 1600, idempotencyKey: 'app' }) })); return { status: res.status, ...(await res.json()) as Json }; };
  const passes = (no: string) => rows(`pro_payment WHERE outTradeNo = '${no}'`);
  const reported = () => rows("admin_audit WHERE action = 'stripe_payment_not_matched'");
  const monthly = (await import('@/lib/pro-products')).PRO_PRODUCTS.find(p => p.skuId === 'pro_monthly') as Json;

  // The case of the review: the price goes up between the order and the retry, and the first checkout is paid late.
  const first = await ask('price'); assert.equal(first.status, 200, JSON.stringify(first));
  assert.equal(remote.get('cs_1').metadata.app, 'acme', 'the payment carries the name of the brand');
  monthly.priceCentsUsd = 2200;
  assert.deepEqual([(await ask('price')).redirectUrl, remote.size], [first.redirectUrl, 1], 'the same checkout');
  assert.equal((await ask('new')).status, 400); assert.equal((await ask('new', 2200)).status, 200, 'a new order takes the new price');
  assert.deepEqual([await paid('cs_1'), await paid('cs_1'), getOrder(first.outTradeNo)!.status, await passes(first.outTradeNo), await reported()], [true, true, 'paid', 1, 0]);
  monthly.priceCentsUsd = 1300;

  const made = remote.size;
  const [a, b] = await Promise.all([ask('twice'), ask('twice')]);
  assert.deepEqual([b.redirectUrl, remote.size], [a.redirectUrl, made + 1], 'at the same time');
  getDb().prepare('UPDATE orders SET providerRef = NULL WHERE outTradeNo = ?').run(a.outTradeNo);
  assert.deepEqual([(await ask('twice')).redirectUrl, remote.size], [a.redirectUrl, made + 1], 'the answer got lost');
  down = true; assert.equal((await ask('twice')).status, 500); down = false;
  const ref = getOrder(a.outTradeNo)!.providerRef!;
  Object.assign(remote.get(ref), { status: 'complete', url: null });
  assert.deepEqual([(await ask('twice')).code, getOrder(a.outTradeNo)!.status], ['payment_processing', 'pending']);
  remote.get(ref).payment_status = 'paid';
  assert.deepEqual([(await ask('twice')).status, getOrder(a.outTradeNo)!.status, await passes(a.outTradeNo), remote.size], ['paid', 'paid', 1, made + 1]);

  const app = await topUp(); assert.equal(app.status, 200);
  assert.equal((await topUp()).redirectUrl, app.redirectUrl);
  Object.assign(remote.get(getOrder(app.outTradeNo)!.providerRef!), { status: 'complete', url: null, payment_status: 'paid' });
  assert.deepEqual([(await topUp()).error, getOrder(app.outTradeNo)!.status], ['order_already_paid', 'paid']);
  assert.equal(await rows(`wallet_ledger WHERE refOrderId = '${app.outTradeNo}' AND kind = 'recharge'`), 1);

  const old = await ask('expired'); const oldRef = getOrder(old.outTradeNo)!.providerRef!;
  Object.assign(remote.get(oldRef), { status: 'expired', url: null });
  assert.notEqual((await ask('expired')).redirectUrl, old.redirectUrl);
  assert.deepEqual([await paid(oldRef), await paid(oldRef), await reported()], [undefined, undefined, 1], 'not the checkout of the order: reported once');
  assert.equal(await paid(getOrder(old.outTradeNo)!.providerRef!), true); await paid(oldRef);
  assert.deepEqual([await reported(), await passes(old.outTradeNo)], [1, 1]);
  await paid('cs_1', { id: 'cs_theirs', metadata: { app: 'aiworkdeck', outTradeNo: old.outTradeNo } });
  assert.equal(await reported(), 1, "AI WorkDeck's checkouts on a shared Stripe account are not ours");
}

/** With paid submissions switched off an author can keep a price or drop it, but not set or change one. */
async function pluginPrices(allowed: boolean) {
  const user = await signedIn();
  const { getDb } = await import('@/lib/db');
  const { getPlugin } = await import('@/lib/plugins-store');
  const { NextRequest } = await import('next/server');
  const { POST } = await import('@/app/api/plugins/route');
  const AdmZip = createRequire(path.join(ROOT, 'package.json'))('adm-zip') as Json;
  getDb().prepare("INSERT INTO developer_profile (userId, data, status, version, createdAt, updatedAt) VALUES ('u1', ?, 'approved', 1, '2026-01-01', '2026-01-01')").run(JSON.stringify({ permissions: [] }));
  const send = async (id: string, version: string, price?: string) => {
    const zip = new AdmZip();
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ id, name: id, version, permissions: [], homepage: 'https://example.org/source', frontendEntry: 'web/index.html' })));
    zip.addFile('web/index.html', Buffer.from('<!doctype html><title>x</title>'));
    const form = new FormData();
    form.append('file', new File([new Uint8Array(zip.toBuffer())], 'plugin.zip')); form.append('lang', 'en');
    if (price !== undefined) form.append('priceCents', price);
    const res = await POST(new NextRequest('https://www.example.org/api/plugins', { method: 'POST', headers: { Cookie: `awd_session=${user}` }, body: form }));
    return { status: res.status, ...(await res.json()) as Json };
  };
  const priceOf = (id: string, version: string) => getPlugin(id, version)?.priceCents;
  // It had a price when the switch went off.
  assert.equal((await send('priced', '1.0.0', '0')).status, 200);
  const list = JSON.parse(fs.readFileSync('data/plugins.json', 'utf8')); list[0].priceCents = 123; fs.writeFileSync('data/plugins.json', JSON.stringify(list));
  assert.equal((await send('priced', '1.1.0')).status, 200); assert.equal(priceOf('priced', '1.1.0'), 123, 'an update without a price keeps the old one');
  assert.equal((await send('priced', '1.2.0', '123')).status, 200); assert.equal(priceOf('priced', '1.2.0'), 123, 'the same price may be sent again');
  for (const [id, version, price] of [['new', '1.0.0', '123'], ['priced', '1.3.0', '124'], ['priced', '1.4.0', '1']]) {
    const res = await send(id, version, price);
    if (allowed) { assert.equal(res.status, 200, JSON.stringify(res)); assert.equal(priceOf(id, version), Number(price)); continue; }
    assert.deepEqual([res.status, res.error], [400, 'invalid_price'], `${id} ${version}`); assert.match(res.message, /does not take/);
    assert.equal(getPlugin(id, version), undefined, 'nothing is stored'); assert.ok(!fs.existsSync(`data/plugin-files/${id}/${version}`));
  }
  assert.equal((await send('priced', '2.0.0', '0')).status, 200); assert.equal(priceOf('priced', '2.0.0'), undefined, 'a price can always be dropped');
}

/** An order of this brand from before a change of prices, or from when it still sold something. */
async function outlivesPrices() {
  await signedIn();
  fs.writeFileSync('data/skills.json', JSON.stringify([{ ...paidSkill, authorId: 'u1' }]));
  const { getDb } = await import('@/lib/db'); getDb();
  await newOrder('early', 'subscription', 'pro_monthly', 8700, { brand: 'acme', site: 'cn', product: 'pro', plan: 'monthly', days: 30, credits: { monthlyCents: 32000, weeklyCents: 10000 } });
  await newOrder('early-skill', 'purchase', 'skill:paid', 1000, { brand: 'acme', site: 'cn', product: 'skill', authorId: 'u1', authorPercent: 55 });
  assert.deepEqual(await payOrder('early', 8800), { ok: false, reason: 'amount_mismatch' });
  for (const [id, amount] of [['early', 8700], ['early-skill', 1000]] as const) { assert.deepEqual(await payOrder(id, amount), { ok: true, alreadyPaid: false }); assert.deepEqual(await payOrder(id, amount), { ok: true, alreadyPaid: true }); }
  const row = (sql: string) => getDb().prepare(sql).get() as Json;
  const period = row('SELECT * FROM subscription_period');
  assert.deepEqual([period.monthlyCents, period.weeklyCents, await rows('pro_payment')], [32000, 10000, 1]);
  const share = row("SELECT * FROM wallet_ledger WHERE kind = 'earning'");
  assert.deepEqual([share.amountCents, JSON.parse(share.meta).sharePercent], [550, 55], 'the record names the share that was paid');
}

async function asksCrossBorder(asks: boolean) {
  const { getDictionary } = await import('@/get-dictionary');
  const { siteConfig } = await import('@/lib/site-config');
  const html = await render('skills/submit', siteConfig.defaultLocale, await signedIn());
  const { consent: abroad, consentMainland, consentMainlandGeneral } = (await getDictionary(siteConfig.defaultLocale) as Json).submitPage.aiAssist;
  const consent = siteConfig.id === 'cn' ? consentMainlandGeneral : abroad;
  assert.equal(html.includes(consent), asks);
  // This wording points to the default brand's list of AI models.
  assert.ok(!html.includes(consentMainland) && !html.includes('/legal/ai-models'));
}

async function footer(lang: Locale) {
  const { renderToStaticMarkup } = await react();
  const { getDictionary } = await import('@/get-dictionary');
  const { Footer } = await import('@/components/layout/Footer');
  return renderToStaticMarkup(await Footer({ lang, dict: await getDictionary(lang) }));
}

/** The words next to the logo in the header, or null. */
const besideLogo = (html: string) => /<img src="\/brand\/logo(?:\/en)?\.png"[^>]*><\/a><span [^>]*>([^<]*)<\/span>/.exec(html)?.[1] ?? null;

async function header(lang: Locale) {
  const { renderToStaticMarkup, createElement } = await react();
  const { getDictionary } = await import('@/get-dictionary');
  const { Navbar } = await import('@/components/layout/Navbar') as Json;
  return renderToStaticMarkup(createElement(Navbar, { lang, dict: await getDictionary(lang), githubStars: null }));
}

async function middlewareOf() {
  const { NextRequest } = await import('next/server');
  const { middleware } = await import('@/middleware');
  const { siteConfig } = await import('@/lib/site-config');
  return (p: string) => ({ location: middleware(new NextRequest(`${siteConfig.origin}${p}`))?.headers.get('location') ?? null });
}
async function react() {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  return { createElement, renderToStaticMarkup };
}

function stub(id: string, exports: object) {
  const file = createRequire(path.join(ROOT, 'package.json')).resolve(id);
  createRequire(import.meta.url).cache[file] = { id: file, filename: file, loaded: true, exports } as unknown as NodeJS.Module;
}

const inner = process.env.BRAND_VARIANT;
if (inner) {
  // Many modules keep the path of the data folder from the moment they are imported: go there before any of them.
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-case-'));
  fs.mkdirSync(path.join(own, 'data'));
  for (const dir of ['brand-assets', 'lib']) fs.symlinkSync(path.join(ROOT, dir), path.join(own, dir)); // read by the pages
  process.chdir(own);
  // Nothing in here may reach the network.
  const connect = net.Socket.prototype.connect as Json;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: Json[]) {
    const to = JSON.stringify(args);
    if (!to.includes('127.0.0.1')) throw new Error(`network access in a test: ${to.slice(0, 200)}`);
    return connect.apply(this, args);
  } as Json;
  stub('server-only', {});
  createRequire(import.meta.url).extensions['.css'] = (m: Json) => { m.exports = {}; };
  const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
  stub('next/headers', { headers: async () => new Headers(), cookies: async () => ({ get: (name: string) => (cookie.value && name === 'awd_session' ? { value: cookie.value } : undefined) }) });
  stub('next/navigation', { useRouter: () => router, usePathname: () => '/zh', useSelectedLayoutSegment: () => null, useSearchParams: () => new URLSearchParams(), useParams: () => ({}), notFound() { throw new Error('notFound'); }, redirect(to: string) { throw new Error(`redirect ${to}`); } });
  await CASES[inner].check!();
  process.exit(0);
}

const wanted = process.argv.slice(2);
if (!process.env.BRAND_VARIANT_COPY) {
  const work = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'brand-variants-'));
  const site = path.join(work, 'site'); const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp);
  const linked = ['node_modules', 'public'];
  fs.cpSync(ROOT, site, { recursive: true, mode: fs.constants.COPYFILE_FICLONE, filter: from => {
    const [top, ...rest] = path.relative(ROOT, from).split(path.sep);
    if (top === 'data') return !rest.length || ['articles.json', 'code-contributors.json'].includes(rest[0]); // read by scripts/brand.mjs
    return !linked.includes(top) && top !== '.git' && !top.startsWith('.next') && !rest.includes('node_modules');
  } });
  for (const dir of linked) fs.symlinkSync(path.join(ROOT, dir), path.join(site, dir));
  const lists = JSON.stringify(fs.readdirSync(path.join(site, 'data')));
  const r = spawnSync(process.execPath, [...process.execArgv, path.join(site, 'scripts', path.basename(SELF)), ...wanted], { cwd: site, stdio: 'inherit', env: { ...process.env, BRAND_VARIANT_COPY: '1', TMPDIR: tmp } });
  const after = JSON.stringify(fs.readdirSync(path.join(site, 'data')));
  fs.rmSync(work, { recursive: true, force: true });
  assert.equal(after, lists, 'a case wrote into the data folder of the site');
  process.exit(r.status ?? 1);
}
const failed: string[] = [];
const env = (extra: Record<string, string>) => { const e: NodeJS.ProcessEnv = { ...process.env, ...extra }; delete e.AWD_BRAND_DRAFT; return e; };
for (const [name, c] of Object.entries(CASES)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const ours = c.base === 'aiworkdeck';
  const dir = ours ? path.join(KIT, c.base) : path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'brand-variant-')), 'brand');
  if (!ours) fs.cpSync(path.join(KIT, 'fixtures', c.base), dir, { recursive: true });
  const file = path.join(dir, 'brand.json');
  const brand = JSON.parse(fs.readFileSync(file, 'utf8'));
  c.change?.(brand, dir);
  if (c.change) fs.writeFileSync(file, JSON.stringify(brand, null, 2));
  const extra = env({ AWD_BRAND_DIR: dir, NEXT_PUBLIC_AWD_SITE: c.site });
  const run = (cmd: string, args: string[], e = extra) => { const r = spawnSync(cmd, args, { cwd: ROOT, env: e, encoding: 'utf8' }); return { ok: r.status === 0, text: r.stdout + r.stderr }; };
  const fail = (text: string) => { failed.push(name); console.error(`FAIL  ${name}\n${text.split('\n').filter(l => /Error|error|expected|actual|FAIL|^[+-] /.test(l)).slice(0, 14).join('\n').slice(0, 2400)}`); };
  const valid = run(process.execPath, [path.join(KIT, 'tools/validate.mjs'), '--release', dir]);
  // The pictures of the test brand onesite are the kit's placeholders.
  const problems = valid.text.split('\n').filter(l => l.startsWith('FAIL'));
  valid.ok ||= c.base === 'onesite' && problems.length > 0 && problems.every(l => l.includes('is still the placeholder picture'));
  if (!c.draft && valid.ok === !!c.refused) { fail(`Error: the validator ${valid.ok ? 'accepts' : 'refuses'} this brand\n${valid.text}`); continue; }
  const made = run(process.execPath, ['scripts/brand.mjs']);
  if (c.refused) {
    if (made.ok || !c.refused.every(t => made.text.includes(t))) fail(`Error: npm run brand ${made.ok ? 'accepts this brand' : `says: ${made.text}`}`); else console.log(`ok    ${name}`);
    continue;
  }
  if (!made.ok) { fail(made.text); continue; }
  const r = run(path.join(ROOT, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(ROOT, 'tsconfig.json'), SELF], { ...extra, BRAND_VARIANT: name });
  if (r.ok) console.log(`ok    ${name}`); else fail(r.text);
  if (!ours) fs.rmSync(path.dirname(dir), { recursive: true, force: true });
}
if (failed.length) { console.error(`${failed.length} case(s) failed`); process.exit(1); }
