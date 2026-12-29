// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Verifies the nullable WEB_ASSET_ORIGIN configuration switch:
 * - Strict origin validation (HTTPS in prod, loopback HTTP only in non-prod, rejects paths/queries/creds)
 * - Dynamic /api/web/asset-config route (no-store, instant rollback when cleared)
 * - CSP generation for /web shell and /web/editor (exact baseline when empty; adds CDN origin when set)
 * - Middleware runtime CSP injection on /web and /web/editor/editor.html while bypassing heavy static subtrees
 * - /start engine prefetch URL resolution
 *
 *   npx tsx --tsconfig tsconfig.json scripts/verify-web-asset-origin.mts
 */
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  getWebAssetOrigin,
  parseWebAssetOrigin,
  webAssetUrl,
  webEditorCsp,
  webShellCsp,
} from '@/lib/web-asset-origin';
import { resolvePrefetchUrls, WEB_ENGINE_PREFETCH_URLS } from '@/lib/web-engine-prefetch';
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

// 2. URL rewriting & prefetch resolution
assert.equal(webAssetUrl('/web/editor/lowa/soffice.wasm', ''), '/web/editor/lowa/soffice.wasm');
assert.equal(
  webAssetUrl('/web/editor/lowa/soffice.wasm', 'https://cdn.example.test'),
  'https://cdn.example.test/web/editor/lowa/soffice.wasm',
);
assert.equal(webAssetUrl('/api/web/capabilities', 'https://cdn.example.test'), '/api/web/capabilities');
assert.deepEqual(resolvePrefetchUrls(''), [...WEB_ENGINE_PREFETCH_URLS]);
assert.deepEqual(
  resolvePrefetchUrls('https://cdn.example.test'),
  WEB_ENGINE_PREFETCH_URLS.map(u => `https://cdn.example.test${u}`),
);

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

// 4. Runtime API & middleware (with instant rollback when cleared)
const prev = process.env.WEB_ASSET_ORIGIN;
try {
  delete process.env.WEB_ASSET_ORIGIN;
  assert.equal(getWebAssetOrigin(), '');
  let res = await getAssetConfig();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { assetOrigin: '' });

  let mwWeb = middleware(new NextRequest('https://site.example.test/web?lang=zh'));
  assert.equal(mwWeb?.headers.get('content-security-policy'), null, 'no CSP override when WEB_ASSET_ORIGIN unset');

  process.env.WEB_ASSET_ORIGIN = 'https://cdn.example.test/';
  assert.equal(getWebAssetOrigin(), 'https://cdn.example.test');
  res = await getAssetConfig();
  assert.deepEqual(await res.json(), { assetOrigin: 'https://cdn.example.test' });

  mwWeb = middleware(new NextRequest('https://site.example.test/web?lang=zh'));
  assert.equal(mwWeb?.headers.get('content-security-policy'), cdnShellCsp);

  const mwEditor = middleware(new NextRequest('https://site.example.test/web/editor/editor.html?lowa=/web/editor/lowa/'));
  assert.equal(mwEditor?.headers.get('content-security-policy'), cdnEditorCsp);

  // Clearing env rolls back immediately in the same process.
  process.env.WEB_ASSET_ORIGIN = '';
  res = await getAssetConfig();
  assert.deepEqual(await res.json(), { assetOrigin: '' });
  mwWeb = middleware(new NextRequest('https://site.example.test/web?lang=zh'));
  assert.equal(mwWeb?.headers.get('content-security-policy'), null);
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
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.wasm',
  '/web/editor/compressed/cjk.ttc',
  '/web/licenses/NotoSans-OFL.txt',
]) {
  assert.equal(matcherRegex.test(bypassed), false, `${bypassed} must bypass middleware`);
}

console.log('PASS web asset origin validation, runtime config API, CSP generation, middleware, and prefetch');
