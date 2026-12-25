// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Fetches brand/ of the main repo at the commit in brand-kit.lock into .brand-kit/brand (ignored).
// Does nothing when that commit is already there.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KIT = path.join(ROOT, '.brand-kit');

export function ensureBrandKit() {
  const { repo, commit } = JSON.parse(fs.readFileSync(path.join(ROOT, 'brand-kit.lock'), 'utf8'));
  if (!/^https:\/\/[\w./-]+$/.test(repo) || !/^[0-9a-f]{40}$/.test(commit)) throw new Error('brand-kit.lock: expected an https repo and a full commit SHA');
  const stamp = path.join(KIT, 'COMMIT');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === commit) return KIT;

  const tmp = fs.mkdtempSync(path.join(ROOT, '.brand-kit-'));
  try {
    // GIT_DIR and friends are set inside git hooks and would point this clone at the wrong repository.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE)$/.test(k)));
    const git = (...args) => execFileSync('git', ['-C', tmp, ...args], { stdio: ['ignore', 'ignore', 'inherit'], env });
    git('init', '-q');
    git('remote', 'add', 'origin', repo);
    git('sparse-checkout', 'set', '--no-cone', '/brand/');
    git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', commit);
    git('checkout', '-q', 'FETCH_HEAD');
    fs.rmSync(path.join(tmp, '.git'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'COMMIT'), `${commit}\n`);
    fs.rmSync(KIT, { recursive: true, force: true });
    fs.renameSync(tmp, KIT);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    // Two commands started together: the other one may have finished first.
    if (!(fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === commit)) throw e;
  }
  return KIT;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`brand kit: ${ensureBrandKit()}`);
