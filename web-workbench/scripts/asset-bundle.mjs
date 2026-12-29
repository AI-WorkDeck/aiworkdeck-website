// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Deterministic release-set identity binding engine (wasm, data, js, metadata)
// and bundled CJK fonts into a single versioned/content-addressed URL set.
// Uses Node built-ins only so server-side verify/install scripts work without
// web-workbench/node_modules.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';

const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sha256Sri = (bytes) => 'sha256-' + createHash('sha256').update(bytes).digest('base64');

export const ENGINE_FILES = [
  'soffice.wasm',
  'soffice.data',
  'soffice.js',
  'soffice.data.js.metadata',
];

/**
 * Finds the manifest entry key for an engine file, supporting both legacy
 * unversioned keys (`lowa/soffice.wasm`) and versioned keys (`lowa/<ver>/soffice.wasm`
 * as used in engine upgrade PRs such as #370).
 */
export function engineManifestKey(manifest, fileName) {
  const files = manifest?.files || {};
  const direct = `lowa/${fileName}`;
  if (files[direct]) return direct;
  if (manifest?.engineVersion) {
    const versioned = `lowa/${manifest.engineVersion}/${fileName}`;
    if (files[versioned]) return versioned;
  }
  const suffix = `/${fileName}`;
  return Object.keys(files).find((k) => k.startsWith('lowa/') && k.endsWith(suffix)) || null;
}

/**
 * Lists bundled font filenames from asset-manifest.json (non-lowa/ entries).
 */
export function fontManifestNames(manifest) {
  return Object.keys(manifest?.files || {})
    .filter((k) => !k.startsWith('lowa/'))
    .sort();
}

/**
 * Computes a single URL-safe path segment `<engineVersion>-<12hex>` that changes
 * whenever ANY pinned engine file, encoding, or bundled font changes.
 */
export function computeAssetSetId(manifest) {
  const rawVersion = String(manifest?.engineVersion || 'bundle').trim();
  const safeVersion = rawVersion.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'bundle';
  const files = manifest?.files || {};
  const encodings = manifest?.encodings || {};
  const canonical = {
    engineVersion: rawVersion,
    encodings: Object.keys(encodings)
      .sort()
      .map((k) => [k, encodings[k]]),
    files: Object.keys(files)
      .sort()
      .map((k) => [k, files[k].bytes, files[k].sha256]),
  };
  const digest = sha256Hex(Buffer.from(JSON.stringify(canonical))).slice(0, 12);
  return `${safeVersion}-${digest}`;
}

export function assetBundlePaths(manifest) {
  const setId = computeAssetSetId(manifest);
  return {
    setId,
    lowaRel: `editor/lowa/${setId}/`,
    compressedRel: `editor/compressed/${setId}/`,
    lowaDir: `/web/editor/lowa/${setId}/`,
    compressedDir: `/web/editor/compressed/${setId}/`,
  };
}

/**
 * Builds the trusted asset-bundle integrity descriptor from source assets
 * (before or after copying into public/web).
 * - For `soffice.wasm` / `soffice.data` (br): records encoded + decoded length & SHA-256.
 * - For `soffice.js` / `soffice.data.js.metadata`: records exact length, SHA-256, and SRI.
 * - For bundled fonts: records decoded length & SHA-256 (plus encoded if provided).
 */
export async function computeAssetBundleFromSource(assetDir, manifest) {
  const paths = assetBundlePaths(manifest);
  const files = {};

  for (const name of ENGINE_FILES) {
    const key = engineManifestKey(manifest, name);
    const pin = key ? manifest.files[key] : null;
    if (!pin) throw Error(`Missing engine manifest pin: ${name}`);
    const filePath = path.join(assetDir, key);
    const raw = await fs.readFile(filePath);
    if (raw.length !== pin.bytes || sha256Hex(raw) !== pin.sha256) {
      throw Error(`Engine source pin mismatch: ${key}`);
    }
    if (manifest.encodings?.[name] === 'br') {
      const decoded = brotliDecompressSync(raw);
      files[name] = {
        encodedBytes: raw.length,
        encodedSha256: pin.sha256,
        decodedBytes: decoded.length,
        decodedSha256: sha256Hex(decoded),
      };
    } else {
      files[name] = {
        bytes: raw.length,
        sha256: pin.sha256,
        ...(name === 'soffice.js' ? { sri: sha256Sri(raw) } : {}),
      };
    }
  }

  for (const fontName of fontManifestNames(manifest)) {
    const pin = manifest.files[fontName];
    const decoded = await fs.readFile(path.join(assetDir, fontName));
    if (decoded.length !== pin.bytes || sha256Hex(decoded) !== pin.sha256) {
      throw Error(`Font source pin mismatch: ${fontName}`);
    }
    files[fontName] = {
      decodedBytes: decoded.length,
      decodedSha256: pin.sha256,
    };
  }

  return {
    version: 1,
    setId: paths.setId,
    engineVersion: String(manifest.engineVersion || ''),
    lowaDir: paths.lowaDir,
    compressedDir: paths.compressedDir,
    files,
  };
}

