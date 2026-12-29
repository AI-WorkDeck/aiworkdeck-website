#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Read-only checks; no AI request, credentials, or user documents.
set -euo pipefail
host="${1:?host}"; ip="${2:?origin IP}"; revision="${3:?git SHA}"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
for page in /web /web/ /web/editor/editor.html; do
  curl --fail --silent --show-error --location --max-redirs 5 --cookie awd_site=intl --max-time 30 --resolve "$host:443:$ip" \
    -D "$scratch/headers" -o "$scratch/body" "https://$host$page"
  node - "$scratch/headers" <<'NODE'
const fs = require('node:fs');
const headers = fs.readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n\r?\n/).at(-1).toLowerCase();
for (const [name, value] of [['cross-origin-opener-policy','same-origin'], ['cross-origin-embedder-policy','require-corp']]) {
  if (!new RegExp('^' + name + ':\\s*' + value + '\\s*$', 'm').test(headers)) throw Error('Missing isolation header: ' + name);
}
if (!/^http\/[^ ]+ 200\b/m.test(headers)) throw Error('Final Web response failed');
NODE
done
curl --fail --silent --show-error --location --max-redirs 5 --cookie awd_site=intl --max-time 30 --resolve "$host:443:$ip" \
  "https://$host/web/release-manifest.json" -o "$scratch/manifest"
node - "$scratch/manifest" "$revision" <<'NODE'
const manifest = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
if (manifest.revision !== process.argv[3]) throw Error('Wrong Web release served');
NODE
# The paths come from the served release itself: a rollback may bring back one whose engine address had no version.
assets=$(node - "$scratch/manifest" <<'NODE'
const {files = {}, engineVersion} = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
for (const asset of ['soffice.wasm', 'soffice.data']) {
  const listed = Object.keys(files).filter(name => /^editor\/lowa\/([A-Za-z0-9.-]+\/)?[^/]+$/.test(name) && name.endsWith('/' + asset));
  if (listed.length !== 1) throw Error(`The release manifest must list ${asset} once, found ${listed.length}`);
  const version = listed[0].split('/').slice(2, -1)[0];
  if (version !== undefined && version !== engineVersion) throw Error(`Engine ${engineVersion} is listed under ${listed[0]}`);
  console.log(listed[0]);
}
NODE
)
for asset in $assets; do
  curl --fail --silent --show-error --location --max-redirs 5 --cookie awd_site=intl --head --max-time 30 --resolve "$host:443:$ip" \
    "https://$host/web/$asset" -o "$scratch/headers"
  node - "$scratch/headers" "$asset" <<'NODE'
const headers = require('node:fs').readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n\r?\n/).at(-1).toLowerCase();
if (!/^http\/[^ ]+ 200\b/m.test(headers) || !/^content-encoding:\s*br\s*$/m.test(headers)) throw Error('Compressed engine response is invalid');
if (process.argv[3].endsWith('.wasm') && !/^content-type:\s*application\/wasm\b/m.test(headers)) throw Error('Wrong WebAssembly MIME type');
NODE
done
echo "Web artifact $revision and isolation/engine headers verified on $host"
