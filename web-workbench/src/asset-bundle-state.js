// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Same-origin trusted asset-bundle metadata configured at Vite build time.
// Plain ES module with zero Node/Vite dependencies so direct `node --test`
// imports of editor.js / late-fonts.js work without a bundler.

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
