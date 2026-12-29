// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What `npm run sync:core` writes must agree with itself, so a half-applied or hand-edited sync fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {addressModule} from '../scripts/published-names.mjs';
import {BUNDLED_FONTS} from '../vendor/core/frontend/src/zetaoffice/bundled-fonts.js';
import {fontNames} from '../scripts/asset-representations.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),vendor=path.join(root,'vendor/core');
const json=async name=>JSON.parse(await fs.readFile(path.join(root,name),'utf8'));

test('the vendor folder is exactly what the source manifest pins',async()=>{
 const {files,version,commit}=await json('source-manifest.json');
 const entries=await fs.readdir(vendor,{recursive:true,withFileTypes:true});
 const present=entries.filter(e=>e.isFile()).map(e=>path.relative(vendor,path.join(e.parentPath,e.name)).split(path.sep).join('/'));
 assert.deepEqual(present.sort(),Object.keys(files).sort());
 for(const [name,hash] of Object.entries(files))assert.equal(createHash('sha256').update(await fs.readFile(path.join(vendor,name))).digest('hex'),hash,name);
 const notices=await fs.readFile(path.join(root,'UPSTREAM.md'),'utf8');
 assert.ok(notices.includes(commit)&&notices.includes(version),'UPSTREAM.md names the synced revision and version');
});
test('engine address, asset manifest and bundled font list agree',async()=>{
 const assets=await json('asset-manifest.json');
 assert.equal(await fs.readFile(path.join(root,'src/engine.js'),'utf8'),addressModule(assets));
 assert.ok((await fs.readFile(path.join(root,'UPSTREAM.md'),'utf8')).includes(assets.engineVersion),'UPSTREAM.md names the engine');
 const engine=Object.keys(assets.files).filter(name=>name.includes('/'));
 assert.deepEqual(engine.map(name=>path.posix.dirname(name)).filter(dir=>dir!=='lowa/'+assets.engineVersion),[]);
 assert.deepEqual(fontNames(assets).sort(),BUNDLED_FONTS.map(f=>f.url.slice(2)).sort());
});
