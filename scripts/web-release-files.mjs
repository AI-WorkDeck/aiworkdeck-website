// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// One rule for installing and rolling back: a page that is already open keeps every file of its own release.
// Whatever release goes live next first receives all files the live one serves, including those that one received
// before. Files are added, never replaced or removed.
import fs from 'node:fs/promises';
import path from 'node:path';
import {brotliDecompressSync} from 'node:zlib';

const SERVED = ['assets', 'editor'];
// Names made from the content (web-workbench/scripts/published-names.mjs, Vite). The same name must mean the same bytes.
const CONTENT_NAMED = /^(?:assets|editor\/assets|editor\/v\/[a-f0-9]{16}|editor\/lowa\/[a-f0-9]{16})\/|^editor\/(?:compressed\/)?[\w-]+-[a-f0-9]{12}\.(?:ttf|otf|ttc)$/;

async function filesUnder(dir, prefix) {
  let entries;
  try { entries = await fs.readdir(dir, {withFileTypes: true}); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const files = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await filesUnder(path.join(dir, entry.name), name));
    else if (entry.isFile()) files.push(name);
    else throw Error(`Unsupported file in a web release: ${name}`);
  }
  return files;
}
const sameFile = async (name, a, b) => {
  const [one, other] = await Promise.all([fs.readFile(a), fs.readFile(b)]);
  // Another Node version may compress a font differently; the browser gets the same font.
  return one.equals(other) || (name.startsWith('editor/compressed/') && brotliDecompressSync(one).equals(brotliDecompressSync(other)));
};

/** The files `to` still needs from `from`. Reads only; throws when a content name stands for two different files. */
export async function missingFiles(from, to) {
  const missing = [];
  for (const folder of SERVED) for (const name of await filesUnder(path.join(from, folder), folder)) {
    let there;
    try { there = await fs.lstat(path.join(to, name)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; missing.push(name); continue; }
    if (!there.isFile()) throw Error(`Not a regular file: ${name}`);
    // Releases before content names used fixed ones (editor/office_thread.js). There the release's own file counts.
    if (CONTENT_NAMED.test(name) && !await sameFile(name, path.join(from, name), path.join(to, name))) throw Error(`Same name, collision with different content: ${name}`);
  }
  return missing;
}
/** Adds them. A hard link costs no space; release files are never written to again. */
export async function addFiles(from, to, names) {
  for (const name of names) {
    const target = path.join(to, name);
    await fs.mkdir(path.dirname(target), {recursive: true});
    try { await fs.link(path.join(from, name), target); }
    catch (error) {
      if (!['EXDEV', 'EPERM', 'EMLINK', 'ENOTSUP'].includes(error.code)) throw error;
      await fs.copyFile(path.join(from, name), target, fs.constants.COPYFILE_EXCL);
    }
  }
}

/** Whether a release opens documents with embedded files without losing them (dev-board#2999): read-only with the old
 *  engine (#375, `readOnlyModel`), or with the engine that keeps them. Earlier releases must never go live again. */
export async function keepsEmbeddedFiles(dir) {
  try {
    const {files} = JSON.parse(await fs.readFile(path.join(dir, 'release-manifest.json'), 'utf8'));
    const workers = Object.keys(files).filter(name => /^editor\/(?:v\/[^/]+\/)?office_thread\.js$/.test(name));
    return workers.length === 1 && /readOnlyModel|embeddedOfficeReadOnlyReason/.test(await fs.readFile(path.join(dir, workers[0]), 'utf8'));
  } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
