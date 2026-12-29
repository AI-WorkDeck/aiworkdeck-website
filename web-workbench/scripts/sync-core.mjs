// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Brings vendor/core, source-manifest.json, asset-manifest.json, src/engine.js and the versions named in
// UPSTREAM.md to a desktop release.
//   npm run sync:core                          the latest published release
//   npm run sync:core -- v0.99.0               that release
//   npm run sync:core -- v0.99.0 --repo DIR    read it from a local clone of the desktop repository (read only)
// The website keeps no edits inside vendor/core: its adaptations are build-time transforms, which fail when
// their anchor is gone. Run npm test and npm run build afterwards.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {CACHE,ROOT,VENDOR,fetchAsset,loadCommonJs,sha256} from './editor-assets.mjs';
const REPOSITORY='https://github.com/AI-WorkDeck/aiworkdeck'; // brand-ok: where the vendored files come from
const EDITOR='frontend/src/zetaoffice/';
const FONTS='desktop/scripts/fonts/';
const FETCH='desktop/scripts/fetch-lowa-assets.js';
// What the website uses directly; everything these import comes along.
const ENTRIES=['LICENSE',EDITOR+'editor-main.js',EDITOR+'editor.html','frontend/src/composables/useZetaOfficeWebview.js','desktop/scripts/cjk-metric-fonts.js','desktop/scripts/lowa-js-patches.js'];

