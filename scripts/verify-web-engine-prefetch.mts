/** /start prefetches the real web-editor engine files matching the editor's exact URLs, never downloads twice when CDN is enabled, and never runs on Save-Data or slow connections. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { WEB_ENGINE_PREFETCH_URLS, resolvePrefetchUrls, shouldPrefetchWebEngine } = await import('@/lib/web-engine-prefetch');
const { getServerWebPrefetchUrls } = await import('@/lib/web-asset-bundle-server');
const { assetBundlePaths } = await import('@/web-workbench/scripts/asset-bundle.mjs');
const manifest = JSON.parse(fs.readFileSync('web-workbench/asset-manifest.json', 'utf8'));
for (const url of WEB_ENGINE_PREFETCH_URLS) {
    const rel = url.replace('/web/editor/', '');
    // Fonts are served Brotli-compressed under compressed/<name>; the manifest keys them by name.
    const known = manifest.files[rel.replace(/^compressed\//, '')] !== undefined;
    assert.ok(known, `${url} is a real workbench asset (asset-manifest.json)`);
}
// When WEB_ASSET_ORIGIN is empty, /start prefetches the exact versioned URLs that the editor requests (no double download).
const bundlePaths = assetBundlePaths(manifest);
assert.deepEqual(getServerWebPrefetchUrls(''), [
    `${bundlePaths.lowaDir}soffice.wasm`,
    `${bundlePaths.lowaDir}soffice.data`,
    `${bundlePaths.compressedDir}cjk.ttc`,
], 'empty-switch /start prefetch must match exact versioned editor URLs');
// When WEB_ASSET_ORIGIN is set, /start prefetch is disabled completely (zero duplicate downloads & zero CSP violation).
assert.deepEqual(getServerWebPrefetchUrls('https://cdn.example.test'), []);
assert.deepEqual(resolvePrefetchUrls('https://cdn.example.test', getServerWebPrefetchUrls('')), []);
assert.equal(shouldPrefetchWebEngine(undefined), true, 'browsers without the Network Information API');
assert.equal(shouldPrefetchWebEngine({ effectiveType: '4g' }), true);
assert.equal(shouldPrefetchWebEngine({ effectiveType: '4g' }, 'https://cdn.example.test'), false, 'disable /start prefetch when WEB_ASSET_ORIGIN is set');
assert.equal(shouldPrefetchWebEngine({ saveData: true, effectiveType: '4g' }), false, 'respect Save-Data');
for (const slow of ['slow-2g', '2g', '3g']) assert.equal(shouldPrefetchWebEngine({ effectiveType: slow }), false, `no 70 MB prefetch on ${slow}`);
const start = fs.readFileSync('app/[lang]/start/page.tsx', 'utf8');
assert.match(start, /<WebVersionLink href=\{`\/web\?lang=\$\{lang\}`\}/, '/start uses the prefetching link');
console.log('PASS web engine prefetch targets exact versioned assets, disables on CDN, and respects data-saving connections');
