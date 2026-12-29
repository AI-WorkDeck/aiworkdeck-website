// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** CDN connect / response-header deadline (ms). Same-origin loads keep their longer default budget. */
export const CDN_CONNECT_TIMEOUT_MS = 8000;
/** CDN no-progress body stall deadline (ms) between incoming chunks while reading response body. */
export const CDN_IDLE_TIMEOUT_MS = 8000;
/** CDN outer boot watchdog (ms) if no progress or boot milestone advances (e.g. script tag stall). */
export const CDN_BOOT_STALL_TIMEOUT_MS = 12000;

function isLoopbackOrigin(origin) {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    return u.protocol === 'http:' && LOOPBACK_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Returns true when `url` targets an HTTP(S) origin different from `currentOrigin`.
 */
export function isCrossOriginUrl(url, currentOrigin = globalThis.location?.origin || '') {
  if (typeof url !== 'string' || !url) return false;
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return !currentOrigin || parsed.origin !== currentOrigin;
  } catch {
    return false;
  }
}

/**
 * Validates an optional CDN origin for heavy /web/editor/* static assets.
 * Returns '' (same-origin) when empty, invalid, insecure, or equal to the current page origin.
 */
export function normalizeAssetOrigin(raw, currentOrigin = globalThis.location?.origin || '') {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  const allowLoopback = isLoopbackOrigin(currentOrigin) && LOOPBACK_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && allowLoopback)) return '';
  if (parsed.username || parsed.password) return '';
  if (parsed.pathname !== '/' && parsed.pathname !== '') return '';
  if (parsed.search || parsed.hash) return '';
  if (currentOrigin && parsed.origin === currentOrigin) return '';
  return parsed.origin;
}

export function webEditorAssetUrl(pathname, assetOrigin = '') {
  if (!assetOrigin || !pathname.startsWith('/web/')) return pathname;
  return assetOrigin + pathname;
}

function makeTimeoutError(code, url) {
  return Object.assign(new Error(`${code}: ${url}`), { code });
}

/**
 * Computes lowercase 64-char hex SHA-256 of an ArrayBuffer or TypedArray via WebCrypto.
 */
