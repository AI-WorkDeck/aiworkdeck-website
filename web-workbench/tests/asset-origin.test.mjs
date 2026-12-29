// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bootWithAssetFallback,
  CDN_BROTLI_HEADROOM,
  CDN_MIN_BYTES_PER_SEC,
  CDN_SLOW_WINDOW_MS,
  CDN_STREAM_STALL_TIMEOUT_MS,
  createCdnThroughputMonitor,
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

test('fetchWithCdnTimeouts aborts continuous slow-to-a-crawl trickles (CDN_SLOW_TIMEOUT) and applies Brotli headroom while allowing shared slow links', async () => {
  assert.equal(CDN_SLOW_WINDOW_MS, 30000);
  assert.equal(CDN_MIN_BYTES_PER_SEC, 15 * 1024);
  assert.equal(CDN_BROTLI_HEADROOM, 1.4);
  assert.equal(CDN_STREAM_STALL_TIMEOUT_MS, 420000);

  // 1. Continuous 10 KB/s trickle: chunks arrive every 20 ms (idle timer never fires),
  //    but 10 KB/s < 15 KB/s threshold -> must abort at slowWindowMs with CDN_SLOW_TIMEOUT.
  let trickleAborted = false;
  const slowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 120,
      minBytesPerSec: 15 * 1024, // requires ~1843 B per 120 ms window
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

  // 2. Burst-then-trickle: initial 5 KB burst ages out of the 120 ms sliding window,
  //    then 4 KB/s trickle aborts cleanly.
  let burstTick = 0;
  const burstSlowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 120,
      minBytesPerSec: 15 * 1024,
      fetchImpl: async () => {
        const body = new ReadableStream({
          async pull(controller) {
            if (burstTick === 0) {
              burstTick += 1;
              controller.enqueue(new Uint8Array(5000));
              return;
            }
            await new Promise(r => setTimeout(r, 25));
            controller.enqueue(new Uint8Array(100)); // 4 KB/s after burst ages out
          },
        });
        return new Response(body, { status: 200 });
      },
    },
  );
  await assert.rejects(burstSlowRes.arrayBuffer(), (e) => e.code === 'CDN_SLOW_TIMEOUT');

  // 3. Multiple concurrent streams sharing a slow link (5 streams * 8 KB/s = 40 KB/s aggregate > 15 KB/s):
  //    each individual stream is below 15 KB/s, yet aggregate is healthy -> MUST NOT abort!
  const sharedHealthyMonitor = createCdnThroughputMonitor({
    windowMs: 120,
    minBytesPerSec: 15 * 1024,
  });
  const sharedHealthyPromises = Array.from({ length: 5 }, (_, idx) => (async () => {
    let ticks = 0;
    const res = await fetchWithCdnTimeouts(
      `https://cdn.example.test/web/editor/lowa/set1/file-${idx}.bin`,
      {},
      {
        connectTimeoutMs: 500,
        idleTimeoutMs: 500,
        throughputMonitor: sharedHealthyMonitor,
        fetchImpl: async () => new Response(new ReadableStream({
          async pull(controller) {
            if (ticks >= 12) { controller.close(); return; }
            ticks += 1;
            await new Promise(r => setTimeout(r, 20));
            controller.enqueue(new Uint8Array(160)); // 8 KB/s per stream * 5 = 40 KB/s aggregate
          },
        }), { status: 200 }),
      },
    );
    return (await res.arrayBuffer()).byteLength;
  })());
  const sharedSizes = await Promise.all(sharedHealthyPromises);
  assert.deepEqual(sharedSizes, [1920, 1920, 1920, 1920, 1920], '5 slow streams sharing 40 KB/s aggregate must all finish without fallback');
  sharedHealthyMonitor.dispose();

  // 4. Multiple concurrent streams whose AGGREGATE is truly too slow (5 * 2 KB/s = 10 KB/s < 15 KB/s):
  //    MUST abort ALL concurrent streams with CDN_SLOW_TIMEOUT!
  let slowFired = 0;
  const sharedTooSlowMonitor = createCdnThroughputMonitor({
    windowMs: 120,
    minBytesPerSec: 15 * 1024,
    onSlow: () => { slowFired += 1; },
  });
  const sharedTooSlowPromises = Array.from({ length: 5 }, (_, idx) => (async () => {
    const res = await fetchWithCdnTimeouts(
      `https://cdn.example.test/web/editor/lowa/set1/slow-${idx}.bin`,
      {},
      {
        connectTimeoutMs: 500,
        idleTimeoutMs: 500,
        throughputMonitor: sharedTooSlowMonitor,
        fetchImpl: async () => new Response(new ReadableStream({
          async pull(controller) {
            await new Promise(r => setTimeout(r, 20));
            controller.enqueue(new Uint8Array(40)); // 2 KB/s * 5 = 10 KB/s aggregate < 15 KB/s
          },
        }), { status: 200 }),
      },
    );
    return res.arrayBuffer();
  })());
  const settled = await Promise.allSettled(sharedTooSlowPromises);
  assert.equal(slowFired, 1);
  assert.ok(settled.every(r => r.status === 'rejected' && r.reason?.code === 'CDN_SLOW_TIMEOUT'));
  sharedTooSlowMonitor.dispose();

  // 5. Brotli 1.4x headroom: soffice.data alone at ~75 KB/s wire in its worst 1.08x prefix
  //    (avgScale=0.202 -> effectiveScale=0.283 -> estWire ~23 KB/s > 15 KB/s) MUST NOT abort;
  //    while 10 KB/s wire on soffice.wasm (2.36x prefix, avgScale=0.281 -> effectiveScale=0.394 -> estWire ~9.3 KB/s < 15 KB/s) MUST abort.
  let dataTicks = 0;
  const dataPrefixRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.data',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 120,
      minBytesPerSec: 15 * 1024,
      wireScale: 0.202,
      fetchImpl: async () => new Response(new ReadableStream({
        async pull(controller) {
          if (dataTicks >= 12) { controller.close(); return; }
          dataTicks += 1;
          await new Promise(r => setTimeout(r, 20));
          controller.enqueue(new Uint8Array(1800)); // ~80 KB/s decoded (~74 KB/s wire at 1.08x) -> ~22.6 KB/s estWire > 15 KB/s
        },
      }), { status: 200, headers: { 'content-encoding': 'br' } }),
    },
  );
  assert.equal((await dataPrefixRes.arrayBuffer()).byteLength, 12 * 1800);

  const scaledSlowRes = await fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 120,
      minBytesPerSec: 15 * 1024,
      wireScale: 0.281,
      fetchImpl: async () => new Response(new ReadableStream({
        async pull(controller) {
          await new Promise(r => setTimeout(r, 20));
          controller.enqueue(new Uint8Array(480)); // 24 KB/s decoded (~10 KB/s wire at 2.36x) -> ~9.4 KB/s estWire < 15 KB/s
        },
      }), { status: 200, headers: { 'content-encoding': 'br' } }),
    },
  );
  await assert.rejects(scaledSlowRes.arrayBuffer(), (e) => e.code === 'CDN_SLOW_TIMEOUT');
});

