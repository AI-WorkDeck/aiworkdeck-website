// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {startRuntimeTransport} from '../src/runtime-transport.js';
import {mapRuntimeTransport} from '../scripts/runtime-transform.mjs';
import {mapFontFetching} from '../scripts/asset-representations.mjs';

const wasm = new Uint8Array([0,97,115,109,1,0,0,0]);
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
function reply(url, bytes) {
  const isWasm = url.endsWith('.wasm');
  return new Response(bytes ?? (isWasm ? wasm : new Uint8Array([1,2,3])), {
    headers: {'content-type': isWasm ? 'application/wasm' : 'application/octet-stream', 'content-encoding':'br'},
  });
}
function setup(t, fetcher = url => reply(url)) {
  const calls = [], errors = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push({url, options}); return fetcher(url, options); });
  const transport = startRuntimeTransport({baseUrl:'/lowa/', onFatal: e => errors.push(e)});
  t.after(() => transport.dispose());
  return {transport, calls, errors};
}

test('both responses are consumed immediately, then supplied once to real Emscripten hooks', async t => {
  const gate = deferred();
  const {transport, calls, errors} = setup(t, async url => { await gate.promise; return reply(url); });
  assert.deepEqual(calls.map(c => c.url), ['/lowa/soffice.wasm','/lowa/soffice.data']);
  assert.ok(calls.every(c => c.options.credentials === 'same-origin'));
  gate.resolve(); await transport.ready;
  const received = deferred();
  assert.deepEqual(transport.hooks.instantiateWasm({}, (instance, module) => received.resolve({instance,module})), {});
  const result = await received.promise;
  assert.ok(result.instance instanceof WebAssembly.Instance);
  assert.ok(result.module instanceof WebAssembly.Module);
  assert.deepEqual(new Uint8Array(transport.hooks.getPreloadedPackage('/lowa/soffice.data',3)), new Uint8Array([1,2,3]));
  assert.equal(errors.length,0);
  assert.throws(() => transport.hooks.getPreloadedPackage('soffice.data',3), /package mismatch/);
  assert.equal(errors.length,1);
});

for (const mode of ['404','mime','encoding','corrupt-wasm','empty-data','body-error','network-error']) {
  test(mode + ' fails explicitly and aborts both requests without an extra download', async t => {
    const {transport,calls,errors} = setup(t, url => {
      if (mode === 'network-error') throw Error('offline');
      if (url.endsWith('.wasm')) {
        if (mode === '404') return new Response('missing',{status:404});
        if (mode === 'corrupt-wasm') return reply(url,'not wasm');
        const response = reply(url);
        if (mode === 'mime') response.headers.set('content-type','text/html');
        if (mode === 'encoding') response.headers.delete('content-encoding');
        return response;
      }
      if (mode === 'empty-data') return reply(url,new Uint8Array());
      if (mode === 'body-error') return reply(url,new ReadableStream({start(c) { c.error(Error('connection reset')); }}));
      return reply(url);
    });
    await assert.rejects(transport.ready);
    assert.equal(errors.length,1);
    assert.equal(errors[0].code,'RUNTIME_ASSET_UNAVAILABLE');
    assert.equal(calls.length,2);
    assert.ok(calls.every(c => c.options.signal.aborted));
  });
}

test('dispose settles a pending compile promptly and late completion cannot instantiate', async t => {
  const gate = deferred();
  t.mock.method(WebAssembly,'compileStreaming',async response => { await response.arrayBuffer(); return gate.promise; });
  const {transport,calls,errors} = setup(t);
  await tick(); transport.dispose();
  await assert.rejects(transport.ready,{name:'AbortError'});
  gate.resolve(await WebAssembly.compile(wasm));
  await tick(); let received = false;
  transport.hooks.instantiateWasm({},() => { received = true; });
  assert.equal(received,false); assert.equal(errors.length,0);
  assert.ok(calls.every(c => c.options.signal.aborted));
  assert.throws(() => transport.hooks.getPreloadedPackage('soffice.data',3));
});

