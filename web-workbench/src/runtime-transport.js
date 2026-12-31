// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {trackResourceResponse} from './load-progress.js';
import {
  CDN_CONNECT_TIMEOUT_MS,
  CDN_IDLE_TIMEOUT_MS,
  CDN_MIN_BYTES_PER_SEC,
  CDN_SLOW_WINDOW_MS,
  CDN_STREAM_STALL_TIMEOUT_MS,
  createCdnThroughputMonitor,
  fetchWithCdnTimeouts,
  isCrossOriginUrl,
  isVersionedWebAssetPath,
  verifyAssetBytes,
} from './asset-origin.js';
export {enginePrelude, isFirefox} from './firefox.js';
export {guardEvents} from './event-guard.js';

// Start consuming runtime bodies while the complete fonts load. The pinned runtime
// later consumes these results through its Emscripten hooks; no preload cache.
// For cross-origin CDN loads, enforce bounded connect + body-stall timeouts and
// cryptographic SHA-256 verification against the trusted same-origin asset bundle
// so stale/mismatched CDN files trigger an atomic whole-set fallback to same-origin.
export function startRuntimeTransport({
  baseUrl,
  onFatal = () => {},
  assetBundle = null,
  connectTimeoutMs = CDN_CONNECT_TIMEOUT_MS,
  idleTimeoutMs = CDN_IDLE_TIMEOUT_MS,
  streamStallTimeoutMs = CDN_STREAM_STALL_TIMEOUT_MS,
  slowWindowMs = CDN_SLOW_WINDOW_MS,
  minBytesPerSec = CDN_MIN_BYTES_PER_SEC,
  fetchImpl = undefined,
}) {
  const controller = new AbortController();
  const crossOrigin = isCrossOriginUrl(baseUrl);
  const bundleFiles = assetBundle?.files || null;
  let stopped = false, notified = false, compiled, data, scriptBytes, metadataBlobUrl;
  let rejectStopped;
  const stoppedPromise = new Promise((_, reject) => { rejectStopped = reject; });
  const unavailable = message => Object.assign(new Error(message), {code: 'RUNTIME_ASSET_UNAVAILABLE'});
  const onPageHide = () => dispose();
  const throughputMonitor = crossOrigin
    ? createCdnThroughputMonitor({
        windowMs: slowWindowMs,
        minBytesPerSec,
        idleTimeoutMs,
        connectTimeoutMs,
        onSlow: err => fail(err),
      })
    : null;
  function revokeBlobs() {
    if (metadataBlobUrl) {
      try { URL.revokeObjectURL(metadataBlobUrl); } catch { /* ignore */ }
      metadataBlobUrl = undefined;
    }
  }
  function stop(reason) {
    if (stopped) return;
    stopped = true;
    throughputMonitor?.dispose();
    controller.abort();
    compiled = undefined;
    data = undefined;
    scriptBytes = undefined;
    revokeBlobs();
    globalThis.removeEventListener?.('pagehide', onPageHide);
    rejectStopped(reason);
  }
  function fail(reason) {
    if (stopped) return;
    const error = unavailable('Required editor runtime could not load');
    error.cause = reason;
    stop(error);
    if (!notified) {
      notified = true;
      try { onFatal(error); } catch { /* A host observer must not create an unhandled rejection. */ }
    }
  }
  function dispose() { stop(new DOMException('Editor runtime disposed', 'AbortError')); }
  globalThis.addEventListener?.('pagehide', onPageHide, {once: true});

  async function response(name, allowedMimes, {requireBrotli = true, trackProgress = true} = {}) {
    if (crossOrigin) {
      let pathname = '';
      try { pathname = new URL(baseUrl + name).pathname; } catch { pathname = ''; }
      if (!isVersionedWebAssetPath(pathname)) {
        throw unavailable('Refusing unversioned CDN runtime path: ' + name);
      }
    }
    const doFetch = fetchImpl || globalThis.fetch;
    const expectedEntry = bundleFiles?.[name];
    const wireScale = requireBrotli
      && Number.isSafeInteger(expectedEntry?.encodedBytes)
      && Number.isSafeInteger(expectedEntry?.decodedBytes)
      && expectedEntry.encodedBytes > 0
      && expectedEntry.decodedBytes > 0
      ? expectedEntry.encodedBytes / expectedEntry.decodedBytes
      : 0;
    const result = crossOrigin
      ? await fetchWithCdnTimeouts(
          baseUrl + name,
          {credentials: 'same-origin', signal: controller.signal},
          {
            connectTimeoutMs,
            idleTimeoutMs,
            streamStallTimeoutMs,
            slowWindowMs,
            minBytesPerSec,
            wireScale,
            expectedDecodedBytes: expectedEntry?.decodedBytes || 0,
            throughputMonitor,
            fetchImpl: doFetch,
          },
        )
      : await doFetch(baseUrl + name, {credentials: 'same-origin', signal: controller.signal});
    const contentType = result.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || '';
    const mimeList = Array.isArray(allowedMimes) ? allowedMimes : [allowedMimes];
    // Require exact HTTP 200 (rejecting 614, 204, 206, 4xx, 5xx) and pinned Brotli
    // representations. Fail explicitly on invalid delivery; never retry a 162 MB raw WASM.
    if (stopped || result.status !== 200
      || (requireBrotli && result.headers.get('content-encoding')?.trim().toLowerCase() !== 'br')
      || !mimeList.includes(contentType)) {
      void result.body?.cancel().catch(() => {});
      throw unavailable('Invalid editor runtime response: ' + name);
    }
    return trackProgress ? trackResourceResponse(result, name) : result;
  }

  const wasmTask = (async () => {
    const result = await response('soffice.wasm', 'application/wasm');
    let value;
    if (crossOrigin && bundleFiles?.['soffice.wasm']) {
      const buf = await result.arrayBuffer();
      if (stopped) return;
      await verifyAssetBytes(buf, bundleFiles['soffice.wasm'], 'soffice.wasm');
      if (stopped) return;
      value = await WebAssembly.compile(buf);
    } else {
      value = await WebAssembly.compileStreaming(result);
    }
    if (!stopped) compiled = value;
  })();

  const dataTask = (async () => {
    const result = await response('soffice.data', 'application/octet-stream');
    const value = await result.arrayBuffer();
    if (!value.byteLength) throw unavailable('Empty editor runtime package');
    if (crossOrigin && bundleFiles?.['soffice.data']) {
      await verifyAssetBytes(value, bundleFiles['soffice.data'], 'soffice.data');
    }
    if (!stopped) data = value;
  })();

  const tasks = [wasmTask, dataTask];

  if (crossOrigin && bundleFiles?.['soffice.js']) {
    tasks.push((async () => {
      const result = await response(
        'soffice.js',
        ['application/javascript', 'text/javascript', 'application/x-javascript'],
        {requireBrotli: false, trackProgress: false},
      );
      const value = await result.arrayBuffer();
      if (stopped) return;
      await verifyAssetBytes(value, bundleFiles['soffice.js'], 'soffice.js');
      if (!stopped) scriptBytes = value;
    })());
  }

  if (crossOrigin && bundleFiles?.['soffice.data.js.metadata']) {
    tasks.push((async () => {
      const result = await response(
        'soffice.data.js.metadata',
        ['application/json', 'application/octet-stream'],
        {requireBrotli: false, trackProgress: false},
      );
      const value = await result.arrayBuffer();
      if (stopped) return;
      await verifyAssetBytes(value, bundleFiles['soffice.data.js.metadata'], 'soffice.data.js.metadata');
      if (!stopped && typeof URL?.createObjectURL === 'function' && typeof Blob === 'function') {
        metadataBlobUrl = URL.createObjectURL(new Blob([value], {type: 'application/json'}));
      }
    })());
  }

  const ready = Promise.race([Promise.all(tasks), stoppedPromise])
    .then(() => undefined).catch(error => { fail(error); throw error; });
  // Fonts may still be downloading when runtime delivery fails. Observe now,
  // report via onFatal, and leave ready rejected for the boot gate as well.
  void ready.catch(() => {});

  return {
    ready,
    dispose,
    throughputMonitor,
    getMetadataUrl() { return stopped ? null : (metadataBlobUrl || null); },
    getScriptBytes() { return stopped ? null : (scriptBytes || null); },
    getScriptSri() { return bundleFiles?.['soffice.js']?.sri || ''; },
    hooks: {
      instantiateWasm(imports, receive) {
        if (stopped || !compiled) { fail(unavailable('Runtime compilation unavailable')); return {}; }
        const module = compiled;
        compiled = undefined;
        // Promise.resolve also catches synchronous invalid-import failures.
        void Promise.resolve().then(() => WebAssembly.instantiate(module, imports))
          .then(instance => { if (!stopped) receive(instance, module); }).catch(fail);
        return {};
      },
      getPreloadedPackage(name, size) {
        if (stopped || typeof name !== 'string' || !/(^|\/)soffice\.data$/.test(name)
          || !Number.isSafeInteger(size) || size <= 0 || !data || data.byteLength !== size) {
          const error = unavailable('Editor runtime package mismatch');
          fail(error);
          throw error;
        }
        const bytes = data;
        data = undefined; // The native package loader now owns the decoded bytes.
        return bytes;
      },
    },
  };
}
