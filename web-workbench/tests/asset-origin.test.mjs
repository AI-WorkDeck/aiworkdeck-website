// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bootWithAssetFallback,
  CDN_MIN_BYTES_PER_SEC,
  CDN_SLOW_WINDOW_MS,
  fetchAssetOrigin,
  fetchWithCdnTimeouts,
  isCrossOriginUrl,
  isVersionedWebAssetPath,
  normalizeAssetOrigin,
  readAssetOrigin,
  sha256Hex,
  verifyAssetBytes,
  webEditorAssetUrl,
} from '../src/asset-origin.js';
import {
  bootProgressSizesFromBundle,
  configureAssetBundle,
  getAssetBundle,
  syncRequestedAssetBundle,
} from '../src/asset-bundle-state.js';

test('normalizeAssetOrigin accepts clean HTTPS origins and rejects unsafe or redundant values', () => {
  assert.equal(normalizeAssetOrigin('', 'https://site.example.test'), '');
  assert.equal(normalizeAssetOrigin('https://cdn.example.test/', 'https://site.example.test'), 'https://cdn.example.test');
  assert.equal(normalizeAssetOrigin('https://site.example.test', 'https://site.example.test'), '', 'same origin collapses to empty');
  assert.equal(normalizeAssetOrigin('http://cdn.example.test', 'https://site.example.test'), '', 'plain HTTP rejected');
  assert.equal(normalizeAssetOrigin('http://127.0.0.1:4100', 'https://site.example.test'), '', 'loopback HTTP rejected from HTTPS page');
  assert.equal(normalizeAssetOrigin('http://127.0.0.1:4100/', 'http://127.0.0.1:3100'), 'http://127.0.0.1:4100', 'loopback HTTP allowed from loopback HTTP');
  assert.equal(normalizeAssetOrigin('https://cdn.example.test/prefix', 'https://site.example.test'), '');
  assert.equal(normalizeAssetOrigin('https://cdn.example.test/?x=1', 'https://site.example.test'), '');
  assert.equal(normalizeAssetOrigin('https://user@cdn.example.test', 'https://site.example.test'), '');
});

test('isCrossOriginUrl distinguishes CDN URLs from relative and same-origin URLs', () => {
  assert.equal(isCrossOriginUrl('/web/editor/lowa/soffice.wasm', 'https://site.example.test'), false);
  assert.equal(isCrossOriginUrl('https://site.example.test/web/editor/lowa/soffice.wasm', 'https://site.example.test'), false);
  assert.equal(isCrossOriginUrl('https://cdn.example.test/web/editor/lowa/soffice.wasm', 'https://site.example.test'), true);
});

test('webEditorAssetUrl prefixes ONLY strictly versioned /web/editor/{lowa,compressed}/<setId>/* paths', () => {
  assert.equal(isVersionedWebAssetPath('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm'), true);
  assert.equal(isVersionedWebAssetPath('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/'), true);
  assert.equal(isVersionedWebAssetPath('/web/editor/compressed/24.2.8-r5-a1b2c3d4e5f6/cjk.ttc'), true);
  assert.equal(
    webEditorAssetUrl('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm', ''),
    '/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm',
  );
  assert.equal(
    webEditorAssetUrl('/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm', 'https://cdn.example.test'),
    'https://cdn.example.test/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/soffice.wasm',
  );
  // Unversioned paths and descriptors MUST NEVER be sent to CDN!
  for (const unversioned of [
    '/web/editor/lowa/',
    '/web/editor/lowa/soffice.wasm',
    '/web/editor/compressed/',
    '/web/editor/compressed/cjk.ttc',
    '/web/editor/editor.html',
    '/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/bundle.json',
    '/web/editor/lowa/24.2.8-r5-a1b2c3d4e5f6/.encodings.json',
    './zeta.js',
  ]) {
    assert.equal(isVersionedWebAssetPath(unversioned), false, `${unversioned} must not be treated as versioned CDN path`);
    assert.equal(webEditorAssetUrl(unversioned, 'https://cdn.example.test'), unversioned, `${unversioned} must stay same-origin`);
  }
});

