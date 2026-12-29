// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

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
 * fails (e.g. CDN traffic cap auto-stopped the domain, 403/503, or network error),
 * automatically retries once on same-origin ('') so users can still open documents.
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
