// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Verifies the nullable WEB_ASSET_ORIGIN configuration switch:
 * - Strict origin validation (HTTPS in prod, loopback HTTP only in non-prod, rejects paths/queries/creds)
 * - Dynamic /api/web/asset-config route (no-store, instant rollback when cleared)
 * - Build-time next.config.ts CSP stays strictly same-origin even if WEB_ASSET_ORIGIN is set in build env
 * - Middleware ALWAYS writes per-request CSP on /web and /web/editor/editor.html (including empty switch)
 * - /start engine prefetch disables cleanly when WEB_ASSET_ORIGIN is non-empty (no site-wide CSP widening)
 * - Heavy static subtrees (including versioned /web/editor/lowa/<setId>/* and /web/editor/compressed/<setId>/*) bypass middleware
 *
 *   npx tsx --tsconfig tsconfig.json scripts/verify-web-asset-origin.mts
 */
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import nextConfig from '@/next.config';
import {
  getWebAssetOrigin,
  isVersionedWebAssetPath,
  parseWebAssetOrigin,
  webAssetUrl,
  webEditorCsp,
  webShellCsp,
} from '@/lib/web-asset-origin';
import {
  resolvePrefetchUrls,
  shouldPrefetchWebEngine,
  WEB_ENGINE_PREFETCH_URLS,
} from '@/lib/web-engine-prefetch';
import { getServerWebPrefetchUrls } from '@/lib/web-asset-bundle-server';
import { GET as getAssetConfig } from '@/app/api/web/asset-config/route';
import { middleware, config as middlewareConfig } from '@/middleware';

// 1. Origin parsing & fail-safe rejection
assert.equal(parseWebAssetOrigin(undefined), '');
assert.equal(parseWebAssetOrigin(''), '');
assert.equal(parseWebAssetOrigin('   '), '');
assert.equal(parseWebAssetOrigin('https://cdn.example.test'), 'https://cdn.example.test');
assert.equal(parseWebAssetOrigin('https://cdn.example.test/'), 'https://cdn.example.test');
assert.equal(parseWebAssetOrigin('https://cdn.example.test:8443/'), 'https://cdn.example.test:8443');
assert.equal(parseWebAssetOrigin('http://cdn.example.test'), '', 'reject plain HTTP in production');
assert.equal(parseWebAssetOrigin('http://127.0.0.1:4100'), '', 'reject loopback HTTP unless explicitly enabled');
assert.equal(parseWebAssetOrigin('http://127.0.0.1:4100/', { allowLoopbackHttp: true }), 'http://127.0.0.1:4100');
assert.equal(parseWebAssetOrigin('http://cdn.example.test', { allowLoopbackHttp: true }), '', 'non-loopback HTTP still rejected');
assert.equal(parseWebAssetOrigin('https://cdn.example.test/subpath'), '', 'reject non-root path');
assert.equal(parseWebAssetOrigin('https://cdn.example.test/?a=1'), '', 'reject query string');
assert.equal(parseWebAssetOrigin('https://cdn.example.test/#hash'), '', 'reject hash');
assert.equal(parseWebAssetOrigin('https://user:pass@cdn.example.test'), '', 'reject credentials');
assert.equal(parseWebAssetOrigin('not a url'), '', 'reject garbage');

// 2. URL rewriting (strictly versioned paths ONLY!) & /start prefetch (disabled when CDN enabled so site-wide CSP is never widened/violated and files are never downloaded twice)
assert.equal(isVersionedWebAssetPath('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm'), true);
assert.equal(isVersionedWebAssetPath('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/'), true);
assert.equal(isVersionedWebAssetPath('/web/editor/compressed/24.2.8-r5-a1b2c3d4e5f6/cjk.ttc'), true);
for (const unversioned of [
  '/web/editor/lowa/',
  '/web/editor/lowa/soffice.wasm',
  '/web/editor/compressed/',
  '/web/editor/compressed/cjk.ttc',
  '/web/editor/editor.html',
  '/web/editor/zeta.js',
  '/web/index.html',
  '/web/assets/index-abc.js',
  '/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/bundle.json',
  '/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/.encodings.json',
]) {
  assert.equal(isVersionedWebAssetPath(unversioned), false, `${unversioned} must NEVER use CDN`);
  assert.equal(webAssetUrl(unversioned, 'https://cdn.example.test'), unversioned, `${unversioned} must stay same-origin`);
}
assert.equal(
  webAssetUrl('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm', ''),
  '/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm',
);
assert.equal(
  webAssetUrl('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm', 'https://cdn.example.test'),
  'https://cdn.example.test/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm',
);
assert.equal(webAssetUrl('/api/web/capabilities', 'https://cdn.example.test'), '/api/web/capabilities');
assert.deepEqual(resolvePrefetchUrls(''), [...WEB_ENGINE_PREFETCH_URLS]);
assert.deepEqual(resolvePrefetchUrls('https://cdn.example.test'), [], 'disable /start prefetch when WEB_ASSET_ORIGIN is non-empty');
assert.equal(shouldPrefetchWebEngine({ effectiveType: '4g' }, ''), true);
assert.equal(shouldPrefetchWebEngine({ effectiveType: '4g' }, 'https://cdn.example.test'), false);
assert.equal(getServerWebPrefetchUrls('https://cdn.example.test').length, 0);
const serverPrefetchEmpty = getServerWebPrefetchUrls('');
assert.equal(serverPrefetchEmpty.length, 3);
assert.ok(isVersionedWebAssetPath(serverPrefetchEmpty[0]) && serverPrefetchEmpty[0].endsWith('/soffice.wasm'));
assert.ok(isVersionedWebAssetPath(serverPrefetchEmpty[1]) && serverPrefetchEmpty[1].endsWith('/soffice.data'));
assert.ok(isVersionedWebAssetPath(serverPrefetchEmpty[2]) && serverPrefetchEmpty[2].endsWith('/cjk.ttc'));

// 3. CSP strings (empty = exact same-origin baseline; non-empty = allows configured CDN origin only)
const baseShellCsp = webShellCsp('');
const baseEditorCsp = webEditorCsp('');
assert.ok(baseShellCsp.includes("connect-src 'self' blob:;"));
assert.ok(!baseShellCsp.includes('https://'));
assert.ok(baseEditorCsp.includes("script-src 'self' 'unsafe-inline' 'unsafe-eval';"));
assert.ok(baseEditorCsp.includes("connect-src 'self' blob:;"));

const cdnShellCsp = webShellCsp('https://cdn.example.test');
const cdnEditorCsp = webEditorCsp('https://cdn.example.test');
assert.ok(cdnShellCsp.includes("connect-src 'self' blob: https://cdn.example.test;"));
assert.ok(!cdnShellCsp.includes("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://"));
assert.ok(cdnEditorCsp.includes("script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.example.test;"));
assert.ok(cdnEditorCsp.includes("connect-src 'self' blob: https://cdn.example.test;"));

// 4. Build-time headers stay strictly same-origin; middleware ALWAYS writes per-request CSP (including empty switch)
const prev = process.env.WEB_ASSET_ORIGIN;
try {
  delete process.env.WEB_ASSET_ORIGIN;
  assert.equal(getWebAssetOrigin(), '');
  let res = await getAssetConfig();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { assetOrigin: '' });

  let mwWeb = middleware(new NextRequest('https://site.example.test/web?lang=zh'));
  assert.equal(mwWeb?.headers.get('content-security-policy'), baseShellCsp, 'empty switch must explicitly write same-origin shell CSP');
  assert.equal(mwWeb?.headers.get('server-timing'), null, 'empty switch without stale cookie must not emit Server-Timing');
  assert.equal(mwWeb?.cookies.get('awd_web_asset_origin'), undefined, 'empty switch without stale cookie must not emit Set-Cookie');
  let mwEditor = middleware(new NextRequest('https://site.example.test/web/editor/editor.html?lowa=/web/editor/lowa/'));
  assert.equal(mwEditor?.headers.get('content-security-policy'), baseEditorCsp, 'empty switch must explicitly write same-origin editor CSP');
  let mwRemote = middleware(new NextRequest('https://site.example.test/web/remote'));
  assert.equal(mwRemote?.headers.get('content-security-policy'), null, '/web/remote must keep next.config.ts CSP (with addin connect-src)');
  assert.equal(mwRemote?.headers.get('server-timing'), null);

  process.env.WEB_ASSET_ORIGIN = 'https://cdn.example.test/';
  assert.equal(getWebAssetOrigin(), 'https://cdn.example.test');
  res = await getAssetConfig();
  assert.deepEqual(await res.json(), { assetOrigin: 'https://cdn.example.test' });

  // Build-time next.config.ts headers MUST NOT bake process.env.WEB_ASSET_ORIGIN into the artifact.
  const resolvedConfig = ((nextConfig as { default?: typeof nextConfig }).default ?? nextConfig);
  const rules = await resolvedConfig.headers!();
  const buildShellCsp = rules.find(r => r.source === '/web/:path*')?.headers.find(h => h.key === 'Content-Security-Policy')?.value;
  const buildEditorCsp = rules.find(r => r.source === '/web/editor/:path*')?.headers.find(h => h.key === 'Content-Security-Policy')?.value;
  assert.equal(buildShellCsp, baseShellCsp, 'build-time /web CSP must stay strictly same-origin');
  assert.equal(buildEditorCsp, baseEditorCsp, 'build-time /web/editor CSP must stay strictly same-origin');

  mwWeb = middleware(new NextRequest('https://site.example.test/web?lang=zh'));
  assert.equal(mwWeb?.headers.get('content-security-policy'), cdnShellCsp);
  assert.equal(mwWeb?.headers.get('server-timing'), 'awd-asset-origin;desc="https://cdn.example.test"');
  assert.equal(mwWeb?.cookies.get('awd_web_asset_origin')?.value, 'https://cdn.example.test');

  mwEditor = middleware(new NextRequest('https://site.example.test/web/editor/editor.html?lowa=/web/editor/lowa/'));
  assert.equal(mwEditor?.headers.get('content-security-policy'), cdnEditorCsp);
  assert.equal(mwEditor?.headers.get('server-timing'), null, 'editor iframe does not need Server-Timing');
  mwRemote = middleware(new NextRequest('https://site.example.test/web/remote'));
  assert.equal(mwRemote?.headers.get('content-security-policy'), null, '/web/remote must not have its CSP overwritten when WEB_ASSET_ORIGIN is set');
  assert.equal(mwRemote?.headers.get('server-timing'), null);

  // Clearing env rolls back immediately in the same process, overwrites CSP back to same-origin,
  // and clears any stale awd_web_asset_origin cookie without requiring /api/web/asset-config.
  process.env.WEB_ASSET_ORIGIN = '';
  res = await getAssetConfig();
  assert.deepEqual(await res.json(), { assetOrigin: '' });
  mwWeb = middleware(new NextRequest('https://site.example.test/web?lang=zh', {
    headers: { cookie: 'awd_web_asset_origin=https%3A%2F%2Fcdn.example.test' },
  }));
  assert.equal(mwWeb?.headers.get('content-security-policy'), baseShellCsp);
  assert.equal(mwWeb?.headers.get('server-timing'), 'awd-asset-origin;desc=""');
  assert.equal(mwWeb?.cookies.get('awd_web_asset_origin')?.value, '');
  mwEditor = middleware(new NextRequest('https://site.example.test/web/editor/editor.html?lowa=/web/editor/lowa/'));
  assert.equal(mwEditor?.headers.get('content-security-policy'), baseEditorCsp);
} finally {
  if (prev === undefined) delete process.env.WEB_ASSET_ORIGIN;
  else process.env.WEB_ASSET_ORIGIN = prev;
}

// 5. Middleware matcher keeps heavy static subtrees bypassed while allowing /web and /web/editor/editor.html
const matcherRegex = new RegExp(`^${middlewareConfig.matcher[0]}$`);
assert.equal(matcherRegex.test('/web'), true);
assert.equal(matcherRegex.test('/web/'), true);
assert.equal(matcherRegex.test('/web/editor/editor.html'), true);
for (const bypassed of [
  '/web/assets/index-abc.js',
  '/web/editor/assets/editor-abc.js',
  '/web/editor/lowa/soffice.wasm',
  '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6/soffice.wasm',
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.wasm',
  '/web/editor/compressed/cjk.ttc',
  '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk.ttc',
  '/web/licenses/NotoSans-OFL.txt',
]) {
  assert.equal(matcherRegex.test(bypassed), false, `${bypassed} must bypass middleware`);
}

console.log('PASS web asset origin validation, runtime config API, build-baseline + per-request CSP, middleware, and prefetch');
