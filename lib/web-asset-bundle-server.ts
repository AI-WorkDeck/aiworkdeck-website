// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import { assetBundlePaths, fontManifestNames } from '@/web-workbench/scripts/asset-bundle.mjs';
import { getWebAssetOrigin } from './web-asset-origin';

let cachedUrls: string[] | null = null;

/**
 * Server-only helper resolving the current versioned same-origin prefetch URLs
 * from `web-workbench/asset-manifest.json`. Returns `[]` whenever `WEB_ASSET_ORIGIN`
 * is enabled (site-wide CSP stays strict `default-src 'self'`; no cross-origin prefetch).
 */
export function getServerWebPrefetchUrls(assetOrigin = getWebAssetOrigin()): string[] {
    if (assetOrigin) return [];
    if (!cachedUrls) {
        const manifest = JSON.parse(
            fs.readFileSync(path.join(process.cwd(), 'web-workbench/asset-manifest.json'), 'utf8'),
        );
        const { lowaDir, compressedDir } = assetBundlePaths(manifest);
        const sansFont = fontManifestNames(manifest).find(name => name === 'cjk.ttc' || name.startsWith('cjk-sans')) || 'cjk.ttc';
        cachedUrls = [
            `${lowaDir}soffice.wasm`,
            `${lowaDir}soffice.data`,
            `${compressedDir}${sansFont}`,
        ];
    }
    return [...cachedUrls];
}