test('verifyAssetBytes validates exact length and SHA-256 and rejects same-length substitution', async () => {
  const bytes = new TextEncoder().encode('hello-asset-v1');
  const digest = await sha256Hex(bytes);
  await verifyAssetBytes(bytes, { decodedBytes: bytes.length, decodedSha256: digest }, 'cjk.ttc');
  await assert.rejects(
    verifyAssetBytes(new TextEncoder().encode('short'), { decodedBytes: bytes.length, decodedSha256: digest }, 'cjk.ttc'),
    (e) => e.code === 'ASSET_INTEGRITY_MISMATCH',
  );
  const sameLengthDifferent = new TextEncoder().encode('hello-asset-v2');
  assert.equal(sameLengthDifferent.length, bytes.length);
  await assert.rejects(
    verifyAssetBytes(sameLengthDifferent, { decodedBytes: bytes.length, decodedSha256: digest }, 'cjk.ttc'),
    (e) => e.code === 'ASSET_INTEGRITY_MISMATCH',
  );
});

test('fetchWithCdnTimeouts aborts when headers never arrive (connect timeout)', async () => {
  let aborted = false;
  await assert.rejects(
    fetchWithCdnTimeouts(
      'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
      {},
      {
        connectTimeoutMs: 40,
        idleTimeoutMs: 100,
        fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            aborted = true;
            reject(init.signal.reason || new Error('aborted'));
          });
        }),
      },
    ),
    (e) => e.code === 'CDN_CONNECT_TIMEOUT',
  );
  assert.equal(aborted, true);
});

test('fetchWithCdnTimeouts aborts when headers arrive but body stops progressing (idle stall timeout)', async () => {
  let aborted = false;
  const res = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.data',
    {},
    {
      connectTimeoutMs: 200,
      idleTimeoutMs: 50,
      fetchImpl: async (_url, init) => {
        init.signal.addEventListener('abort', () => { aborted = true; });
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([1, 2, 3, 4]));
            // Intentionally never enqueue another chunk or close.
          },
        });
        return new Response(body, { status: 200, headers: { 'content-encoding': 'br' } });
      },
    },
  );
  await assert.rejects(res.arrayBuffer(), (e) => e.code === 'CDN_STALL_TIMEOUT');
  assert.equal(aborted, true);
});

test('fetchWithCdnTimeouts resets idle timer on every chunk so healthy slow streams finish', async () => {
  const res = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.data',
    {},
    {
      connectTimeoutMs: 200,
      idleTimeoutMs: 80,
      slowWindowMs: 0,
      fetchImpl: async () => {
        let count = 0;
        const body = new ReadableStream({
          async pull(controller) {
            if (count >= 4) { controller.close(); return; }
            await new Promise(r => setTimeout(r, 30)); // 4 * 30ms = 120ms > 80ms idleTimeoutMs
            controller.enqueue(new Uint8Array([count + 1]));
            count += 1;
          },
        });
        return new Response(body, { status: 200 });
      },
    },
  );
  const buf = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...buf], [1, 2, 3, 4]);
});