test('shared monitor keeps queued HTTP/2 streams alive while a sibling streams, aborts when ALL streams go silent, and enforces long per-stream backstop', async () => {
  // 1. Sequential HTTP/2 queue: Stream A streams chunks for 240 ms while Stream B waits
  //    200 ms for headers and Stream C receives headers immediately then waits 200 ms for body.
  //    Aggregate idle/connect limit is 80 ms (< 200 ms!), yet because Stream A keeps making
  //    progress, Streams B and C MUST NOT abort!
  const seqMonitor = createCdnThroughputMonitor({
    windowMs: 0,
    minBytesPerSec: 0,
    idleTimeoutMs: 80,
    connectTimeoutMs: 80,
  });
  let releaseBHeaders;
  let releaseCBody;
  const bGate = new Promise(r => { releaseBHeaders = r; });
  const cGate = new Promise(r => { releaseCBody = r; });

  const streamA = (async () => {
    let ticks = 0;
    const res = await fetchWithCdnTimeouts(
      'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
      {},
      {
        throughputMonitor: seqMonitor,
        streamStallTimeoutMs: 2000,
        fetchImpl: async () => new Response(new ReadableStream({
          async pull(controller) {
            if (ticks >= 12) {
              releaseBHeaders();
              releaseCBody();
              controller.close();
              return;
            }
            ticks += 1;
            await new Promise(r => setTimeout(r, 20)); // 240 ms total > 80 ms idle/connect!
            controller.enqueue(new Uint8Array(1024));
          },
        }), { status: 200 }),
      },
    );
    return (await res.arrayBuffer()).byteLength;
  })();

  const streamB = (async () => {
    const res = await fetchWithCdnTimeouts(
      'https://cdn.example.test/web/editor/compressed/set1/cjk.ttc',
      {},
      {
        throughputMonitor: seqMonitor,
        streamStallTimeoutMs: 2000,
        fetchImpl: async (_url, init) => {
          await Promise.race([
            bGate,
            new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
          ]);
          return new Response(new Uint8Array(512), { status: 200 });
        },
      },
    );
    return (await res.arrayBuffer()).byteLength;
  })();

  const streamC = (async () => {
    const res = await fetchWithCdnTimeouts(
      'https://cdn.example.test/web/editor/lowa/set1/soffice.data',
      {},
      {
        throughputMonitor: seqMonitor,
        streamStallTimeoutMs: 2000,
        fetchImpl: async () => new Response(new ReadableStream({
          async pull(controller) {
            await cGate;
            controller.enqueue(new Uint8Array(256));
            controller.close();
          },
        }), { status: 200 }),
      },
    );
    return (await res.arrayBuffer()).byteLength;
  })();

  assert.deepEqual(await Promise.all([streamA, streamB, streamC]), [12 * 1024, 512, 256]);
  seqMonitor.dispose();

  // 2. All streams truly silent (Stream A finishes immediately; Stream B waits for headers forever):
  //    aggregate silence limit (80 ms) MUST abort Stream B promptly!
  let allSilentFired = 0;
  const silentMonitor = createCdnThroughputMonitor({
    windowMs: 0,
    minBytesPerSec: 0,
    idleTimeoutMs: 80,
    connectTimeoutMs: 80,
    onSlow: () => { allSilentFired += 1; },
  });
  const doneFast = (async () => {
    const res = await fetchWithCdnTimeouts(
      'https://cdn.example.test/web/editor/compressed/set1/cjk.ttc',
      {},
      {
        throughputMonitor: silentMonitor,
        streamStallTimeoutMs: 5000,
        fetchImpl: async () => new Response(new Uint8Array(64), { status: 200 }),
      },
    );
    return (await res.arrayBuffer()).byteLength;
  })();
  const hungConnect = fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
    {},
    {
      throughputMonitor: silentMonitor,
      streamStallTimeoutMs: 5000,
      fetchImpl: (_url, init) => new Promise((_r, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
      }),
    },
  );
  assert.equal(await doneFast, 64);
  const startSilent = Date.now();
  await assert.rejects(hungConnect, (e) => e.code === 'CDN_CONNECT_TIMEOUT');
  assert.equal(allSilentFired, 1);
  assert.ok(Date.now() - startSilent < 1000, 'all-silent connect stall must abort promptly');
  silentMonitor.dispose();

  // 3. Long per-stream backstop: even while Stream A keeps streaming, a permanently wedged
  //    Stream B still aborts when `streamStallTimeoutMs` expires.
  const backstopMonitor = createCdnThroughputMonitor({
    windowMs: 0,
    minBytesPerSec: 0,
    idleTimeoutMs: 80,
    connectTimeoutMs: 80,
  });
  let keepStreaming = true;
  const activeTicker = (async () => {
    const res = await fetchWithCdnTimeouts(
      'https://cdn.example.test/web/editor/lowa/set1/soffice.wasm',
      {},
      {
        throughputMonitor: backstopMonitor,
        streamStallTimeoutMs: 2000,
        fetchImpl: async () => new Response(new ReadableStream({
          async pull(controller) {
            if (!keepStreaming) { controller.close(); return; }
            await new Promise(r => setTimeout(r, 20));
            controller.enqueue(new Uint8Array(128));
          },
        }), { status: 200 }),
      },
    );
    return (await res.arrayBuffer()).byteLength;
  })();
  const wedgedStream = fetchWithCdnTimeouts(
    'https://cdn.example.test/web/editor/lowa/set1/soffice.data',
    {},
    {
      throughputMonitor: backstopMonitor,
      streamStallTimeoutMs: 140,
      fetchImpl: (_url, init) => new Promise((_r, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
      }),
    },
  );
  await assert.rejects(wedgedStream, (e) => e.code === 'CDN_CONNECT_TIMEOUT');
  keepStreaming = false;
  await activeTicker;
  backstopMonitor.dispose();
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
