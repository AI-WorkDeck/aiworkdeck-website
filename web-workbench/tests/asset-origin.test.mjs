// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bootWithAssetFallback,
  fetchAssetOrigin,
  fetchWithCdnTimeouts,
  isCrossOriginUrl,
  normalizeAssetOrigin,
  sha256Hex,
  verifyAssetBytes,
  webEditorAssetUrl,
} from '../src/asset-origin.js';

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

test('webEditorAssetUrl prefixes /web/* paths only when origin is non-empty', () => {
  assert.equal(webEditorAssetUrl('/web/editor/lowa/soffice.wasm', ''), '/web/editor/lowa/soffice.wasm');
  assert.equal(
    webEditorAssetUrl('/web/editor/lowa/soffice.wasm', 'https://cdn.example.test'),
    'https://cdn.example.test/web/editor/lowa/soffice.wasm',
  );
  assert.equal(webEditorAssetUrl('./zeta.js', 'https://cdn.example.test'), './zeta.js');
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
