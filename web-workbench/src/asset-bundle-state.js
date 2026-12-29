// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Same-origin trusted asset-bundle metadata configured at Vite build time.
// Plain ES module with zero Node/Vite dependencies so direct `node --test`
// imports of editor.js / late-fonts.js work without a bundler.

const SAFE_SET_ID_RE = /^[A-Za-z0-9._-]+$/;
const VERSIONED_LOWA_RE = /\/web\/editor\/lowa\/([^/?#]+)\/?$/;
const LEGACY_LOWA_RE = /\/web\/editor\/lowa\/?$/;
const REQUIRED_ENGINE_FILES = ['soffice.wasm', 'soffice.data', 'soffice.js', 'soffice.data.js.metadata'];
const PROGRESS_KEYS = ['soffice.wasm', 'soffice.data', 'cjk.ttc', 'cjk-serif.otf', 'cjk-kai.ttf', 'cjk-fangsong.ttf'];

let currentBundle = {
  version: 1,
  setId: '',
  engineVersion: '',
  lowaDir: '/web/editor/lowa/',
  compressedDir: '/web/editor/compressed/',
  files: {},
};

export function configureAssetBundle(bundle) {
  if (bundle && typeof bundle === 'object') {
    currentBundle = bundle;
  }
}

export function getAssetBundle() {
  return currentBundle;
}

function isSafeSetId(setId) {
  return typeof setId === 'string' && SAFE_SET_ID_RE.test(setId) && !setId.startsWith('.');
}

function lowaPathname(lowaUrl) {
  if (typeof lowaUrl !== 'string' || !lowaUrl.trim()) return '';
  try {
    return new URL(lowaUrl, 'https://same-origin.invalid').pathname;
  } catch {
    return '';
  }
}

export function validateAssetBundleDescriptor(candidate, expectedSetId) {
  if (!candidate || typeof candidate !== 'object') {
    throw Object.assign(new Error('Invalid asset bundle descriptor'), { code: 'ASSET_SET_MISMATCH' });
  }
  if (candidate.version !== 1) {
    throw Object.assign(new Error(`Unsupported asset bundle version: ${candidate.version}`), { code: 'ASSET_SET_MISMATCH' });
  }
  if (candidate.setId !== expectedSetId) {
    throw Object.assign(new Error(`Asset bundle setId mismatch: ${candidate.setId} != ${expectedSetId}`), { code: 'ASSET_SET_MISMATCH' });
  }
  if (candidate.lowaDir !== `/web/editor/lowa/${expectedSetId}/`) {
    throw Object.assign(new Error(`Invalid asset bundle lowaDir: ${candidate.lowaDir}`), { code: 'ASSET_SET_MISMATCH' });
  }
  if (candidate.compressedDir !== `/web/editor/compressed/${expectedSetId}/`) {
    throw Object.assign(new Error(`Invalid asset bundle compressedDir: ${candidate.compressedDir}`), { code: 'ASSET_SET_MISMATCH' });
  }
  if (!candidate.files || typeof candidate.files !== 'object') {
    throw Object.assign(new Error('Missing asset bundle files'), { code: 'ASSET_SET_MISMATCH' });
  }
  for (const name of REQUIRED_ENGINE_FILES) {
    if (!candidate.files[name]) {
      throw Object.assign(new Error(`Incomplete asset bundle descriptor: missing ${name}`), { code: 'ASSET_SET_MISMATCH' });
    }
  }
  return candidate;
}

export function bootProgressSizesFromBundle(bundle, fallbackSizes) {
  const files = bundle?.files;
  if (!files || typeof files !== 'object') return fallbackSizes;
  const resolved = {};
  for (const key of PROGRESS_KEYS) {
    const size = files[key]?.decodedBytes;
    if (!Number.isSafeInteger(size) || size <= 0) return fallbackSizes;
    resolved[key] = size;
  }
  return resolved;
}

/**
 * Ensures the active asset bundle inside the editor iframe matches the shell's
 * requested release set (?set=... and ?lowa=...).
 * - Normal same-release boot: returns embedded bundle with 0 extra requests.
 * - Cross-release boot (e.g. open old shell tab A loading newly deployed editor.html B,
 *   or open tab B loading rolled-back editor.html A): loads the trusted SAME-ORIGIN
 *   descriptor `/web/editor/lowa/<setId>/bundle.json` and switches the active bundle
 *   so engine, data, JS, metadata, fonts, and SHA-256 checks stay 100% bound to one set.
 * - Pre-versioned legacy shell (?lowa=/web/editor/lowa/ with no ?set=): switches
 *   compressedDir to legacy `/web/editor/compressed/` so it does not mix generations.
 * - Missing or mismatched descriptor: rejects explicitly (never mixes two sets).
 */
export async function syncRequestedAssetBundle(
  requestedSetId,
  lowaUrl = '',
  { fetchImpl = globalThis.fetch } = {},
) {
  const pathname = lowaPathname(lowaUrl);
  const explicitSet = typeof requestedSetId === 'string' ? requestedSetId.trim() : '';
  const lowaSetMatch = pathname ? VERSIONED_LOWA_RE.exec(pathname) : null;
  const lowaSet = lowaSetMatch ? lowaSetMatch[1] : '';

  if (explicitSet && lowaSet && explicitSet !== lowaSet) {
    throw Object.assign(
      new Error(`Conflicting asset set parameters: set=${explicitSet} vs lowa=${lowaSet}`),
      { code: 'ASSET_SET_MISMATCH' },
    );
  }
  if (explicitSet && pathname && !lowaSet) {
    throw Object.assign(
      new Error(`Unversioned lowa URL ${pathname} conflicts with requested set=${explicitSet}`),
      { code: 'ASSET_SET_MISMATCH' },
    );
  }

  const targetSet = explicitSet || lowaSet;
  if (!targetSet) {
    if (pathname && LEGACY_LOWA_RE.test(pathname) && currentBundle.setId) {
      const legacy = {
        version: 1,
        setId: '',
        engineVersion: '',
        lowaDir: '/web/editor/lowa/',
        compressedDir: '/web/editor/compressed/',
        files: {},
      };
      configureAssetBundle(legacy);
      return legacy;
    }
    return currentBundle;
  }

  if (!isSafeSetId(targetSet)) {
    throw Object.assign(new Error(`Invalid requested asset setId: ${targetSet}`), { code: 'ASSET_SET_MISMATCH' });
  }
  if (targetSet === currentBundle.setId) {
    return currentBundle;
  }

  if (typeof fetchImpl !== 'function') {
    throw Object.assign(new Error(`Cannot fetch asset bundle descriptor for set ${targetSet}`), { code: 'ASSET_SET_MISMATCH' });
  }
  const descriptorUrl = `/web/editor/lowa/${encodeURIComponent(targetSet)}/bundle.json`;
  const res = await fetchImpl(descriptorUrl, { credentials: 'same-origin', cache: 'no-cache' });
  if (!res?.ok) {
    throw Object.assign(
      new Error(`Asset bundle descriptor unavailable for set ${targetSet} (HTTP ${res?.status ?? 'error'})`),
      { code: 'ASSET_SET_MISMATCH' },
    );
  }
  const loaded = validateAssetBundleDescriptor(await res.json(), targetSet);
  configureAssetBundle(loaded);
  return loaded;
}