test('pagehide cancels the pending transport and unregisters its listener', async t => {
  const events = new EventTarget();
  const before = {addEventListener:globalThis.addEventListener,removeEventListener:globalThis.removeEventListener};
  globalThis.addEventListener = events.addEventListener.bind(events);
  globalThis.removeEventListener = events.removeEventListener.bind(events);
  t.after(() => { for (const [name,value] of Object.entries(before)) { if (value) globalThis[name]=value; else delete globalThis[name]; } });
  const gate = deferred();
  const {transport,errors} = setup(t,async url => { await gate.promise; return reply(url); });
  events.dispatchEvent(new Event('pagehide'));
  await assert.rejects(transport.ready,{name:'AbortError'});
  gate.resolve(); await tick(); assert.equal(errors.length,0);
});

for (const [name,size] of [['else.data',3],['soffice.data',2],['soffice.data',NaN]]) {
  test('reject invalid package identity/size ' + name + ':' + size, async t => {
    const {transport,errors} = setup(t); await transport.ready;
    assert.throws(() => transport.hooks.getPreloadedPackage(name,size),/package mismatch/);
    assert.equal(errors.length,1);
  });
}

test('instantiation errors and receive callback errors reach the fatal observer', async t => {
  for (const mode of ['instantiate','receive']) {
    const {transport,errors} = setup(t); await transport.ready;
    transport.hooks.instantiateWasm(mode === 'instantiate' ? null : {},() => { throw Error('receiver failed'); });
    for (let n=0;n<20&&!errors.length;n++) await tick();
    assert.equal(errors.length,1,mode); transport.dispose();
  }
});

test('dispose during instantiation prevents a late native callback', async t => {
  const {transport,errors} = setup(t); await transport.ready;
  const gate = deferred(); t.mock.method(WebAssembly,'instantiate',() => gate.promise);
  let received = false; transport.hooks.instantiateWasm({},() => { received = true; });
  await tick(); transport.dispose(); gate.resolve({}); await tick();
  assert.equal(received,false); assert.equal(errors.length,0);
});

