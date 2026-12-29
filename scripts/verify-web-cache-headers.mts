// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Verifies /web caching, cross-origin isolation headers, middleware exclusions,
 * and canonical entry links (no /web/? 308 trailing slash).
 *   npx tsx --tsconfig tsconfig.json scripts/verify-web-cache-headers.mts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import nextConfig from '@/next.config';
import { config as middlewareConfig } from '@/middleware';

type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };

function matchSource(pattern: string, pathname: string): boolean {
  if (pattern === pathname) return true;
  // Convert Next.js :param* wildcard and :param single-segment tokens into a regex.
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\/:[a-zA-Z0-9_]+\*$/, '(?:/.*)?')
    .replace(/:[a-zA-Z0-9_]+\*/g, '.*')
    .replace(/:[a-zA-Z0-9_]+/g, '[^/]+');
  return new RegExp(`^${escaped}$`).test(pathname);
}

function resolveHeaders(rules: HeaderRule[], pathname: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of rules) {
    if (matchSource(rule.source, pathname)) {
      for (const h of rule.headers) out[h.key.toLowerCase()] = h.value;
    }
  }
  return out;
}

const resolvedConfig = ((nextConfig as { default?: typeof nextConfig }).default ?? nextConfig);
const rules = (await resolvedConfig.headers!()) as HeaderRule[];

const IMMUTABLE = 'public, max-age=31536000, immutable';
const immutablePaths = [
  '/web/assets/index-cfJr_POW.js',
  '/web/assets/index-a4DUhsE-.css',
  '/web/editor/assets/editor-CTHG5cm5.js',
  '/web/editor/lowa/soffice.wasm',
  '/web/editor/lowa/soffice.data',
  '/web/editor/lowa/soffice.js',
  '/web/editor/lowa/soffice.data.js.metadata',
  // Versioned engine subdirectories (future core upgrades, without hardcoding any version)
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.wasm',
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.data',
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.js',
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.worker.js',
  '/web/editor/lowa/24.2.8-zh-r16-1g/soffice.data.js.metadata',
  '/web/editor/compressed/cjk.ttc',
  '/web/editor/compressed/cjk-serif.otf',
  '/web/editor/compressed/cjk-kai.ttf',
  '/web/editor/compressed/cjk-fangsong.ttf',
  // Future versioned/renamed compressed fonts under /web/editor/compressed/
  '/web/editor/compressed/v2/cjk.ttc',
];

for (const p of immutablePaths) {
  const h = resolveHeaders(rules, p);
  assert.equal(h['cache-control'], IMMUTABLE, `${p}: must be 1-year immutable`);
  assert.equal(h['cross-origin-opener-policy'], 'same-origin', `${p}: COOP preserved`);
  assert.equal(h['cross-origin-embedder-policy'], 'require-corp', `${p}: COEP preserved`);
  assert.equal(h['cross-origin-resource-policy'], 'same-origin', `${p}: CORP preserved`);
  assert.ok(h['content-security-policy'], `${p}: CSP preserved`);
}

assert.equal(resolveHeaders(rules, '/web/editor/lowa/soffice.wasm')['content-encoding'], 'br');
assert.equal(resolveHeaders(rules, '/web/editor/lowa/soffice.wasm')['content-type'], 'application/wasm');
assert.equal(resolveHeaders(rules, '/web/editor/lowa/soffice.data')['content-encoding'], 'br');
assert.equal(resolveHeaders(rules, '/web/editor/lowa/soffice.data')['content-type'], 'application/octet-stream');
for (const font of ['cjk.ttc', 'cjk-serif.otf', 'cjk-kai.ttf', 'cjk-fangsong.ttf']) {
  const h = resolveHeaders(rules, `/web/editor/compressed/${font}`);
  assert.equal(h['content-encoding'], 'br', `${font}: br preserved`);
  assert.equal(h['content-type'], font.endsWith('.ttf') ? 'font/ttf' : 'font/otf', `${font}: MIME preserved`);
}

const mutablePaths = [
  '/web',
  '/web/index.html',
  '/web/editor/editor.html',
  '/web/editor/office_thread.js',
  '/web/editor/zeta.js',
  '/web/editor/house-default.js',
  '/web/editor/house-default.json',
  '/web/editor/sysfonts/enabled.json',
  '/web/editor/lowa/.encodings.json',
  '/web/editor/lowa/24.2.8-zh-r16-1g/.encodings.json',
  '/web/release-manifest.json',
  '/web/asset-manifest.json',
  '/web/source-manifest.json',
  '/web/representation-manifest.json',
  '/web/source.zip',
  '/web/UPSTREAM.md',
];

for (const p of mutablePaths) {
  const h = resolveHeaders(rules, p);
  assert.equal(h['cache-control'], 'no-cache', `${p}: mutable file must keep no-cache`);
  assert.equal(h['cross-origin-opener-policy'], 'same-origin', `${p}: COOP preserved`);
  assert.equal(h['cross-origin-embedder-policy'], 'require-corp', `${p}: COEP preserved`);
  assert.equal(h['cross-origin-resource-policy'], 'same-origin', `${p}: CORP preserved`);
}

// Middleware matcher skips /web static subtrees while keeping /web entry for ?site=intl opt-in.
const mainMatcher = middlewareConfig.matcher[0];
const matcherRegex = new RegExp(`^${mainMatcher}$`);
assert.equal(matcherRegex.test('/web'), true, '/web entry must pass middleware for ?site=intl');
assert.equal(matcherRegex.test('/web/'), true, '/web/ entry must pass middleware for ?site=intl');
for (const skipped of [
  '/web/assets/index-cfJr_POW.js',
  '/web/editor/lowa/soffice.wasm',
  '/web/editor/compressed/cjk.ttc',
  '/web/editor/assets/editor-CTHG5cm5.js',
  '/web/licenses/NotoSans-OFL.txt',
]) {
  assert.equal(matcherRegex.test(skipped), false, `${skipped}: must bypass middleware`);
}

// Website entry links must not carry the /web/? trailing slash that causes a 308 redirect.
for (const file of [
  'components/home/IdeHome.tsx',
  'app/[lang]/start/page.tsx',
  'app/[lang]/account/ready/page.tsx',
  'app/api/web/capabilities/route.ts',
]) {
  const src = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(src, /\/web\/\?/, `${file}: must use /web? without trailing slash`);
}

console.log(`PASS web cache headers (${immutablePaths.length} immutable, ${mutablePaths.length} no-cache), middleware matcher, and entry links`);
