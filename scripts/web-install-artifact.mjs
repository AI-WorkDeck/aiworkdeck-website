// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Run from the website checkout after verifying/extracting the CI archive.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {addFiles, keepsEmbeddedFiles, missingFiles} from './web-release-files.mjs';
const [stagedDirectory, releaseId, expectedRevision] = process.argv.slice(2);
if (!stagedDirectory || !/^[a-f0-9]{40}-[a-f0-9]{16}$/.test(releaseId || '') || !/^[a-f0-9]{40}$/.test(expectedRevision || '')) throw Error('Usage: web-install-artifact.mjs STAGED_DIR SHA-DIGEST16 SHA');
const root = process.cwd();
const stage = path.resolve(stagedDirectory);
execFileSync(process.execPath, [path.join(root, 'scripts/web-artifact.mjs'), 'verify', stage, expectedRevision], {stdio:'inherit'});
const manifestOf = dir => fs.readFile(path.join(dir, 'release-manifest.json'), 'utf8');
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
  if (await manifestOf(release) !== await manifestOf(stage)) throw Error('Release ID collision');
  console.log(`Release ${releaseId} already installed; restart PM2 to finish retry`);
  process.exit(0);
}
if (previous) {
  // The live release becomes the rollback target, so it must be a safe one, with a site that can serve this release's files.
  if (!await keepsEmbeddedFiles(previous)) throw Error('The live release deletes embedded files when a document is saved (dev-board#2999). Deploy website PR #375 first: rolling back from this release must not lead there');
  const routes = await fs.readFile(path.join(root, '.next/routes-manifest.json'), 'utf8').catch(() => '');
  if (!routes.includes('/web/editor/lowa/:version/soffice.wasm')) throw Error('The live site sends no Brotli headers for versioned engine addresses. Deploy website PR #376 first: after a rollback, open pages could not load their engine');
  await addFiles(previous, stage, await missingFiles(previous, stage));
}
// The same release again after a rollback: the verified new copy replaces the old one, with the files that one had kept.
let replaced;
try { await fs.access(release); replaced = `${release}.replaced-${process.pid}`; }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (replaced) {
  if (await manifestOf(release) !== await manifestOf(stage)) throw Error('Release ID collision');
  await addFiles(release, stage, await missingFiles(release, stage));
  await fs.rename(release, replaced);
}
await fs.rename(stage, release);
if (replaced) await fs.rm(replaced, {recursive:true, force:true});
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