test('build adaptation composes with fonts and rejects every changed pinned insertion point', async () => {
  const source = await fs.readFile(new URL('../vendor/core/frontend/src/composables/zetaOfficeBoot.js',import.meta.url),'utf8');
  const mapped = mapRuntimeTransport(mapFontFetching(source,'/font.js'),'/runtime.js');
  assert.ok(mapped.indexOf('startRuntimeTransport({') < mapped.indexOf('await Promise.all(fontList'));
  assert.ok(mapped.indexOf('await runtimeTransport.ready') > mapped.indexOf('await Promise.all(fontList'));
  assert.match(mapped,/onRuntimeInitialized: function/);
  assert.match(mapped,/runtimeTransport\.dispose\(\); resizeObserver\.disconnect/);
  assert.match(mapped,/new Blob\(\s*\[langShim \+/); // workers keep Atomics.waitAsync
  assert.match(mapped,/ready = true\n\s+if \(isFirefox\) \{[^}]+\} else resizeCanvas\(true\)/);
  assert.ok(mapped.indexOf('(0, eval)(enginePrelude)') < mapped.indexOf("s.src = sofficeBaseUrl + 'soffice.js'"));
  for (const marker of ['    let dispose = () => {}','    const injections = []','    const Module = {','dispose = () => { if (disposed) return; disposed = true; resizeObserver.disconnect() }','        resizeCanvas(true)\n']) {
    assert.throws(() => mapRuntimeTransport(source.replace(marker,marker + '\n' + marker),'/runtime.js'),/pinned runtime boot block/);
    assert.throws(() => mapRuntimeTransport(source.replace(marker,''),'/runtime.js'),/pinned runtime boot block/);
  }
});

test('CDN transport verifies SHA-256 of wasm/data/js/metadata and rejects stale same-length substitutions or stalls', async t => {
  const {sha256Hex} = await import('../src/asset-origin.js');
  const dataBytes = new Uint8Array([10, 20, 30, 40]);
  const jsBytes = new TextEncoder().encode('/* soffice.js v1 */');
  const metaBytes = new TextEncoder().encode('{"files":[]}');
  const bundle = {
    version: 1,
    setId: 'test-set-1',
    files: {
      'soffice.wasm': { decodedBytes: wasm.length, decodedSha256: await sha256Hex(wasm) },
      'soffice.data': { decodedBytes: dataBytes.length, decodedSha256: await sha256Hex(dataBytes) },
      'soffice.js': { bytes: jsBytes.length, sha256: await sha256Hex(jsBytes), sri: 'sha256-test' },
      'soffice.data.js.metadata': { bytes: metaBytes.length, sha256: await sha256Hex(metaBytes) },
    },
  };
  const cdnBase = 'https://cdn.example.test/web/editor/lowa/test-set-1/';
  const makeResp = (url, override = {}) => {
    if (url.endsWith('/soffice.wasm')) return new Response(override.wasm ?? wasm, { headers: {'content-type':'application/wasm','content-encoding':'br'} });
    if (url.endsWith('/soffice.data')) return new Response(override.data ?? dataBytes, { headers: {'content-type':'application/octet-stream','content-encoding':'br'} });
    if (url.endsWith('/soffice.js')) return new Response(override.js ?? jsBytes, { headers: {'content-type':'application/javascript; charset=utf-8'} });
    if (url.endsWith('/soffice.data.js.metadata')) return new Response(override.meta ?? metaBytes, { headers: {'content-type':'application/json'} });
    return new Response('missing', { status: 404 });
  };

  // Happy path: all 4 files verified, verified script bytes & metadata blob exposed
  const okTransport = startRuntimeTransport({
    baseUrl: cdnBase,
    assetBundle: bundle,
    fetchImpl: async url => makeResp(url),
    connectTimeoutMs: 200,
    idleTimeoutMs: 200,
  });
  await okTransport.ready;
  assert.equal(okTransport.getScriptSri(), 'sha256-test');
  assert.deepEqual(new Uint8Array(okTransport.getScriptBytes()), jsBytes);
  assert.ok(okTransport.getMetadataUrl().startsWith('blob:'));
  okTransport.dispose();

  // Same-length wrong bytes for each of the 4 files must fail & abort any still-in-flight sibling requests
  for (const [label, override, hangSibling] of [
    ['stale-wasm', { wasm: new Uint8Array([0,97,115,109,1,0,0,1]) }, '/soffice.data'],
    ['stale-data', { data: new Uint8Array([10,20,30,99]) }, '/soffice.wasm'],
    ['stale-js', { js: new TextEncoder().encode('/* soffice.js v2 */') }, '/soffice.data'],
    ['stale-meta', { meta: new TextEncoder().encode('{"files":[1]}') }, '/soffice.wasm'],
  ]) {
    let hungSignal = null;
    const errors = [];
    const tr = startRuntimeTransport({
      baseUrl: cdnBase,
      assetBundle: bundle,
      onFatal: e => errors.push(e),
      fetchImpl: async (url, init) => {
        if (url.endsWith(hangSibling)) {
          hungSignal = init.signal;
          return new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
          });
        }
        return makeResp(url, override);
      },
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
    });
    await assert.rejects(tr.ready, label);
    assert.equal(errors.length, 1, label);
    assert.equal(errors[0].code, 'RUNTIME_ASSET_UNAVAILABLE', label);
    assert.equal(hungSignal?.aborted, true, `${label} must abort in-flight sibling request`);
  }

  // Body stall on soffice.data must time out cleanly and abort any in-flight sibling request
  let stallHungSignal = null;
  const stallErrors = [];
  const stallTr = startRuntimeTransport({
    baseUrl: cdnBase,
    assetBundle: bundle,
    onFatal: e => stallErrors.push(e),
    connectTimeoutMs: 500,
    idleTimeoutMs: 50,
    fetchImpl: async (url, init) => {
      if (url.endsWith('/soffice.wasm')) {
        stallHungSignal = init.signal;
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
        });
      }
      if (url.endsWith('/soffice.data')) {
        const body = new ReadableStream({ start(c) { c.enqueue(new Uint8Array([10, 20])); } });
        return new Response(body, { headers: {'content-type':'application/octet-stream','content-encoding':'br'} });
      }
      return makeResp(url);
    },
  });
  await assert.rejects(stallTr.ready);
  assert.equal(stallErrors.length, 1);
  assert.equal(stallHungSignal?.aborted, true, 'body stall must abort in-flight sibling request');

  // Non-200 CDN statuses (including Aliyun usage-cap HTTP 614, 204, 206, 403, 503), DNS failure,
  // mid-body disconnect, and slow trickle must ALL fail and abort sibling CDN requests.
  for (const [label, responder] of [
    ['http-614', () => ({ ok: false, status: 614, headers: new Headers(), body: { cancel: async () => {} } })],
    ['http-204', () => new Response(null, { status: 204, headers: {'content-type':'application/wasm','content-encoding':'br'} })],
    ['http-206', () => new Response(wasm, { status: 206, headers: {'content-type':'application/wasm','content-encoding':'br'} })],
    ['dns-error', () => { throw new TypeError('Failed to fetch'); }],
    ['mid-disconnect', () => new Response(new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array([0, 97]));
        c.error(new Error('ERR_INCOMPLETE_CHUNKED_ENCODING'));
      },
    }), { status: 200, headers: {'content-type':'application/wasm','content-encoding':'br'} })],
  ]) {
    let siblingSignal = null;
    const errs = [];
    const tr = startRuntimeTransport({
      baseUrl: cdnBase,
      assetBundle: bundle,
      onFatal: e => errs.push(e),
      connectTimeoutMs: 500,
      idleTimeoutMs: 500,
      slowWindowMs: 500,
      fetchImpl: async (url, init) => {
        if (url.endsWith('/soffice.data')) {
          siblingSignal = init.signal;
          return new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
          });
        }
        if (url.endsWith('/soffice.wasm')) return responder();
        return makeResp(url);
      },
    });
    await assert.rejects(tr.ready, label);
    assert.equal(errs.length, 1, label);
    assert.equal(errs[0].code, 'RUNTIME_ASSET_UNAVAILABLE', label);
    assert.equal(siblingSignal?.aborted, true, `${label} must abort in-flight sibling`);
  }

  // Unversioned CDN baseUrl MUST be rejected immediately without even hitting fetch.
  let unversionedFetches = 0;
  const unversionedErrors = [];
  const unversionedTr = startRuntimeTransport({
    baseUrl: 'https://cdn.example.test/web/editor/lowa/',
    assetBundle: bundle,
    onFatal: e => unversionedErrors.push(e),
    fetchImpl: async () => { unversionedFetches += 1; return makeResp('/soffice.wasm'); },
  });
  await assert.rejects(unversionedTr.ready);
  assert.equal(unversionedFetches, 0, 'unversioned CDN runtime URL must never be fetched');
  assert.equal(unversionedErrors.length, 1);
});

test('only Firefox loses Atomics.waitAsync', async t => {
  const own = Object.getOwnPropertyDescriptor(globalThis,'navigator');
  t.after(() => own ? Object.defineProperty(globalThis,'navigator',own) : delete globalThis.navigator);
  for (const [name,userAgent,prelude] of [['firefox','Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0','Atomics.waitAsync=undefined;'],['chrome','Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36','']]) {
    Object.defineProperty(globalThis,'navigator',{value:{userAgent},configurable:true});
    assert.equal((await import('../src/firefox.js?' + name)).enginePrelude,prelude);
  }
});
