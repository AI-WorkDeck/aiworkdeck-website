// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAssetOrigin, normalizeAssetOrigin, webEditorAssetUrl } from '../src/asset-origin.js';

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

test('webEditorAssetUrl prefixes /web/* paths only when origin is non-empty', () => {
  assert.equal(webEditorAssetUrl('/web/editor/lowa/soffice.wasm', ''), '/web/editor/lowa/soffice.wasm');
  assert.equal(
    webEditorAssetUrl('/web/editor/lowa/soffice.wasm', 'https://cdn.example.test'),
    'https://cdn.example.test/web/editor/lowa/soffice.wasm',
  );
  assert.equal(webEditorAssetUrl('./zeta.js', 'https://cdn.example.test'), './zeta.js');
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
