// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Safely rolls back public/web to an earlier .web-releases/<id> directory.
// The target first receives every file the live release serves (web-release-files.mjs: add-only, and nothing is
// touched when a content name stands for two different files), so pages that are open now keep working.
// A release that loses embedded files on saving (dev-board#2999) is refused.
//
// Usage: node scripts/web-rollback-artifact.mjs [TARGET_PATH_OR_SYMLINK]
//   TARGET defaults to .web-previous
import fs from 'node:fs/promises';
import path from 'node:path';
import {addFiles, keepsEmbeddedFiles, missingFiles} from './web-release-files.mjs';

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
  if (!await keepsEmbeddedFiles(targetDir)) {
    throw Error(`Refusing rollback: ${path.basename(targetDir)} deletes embedded files when a document is saved (dev-board#2999). The earliest allowed release is the one with website PR #375`);
  }

  const copied = await missingFiles(currentDir, targetDir);
  await addFiles(currentDir, targetDir, copied);

  // Atomically switch public/web symlink to targetDir.
  const relTarget = path.relative(path.dirname(link), targetDir);
  const tempLink = path.join(path.dirname(link), `.web-next-rollback-${process.pid}-${Date.now()}`);
  await fs.symlink(relTarget, tempLink);
  await fs.rename(tempLink, link);

  return { currentDir, targetDir, copied, unchanged: false };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const targetArg = process.argv[2] || '.web-previous';
  const result = await rollbackWebRelease(process.cwd(), targetArg);
  if (result.unchanged) {
    console.log(`public/web already points to ${path.basename(result.targetDir)}`);
  } else {
    console.log(
      `Rolled back public/web to ${path.basename(result.targetDir)} `
      + `(kept ${result.copied.length} file(s) of ${path.basename(result.currentDir)} for open pages)`,
    );
  }
}
