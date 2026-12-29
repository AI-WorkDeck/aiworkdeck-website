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
const repo = process.cwd();
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const execute = (name, args, cwd = repo) => spawnSync(process.execPath, [path.join(cwd, 'scripts', name), ...args], {cwd, encoding:'utf8'});
async function makeArtifact(root, assetName, {engine='engine-1', fonts=['cjk-sans.ttc','cjk-kai.ttf'], wasm='synthetic-wasm'}={}) {
  const contents = {'index.html':'<html>Workbench</html>', 'editor/editor.html':'<html>Editor</html>', [`editor/lowa/${engine}/soffice.js`]:'synthetic-js', [`editor/lowa/${engine}/soffice.wasm`]:wasm, [`editor/lowa/${engine}/soffice.data`]:'synthetic-data', 'source-manifest.json':'{}', LICENSE:'test-license', 'UPSTREAM.md':'test-source', ['assets/'+assetName]:'bundle-'+assetName};
  for(const name of fonts)contents['editor/'+name]='synthetic-font-'+name;
  const files = {};
  for (const [name, content] of Object.entries(contents)) {
    await fs.mkdir(path.dirname(path.join(root,name)), {recursive:true});
    await fs.writeFile(path.join(root,name),content);
    if (name.startsWith('editor/')&&name!=='editor/editor.html') files[name.slice(7)]={bytes:Buffer.byteLength(content),sha256:createHash('sha256').update(content).digest('hex')};
  }
  await fs.writeFile(path.join(root,'asset-manifest.json'), JSON.stringify({engineVersion:engine, files}));
  await encodeFontRepresentations(root,{files});
  const packed=execute('web-artifact.mjs',['pack',root]);
  assert.equal(packed.status,0,packed.stderr);
}
test('artifact verification rejects corruption and installer preserves old hashes atomically', async () => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'web-release-test-'));
  try {
    // Like the server: the checked-out sources, but no web-workbench/node_modules (promote-next-artifact.sh installs
    // only the root dependencies). Everything the installer loads must work from these files alone.
    for (const dir of ['scripts','web-workbench/scripts','web-workbench/src']) await fs.cp(path.join(repo,dir),path.join(root,dir),{recursive:true});
    await fs.copyFile(path.join(repo,'web-workbench/package.json'),path.join(root,'web-workbench/package.json'));
    const first=path.join(root,'first'); await makeArtifact(first,'old-aaa.js');
    assert.equal(execute('web-artifact.mjs',['verify',first,revision]).status,0);
    assert.notEqual(execute('web-artifact.mjs',['verify',first,'f'.repeat(40)]).status,0);
    let result=execute('web-install-artifact.mjs',[first,revision+'-'+'a'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    const oldTarget=await fs.realpath(path.join(root,'public/web'));
    const second=path.join(root,'second'); await makeArtifact(second,'new-bbb.js');
    await fs.appendFile(path.join(second,'index.html'),'tamper');
    assert.notEqual(execute('web-artifact.mjs',['verify',second,revision]).status,0);
    assert.notEqual(execute('web-install-artifact.mjs',[second,revision+'-'+'b'.repeat(16),revision],root).status,0);
    assert.equal(await fs.realpath(path.join(root,'public/web')),oldTarget,'failed validation must keep live release');
    await makeArtifact(second,'new-bbb.js');
    result=execute('web-install-artifact.mjs',[second,revision+'-'+'b'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    assert.equal(await fs.readFile(path.join(root,'public/web/assets/old-aaa.js'),'utf8'),'bundle-old-aaa.js');
    assert.equal(await fs.readFile(path.join(root,'public/web/assets/new-bbb.js'),'utf8'),'bundle-new-bbb.js');
    assert.equal(await fs.realpath(path.join(root,'.web-previous')),oldTarget);
    assert.doesNotMatch(result.stderr,/WARN/,'prune must run cleanly on a normal install');
    const retry=path.join(root,'retry'); await makeArtifact(retry,'new-bbb.js');
    result=execute('web-install-artifact.mjs',[retry,revision+'-'+'b'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    assert.equal(await fs.realpath(path.join(root,'.web-previous')),oldTarget,'retry must preserve rollback target');
    // New bytes behind an address that open pages already use are refused; a new engine and font under new names are not.
    const changed=path.join(root,'changed');await makeArtifact(changed,'new-ccc.js',{wasm:'other-wasm'});
    result=execute('web-install-artifact.mjs',[changed,revision+'-'+'c'.repeat(16),revision],root);
    assert.notEqual(result.status,0);assert.match(result.stderr,/behind the same address: lowa\/engine-1\/soffice\.wasm/);
    const upgrade=path.join(root,'upgrade');await makeArtifact(upgrade,'new-ddd.js',{engine:'engine-2',fonts:['cjk-sans-2.ttc','cjk-kai.ttf']});
    result=execute('web-install-artifact.mjs',[upgrade,revision+'-'+'d'.repeat(16),revision],root);
    assert.equal(result.status,0,result.stderr);
    for(const kept of ['lowa/engine-1/soffice.wasm','lowa/engine-2/soffice.wasm','cjk-sans.ttc','compressed/cjk-sans.ttc','cjk-sans-2.ttc','compressed/cjk-sans-2.ttc'])assert.ok((await fs.stat(path.join(root,'public/web/editor',kept))).isFile(),kept);
    const third=path.join(root,'third');await makeArtifact(third,'new-ccc.js');
    await fs.symlink('/etc/passwd',path.join(third,'unexpected-link'));
    assert.notEqual(execute('web-artifact.mjs',['verify',third,revision]).status,0);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
