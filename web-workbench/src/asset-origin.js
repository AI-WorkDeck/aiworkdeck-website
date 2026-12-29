// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
export const ASSET_ORIGIN_COOKIE = 'awd_web_asset_origin';
export const ASSET_ORIGIN_TIMING = 'awd-asset-origin';

/** CDN connect / response-header deadline (ms). Same-origin loads keep their longer default budget. */
export const CDN_CONNECT_TIMEOUT_MS = 8000;
/** CDN no-progress body stall deadline (ms) between incoming chunks while reading response body. */
export const CDN_IDLE_TIMEOUT_MS = 8000;
/**
 * CDN tumbling throughput-measurement window (ms) and minimum wire-equivalent rate (B/s).
 * Rationale (web-cdn-intl-20261229/report.md & overseas-speed-report.md):
 * - Cold-L2 CDN origin-pull trickle measured 7-15 KB/s wire (51-108 min for 45.46 MB wasm).
 * - Direct-to-origin baseline measured 21-121 KB/s wire; falling back when CDN is >= 21 KB/s
 *   would not beat origin and could false-trigger on slow 512 kbps-1 Mbps user connections.
 * - Requiring >= 20 KB/s (200 KB wire-equivalent per 10 s tumbling window, normalizing Brotli
 *   decompressed stream chunks back to wire bytes) aborts 7-15 KB/s cold-L2 trickles within
 *   10-20 s (including mid-stream drops after an initial partial-cache burst) while leaving
 *   >= 21 KB/s slow networks untouched.
 */
export const CDN_SLOW_WINDOW_MS = 10000;
export const CDN_MIN_BYTES_PER_SEC = 20 * 1024;
/** CDN outer boot watchdog (ms) if no progress or boot milestone advances (e.g. script tag stall). */
export const CDN_BOOT_STALL_TIMEOUT_MS = 12000;