test('fetchWithCdnTimeouts aborts continuous slow-to-a-crawl trickles (CDN_SLOW_TIMEOUT) and normalizes Brotli wireScale while allowing >=20 KB/s streams', async () => {
  assert.equal(CDN_SLOW_WINDOW_MS, 10000);
  assert.equal(CDN_MIN_BYTES_PER_SEC, 20 * 1024);

  // 1. Continuous 10 KB/s trickle: chunks arrive every 20 ms (idle timer never fires),
  //    but 10 KB/s < 20 KB/s threshold -> must abort at slowWindowMs with CDN_SLOW_TIMEOUT.
  let trickleAborted = false;
  const slowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 120,
      minBytesPerSec: 20 * 1024, // requires 2457.6 B per 120 ms window
      fetchImpl: async (_url, init) => {
        init.signal.addEventListener('abort', () => { trickleAborted = true; });
        const body = new ReadableStream({
          async pull(controller) {
            await new Promise(r => setTimeout(r, 20));
            controller.enqueue(new Uint8Array(200)); // 10 KB/s (~1200 B per 120 ms)
          },
        });
        return new Response(body, { status: 200 });
      },
    },
  );
  await assert.rejects(slowRes.arrayBuffer(), (e) => e.code === 'CDN_SLOW_TIMEOUT');
  assert.equal(trickleAborted, true);

  // 2. Burst-then-trickle: window 1 bursts 5 KB (>= 2458 B), window 2 trickles at 5 KB/s -> aborts in window 2.
  let burstTick = 0;
  const burstSlowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 100,
      minBytesPerSec: 20 * 1024, // requires 2048 B per 100 ms window
      fetchImpl: async () => {
        const body = new ReadableStream({
          async pull(controller) {
            if (burstTick === 0) {
              burstTick += 1;
              controller.enqueue(new Uint8Array(5000)); // passes window 1
              return;
            }
            await new Promise(r => setTimeout(r, 25));
            controller.enqueue(new Uint8Array(100)); // 4 KB/s -> fails window 2
          },
        });
        return new Response(body, { status: 200 });
      },
    },
  );
  await assert.rejects(burstSlowRes.arrayBuffer(), (e) => e.code === 'CDN_SLOW_TIMEOUT');

  // 3. Healthy slow user network at ~28 KB/s (>= 20 KB/s) completes cleanly without false abort.
  let fastCount = 0;
  const healthySlowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.data',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 100,
      minBytesPerSec: 20 * 1024,
      fetchImpl: async () => {
        const body = new ReadableStream({
          async pull(controller) {
            if (fastCount >= 12) { controller.close(); return; }
            fastCount += 1;
            await new Promise(r => setTimeout(r, 20));
            controller.enqueue(new Uint8Array(700)); // ~35 KB/s > 20 KB/s
          },
        });
        return new Response(body, { status: 200 });
      },
    },
  );
  assert.equal((await healthySlowRes.arrayBuffer()).byteLength, 12 * 700);

  // 4. Brotli wireScale (0.28 for ~3.56x wasm): 40 KB/s decoded (~11.2 KB/s wire) MUST abort as CDN_SLOW_TIMEOUT.
  const scaledSlowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 100,
      minBytesPerSec: 20 * 1024,
      wireScale: 0.28,
      fetchImpl: async () => {
        const body = new ReadableStream({
          async pull(controller) {
            await new Promise(r => setTimeout(r, 20));
            controller.enqueue(new Uint8Array(800)); // 40 KB/s decoded -> 11.2 KB/s wire < 20 KB/s
          },
        });
        return new Response(body, { status: 200, headers: { 'content-encoding': 'br' } });
      },
    },
  );
  await assert.rejects(scaledSlowRes.arrayBuffer(), (e) => e.code === 'CDN_SLOW_TIMEOUT');
});

