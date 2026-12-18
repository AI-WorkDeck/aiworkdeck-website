// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// .web-releases 清理（dev-board#2500）：只在临时目录里跑，不联网、不碰任何服务器。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pruneWebReleases} from './web-prune-releases.mjs';

const id = n => String(n).padStart(40, 'a') + '-' + String(n).padStart(16, 'b');

// ages[i] = 距今多少天；数字越小越新。返回已建好 public/web、.web-previous 的站点根目录。
function site({ages, live, previous}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'awd-web-prune-')));
  const releases = path.join(root, '.web-releases');
  for (const [n, days] of Object.entries(ages)) {
    const dir = path.join(releases, id(n));
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, 'index.html'), `release ${n}`);
    const when = new Date(Date.now() - days * 86400e3);
    fs.utimesSync(dir, when, when);
  }
  fs.mkdirSync(path.join(root, 'public'));
  fs.symlinkSync('../.web-releases/' + id(live), path.join(root, 'public/web'));
  if (previous !== undefined) fs.symlinkSync('.web-releases/' + id(previous), path.join(root, '.web-previous'));
  return {root, releases, left: () => fs.readdirSync(releases).sort(), cleanup: () => fs.rmSync(root, {recursive: true, force: true})};
}

test('keeps live, previous and the 3 newest; removes the rest', async () => {
  // 线上（8）与上一版（9）是最旧的两份：靠指针保留，而不是靠 mtime
  const s = site({ages: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 80, 9: 90}, live: 8, previous: 9});
  try {
    const result = await pruneWebReleases(s.root, {warn: () => assert.fail('no warning expected')});
    assert.deepEqual(s.left(), [1, 2, 3, 8, 9].map(id).sort());
    assert.deepEqual(result.removed.sort(), [4, 5, 6, 7].map(id).sort());
    assert.deepEqual(result.failed, []);
    assert.equal(fs.readFileSync(path.join(s.root, 'public/web/index.html'), 'utf8'), 'release 8');
    assert.equal(fs.readFileSync(path.join(s.root, '.web-previous/index.html'), 'utf8'), 'release 9');
    // 再跑一次没有可删的
    assert.deepEqual((await pruneWebReleases(s.root)).removed, []);
  } finally { s.cleanup(); }
});

test('first install without .web-previous, and a dangling .web-previous, are fine', async () => {
  const s = site({ages: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5}, live: 5});
  try {
    await pruneWebReleases(s.root);
    assert.deepEqual(s.left(), [1, 2, 3, 5].map(id).sort());
    fs.symlinkSync('.web-releases/' + id(77), path.join(s.root, '.web-previous'));
    await pruneWebReleases(s.root);
    assert.deepEqual(s.left(), [1, 2, 3, 5].map(id).sort());
  } finally { s.cleanup(); }
});

test('ignores web-ai-flags, odd names, files and symlinks; never follows a symlink', async () => {
  const s = site({ages: {1: 1, 2: 2, 3: 3, 4: 4}, live: 1, previous: 2});
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'awd-web-prune-outside-'));
  try {
    const old = new Date(Date.now() - 400 * 86400e3);
    const odd = ['web-ai-flags', '.stage-AbC123', 'old', id(5).toUpperCase(), id(5) + '.bak', id(5).slice(1), 'x' + id(5)];
    for (const name of odd) {
      fs.mkdirSync(path.join(s.releases, name));
      fs.writeFileSync(path.join(s.releases, name, 'keep.json'), '{}');
      fs.utimesSync(path.join(s.releases, name), old, old);
    }
    fs.writeFileSync(path.join(s.releases, id(6)), 'a file with a release name');
    fs.utimesSync(path.join(s.releases, id(6)), old, old);
    fs.writeFileSync(path.join(outside, 'precious'), 'do not delete');
    fs.utimesSync(outside, old, old);
    fs.symlinkSync(outside, path.join(s.releases, id(7)));          // 名字合规的符号链接
    fs.symlinkSync(outside, path.join(s.releases, id(4), 'link'));  // 待删目录里的符号链接
    fs.utimesSync(path.join(s.releases, id(4)), old, old);          // 建链接会刷新目录 mtime，拨回去
    const result = await pruneWebReleases(s.root);
    assert.deepEqual(result.removed, [id(4)]);
    assert.deepEqual(s.left(), [...odd, id(1), id(2), id(3), id(6), id(7)].sort());
    for (const name of odd) assert.equal(fs.readFileSync(path.join(s.releases, name, 'keep.json'), 'utf8'), '{}');
    assert.ok(fs.lstatSync(path.join(s.releases, id(7))).isSymbolicLink());
    assert.equal(fs.readFileSync(path.join(outside, 'precious'), 'utf8'), 'do not delete');
  } finally { s.cleanup(); fs.rmSync(outside, {recursive: true, force: true}); }
});

test('a failed delete warns, keeps going and does not throw', async () => {
  const s = site({ages: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6}, live: 1, previous: 2});
  try {
    const warnings = [];
    const rm = async (target, options) => {
      if (path.basename(target) === id(4)) throw Object.assign(Error('EBUSY: resource busy'), {code: 'EBUSY'});
      return fs.promises.rm(target, options);
    };
    const result = await pruneWebReleases(s.root, {rm, warn: line => warnings.push(line)});
    assert.deepEqual(result.failed, [id(4)]);
    assert.deepEqual(result.removed.sort(), [id(5), id(6)].sort());
    assert.deepEqual(s.left(), [1, 2, 3, 4].map(id).sort());
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /^WARN: could not prune web release a+4-b+4: EBUSY/);
  } finally { s.cleanup(); }
});

test('refuses to prune when the live pointer or .web-releases is not what the installer manages', async () => {
  const s = site({ages: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5}, live: 1});
  try {
    fs.rmSync(path.join(s.root, 'public/web'));
    await assert.rejects(pruneWebReleases(s.root), /ENOENT/);
    fs.mkdirSync(path.join(s.root, 'public/web'));
    await assert.rejects(pruneWebReleases(s.root), /does not point into \.web-releases/);
    assert.deepEqual(s.left(), [1, 2, 3, 4, 5].map(id).sort());
    fs.rmSync(path.join(s.root, 'public/web'), {recursive: true});
    fs.symlinkSync('../.web-releases/' + id(1), path.join(s.root, 'public/web'));
    fs.renameSync(s.releases, path.join(s.root, 'real-releases'));
    fs.symlinkSync('real-releases', s.releases);
    await assert.rejects(pruneWebReleases(s.root), /must be a real directory/);
    assert.equal(fs.readdirSync(path.join(s.root, 'real-releases')).length, 5);
  } finally { s.cleanup(); }
});

test('installer runs the prune after the install and only warns when it fails', () => {
  const installer = fs.readFileSync(path.join(import.meta.dirname, 'web-install-artifact.mjs'), 'utf8');
  const tail = installer.split('console.log(`Installed ${releaseId}')[1];
  assert.ok(tail, 'prune must come after the install is reported');
  assert.match(tail, /^[^\n]*\n(\/\/[^\n]*\n)*try \{\n[\s\S]*await import\('\.\/web-prune-releases\.mjs'\)[\s\S]*\n\} catch \(error\) \{ console\.warn\([^\n]*\); \}\n$/);
  assert.doesNotMatch(tail, /throw|process\.exit/);
});
