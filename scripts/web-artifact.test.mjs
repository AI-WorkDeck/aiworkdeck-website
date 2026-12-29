// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import {encodeFontRepresentations} from '../web-workbench/scripts/asset-representations.mjs';
import {contentId, publishedAssets} from '../web-workbench/scripts/published-names.mjs';
const repo = process.cwd();
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const sha256 = content => createHash('sha256').update(content).digest('hex');
const execute = (name, args, cwd = repo) => spawnSync(process.execPath, [path.join(cwd, 'scripts', name), ...args], {cwd, encoding:'utf8'});
const id = letter => revision + '-' + letter.repeat(16);

/** A small release with the real layout. Returns the names of its own files. */
async function makeArtifact(root, version, {engine='engine-1', font='font-1', worker='readOnlyModel', edit=()=>{}}={}) {
  const engineFiles = Object.fromEntries(['soffice.js','soffice.wasm','soffice.data','soffice.data.js.metadata'].map(name => ['lowa/pinned/'+name, `${engine} ${name}`]));
  const pinned = {...engineFiles, 'cjk-sans.ttc': `sans ${font}`, 'cjk-kai.ttf': 'kai'};
  const source = {engineVersion:'pinned', files:Object.fromEntries(Object.entries(pinned).map(([name, content]) => [name, {bytes:Buffer.byteLength(content), sha256:sha256(content)}]))};
  const assets = publishedAssets(source), names = Object.keys(assets.files);
  const engineFolder = path.posix.dirname(names.find(name => name.startsWith('lowa/'))) + '/', fonts = names.filter(name => !name.startsWith('lowa/'));
  const contents = Object.fromEntries(Object.values(pinned).map((content, i) => ['editor/'+names[i], content]));
  const scripts = {'editor.html':`<html>Editor ${version}</html>`, 'office_thread.js':`${worker} ${version}`, 'zeta.js':'zeta',
    'assets/editor.js':[engineFolder, ...fonts.map(name => 'compressed/'+name)].map(name => `'/web/editor/${name}'`).join()};
  const folder = `editor/v/${contentId(Object.fromEntries(Object.entries(scripts).map(([name, content]) => [name, sha256(content)])))}/`;
  for (const [name, content] of Object.entries(scripts)) contents[folder+name] = content;
  Object.assign(contents, {'index.html':`<html>${version}</html>`, 'source-manifest.json':'{}', LICENSE:'test-license', 'UPSTREAM.md':'test-source', [`assets/index-${version}.js`]:`'/web/${folder}editor.html'`});
  for (const [name, content] of Object.entries(contents)) {
    await fs.mkdir(path.dirname(path.join(root,name)), {recursive:true});
    await fs.writeFile(path.join(root,name), content);
  }
  await fs.writeFile(path.join(root,'asset-manifest.json'), JSON.stringify(assets));
  await encodeFontRepresentations(root, assets);
  await edit({folder, engineFolder:'editor/'+engineFolder, fonts});
  const packed = execute('web-artifact.mjs', ['pack', root]);
  return {packed, folder, engineFolder:'editor/'+engineFolder, fonts, own:[`assets/index-${version}.js`, ...Object.keys(contents).filter(name => name.startsWith('editor/')), ...fonts.map(name => 'editor/compressed/'+name)]};
}
async function server(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'web-release-test-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  // Like the server: the checked-out sources, but no web-workbench/node_modules (promote-next-artifact.sh installs
  // only the root dependencies). Everything the installer loads must work from these files alone.
  for (const dir of ['scripts','web-workbench/scripts','web-workbench/src']) await fs.cp(path.join(repo,dir), path.join(root,dir), {recursive:true});
  await fs.copyFile(path.join(repo,'web-workbench/package.json'), path.join(root,'web-workbench/package.json'));
  await fs.mkdir(path.join(root,'.next'));
  await fs.writeFile(path.join(root,'.next/routes-manifest.json'), '{"source":"/web/editor/lowa/:version/soffice.wasm"}');
  let count = 0;
  const live = () => fs.realpath(path.join(root,'public/web'));
  return {root, live,
    stage: async (version, options) => { const dir = path.join(root, `stage-${++count}`), made = await makeArtifact(dir, version, options); return {dir, ...made}; },
    install: (dir, release) => execute('web-install-artifact.mjs', [dir, release, revision], root),
    rollback: target => execute('web-rollback-artifact.mjs', target ? [target] : [], root),
    // What an open page of that release may still ask for, byte for byte.
    snapshot: async names => Object.fromEntries(await Promise.all(names.map(async name => [name, sha256(await fs.readFile(path.join(root,'public/web',name)))])))};
}
const ok = result => assert.equal(result.status, 0, result.stderr);
const release = async (s, version, letter, options) => {
  const made = await s.stage(version, options); ok(made.packed); ok(s.install(made.dir, id(letter)));
  return {...made, files: await s.snapshot(made.own), index:`<html>${version}</html>`};
};
const serves = async (s, live, ...open) => {
  assert.equal(await fs.readFile(path.join(s.root,'public/web/index.html'),'utf8'), live.index);
  for (const one of [live, ...open]) assert.deepEqual(await s.snapshot(one.own), one.files);
};