/**
 * Verifies `asset-bundle.json` inside a packaged `public/web` artifact directory
 * against `asset-manifest.json`, `representation-manifest.json`, and the actual
 * files on disk under `editor/lowa/<setId>/` and `editor/compressed/<setId>/`.
 */
export async function verifyAssetBundle(root, manifest) {
  const rawBundle = await fs.readFile(path.join(root, 'asset-bundle.json'), 'utf8');
  const bundle = JSON.parse(rawBundle);
  const expected = assetBundlePaths(manifest);
  if (
    bundle.version !== 1 ||
    bundle.setId !== expected.setId ||
    bundle.lowaDir !== expected.lowaDir ||
    bundle.compressedDir !== expected.compressedDir
  ) {
    throw Error(`Invalid asset-bundle.json identity (expected ${expected.setId})`);
  }

  const versionedRaw = await fs.readFile(path.join(root, expected.lowaRel, 'bundle.json'), 'utf8');
  if (versionedRaw !== rawBundle) {
    throw Error(`Versioned boot descriptor mismatch: ${expected.lowaRel}bundle.json != asset-bundle.json`);
  }

  const representations = JSON.parse(
    await fs.readFile(path.join(root, 'representation-manifest.json'), 'utf8'),
  );

  for (const name of ENGINE_FILES) {
    const key = engineManifestKey(manifest, name);
    const pin = key ? manifest.files[key] : null;
    const entry = bundle.files?.[name];
    if (!pin || !entry) throw Error(`Missing asset-bundle entry: ${name}`);
    const diskBytes = await fs.readFile(path.join(root, expected.lowaRel, name));
    if (diskBytes.length !== pin.bytes || sha256Hex(diskBytes) !== pin.sha256) {
      throw Error(`Versioned engine file mismatch: ${expected.lowaRel}${name}`);
    }
    if (manifest.encodings?.[name] === 'br') {
      if (entry.encodedBytes !== pin.bytes || entry.encodedSha256 !== pin.sha256) {
        throw Error(`Asset-bundle encoded hash mismatch: ${name}`);
      }
      if (!Number.isSafeInteger(entry.decodedBytes) || entry.decodedBytes <= 0 || !/^[a-f0-9]{64}$/.test(entry.decodedSha256 || '')) {
        throw Error(`Invalid asset-bundle decoded digest: ${name}`);
      }
      const decoded = brotliDecompressSync(diskBytes);
      if (decoded.length !== entry.decodedBytes || sha256Hex(decoded) !== entry.decodedSha256) {
        throw Error(`Asset-bundle decoded bytes mismatch: ${name}`);
      }
    } else {
      if (entry.bytes !== pin.bytes || entry.sha256 !== pin.sha256) {
        throw Error(`Asset-bundle wire hash mismatch: ${name}`);
      }
      if (name === 'soffice.js' && entry.sri !== sha256Sri(diskBytes)) {
        throw Error('Asset-bundle soffice.js SRI mismatch');
      }
    }
  }

  for (const fontName of fontManifestNames(manifest)) {
    const pin = manifest.files[fontName];
    const entry = bundle.files?.[fontName];
    const repKey = `${expected.compressedRel}${fontName}`;
    const rep = representations.files?.[repKey];
    if (!entry || !rep) throw Error(`Missing versioned font bundle entry: ${repKey}`);
    if (entry.decodedBytes !== pin.bytes || entry.decodedSha256 !== pin.sha256) {
      throw Error(`Asset-bundle font digest mismatch: ${fontName}`);
    }
    const encoded = await fs.readFile(path.join(root, repKey));
    if (encoded.length !== rep.encoded.bytes || sha256Hex(encoded) !== rep.encoded.sha256) {
      throw Error(`Versioned compressed font mismatch: ${repKey}`);
    }
  }

  return bundle;
}
