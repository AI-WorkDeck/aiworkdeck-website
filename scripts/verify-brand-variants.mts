// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brands that leave something out, or offer fewer languages or sites, than the test brands of the kit. Each case changes
 * a copy of a test brand, checks it with the kit's validator, runs `npm run brand` on it and reads the real modules.
 *   npx tsx --tsconfig tsconfig.json scripts/verify-brand-variants.mts [case ...]
 * It writes lib/*.generated.json for every case and puts the values of your own brand back at the end.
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
const marketing = (b: Json) => { b.features.marketingContent = 'default'; };
const urlOf = (site: 'cn' | 'intl') => (site === 'cn' ? 'https://www.acmedesk.example' : 'https://www.acmedesk.test');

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
    for (const page of [await import('@/app/[lang]/admin/page'), await import('@/app/[lang]/admin/telemetry/page')]) {
      for (const adminSite of ['intl', 'bqt', 'circle', 'cn']) {
        const props = { params: Promise.resolve({ lang: 'en' }), searchParams: Promise.resolve({ adminSite, circleSite: 'intl' }) };
        assert.ok(renderToStaticMarkup(await (page.default as Json)(props)).length > 100, adminSite);
      }
    }
  } },
  'one site, admin tools for the other': { base: 'onesite', site: 'cn', async check() {
    process.env.AWD_ADMIN_TOKEN = 'offline-admin-token-0123456789'; process.env.AWD_ADMIN_RELAY_TOKEN = 'offline-relay-token-0123456789'; process.env.AWD_TRANSPARENCY_SYNC_TOKEN = 'offline-sync-token-0123456789';
    process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'brand-admin-')));
    const { collectAutoFigures, remoteOrigin } = await import('@/lib/transparency-auto');
    assert.equal(remoteOrigin(), undefined);
    assert.equal((await collectAutoFigures('2026H1', { includeRemote: true, skipDownloads: true })).remote.ok, false);
    const { NextRequest } = await import('next/server');
    const { relayAdmin } = await import('@/lib/admin-relay');
    const res = await relayAdmin(new NextRequest('https://www.solodesk.example/api/admin/sites/intl/admin/overview', { headers: { cookie: `awd_admin=${process.env.AWD_ADMIN_TOKEN}` } }), 'intl', ['admin', 'overview']);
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-notices-')); process.chdir(dir); fs.mkdirSync('data');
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
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'brand-pages-')));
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
    if (name === 'home' || name === 'start') assert.equal(html.includes('href="/web/'), fs.existsSync(path.join(ROOT, 'public/web/index.html')), `${name}: link to the browser editor`);
  }
}

/** Serves the real pages from their modules and runs the page check of the guide on them, links included. */
async function allPages() {
  const { prerender } = await import('react-dom/static');
  const { NextRequest } = await import('next/server');
  const { middleware } = await import('@/middleware');
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'brand-pages-')));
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
      if (path.extname(pathname) && fs.existsSync(path.join(ROOT, 'public', pathname))) { res.end(); return; }
      const [, lang, ...rest] = pathname.split('/');
      const page = middleware(new NextRequest(`https://www.solodesk.example${pathname}`))?.headers.get('x-middleware-rewrite') ? null : find(rest);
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

/** The words next to the logo in the header, or null. */
const besideLogo = (html: string) => /<img src="\/brand\/logo\.png"[^>]*><\/a><span [^>]*>([^<]*)<\/span>/.exec(html)?.[1] ?? null;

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
  stub('next/headers', { headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) });
  stub('next/navigation', { useRouter: () => router, usePathname: () => '/zh', useSelectedLayoutSegment: () => null, useSearchParams: () => new URLSearchParams(), useParams: () => ({}), notFound() { throw new Error('notFound'); }, redirect(to: string) { throw new Error(`redirect ${to}`); } });
  await CASES[inner].check!();
  process.exit(0);
}

const wanted = process.argv.slice(2);
const failed: string[] = [];
const env = (extra: Record<string, string>) => { const e: NodeJS.ProcessEnv = { ...process.env, ...extra }; delete e.AWD_BRAND_DRAFT; return e; };
try {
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
} finally {
  spawnSync(process.execPath, ['scripts/brand.mjs'], { cwd: ROOT, stdio: 'inherit' });
}
if (failed.length) { console.error(`${failed.length} case(s) failed`); process.exit(1); }