test('a changed release is refused and the live one stays', async t => {
  const s = await server(t), a = await release(s, 'a', 'a'), live = await s.live();
  assert.notEqual(execute('web-artifact.mjs', ['verify', live, 'f'.repeat(40)]).status, 0);
  const b = await s.stage('b');
  await fs.appendFile(path.join(b.dir,'index.html'), 'tamper');
  assert.notEqual(s.install(b.dir, id('b')).status, 0);
  const c = await s.stage('c');
  await fs.symlink('/etc/passwd', path.join(c.dir,'unexpected-link'));
  assert.notEqual(s.install(c.dir, id('c')).status, 0);
  assert.equal(await s.live(), live);
  await serves(s, a);
});

test('packing stops when an address leads nowhere or no longer fits the content', async t => {
  const s = await server(t);
  const cases = [
    ['a font missing', ({fonts}) => `editor/compressed/${fonts[0]}`, null, /ENOENT|Unexpected font|not in this release/],
    ['an engine file missing', ({engineFolder}) => engineFolder+'soffice.data.js.metadata', null, /Pinned asset mismatch|Missing engine file|address did not/],
    ['a script changed under its old address', ({folder}) => folder+'zeta.js', 'changed', /address did not/],
    ['a file without a content name', () => 'editor/zeta.js', 'fixed name', /without a content name/],
    ['a script asking for another font', () => 'assets/index-x.js', "'/web/editor/compressed/cjk-kai-000000000000.ttf'", /not in this release/],
  ];
  for (const [what, name, content, message] of cases) {
    const dir = path.join(s.root, 'case'); await fs.rm(dir, {recursive:true, force:true});
    const {packed} = await makeArtifact(dir, 'x', {edit: async made => { const file = path.join(dir, name(made)); await (content === null ? fs.rm(file) : fs.writeFile(file, content)); }});
    assert.notEqual(packed.status, 0, what); assert.match(packed.stderr, message, what);
  }
  const {packed} = await s.stage('unsafe', {worker:'an engine that drops embedded files'});
  assert.notEqual(packed.status, 0); assert.match(packed.stderr, /embedded files/);
});

test('A, B, C: every page that is still open keeps all of its files', async t => {
  const s = await server(t);
  const a = await release(s, 'a', 'a');
  const b = await release(s, 'b', 'b', {engine:'engine-2', font:'font-2'}); await serves(s, b, a);
  const targetOfB = await fs.realpath(path.join(s.root,'.web-previous')); assert.match(targetOfB, /-a{16}$/);
  const c = await release(s, 'c', 'c', {engine:'engine-3', font:'font-3'}); await serves(s, c, b, a);
  assert.notEqual(a.engineFolder, b.engineFolder); assert.notEqual(a.folder, b.folder);
  // The same release again: nothing moves, the rollback target stays.
  const retry = await s.stage('c', {engine:'engine-3', font:'font-3'}); ok(s.install(retry.dir, id('c')));
  assert.match(await fs.realpath(path.join(s.root,'.web-previous')), /-b{16}$/);
});

test('a release that changes only scripts leaves the engine and font addresses as they are', async t => {
  const s = await server(t), a = await release(s, 'a', 'a'), b = await release(s, 'b', 'b');
  assert.equal(a.engineFolder, b.engineFolder); assert.deepEqual(a.fonts, b.fonts); assert.notEqual(a.folder, b.folder);
});