export async function sha256Hex(input) {
  const view = input instanceof ArrayBuffer
    ? new Uint8Array(input)
    : ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', view);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

/**
 * Verifies exact byte length and SHA-256 digest against a trusted same-origin bundle entry.
 * Accepts either `{ decodedBytes, decodedSha256 }` or `{ bytes, sha256 }`.
 */
export async function verifyAssetBytes(input, expected, label = 'asset') {
  if (!expected || typeof expected !== 'object') return;
  const expectedBytes = Number.isSafeInteger(expected.decodedBytes) ? expected.decodedBytes : expected.bytes;
  const expectedSha = expected.decodedSha256 || expected.sha256;
  const actualLength = input?.byteLength ?? input?.length ?? -1;
  if (Number.isSafeInteger(expectedBytes) && actualLength !== expectedBytes) {
    throw Object.assign(
      new Error(`Asset byte length mismatch for ${label}: got ${actualLength}, expected ${expectedBytes}`),
      { code: 'ASSET_INTEGRITY_MISMATCH' },
    );
  }
  if (typeof expectedSha === 'string' && expectedSha.length === 64) {
    const actualSha = await sha256Hex(input);
    if (actualSha !== expectedSha) {
      throw Object.assign(
        new Error(`Asset SHA-256 mismatch for ${label}`),
        { code: 'ASSET_INTEGRITY_MISMATCH' },
      );
    }
  }
}

/**
 * Fetches a CDN resource with two bounded deadlines:
 * 1. `connectTimeoutMs`: aborts if response headers do not arrive in time.
 * 2. `idleTimeoutMs`: aborts and errors the wrapped ReadableStream if no new
 *    body bytes arrive within `idleTimeoutMs` while consuming the response body.
 */
export async function fetchWithCdnTimeouts(
  url,
  init = {},
  {
    connectTimeoutMs = CDN_CONNECT_TIMEOUT_MS,
    idleTimeoutMs = CDN_IDLE_TIMEOUT_MS,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const reqCtrl = new AbortController();
  const parentSignal = init?.signal;
  let onParentAbort = null;
  const cleanupParent = () => {
    if (parentSignal && onParentAbort) {
      parentSignal.removeEventListener('abort', onParentAbort);
      onParentAbort = null;
    }
  };
  if (parentSignal) {
    if (parentSignal.aborted) {
      reqCtrl.abort(parentSignal.reason);
    } else {
      onParentAbort = () => reqCtrl.abort(parentSignal.reason);
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  let connectTimedOut = false;
  const connectTimer = connectTimeoutMs > 0
    ? setTimeout(() => {
        connectTimedOut = true;
        reqCtrl.abort(makeTimeoutError('CDN_CONNECT_TIMEOUT', url));
      }, connectTimeoutMs)
    : null;

  let res;
  try {
    res = await fetchImpl(url, { ...init, signal: reqCtrl.signal });
  } catch (err) {
    if (connectTimer) clearTimeout(connectTimer);
    cleanupParent();
    if (connectTimedOut) throw makeTimeoutError('CDN_CONNECT_TIMEOUT', url);
    throw err;
  }
  if (connectTimer) clearTimeout(connectTimer);

  if (!res || !res.ok || !res.body || !(idleTimeoutMs > 0)) {
    cleanupParent();
    return res;
  }

  const reader = res.body.getReader();
  let idleTimer = null;
  let finished = false;
  let activeStreamCtrl = null;

  const clearIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };
  const armIdle = () => {
    clearIdle();
    idleTimer = setTimeout(() => {
      if (finished) return;
      finished = true;
      const err = makeTimeoutError('CDN_STALL_TIMEOUT', url);
      reqCtrl.abort(err);
      try { activeStreamCtrl?.error(err); } catch { /* stream already closed/errored */ }
      void reader.cancel(err).catch(() => {});
      cleanupParent();
    }, idleTimeoutMs);
  };

  const stream = new ReadableStream({
    start(streamCtrl) {
      activeStreamCtrl = streamCtrl;
      armIdle();
    },
    async pull(streamCtrl) {
      activeStreamCtrl = streamCtrl;
      try {
        const { done, value } = await reader.read();
        if (finished) return;
        if (done) {
          finished = true;
          clearIdle();
          cleanupParent();
          try { reader.releaseLock(); } catch { /* ignore */ }
          streamCtrl.close();
          return;
        }
        if (value && value.byteLength > 0) armIdle();
        streamCtrl.enqueue(value);
      } catch (err) {
        if (!finished) {
          finished = true;
          clearIdle();
          cleanupParent();
          try { reader.releaseLock(); } catch { /* ignore */ }
          streamCtrl.error(err);
        }
      }
    },
    async cancel(reason) {
      finished = true;
      clearIdle();
      cleanupParent();
      try { await reader.cancel(reason); } catch { /* ignore */ }
      try { reader.releaseLock(); } catch { /* ignore */ }
    },
  }, { highWaterMark: 0 });

  return new Response(stream, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

/**
 * Reads runtime CDN origin from /api/web/asset-config with a short timeout.
 * Any network/parse error fails safe to '' (same-origin).
 */
export async function fetchAssetOrigin({
  fetchImpl = globalThis.fetch,
  timeoutMs = 1500,
  currentOrigin = globalThis.location?.origin || '',
} = {}) {
  if (typeof fetchImpl !== 'function') return '';
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl('/api/web/asset-config', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res?.ok) return '';
    const data = await res.json();
    return normalizeAssetOrigin(data?.assetOrigin, currentOrigin);
  } catch {
    return '';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Boots an editor session using `assetOrigin`, and if booting with a cross-origin CDN
 * fails (e.g. CDN traffic cap auto-stopped the domain, 403/503, connect/stall timeout,
 * integrity mismatch, or network error), automatically destroys the failed iframe and
 * retries the entire set once on same-origin ('') so users can still open documents.
 */
export async function bootWithAssetFallback({ assetOrigin = '', startSession, onFallback = () => {} }) {
  const first = startSession(assetOrigin);
  try {
    await first.ready;
    return { session: first, assetOrigin, fellBack: false };
  } catch (error) {
    if (!assetOrigin) throw error;
    first.releaseFrame?.();
    onFallback(error);
    const retry = startSession('');
    await retry.ready;
    return { session: retry, assetOrigin: '', fellBack: true };
  }
}
