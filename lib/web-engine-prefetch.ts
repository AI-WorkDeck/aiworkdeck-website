// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Warm the browser cache with the web editor engine before a visitor opens /web (POLISH W6 step 4).
 * Only on clear intent (the web-version paragraph scrolled into view, or the link hovered/focused),
 * never on Save-Data or slow connections (~70 MB), and disabled when WEB_ASSET_ORIGIN is set so
 * site-wide CSP (`default-src 'self'`) is never widened or violated by cross-origin link prefetch.
 */
export const WEB_ENGINE_PREFETCH_URLS = [
    '/web/editor/lowa/soffice.wasm',
    '/web/editor/lowa/soffice.data',
    '/web/editor/compressed/cjk.ttc',
] as const;

export function resolvePrefetchUrls(
    assetOrigin = '',
    urls: readonly string[] = WEB_ENGINE_PREFETCH_URLS,
): string[] {
    if (assetOrigin) return [];
    return [...urls];
}

type Connection = { saveData?: boolean; effectiveType?: string } | undefined;

export function shouldPrefetchWebEngine(connection: Connection, assetOrigin = ''): boolean {
    if (assetOrigin) return false;
    if (!connection) return true;
    if (connection.saveData) return false;
    return !['slow-2g', '2g', '3g'].includes(connection.effectiveType ?? '');
}