test('B, A, B: open pages survive the rollback and the same release number installs again', async t => {
  const s = await server(t);
  const a = await release(s, 'a', 'a'), b = await release(s, 'b', 'b', {engine:'engine-2', font:'font-2'});
  ok(s.rollback()); await serves(s, a, b); assert.match(await s.live(), /-a{16}$/);
  const again = await s.stage('b', {engine:'engine-2', font:'font-2'}); const result = s.install(again.dir, id('b')); ok(result);
  assert.doesNotMatch(result.stderr, /WARN/);
  await serves(s, b, a); assert.match(await s.live(), /-b{16}$/);
  assert.deepEqual((await fs.readdir(path.join(s.root,'.web-releases'))).sort(), [id('a'), id('b')]);
  ok(s.rollback()); await serves(s, a, b);
  // The same number with other content is not the same release.
  const other = await s.stage('other'); const refused = s.install(other.dir, id('b'));
  assert.notEqual(refused.status, 0); assert.match(refused.stderr, /Release ID collision/); await serves(s, a, b);
});

test('one content name for two different files stops everything before a file is touched', async t => {
  const s = await server(t), a = await release(s, 'a', 'a'), target = await s.live();
  await release(s, 'b', 'b'); const live = await s.live();
  const shared = 'assets/index-a.js';
  await fs.rm(path.join(live,shared)); await fs.writeFile(path.join(live,shared), 'other bytes'); await fs.writeFile(path.join(live,'assets/only-b.js'), 'only b');
  const result = s.rollback();
  assert.notEqual(result.status, 0); assert.match(result.stderr, /collision with different content.*assets\/index-a\.js/);
  assert.equal(await s.live(), live); assert.equal(sha256(await fs.readFile(path.join(target,shared))), a.files[shared]);
  await assert.rejects(fs.access(path.join(target,'assets/only-b.js')));
});

// dev-board#2999: releases before website PR #375 delete embedded files on saving.
const makeUnsafe = async dir => {
  const manifest = JSON.parse(await fs.readFile(path.join(dir,'release-manifest.json'),'utf8')), worker = Object.keys(manifest.files).find(name => name.endsWith('/office_thread.js'));
  await fs.rm(path.join(dir,worker)); await fs.writeFile(path.join(dir,worker), 'old worker');
};
test('a release that loses embedded files is never a rollback target', async t => {
  const s = await server(t); await release(s, 'a', 'a'); const old = await s.live();
  await release(s, 'b', 'b'); const live = await s.live();
  await makeUnsafe(old);
  for (const target of [undefined, '../.web-releases/'+id('a')]) {
    const result = s.rollback(target);
    assert.notEqual(result.status, 0); assert.match(result.stderr, /Refusing rollback:.*#375/); assert.equal(await s.live(), live);
  }
});
test('installing waits until the live site is a possible rollback target', async t => {
  const s = await server(t); await release(s, 'a', 'a'); const live = await s.live(), next = await s.stage('b');
  const routes = path.join(s.root,'.next/routes-manifest.json'), kept = await fs.readFile(routes);
  await fs.writeFile(routes, '{}');
  let result = s.install(next.dir, id('b')); assert.notEqual(result.status, 0); assert.match(result.stderr, /#376/);
  await fs.writeFile(routes, kept); await makeUnsafe(live);
  result = s.install(next.dir, id('b')); assert.notEqual(result.status, 0); assert.match(result.stderr, /#375/);
  assert.equal(await s.live(), live);
});
test('the first release with content names keeps the fixed names of the one before, and rolls back to it', async t => {
  const s = await server(t), old = path.join(s.root,'.web-releases',id('a'));
  const files = {'index.html':'<html>old</html>', 'assets/index-old.js':'old page', 'editor/editor.html':'old editor', 'editor/office_thread.js':'readOnlyModel', 'editor/lowa/soffice.wasm':'old wasm', 'editor/cjk-sans.ttc':'old font'};
  for (const [name, content] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(old,name)), {recursive:true}); await fs.writeFile(path.join(old,name), content); }
  await fs.writeFile(path.join(old,'release-manifest.json'), JSON.stringify({files:Object.fromEntries(Object.keys(files).map(name => [name, {}]))}));
  await fs.mkdir(path.join(s.root,'public')); await fs.symlink('../.web-releases/'+id('a'), path.join(s.root,'public/web'));
  const served = Object.keys(files).filter(name => name !== 'index.html'), before = await s.snapshot(served);
  const b = await release(s, 'b', 'b'); assert.deepEqual(await s.snapshot(served), before);
  ok(s.rollback()); assert.deepEqual(await s.snapshot(served), before); assert.deepEqual(await s.snapshot(b.own), b.files);
});
