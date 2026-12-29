// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Verifies /web caching, cross-origin isolation headers, middleware exclusions,
 * and canonical entry links (no /web/? 308 trailing slash).
 *
 * Security & upgrade invariant: unversioned / unhashed /web URLs MUST NOT receive
 * long-term (max-age > 0 or immutable) caching, or engine/font upgrades will strand
 * users with mismatched cached bytes that cannot be recalled from browsers.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/verify-web-cache-headers.mts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import nextConfig from '@/next.config';
import { config as middlewareConfig } from '@/middleware';

type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };

function matchSource(pattern: string, pathname: string): boolean {
  if (pattern === pathname) return true;
  // Convert Next.js :param(regex), :param* wildcard, and :param single-segment tokens into a regex.
  const regexSlots: string[] = [];
  const withPlaceholders = pattern.replace(
    /:[a-zA-Z0-9_]+\(([^)]+)\)/g,
    (_m, inner: string) => {
      const idx = regexSlots.push(`(?:${inner})`) - 1;
      return `__REGEX_SLOT_${idx}__`;
    },
  );
  let escaped = withPlaceholders
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\/:[a-zA-Z0-9_]+\*$/, '(?:/.*)?')
    .replace(/:[a-zA-Z0-9_]+\*/g, '.*')
    .replace(/:[a-zA-Z0-9_]+/g, '[^/]+');
  for (let i = 0; i < regexSlots.length; i++) {
    escaped = escaped.replace(`__REGEX_SLOT_${i}__`, regexSlots[i]);
  }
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

function hasLongTermCache(cacheControl: string | undefined): boolean {
  if (!cacheControl) return false;
  if (/\bimmutable\b/i.test(cacheControl)) return true;
  const maxAge = /\b(?:s-)?max-age=(\d+)/i.exec(cacheControl);
  return maxAge ? Number(maxAge[1]) > 0 : false;
}

const resolvedConfig = ((nextConfig as { default?: typeof nextConfig }).default ?? nextConfig);
const rules = (await resolvedConfig.headers!()) as HeaderRule[];

const IMMUTABLE = 'public, max-age=31536000, immutable';

// Rule-level invariant: only verified content-hashed /web asset directories may grant long-term caching.
const LONG_TERM_WEB_ALLOWLIST = new Set([
  '/web/assets/:path*',
  '/web/editor/assets/:path*',
]);
for (const rule of rules) {
  if (!rule.source.startsWith('/web')) continue;
  const cc = rule.headers.find(h => h.key.toLowerCase() === 'cache-control')?.value;
  if (hasLongTermCache(cc)) {
    assert.ok(
      LONG_TERM_WEB_ALLOWLIST.has(rule.source),
      `Unversioned /web rule "${rule.source}" must not grant long-term cache ("${cc}")`,
    );
  }
}

// 1. Content-hashed Vite bundles keep 1-year immutable caching + COOP/COEP/CORP/CSP.
const immutablePaths = [
  '/web/assets/index-cfJr_POW.js',
  '/web/assets/index-a4DUhsE-.css',
  '/web/editor/assets/editor-CTHG5cm5.js',
];

for (const p of immutablePaths) {
  const h = resolveHeaders(rules, p);
  assert.equal(h['cache-control'], IMMUTABLE, `${p}: must be 1-year immutable`);
  assert.equal(h['cross-origin-opener-policy'], 'same-origin', `${p}: COOP preserved`);
  assert.equal(h['cross-origin-embedder-policy'], 'require-corp', `${p}: COEP preserved`);
  assert.equal(h['cross-origin-resource-policy'], 'same-origin', `${p}: CORP preserved`);
  assert.ok(h['content-security-policy'], `${p}: CSP preserved`);
}

// 2. Encoding & MIME headers for precompressed engine/font representations remain intact (both legacy & versioned).
for (const lowaPrefix of ['/web/editor/lowa', '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6']) {
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.wasm`)['content-encoding'], 'br');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.wasm`)['content-type'], 'application/wasm');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.data`)['content-encoding'], 'br');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.data`)['content-type'], 'application/octet-stream');
}
for (const compPrefix of ['/web/editor/compressed', '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6']) {
  for (const font of ['cjk.ttc', 'cjk-serif.otf', 'cjk-kai.ttf', 'cjk-fangsong.ttf']) {
    const h = resolveHeaders(rules, `${compPrefix}/${font}`);
    assert.equal(h['content-encoding'], 'br', `${compPrefix}/${font}: br preserved`);
    assert.equal(h['content-type'], font.endsWith('.ttf') ? 'font/ttf' : 'font/otf', `${compPrefix}/${font}: MIME preserved`);
  }
}

// 3. All unversioned / unhashed /web paths (including current unversioned engine & fonts) must revalidate (no-cache).
const revalidatePaths = [
  '/web',
  '/web/index.html',
  '/web/editor/editor.html',
  '/web/editor/office_thread.js',
  '/web/editor/zeta.js',
  '/web/editor/house-default.js',
  '/web/editor/house-default.json',
  '/web/editor/sysfonts/enabled.json',
  '/web/editor/lowa/soffice.wasm',
  '/web/editor/lowa/soffice.data',
  '/web/editor/lowa/soffice.js',
  '/web/editor/lowa/soffice.data.js.metadata',
  '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6/soffice.wasm',
  '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6/soffice.data',
  '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6/soffice.js',
  '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6/soffice.data.js.metadata',
  '/web/editor/lowa/.encodings.json',
  '/web/editor/lowa/24.2.8-zh-r16-1g/.encodings.json',
  '/web/editor/compressed/cjk.ttc',
  '/web/editor/compressed/cjk-serif.otf',
  '/web/editor/compressed/cjk-kai.ttf',
  '/web/editor/compressed/cjk-fangsong.ttf',
  '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk.ttc',
  '/web/asset-bundle.json',
  '/web/release-manifest.json',
  '/web/asset-manifest.json',
  '/web/source-manifest.json',
  '/web/representation-manifest.json',
  '/web/source.zip',
  '/web/UPSTREAM.md',
];

for (const p of revalidatePaths) {
  const h = resolveHeaders(rules, p);
  assert.equal(h['cache-control'], 'no-cache', `${p}: unversioned/mutable file must use no-cache`);
  assert.equal(hasLongTermCache(h['cache-control']), false, `${p}: must not grant long-term cache`);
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

console.log(`PASS web cache headers (${immutablePaths.length} hashed immutable, ${revalidatePaths.length} unversioned no-cache), middleware matcher, and entry links`);
