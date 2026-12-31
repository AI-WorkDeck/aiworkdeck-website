// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Safely rolls back public/web to an earlier .web-releases/<id> directory.
// Before switching the symlink, copies ONLY:
//   1. new-only content-hashed files from assets/ and editor/assets/, and
//   2. new-only strictly versioned asset sets under editor/lowa/<setId>/ and
//      editor/compressed/<setId>/ (never unversioned root files).
// All copies are add-only (never overwrite); aborts with zero mutations if any
// same-named destination file differs in content.
// HTML, unhashed scripts, root manifests, and unversioned engine/font files are
// never copied across releases.
//
// Usage: node scripts/web-rollback-artifact.mjs [TARGET_PATH_OR_SYMLINK]
//   TARGET defaults to .web-previous
import fs from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';

const HASHED_DIRS = ['assets', 'editor/assets'];
const VERSIONED_PARENT_DIRS = ['editor/lowa', 'editor/compressed'];
const SAFE_SET_DIR_RE = /^[A-Za-z0-9._-]+$/;

async function walkRegularFiles(dir, prefix = '', { skipHtml = false } = {}) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? path.posix.join(prefix, entry.name) : entry.name;
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) throw Error(`Refusing rollback: symlink inside preserved assets (${rel})`);
    if (stat.isDirectory()) {
      files.push(...(await walkRegularFiles(full, rel, { skipHtml })));
    } else if (stat.isFile()) {
      if (skipHtml && /\.html?$/i.test(entry.name)) continue;
      files.push({ rel, full });
    } else {
      throw Error(`Refusing rollback: unsupported file type inside preserved assets (${rel})`);
    }
  }
  return files;
}

async function listVersionedSetFiles(parentFull, parentRel) {
  let entries;
  try {
    entries = await fs.readdir(parentFull, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    const full = path.join(parentFull, entry.name);
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) {
      throw Error(`Refusing rollback: symlink inside versioned asset parent (${parentRel}/${entry.name})`);
    }
    // Only recurse into versioned <setId> subdirectories; never copy unversioned root files.
    if (!stat.isDirectory()) continue;
    if (!SAFE_SET_DIR_RE.test(entry.name) || entry.name.startsWith('.')) {
      throw Error(`Refusing rollback: unsafe versioned set directory name (${parentRel}/${entry.name})`);
    }
    files.push(...(await walkRegularFiles(full, entry.name, { skipHtml: true })));
  }
  return files;
}

export async function rollbackWebRelease(root, targetArg = '.web-previous') {
  const releasesDir = await fs.realpath(path.join(root, '.web-releases'));
  const link = path.join(root, 'public/web');

  let linkStat;
  try {
    linkStat = await fs.lstat(link);
  } catch (error) {
    throw Error(`public/web is missing; cannot roll back (${error.code || error.message})`);
  }
  if (!linkStat.isSymbolicLink()) {
    throw Error('Refusing rollback: public/web is not a managed symlink');
  }
  const currentDir = await fs.realpath(link);
  if (!currentDir.startsWith(releasesDir + path.sep)) {
    throw Error('Refusing rollback: current public/web points outside .web-releases');
  }

  const candidatePath = targetArg.startsWith('..')
    ? path.resolve(path.dirname(link), targetArg)
    : path.resolve(root, targetArg);
  const targetDir = await fs.realpath(candidatePath);
  const targetStat = await fs.stat(targetDir);
  if (!targetStat.isDirectory() || !targetDir.startsWith(releasesDir + path.sep)) {
    throw Error(`Refusing rollback: target (${targetArg}) is not a directory inside .web-releases`);
  }

  if (currentDir === targetDir) {
    return { currentDir, targetDir, copied: [], unchanged: true };
  }

  // Stage 1: Validate every hashed asset and every versioned engine/font set file before mutating targetDir.
  const toCopy = [];
  async function inspectTree(dir, files) {
    const dstRoot = path.join(targetDir, dir);
    for (const file of files) {
      const dst = path.join(dstRoot, file.rel);
      const display = `${dir}/${file.rel}`;
      try {
        const dstStat = await fs.lstat(dst);
        if (dstStat.isSymbolicLink() || !dstStat.isFile()) {
          throw Error(`Refusing rollback: destination path is not a regular file (${display})`);
        }
        const [srcBytes, dstBytes] = await Promise.all([fs.readFile(file.full), fs.readFile(dst)]);
        if (Buffer.compare(srcBytes, dstBytes) !== 0) {
          throw Error(`Refusing rollback: asset collision with different content (${display})`);
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        toCopy.push({ src: file.full, dst, display });
      }
    }
  }

  for (const dir of HASHED_DIRS) {
    const files = await walkRegularFiles(path.join(currentDir, dir), '', { skipHtml: true });
    await inspectTree(dir, files);
  }
  for (const parentDir of VERSIONED_PARENT_DIRS) {
    const files = await listVersionedSetFiles(path.join(currentDir, parentDir), parentDir);
    await inspectTree(parentDir, files);
  }

  // Stage 2: Add-only copy of new-only hashed and versioned assets into targetDir (never overwrite).
  for (const item of toCopy) {
    await fs.mkdir(path.dirname(item.dst), { recursive: true });
    await fs.copyFile(item.src, item.dst, fsConstants.COPYFILE_EXCL);
  }

  // Stage 3: Atomically switch public/web symlink to targetDir.
  const relTarget = path.relative(path.dirname(link), targetDir);
  const tempLink = path.join(path.dirname(link), `.web-next-rollback-${process.pid}-${Date.now()}`);
  await fs.symlink(relTarget, tempLink);
  await fs.rename(tempLink, link);

  return {
    currentDir,
    targetDir,
    copied: toCopy.map(i => i.display),
    unchanged: false,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const targetArg = process.argv[2] || '.web-previous';
  const result = await rollbackWebRelease(process.cwd(), targetArg);
  if (result.unchanged) {
    console.log(`public/web already points to ${path.basename(result.targetDir)}`);
  } else {
    console.log(
      `Rolled back public/web to ${path.basename(result.targetDir)} `
      + `(preserved ${result.copied.length} hashed/versioned asset(s) from ${path.basename(result.currentDir)})`,
    );
  }
}