const VERSIONED_WEB_ASSET_RE = /^\/web\/editor\/(?:lowa|compressed)\/([A-Za-z0-9][A-Za-z0-9._-]*)\/(?:([^/?#]+))?$/;
const NEVER_CDN_FILES = new Set(['bundle.json', '.encodings.json']);

/**
 * Returns true ONLY for strictly versioned `/web/editor/lowa/<setId>/...` or
 * `/web/editor/compressed/<setId>/...` paths (excluding same-origin descriptors).
 * Unversioned paths MUST NEVER be routed to a CDN origin.
 */
export function isVersionedWebAssetPath(pathname) {
  if (typeof pathname !== 'string' || !pathname) return false;
  const match = VERSIONED_WEB_ASSET_RE.exec(pathname);
  if (!match) return false;
  const [, setId, fileName] = match;
  if (!setId || setId === '.' || setId === '..') return false;
  if (fileName && NEVER_CDN_FILES.has(fileName)) return false;
  return true;
}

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
  if (!assetOrigin || !isVersionedWebAssetPath(pathname)) return pathname;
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
 * Fetches a CDN resource with three bounded deadlines:
 * 1. `connectTimeoutMs`: aborts if response headers do not arrive in time.
 * 2. `idleTimeoutMs`: aborts and errors the wrapped ReadableStream if no new
 *    body bytes arrive within `idleTimeoutMs` while consuming the response body.
 * 3. `slowWindowMs` + `minBytesPerSec`: tumbling window check on wire-equivalent
 *    throughput so a 7-15 KB/s trickle that keeps resetting the idle timer still
 *    aborts (`CDN_SLOW_TIMEOUT`) and falls back to same-origin.
 */
export async function fetchWithCdnTimeouts(
  url,
  init = {},
  {
    connectTimeoutMs = CDN_CONNECT_TIMEOUT_MS,
    idleTimeoutMs = CDN_IDLE_TIMEOUT_MS,
    slowWindowMs = CDN_SLOW_WINDOW_MS,
    minBytesPerSec = CDN_MIN_BYTES_PER_SEC,
    wireScale = 0,
    expectedDecodedBytes = 0,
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

  const useIdle = idleTimeoutMs > 0;
  const useSlow = slowWindowMs > 0 && minBytesPerSec > 0;
  if (!res || res.status !== 200 || !res.body || (!useIdle && !useSlow)) {
    cleanupParent();
    return res;
  }

  // Fetch API streams yield decompressed bytes when Content-Encoding: br is set.
  // Normalize decoded chunk counts back to wire-equivalent bytes so a 10 KB/s wire
  // trickle on a 3.5x Brotli WASM file (~35 KB/s decoded) is accurately detected.
  let effectiveWireScale = 1;
  if (Number.isFinite(wireScale) && wireScale > 0 && wireScale <= 1) {
    effectiveWireScale = wireScale;
  } else if (
    res.headers?.get?.('content-encoding')?.trim().toLowerCase() === 'br'
    && Number.isSafeInteger(expectedDecodedBytes)
    && expectedDecodedBytes > 0
  ) {
    const contentLength = Number(res.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > 0 && contentLength <= expectedDecodedBytes) {
      effectiveWireScale = contentLength / expectedDecodedBytes;
    }
  }
  const minWindowBytes = useSlow ? (minBytesPerSec * slowWindowMs) / 1000 : 0;

  const reader = res.body.getReader();
  let idleTimer = null;
  let slowTimer = null;
  let windowWireBytes = 0;
  let finished = false;
  let activeStreamCtrl = null;

  const clearTimers = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (slowTimer) {
      clearInterval(slowTimer);
      slowTimer = null;
    }
  };
  const abortStream = (err) => {
    if (finished) return;
    finished = true;
    clearTimers();
    reqCtrl.abort(err);
    try { activeStreamCtrl?.error(err); } catch { /* stream already closed/errored */ }
    void reader.cancel(err).catch(() => {});
    cleanupParent();
  };
  const armIdle = () => {
    if (!useIdle) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      abortStream(makeTimeoutError('CDN_STALL_TIMEOUT', url));
    }, idleTimeoutMs);
  };
  const armSlow = () => {
    if (!useSlow) return;
    slowTimer = setInterval(() => {
      if (finished) return;
      if (windowWireBytes < minWindowBytes) {
        abortStream(makeTimeoutError('CDN_SLOW_TIMEOUT', url));
        return;
      }
      windowWireBytes = 0;
    }, slowWindowMs);
  };

  const stream = new ReadableStream({
    start(streamCtrl) {
      activeStreamCtrl = streamCtrl;
      armIdle();
      armSlow();
    },
    async pull(streamCtrl) {
      activeStreamCtrl = streamCtrl;
      try {
        const { done, value } = await reader.read();
        if (finished) return;
        if (done) {
          finished = true;
          clearTimers();
          cleanupParent();
          try { reader.releaseLock(); } catch { /* ignore */ }
          streamCtrl.close();
          return;
        }
        if (value && value.byteLength > 0) {
          windowWireBytes += value.byteLength * effectiveWireScale;
          armIdle();
        }
        streamCtrl.enqueue(value);
      } catch (err) {
        if (!finished) {
          finished = true;
          clearTimers();
          cleanupParent();
          try { reader.releaseLock(); } catch { /* ignore */ }
          streamCtrl.error(err);
        }
      }
    },
    async cancel(reason) {
      finished = true;
      clearTimers();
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
 * Synchronously reads runtime CDN origin delivered on the /web navigation document
 * via Server-Timing (`awd-asset-origin;desc="<origin>"`), falling back to the
 * non-HttpOnly `awd_web_asset_origin` cookie when Server-Timing is unavailable.
 * Makes ZERO network requests and adds ZERO startup wait (especially when empty).
 */
export function readAssetOrigin({
  performanceImpl = globalThis.performance,
  cookie = typeof document !== 'undefined' ? document.cookie : '',
  currentOrigin = globalThis.location?.origin || '',
} = {}) {
  try {
    const nav = performanceImpl?.getEntriesByType?.('navigation')?.[0];
    const timings = nav?.serverTiming;
    if (timings && typeof timings[Symbol.iterator] === 'function') {
      for (const entry of timings) {
        if (entry?.name === ASSET_ORIGIN_TIMING) {
          return normalizeAssetOrigin(entry.description || '', currentOrigin);
        }
      }
    }
  } catch { /* ignore unsupported PerformanceServerTiming */ }
  if (typeof cookie === 'string' && cookie) {
    for (const part of cookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      if (part.slice(0, idx).trim() !== ASSET_ORIGIN_COOKIE) continue;
      try {
        return normalizeAssetOrigin(decodeURIComponent(part.slice(idx + 1).trim()), currentOrigin);
      } catch {
        return '';
      }
    }
  }
  return '';
}

/**
 * Reads runtime CDN origin from /api/web/asset-config with a short timeout.
 * Kept for explicit diagnostic/fallback use; normal /web startup uses synchronous
 * readAssetOrigin() so empty-switch boots make zero /api/web/asset-config requests.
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