const args=process.argv.slice(2),repoAt=args.indexOf('--repo');
let repo=repoAt<0?null:path.resolve(args.splice(repoAt,2)[1]||'');
const tag=args[0]||(await (await fetch(REPOSITORY.replace('github.com','api.github.com/repos')+'/releases/latest')).json()).tag_name;
if(!/^v\d+\.\d+\.\d+$/.test(tag||''))throw Error('Not a release tag: '+tag);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'sync-core-'));
try{
 if(!repo){repo=path.join(temp,'repo');execFileSync('git',['clone','--quiet','--depth','1','--branch',tag,REPOSITORY+'.git',repo],{stdio:'inherit'})}
 const git=(...a)=>execFileSync('git',['-C',repo,...a],{maxBuffer:1<<28});
 const show=file=>git('show',`refs/tags/${tag}:${file}`);
 const commit=git('rev-parse',`refs/tags/${tag}^{commit}`).toString().trim();

 // 1. The present copy must be what its manifest says, or somebody's change would vanish unseen.
 const manifestFile=path.join(ROOT,'source-manifest.json');
 const before=JSON.parse(await fs.readFile(manifestFile,'utf8'));
 for(const [name,hash] of Object.entries(before.files))if(sha256(await fs.readFile(path.join(VENDOR,name)))!==hash)throw Error('vendor/core was changed by hand: '+name);
 for(const patch of [...before.patches||[],...before.localPatches||[]])console.log(`Recorded change that this sync replaces, check that ${tag} has it: ${patch.commit.slice(0,8)} ${patch.description}`);

 // 2. Entry files, the editor's public folder, the font notices, and every import reachable from them.
 const files=new Map();
 const list=dir=>git('ls-tree','-r','--name-only',`refs/tags/${tag}`,dir).toString().split('\n').filter(Boolean);
 const queue=[...ENTRIES,...list(EDITOR+'public/'),...list(FONTS)];
 while(queue.length){
  const name=queue.shift();if(files.has(name))continue;
  const bytes=show(name);files.set(name,bytes);
  if(!name.endsWith('.js')||name.startsWith(EDITOR+'public/'))continue;
  const code=bytes.toString('utf8');
  for(const m of code.matchAll(/(?:\bfrom\s*|^\s*import\s*|\bimport\(\s*|\brequire\(\s*)['"](\.{1,2}\/[^'"]+)['"]/gm))queue.push(path.posix.join(path.posix.dirname(name),m[1]));
 }

 // 3. The engine and fonts that this release pins. Browsers get the 1 GB build, like Windows and the desktop demo:
 // every open editor reserves the whole heap up front there.
 const source=path.join(temp,'source');
 for(const name of [FETCH,'desktop/scripts/cjk-metric-fonts.js','desktop/scripts/lowa-js-patches.js']){await fs.mkdir(path.dirname(path.join(source,name)),{recursive:true});await fs.writeFile(path.join(source,name),show(name))}
 const base=/LOWA_BASE_URL:\s*(https:\S+)/.exec(show('.github/workflows/desktop-build.yml').toString())?.[1];
 if(!base)throw Error('No LOWA_BASE_URL in desktop-build.yml');
 const {FONT_PINS,METRIC_FONT_PINS,ASSETS,engineBaseFor,metric}=await loadCommonJs(path.join(source,FETCH),"\nmodule.exports.ASSETS=ASSETS;module.exports.metric=require('./cjk-metric-fonts');");
 const engineUrl=engineBaseFor(base,'win32'),engineVersion=path.posix.basename(engineUrl);
 const enginePins=JSON.parse(show('demo/lowa-engine.sha256.json'))['lowa-engine/'+engineVersion];
 if(!enginePins)throw Error('No pinned hashes for engine '+engineVersion);
 const assets={engineVersion,encodings:{'soffice.wasm':'br','soffice.data':'br'},files:{}};
 for(const name of ['soffice.js','soffice.wasm','soffice.data','soffice.data.js.metadata'])assets.files[`lowa/${engineVersion}/${name}`]={sha256:enginePins[name],url:engineUrl+name,...(name==='soffice.js'?{derive:'strip-leak-warning'}:{})};
 for(const [,name] of files.get(EDITOR+'bundled-fonts.js').toString().matchAll(/\burl: '\.\/([^'/]+)'/g)){
  const made=metric.METRIC_COLLECTIONS.find(c=>c.dest===name),original=made?made.src:name;
  const asset=ASSETS.find(a=>a.dest===original),pin=FONT_PINS[original];
  assets.files[name]={sha256:made?METRIC_FONT_PINS[name]:pin.sha256,url:asset.url,...(pin.mirror?{mirror:pin.mirror}:{}),...(made?{derive:'metric-faces',sourceSha256:pin.sha256}:{}),...(asset.zipEntry?{zipEntrySuffix:asset.zipEntry}:{})};
 }

 // 4. Fetch (or reuse) every asset: the release pins hashes, and the lengths come from the verified bytes.
 const staged=path.join(temp,'vendor');
 for(const [name,bytes] of files){await fs.mkdir(path.dirname(path.join(staged,name)),{recursive:true});await fs.writeFile(path.join(staged,name),bytes)}
 for(const [name,entry] of Object.entries(assets.files)){
  const target=path.join(CACHE,name);let bytes;
  try{bytes=await fs.readFile(target)}catch{}
  if(!bytes||sha256(bytes)!==entry.sha256){console.log('Fetching '+name);bytes=await fetchAsset(name,entry,staged)}
  if(sha256(bytes)!==entry.sha256)throw Error('Asset hash mismatch: '+name);
  await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes);
  assets.files[name]={bytes:bytes.length,...entry};
 }

 // 5. The notices name the same release, commit and engine.
 const noticesFile=path.join(ROOT,'UPSTREAM.md'),oldEngine=JSON.parse(await fs.readFile(path.join(ROOT,'asset-manifest.json'),'utf8')).engineVersion;
 let notices=await fs.readFile(noticesFile,'utf8');
 for(const [from,to] of [[before.commit,commit],['release '+before.version,'release '+tag.slice(1)],[oldEngine,engineVersion]]){
  if(!from||!notices.includes(from))throw Error('UPSTREAM.md does not name '+from);
  notices=notices.replaceAll(from,to);
 }

 // 6. Everything checked: write.
 await fs.rm(VENDOR,{recursive:true});await fs.cp(staged,VENDOR,{recursive:true});
 const names=[...files.keys()].sort();
 await fs.writeFile(manifestFile,JSON.stringify({repository:REPOSITORY,commit,version:tag.slice(1),files:Object.fromEntries(names.map(n=>[n,sha256(files.get(n))]))},null,2)+'\n');
 await fs.writeFile(path.join(ROOT,'asset-manifest.json'),JSON.stringify(assets,null,2)+'\n');
 await fs.writeFile(path.join(ROOT,'src/engine.js'),`// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors\n// SPDX-License-Identifier: AGPL-3.0-or-later\n// Written by scripts/sync-core.mjs. The version is part of the address, so a new engine never replaces the bytes behind an old one.\nexport const ENGINE_BASE='/web/editor/lowa/${engineVersion}/';\n`);
 await fs.writeFile(noticesFile,notices);
 const count=(label,list)=>list.length&&console.log(`${label} (${list.length}):\n  ${list.join('\n  ')}`);
 count('Changed',names.filter(n=>before.files[n]&&before.files[n]!==sha256(files.get(n))));
 count('Added',names.filter(n=>!before.files[n]));
 count('Removed',Object.keys(before.files).filter(n=>!files.has(n)));
 console.log(`Editor ${before.version} -> ${tag.slice(1)} (${commit.slice(0,8)}), engine ${engineVersion}. Next: npm test && npm run build.`);
}finally{await fs.rm(temp,{recursive:true,force:true})}
