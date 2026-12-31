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
import { createRequire } from 'node:module';
import nextConfig from '@/next.config';
import { config as middlewareConfig } from '@/middleware';

type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };

// Next's own matcher, so patterns such as `:font([\\w-]+\\.ttc)` mean here what they mean on the server.
const { pathToRegexp } = createRequire(import.meta.url)('next/dist/compiled/path-to-regexp') as {
  pathToRegexp: (path: string, keys: unknown[], options: object) => RegExp;
};
const matchSource = (pattern: string, pathname: string): boolean =>
  pathToRegexp(pattern, [], { strict: true, sensitive: false, delimiter: '/' }).test(pathname);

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
// The next editor's addresses: a rollback to this release must still serve them to pages that are already open.
const FONT_TYPES: Record<string, string> = { ttf: 'font/ttf', otf: 'font/otf', ttc: 'font/collection' };
for (const lowaPrefix of ['/web/editor/lowa', '/web/editor/lowa/24.2.8-zhcn-r5-a1b2c3d4e5f6', '/web/editor/lowa/24.2.8-zh-r16-1g']) {
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.wasm`)['content-encoding'], 'br');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.wasm`)['content-type'], 'application/wasm');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.data`)['content-encoding'], 'br');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.data`)['content-type'], 'application/octet-stream');
  assert.equal(resolveHeaders(rules, `${lowaPrefix}/soffice.js`)['content-encoding'], undefined);
}
for (const compPrefix of ['/web/editor/compressed', '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6']) {
  for (const font of ['cjk.ttc', 'cjk-serif.otf', 'cjk-kai.ttf', 'cjk-fangsong.ttf', 'cjk-sans-faces.ttc', 'cjk-thai.ttf']) {
    const h = resolveHeaders(rules, `${compPrefix}/${font}`);
    assert.equal(h['content-encoding'], 'br', `${compPrefix}/${font}: br preserved`);
    assert.equal(h['content-type'], FONT_TYPES[font.split('.').pop()!], `${compPrefix}/${font}: MIME preserved`);
  }
}

// Explicit rule-by-rule check for all three /web/editor/compressed/:version/:font rules (removing any one must fail).
const REQUIRED_VERSIONED_COMPRESSED_FONT_RULES = [
  {
    source: '/web/editor/compressed/:version/:font([\\w-]+\\.ttf)',
    contentType: 'font/ttf',
    samples: [
      '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk-kai.ttf',
      '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk-thai.ttf',
    ],
  },
  {
    source: '/web/editor/compressed/:version/:font([\\w-]+\\.otf)',
    contentType: 'font/otf',
    samples: [
      '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk-serif.otf',
      '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk-extra.otf',
    ],
  },
  {
    source: '/web/editor/compressed/:version/:font([\\w-]+\\.ttc)',
    contentType: 'font/collection',
    samples: [
      '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk.ttc',
      '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/cjk-sans-faces.ttc',
    ],
  },
] as const;

for (const expected of REQUIRED_VERSIONED_COMPRESSED_FONT_RULES) {
  const rule = rules.find(r => r.source === expected.source);
  assert.ok(rule, `Missing required versioned compressed font header rule: ${expected.source}`);
  const ruleHeaders = Object.fromEntries(rule.headers.map(h => [h.key.toLowerCase(), h.value]));
  assert.equal(ruleHeaders['content-encoding'], 'br', `${expected.source}: must set Content-Encoding: br`);
  assert.equal(ruleHeaders['content-type'], expected.contentType, `${expected.source}: must set Content-Type: ${expected.contentType}`);
  for (const samplePath of expected.samples) {
    const h = resolveHeaders(rules, samplePath);
    assert.equal(h['content-encoding'], 'br', `${samplePath}: br preserved`);
    assert.equal(h['content-type'], expected.contentType, `${samplePath}: MIME preserved`);
  }
  const withoutOne = rules.filter(r => r.source !== expected.source);
  assert.equal(
    resolveHeaders(withoutOne, expected.samples[0])['content-encoding'],
    undefined,
    `Removing ${expected.source} must drop Content-Encoding: br on ${expected.samples[0]}`,
  );
}
assert.equal(resolveHeaders(rules, '/web/editor/compressed/24.2.8-zhcn-r5-a1b2c3d4e5f6/manifest.json')['content-encoding'], undefined);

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
