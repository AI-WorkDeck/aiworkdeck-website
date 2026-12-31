// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Run from the website checkout after verifying/extracting the CI archive.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [stagedDirectory, releaseId, expectedRevision] = process.argv.slice(2);
if (!stagedDirectory || !/^[a-f0-9]{40}-[a-f0-9]{16}$/.test(releaseId || '') || !/^[a-f0-9]{40}$/.test(expectedRevision || '')) throw Error('Usage: web-install-artifact.mjs STAGED_DIR SHA-DIGEST16 SHA');
const root = process.cwd();
const stage = path.resolve(stagedDirectory);
execFileSync(process.execPath, [path.join(root, 'scripts/web-artifact.mjs'), 'verify', stage, expectedRevision], {stdio:'inherit'});
const link = path.join(root, 'public/web');
let previous;
try {
  const stat = await fs.lstat(link);
  if (!stat.isSymbolicLink()) throw Error('public/web must be absent or managed symlink; preserve/migrate the existing directory before deployment');
  previous = await fs.realpath(link);
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const releases = path.join(root, '.web-releases');
const release = path.join(releases, releaseId);
await fs.mkdir(releases, {recursive:true});
if (previous && !previous.startsWith(releases + path.sep)) throw Error('Refusing to replace an unmanaged web symlink');
if (previous === release) {
  const liveManifest = await fs.readFile(path.join(release, 'release-manifest.json'), 'utf8');
  const stagedManifest = await fs.readFile(path.join(stage, 'release-manifest.json'), 'utf8');
  if (liveManifest !== stagedManifest) throw Error('Release ID collision');
  console.log(`Release ${releaseId} already installed; restart PM2 to finish retry`);
  process.exit(0);
}
const sha256File = async (filePath) => createHash('sha256').update(await fs.readFile(filePath)).digest('hex');
async function listRegularFiles(baseDir, prefix = '') {
  const out = [];
  let entries;
  try { entries = await fs.readdir(baseDir, {withFileTypes: true}); }
  catch (error) { if (error.code === 'ENOENT') return out; throw error; }
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(baseDir, entry.name);
    if (entry.isSymbolicLink()) throw Error(`Unexpected symlink in preserved asset tree: ${rel}`);
    if (entry.isDirectory()) out.push(...await listRegularFiles(full, rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}
if (previous) {
  // Verify no existing engine/font URL changes bytes behind the same address,
  // and retain previous versioned (and legacy unversioned) engine/font sets
  // add-only so open tabs and CDN edges keep reaching the older generation.
  for (const tree of ['editor/lowa', 'editor/compressed']) {
    const prevFiles = await listRegularFiles(path.join(previous, tree));
    for (const rel of prevFiles) {
      const src = path.join(previous, tree, rel);
      const dst = path.join(stage, tree, rel);
      try {
        await fs.access(dst);
        if (await sha256File(src) !== await sha256File(dst)) {
          throw Error(`Engine/font bytes changed behind the same address: ${tree}/${rel}. Give the new set a new versioned path`);
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await fs.mkdir(path.dirname(dst), {recursive: true});
        await fs.copyFile(src, dst, fs.constants.COPYFILE_EXCL);
      }
    }
  }
  // Retain hashes referenced by already-open IDE and editor HTML. Never overwrite
  // a new asset with old bytes, including in the unlikely event of a collision.
  for (const relative of ['assets', 'editor/assets']) {
    const oldAssets = path.join(previous, relative);
    try { await fs.cp(oldAssets, path.join(stage, relative), {recursive:true, force:false, errorOnExist:false}); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
try { await fs.access(release); throw Error(`Release already exists: ${releaseId}; use a fresh build/run or review rollback`); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
await fs.rename(stage, release);
await fs.mkdir(path.dirname(link), {recursive:true});
if (previous) {
  const rollback = path.join(root, '.web-previous');
  const tempRollback = rollback + '-' + process.pid;
  await fs.symlink(path.relative(root, previous), tempRollback);
  await fs.rename(tempRollback, rollback);
}
const nextLink = path.join(root, 'public/.web-next-' + process.pid);
await fs.symlink(path.relative(path.dirname(link), release), nextLink);
await fs.rename(nextLink, link);
console.log(`Installed ${releaseId}; restart PM2 now. Previous release: ${previous || '(first install)'}`);
// The install above is complete; pruning old copies must never fail the deploy.
try {
  const {pruneWebReleases} = await import('./web-prune-releases.mjs');
  const {removed} = await pruneWebReleases(root);
  if (removed.length) console.log(`Pruned ${removed.length} old web release(s)`);
} catch (error) { console.warn(`WARN: web release prune skipped: ${error.message}`); }
