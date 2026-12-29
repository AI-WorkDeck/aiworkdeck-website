// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Single nullable origin switch for heavy /web/editor/* static assets (LOWA engine + Brotli fonts).
 * Unversioned URLs must keep browser Cache-Control: no-cache (304 revalidation); only versioned/hashed URLs may use long-term browser caching.
 *
 * Set `WEB_ASSET_ORIGIN` in server `.env.local` (for example `https://cdn.example.com`) to serve heavy
 * static assets from a CDN subdomain; leave empty or unset to serve 100% same-origin (instant rollback).
 * Works identically for mainland CN (Aliyun CDN) and international (R2 / CDN) deployments.
 */

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function parseWebAssetOrigin(
  raw: string | undefined | null,
  options: { allowLoopbackHttp?: boolean } = {},
): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  const allowHttp = options.allowLoopbackHttp === true && LOOPBACK_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && allowHttp)) return '';
  if (parsed.username || parsed.password) return '';
  if (parsed.pathname !== '/' && parsed.pathname !== '') return '';
  if (parsed.search || parsed.hash) return '';
  return parsed.origin;
}

export function getWebAssetOrigin(): string {
  return parseWebAssetOrigin(process.env.WEB_ASSET_ORIGIN, {
    allowLoopbackHttp: process.env.NODE_ENV !== 'production',
  });
}

export function webAssetUrl(pathname: string, assetOrigin = getWebAssetOrigin()): string {
  if (!assetOrigin || !pathname.startsWith('/web/')) return pathname;
  return `${assetOrigin}${pathname}`;
}

export function webShellCsp(assetOrigin = getWebAssetOrigin()): string {
  const connectSrc = assetOrigin ? `'self' blob: ${assetOrigin}` : `'self' blob:`;
  return `default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connectSrc}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

export function webEditorCsp(assetOrigin = getWebAssetOrigin()): string {
  const scriptSrc = assetOrigin
    ? `'self' 'unsafe-inline' 'unsafe-eval' ${assetOrigin}`
    : `'self' 'unsafe-inline' 'unsafe-eval'`;
  const connectSrc = assetOrigin ? `'self' blob: ${assetOrigin}` : `'self' blob:`;
  return `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connectSrc}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}