test('fetchAssetOrigin reads /api/web/asset-config and fails safe to empty string', async () => {
  const ok = await fetchAssetOrigin({
    currentOrigin: 'https://site.example.test',
    fetchImpl: async (url, init) => {
      assert.equal(url, '/api/web/asset-config');
      assert.equal(init.cache, 'no-store');
      return new Response(JSON.stringify({ assetOrigin: 'https://cdn.example.test/' }), { status: 200 });
    },
  });
  assert.equal(ok, 'https://cdn.example.test');

  const cleared = await fetchAssetOrigin({
    currentOrigin: 'https://site.example.test',
    fetchImpl: async () => new Response(JSON.stringify({ assetOrigin: '' }), { status: 200 }),
  });
  assert.equal(cleared, '');

  const failed = await fetchAssetOrigin({
    currentOrigin: 'https://site.example.test',
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(failed, '');

  const http500 = await fetchAssetOrigin({
    currentOrigin: 'https://site.example.test',
    fetchImpl: async () => new Response('err', { status: 500 }),
  });
  assert.equal(http500, '');
});

test('bootWithAssetFallback automatically retries once on same-origin when CDN boot fails', async () => {
  const attempts = [];
  let released = 0;
  let fallbackNotified = 0;
  const res = await bootWithAssetFallback({
    assetOrigin: 'https://cdn.example.test',
    startSession(origin) {
      attempts.push(origin);
      if (origin) {
        return {
          ready: Promise.reject(new Error('EDITOR_ENGINE_FAILED')),
          releaseFrame() { released += 1; },
        };
      }
      return { ready: Promise.resolve(), releaseFrame() {} };
    },
    onFallback() { fallbackNotified += 1; },
  });
  assert.deepEqual(attempts, ['https://cdn.example.test', '']);
  assert.equal(released, 1);
  assert.equal(fallbackNotified, 1);
  assert.equal(res.fellBack, true);
  assert.equal(res.assetOrigin, '');
});

test('bootWithAssetFallback does not retry when already same-origin and surfaces dual failure', async () => {
  const attempts = [];
  await assert.rejects(
    bootWithAssetFallback({
      assetOrigin: '',
      startSession(origin) {
        attempts.push(origin);
        return { ready: Promise.reject(new Error('EDITOR_BOOT_FAILED')), releaseFrame() {} };
      },
    }),
    /EDITOR_BOOT_FAILED/,
  );
  assert.deepEqual(attempts, ['']);

  const dualAttempts = [];
  await assert.rejects(
    bootWithAssetFallback({
      assetOrigin: 'https://cdn.example.test',
      startSession(origin) {
        dualAttempts.push(origin);
        return { ready: Promise.reject(new Error(origin ? 'CDN_403' : 'ORIGIN_500')), releaseFrame() {} };
      },
    }),
    /ORIGIN_500/,
  );
  assert.deepEqual(dualAttempts, ['https://cdn.example.test', '']);
});

test('readAssetOrigin reads Server-Timing synchronously without fetch and falls back to cookie only when timing is absent', () => {
  const perfWith = (entries) => ({ getEntriesByType: (type) => (type === 'navigation' ? [{ serverTiming: entries }] : []) });
  assert.equal(readAssetOrigin({ performanceImpl: perfWith([]), cookie: '', currentOrigin: 'https://site.example.test' }), '');
  assert.equal(
    readAssetOrigin({
      performanceImpl: perfWith([{ name: 'awd-asset-origin', description: 'https://cdn.example.test' }]),
      cookie: '',
      currentOrigin: 'https://site.example.test',
    }),
    'https://cdn.example.test',
  );
  // Explicit empty Server-Timing overrides any stale cookie immediately.
  assert.equal(
    readAssetOrigin({
      performanceImpl: perfWith([{ name: 'awd-asset-origin', description: '' }]),
      cookie: 'awd_web_asset_origin=https%3A%2F%2Fcdn.example.test',
      currentOrigin: 'https://site.example.test',
    }),
    '',
  );
  // Cookie fallback when browser/proxy omits Server-Timing.
  assert.equal(
    readAssetOrigin({
      performanceImpl: perfWith([]),
      cookie: 'other=1; awd_web_asset_origin=https%3A%2F%2Fcdn.example.test%2F',
      currentOrigin: 'https://site.example.test',
    }),
    'https://cdn.example.test',
  );
  // Unsafe cookie/timing values still fail safe to ''.
  assert.equal(
    readAssetOrigin({
      performanceImpl: perfWith([{ name: 'awd-asset-origin', description: 'http://cdn.example.test' }]),
      cookie: '',
      currentOrigin: 'https://site.example.test',
    }),
    '',
  );
});

test('syncRequestedAssetBundle binds cross-release boots to a single setId and fails closed on missing or conflicting sets', async () => {
  const makeBundle = (setId, sizeOffset) => ({
    version: 1,
    setId,
    engineVersion: setId,
    lowaDir: `/web/editor/lowa/${setId}/`,
    compressedDir: `/web/editor/compressed/${setId}/`,
    files: {
      'soffice.wasm': { decodedBytes: 100 + sizeOffset, decodedSha256: 'a'.repeat(64) },
      'soffice.data': { decodedBytes: 200 + sizeOffset, decodedSha256: 'b'.repeat(64) },
      'soffice.js': { bytes: 30, sha256: 'c'.repeat(64), sri: 'sha256-x' },
      'soffice.data.js.metadata': { bytes: 40, sha256: 'd'.repeat(64) },
      'cjk.ttc': { decodedBytes: 50 + sizeOffset, decodedSha256: 'e'.repeat(64) },
      'cjk-serif.otf': { decodedBytes: 60 + sizeOffset, decodedSha256: 'f'.repeat(64) },
      'cjk-kai.ttf': { decodedBytes: 70 + sizeOffset, decodedSha256: '1'.repeat(64) },
      'cjk-fangsong.ttf': { decodedBytes: 80 + sizeOffset, decodedSha256: '2'.repeat(64) },
    },
  });
  const bundleA = makeBundle('24.2.8-r5-aaaaaaaaaaaa', 1);
  const bundleB = makeBundle('24.2.8-r16-bbbbbbbbbbbb', 9);
  const previous = getAssetBundle();
  try {
    configureAssetBundle(bundleB);
    let fetchCount = 0;
    const same = await syncRequestedAssetBundle(bundleB.setId, bundleB.lowaDir, {
      fetchImpl: async () => { fetchCount += 1; throw new Error('must not fetch'); },
    });
    assert.equal(same.setId, bundleB.setId);
    assert.equal(fetchCount, 0, 'matching setId makes zero network requests');

    // Old shell A loading new editor.html B: fetches trusted same-origin /web/editor/lowa/<setIdA>/bundle.json
    const fetchedUrls = [];
    const switched = await syncRequestedAssetBundle(
      bundleA.setId,
      `https://cdn.example.test${bundleA.lowaDir}`,
      {
        fetchImpl: async (url, init) => {
          fetchedUrls.push({ url, credentials: init.credentials });
          return new Response(JSON.stringify(bundleA), { status: 200 });
        },
      },
    );
    assert.equal(switched.setId, bundleA.setId);
    assert.equal(getAssetBundle().compressedDir, bundleA.compressedDir);
    assert.deepEqual(fetchedUrls, [{ url: `/web/editor/lowa/${bundleA.setId}/bundle.json`, credentials: 'same-origin' }]);
    assert.equal(bootProgressSizesFromBundle(switched, {})['soffice.wasm'], 101);

    // Conflicting ?set= vs ?lowa= must fail closed without fetching
    configureAssetBundle(bundleB);
    await assert.rejects(
      syncRequestedAssetBundle(bundleA.setId, bundleB.lowaDir, { fetchImpl: async () => new Response('{}') }),
      (e) => e.code === 'ASSET_SET_MISMATCH',
    );

    // Missing same-origin descriptor must fail closed instead of mixing A lowa + B fonts
    await assert.rejects(
      syncRequestedAssetBundle(bundleA.setId, bundleA.lowaDir, { fetchImpl: async () => new Response('missing', { status: 404 }) }),
      (e) => e.code === 'ASSET_SET_MISMATCH',
    );

    // Legacy pre-versioned shell (?lowa=/web/editor/lowa/ with no ?set=) falls back to legacy compressedDir
    configureAssetBundle(bundleB);
    const legacy = await syncRequestedAssetBundle('', '/web/editor/lowa/');
    assert.equal(legacy.setId, '');
    assert.equal(legacy.compressedDir, '/web/editor/compressed/');
  } finally {
    configureAssetBundle(previous);
  }
});
