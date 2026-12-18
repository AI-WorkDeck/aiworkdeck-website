// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Called by web-install-artifact.mjs after a successful install (dev-board#2500):
// every deploy left a ~153 MB copy in .web-releases and nothing removed it.
import fs from 'node:fs/promises';
import path from 'node:path';

const RELEASE_NAME = /^[a-f0-9]{40}-[a-f0-9]{16}$/;

// Keeps the live release (public/web), the rollback target (.web-previous) and the
// `keep` newest release directories by mtime; removes the other release directories.
// Anything not named SHA-DIGEST16, and anything that is not a real directory
// (web-ai-flags, staging directories, symlinks, files), is never touched.
export async function pruneWebReleases(root, {keep = 3, rm = fs.rm, warn = console.warn} = {}) {
  const releases = path.join(root, '.web-releases');
  if (!(await fs.lstat(releases)).isDirectory()) throw Error('.web-releases must be a real directory');
  const base = await fs.realpath(releases);
  const kept = new Set();
  for (const link of ['public/web', '.web-previous']) {
    let target;
    try { target = await fs.realpath(path.join(root, link)); }
    catch (error) { if (link === '.web-previous' && error.code === 'ENOENT') continue; throw error; }
    if (path.dirname(target) === base) kept.add(path.basename(target));
    else if (link === 'public/web') throw Error('public/web does not point into .web-releases');
  }
  const found = [];
  for (const entry of await fs.readdir(base, {withFileTypes: true})) {
    if (!entry.isDirectory() || !RELEASE_NAME.test(entry.name)) continue;
    const stat = await fs.lstat(path.join(base, entry.name));
    if (stat.isDirectory()) found.push({name: entry.name, mtimeMs: stat.mtimeMs});
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.name < b.name ? 1 : -1));
  for (const {name} of found.slice(0, keep)) kept.add(name);
  const removed = [], failed = [];
  for (const {name} of found) {
    if (kept.has(name)) continue;
    try { await rm(path.join(base, name), {recursive: true, force: true}); removed.push(name); }
    catch (error) { failed.push(name); warn(`WARN: could not prune web release ${name}: ${error.message}`); }
  }
  return {kept: [...kept].sort(), removed, failed};
}
