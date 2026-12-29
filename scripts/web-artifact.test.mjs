// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {brotliCompressSync} from 'node:zlib';
import {execFileSync, spawnSync} from 'node:child_process';
import {FONT_NAMES,encodeFontRepresentations} from '../web-workbench/scripts/asset-representations.mjs';
import {assetBundlePaths,computeAssetBundleFromSource} from '../web-workbench/scripts/asset-bundle.mjs';
const repo = process.cwd();
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const execute = (name, args, cwd = repo) => spawnSync(process.execPath, [path.join(cwd, 'scripts', name), ...args], {cwd, encoding:'utf8'});
const hash = b => createHash('sha256').update(b).digest('hex');

async function makeArtifact(
  root,
  assetName,
  {
    editorAssetName = 'editor-' + assetName,
    indexHtml = '<html>Workbench</html>',
    engineVersion = 'test-v1',
    seed = 'v1',
  } = {},
) {
  const srcDir = path.join(root, '.tmp-src');
  const wasmRaw = brotliCompressSync(Buffer.from('synthetic-wasm-' + seed));
  const dataRaw = brotliCompressSync(Buffer.from('synthetic-data-' + seed));
  const jsRaw = Buffer.from(`// soffice.js ${seed}\n`);
  const metaRaw = Buffer.from(JSON.stringify({files: [], seed}));
  const engineSources = {
    'lowa/soffice.wasm': wasmRaw,
    'lowa/soffice.data': dataRaw,
    'lowa/soffice.js': jsRaw,
    'lowa/soffice.data.js.metadata': metaRaw,
  };
  const files = {};
  for (const [rel, buf] of Object.entries(engineSources)) {
    await fs.mkdir(path.dirname(path.join(srcDir, rel)), {recursive: true});
    await fs.writeFile(path.join(srcDir, rel), buf);
    files[rel] = {bytes: buf.length, sha256: hash(buf)};
  }
  for (const name of FONT_NAMES) {
    const buf = Buffer.from(`synthetic-font-${seed}-${name}`);
    await fs.writeFile(path.join(srcDir, name), buf);
    files[name] = {bytes: buf.length, sha256: hash(buf)};
  }
  const manifest = {engineVersion, encodings: {'soffice.wasm': 'br', 'soffice.data': 'br'}, files};
  const bundle = await computeAssetBundleFromSource(srcDir, manifest);
  const paths = assetBundlePaths(manifest);

  const staticFiles = {
    'index.html': indexHtml,
    'editor/editor.html': '<html>Editor</html>',
    'source-manifest.json': '{}',
    LICENSE: 'test-license',
    'UPSTREAM.md': 'test-source',
    ['assets/' + assetName]: 'bundle-' + assetName,
    ['editor/assets/' + editorAssetName]: 'editor-bundle-' + editorAssetName,
  };
  for (const [name, content] of Object.entries(staticFiles)) {
    await fs.mkdir(path.dirname(path.join(root, name)), {recursive: true});
    await fs.writeFile(path.join(root, name), content);
  }
  for (const [rel, buf] of Object.entries(engineSources)) {
    const target = path.join(root, paths.lowaRel, path.basename(rel));
    await fs.mkdir(path.dirname(target), {recursive: true});
    await fs.writeFile(target, buf);
  }
  for (const name of FONT_NAMES) {
    await fs.copyFile(path.join(srcDir, name), path.join(root, 'editor', name));
  }
  await fs.rm(srcDir, {recursive: true, force: true});
  await fs.writeFile(path.join(root, 'asset-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await encodeFontRepresentations(root, manifest, {setId: bundle.setId});
  await fs.writeFile(path.join(root, 'asset-bundle.json'), JSON.stringify(bundle, null, 2) + '\n');
  const packed = execute('web-artifact.mjs', ['pack', root]);
  assert.equal(packed.status, 0, packed.stderr);
  return bundle;
}

test('artifact verification rejects corruption and installer preserves old hashes and old versioned sets atomically', async () => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'web-release-test-'));
  try {
    // Like the server: the checked-out sources, but no web-workbench/node_modules (promote-next-artifact.sh installs
    // only the root dependencies). Everything the installer loads must work from these files alone.
    for (const dir of ['scripts','web-workbench/scripts','web-workbench/src']) await fs.cp(path.join(repo,dir),path.join(root,dir),{recursive:true});
    await fs.copyFile(path.join(repo,'web-workbench/package.json'),path.join(root,'web-workbench/package.json'));
    const first=path.join(root,'first'); const b1=await makeArtifact(first,'old-aaa.js',{engineVersion:'24.2.8-r5',seed:'v1'});
    assert.equal(execute('web-artifact.mjs',['verify',first,revision]).status,0);
    assert.notEqual(execute('web-artifact.mjs',['verify',first,'f'.repeat(40)]).status,0);
    let result=execute('web-install-artifact.mjs',[first,revision+'-'+'a'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    const oldTarget=await fs.realpath(path.join(root,'public/web'));

    const second=path.join(root,'second'); await makeArtifact(second,'new-bbb.js',{engineVersion:'24.2.8-r5',seed:'v1'});
    await fs.appendFile(path.join(second,'index.html'),'tamper');
    assert.notEqual(execute('web-artifact.mjs',['verify',second,revision]).status,0);
    assert.notEqual(execute('web-install-artifact.mjs',[second,revision+'-'+'b'.repeat(16),revision],root).status,0);
    assert.equal(await fs.realpath(path.join(root,'public/web')),oldTarget,'failed validation must keep live release');

    // Upgrade to a new engine/font generation (#370 style): new setId, old versioned set stays reachable!
    const upgrade=path.join(root,'upgrade'); const b2=await makeArtifact(upgrade,'new-bbb.js',{engineVersion:'24.2.8-r16',seed:'v2'});
    assert.notEqual(b1.setId, b2.setId);
    result=execute('web-install-artifact.mjs',[upgrade,revision+'-'+'b'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    assert.equal(await fs.readFile(path.join(root,'public/web/assets/old-aaa.js'),'utf8'),'bundle-old-aaa.js');
    assert.equal(await fs.readFile(path.join(root,'public/web/assets/new-bbb.js'),'utf8'),'bundle-new-bbb.js');
    assert.equal(await fs.readFile(path.join(root,`public/web/editor/lowa/${b1.setId}/soffice.js`),'utf8'),'// soffice.js v1\n','old engine version must remain reachable');
    assert.equal(await fs.readFile(path.join(root,`public/web/editor/lowa/${b2.setId}/soffice.js`),'utf8'),'// soffice.js v2\n','new engine version must be served');
    assert.ok(await fs.stat(path.join(root,`public/web/editor/compressed/${b1.setId}/cjk.ttc`)),'old compressed font version must remain reachable');
    assert.ok(await fs.stat(path.join(root,`public/web/editor/compressed/${b2.setId}/cjk.ttc`)),'new compressed font version must be served');
    assert.equal(await fs.realpath(path.join(root,'.web-previous')),oldTarget);
    assert.doesNotMatch(result.stderr,/WARN/,'prune must run cleanly on a normal install');

    const retry=path.join(root,'retry'); await makeArtifact(retry,'new-bbb.js',{engineVersion:'24.2.8-r16',seed:'v2'});
    result=execute('web-install-artifact.mjs',[retry,revision+'-'+'b'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    assert.equal(await fs.realpath(path.join(root,'.web-previous')),oldTarget,'retry must preserve rollback target');

    const third=path.join(root,'third');await makeArtifact(third,'new-ccc.js',{engineVersion:'24.2.8-r16',seed:'v2'});
    await fs.symlink('/etc/passwd',path.join(third,'unexpected-link'));
    assert.notEqual(execute('web-artifact.mjs',['verify',third,revision]).status,0);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test('rollback preserves new-only hashed assets add-only and aborts on same-name content collision', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'web-rollback-test-'));
  try {
    for (const dir of ['scripts', 'web-workbench/scripts', 'web-workbench/src']) {
      await fs.cp(path.join(repo, dir), path.join(root, dir), { recursive: true });
    }
    await fs.copyFile(path.join(repo, 'web-workbench/package.json'), path.join(root, 'web-workbench/package.json'));

    // Install release A (old)
    const first = path.join(root, 'first');
    await makeArtifact(first, 'old-aaa.js', { editorAssetName: 'editor-old-aaa.js', indexHtml: '<html>Old</html>' });
    let res = execute('web-install-artifact.mjs', [first, revision + '-' + 'a'.repeat(16), revision], root);
    assert.equal(res.status, 0, res.stderr);
    const oldTarget = await fs.realpath(path.join(root, 'public/web'));

    // Install release B (new)
    const second = path.join(root, 'second');
    await makeArtifact(second, 'new-bbb.js', { editorAssetName: 'editor-new-bbb.js', indexHtml: '<html>New</html>' });
    res = execute('web-install-artifact.mjs', [second, revision + '-' + 'b'.repeat(16), revision], root);
    assert.equal(res.status, 0, res.stderr);
    const newTarget = await fs.realpath(path.join(root, 'public/web'));
    assert.notEqual(newTarget, oldTarget);

    // Roll back B -> A: new-only hashed assets in both assets/ and editor/assets/ must be added to A
    // while A's index.html and existing files stay untouched.
    res = execute('web-rollback-artifact.mjs', ['.web-previous'], root);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(await fs.realpath(path.join(root, 'public/web')), oldTarget);
    assert.equal(await fs.readFile(path.join(root, 'public/web/index.html'), 'utf8'), '<html>Old</html>');
    assert.equal(await fs.readFile(path.join(root, 'public/web/assets/old-aaa.js'), 'utf8'), 'bundle-old-aaa.js');
    assert.equal(await fs.readFile(path.join(root, 'public/web/assets/new-bbb.js'), 'utf8'), 'bundle-new-bbb.js');
    assert.equal(await fs.readFile(path.join(root, 'public/web/editor/assets/editor-old-aaa.js'), 'utf8'), 'editor-bundle-editor-old-aaa.js');
    assert.equal(await fs.readFile(path.join(root, 'public/web/editor/assets/editor-new-bbb.js'), 'utf8'), 'editor-bundle-editor-new-bbb.js');

    // Re-switch live symlink to B and introduce a same-name hashed asset with DIFFERENT bytes:
    // rollback MUST stop with non-zero exit, leave A unmutated (no partial copy), and keep public/web on B.
    const tmp = path.join(root, 'public/.web-switch-test');
    await fs.symlink(path.relative(path.join(root, 'public'), newTarget), tmp);
    await fs.rename(tmp, path.join(root, 'public/web'));
    await fs.writeFile(path.join(newTarget, 'assets/only-on-b.js'), 'only-on-b');
    await fs.writeFile(path.join(newTarget, 'assets/old-aaa.js'), 'CORRUPTED-DIFFERENT-BYTES');

    res = execute('web-rollback-artifact.mjs', ['../.web-releases/' + path.basename(oldTarget)], root);
    assert.notEqual(res.status, 0, 'rollback must abort on same-name content collision');
    assert.match(res.stderr, /collision with different content.*assets\/old-aaa\.js/);
    assert.equal(await fs.realpath(path.join(root, 'public/web')), newTarget, 'symlink must NOT switch on collision');
    assert.equal(await fs.readFile(path.join(oldTarget, 'assets/old-aaa.js'), 'utf8'), 'bundle-old-aaa.js', 'old asset must NOT be overwritten');
    await assert.rejects(fs.access(path.join(oldTarget, 'assets/only-on-b.js')), 'pre-flight check must prevent partial copies');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
