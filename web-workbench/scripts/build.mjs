// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {build} from 'vite';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {encodeFontRepresentations,mapEngineAddress,mapFontRequests,mapFontFetching,mapLateFontAliases,mapSystemFonts} from './asset-representations.mjs';
import {mapKeepView,mapRuntimeTransport} from './runtime-transform.mjs';
import {mapCaretLineHeight,mapImeCaret} from './ime-caret-transform.mjs';
import {resourceSizes} from './progress-sizes.mjs';
import {ENGINE_BASE,FONT_URLS} from '../src/engine.js';
import {addressModule,contentId,publishedAssets,publishedNames} from './published-names.mjs';
import {BUNDLED_FACES} from '../src/late-fonts.js';
import {brandEditor,brandPlugin,readBrand} from './brand.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const out=path.resolve(root,'../public/web');
const brand=await readBrand(root);
const source=JSON.parse(await fs.readFile(path.join(root,'source-manifest.json'),'utf8'));
for(const [name,hash] of Object.entries(source.files)){
 const bytes=await fs.readFile(path.join(root,'vendor/core',name));
 if(sha256(bytes)!==hash)throw Error('Vendored source changed: '+name);
}
const assetDir=path.join(root,'.cache/editor-assets');
const assets=JSON.parse(await fs.readFile(path.join(root,'asset-manifest.json'),'utf8'));
if(await fs.readFile(path.join(root,'src/engine.js'),'utf8')!==addressModule(assets))throw Error('src/engine.js does not match asset-manifest.json. Run node scripts/write-addresses.mjs');
for(const [name,pin] of Object.entries(assets.files)){
 let bytes;try{bytes=await fs.readFile(path.join(assetDir,name))}catch{throw Error('Editor assets missing. Run npm run prepare:assets in web-workbench first.')}
 if(sha256(bytes)!==pin.sha256)throw Error('Editor asset differs from asset-manifest.json: '+name);
}
const sizes=await resourceSizes(assetDir,assets);
// The editor page first: the workbench opens it under a name made from everything in its folder.
const editorDir=path.join(root,'.cache/editor-page');
await build({configFile:false,root:path.join(root,'vendor/core/frontend/src/zetaoffice'),base:'./',plugins:[brandPlugin(brand),{name:'web-editor-transport',transform(code,id){if(id===path.join(root,'vendor/core/frontend/src/zetaoffice/editor-main.js'))return `import {configureBootProgress} from ${JSON.stringify(path.join(root,'src/load-progress.js'))};\nconfigureBootProgress(${JSON.stringify(sizes)});\n`+mapEngineAddress(mapSystemFonts(code),ENGINE_BASE);if(id===path.join(root,'vendor/core/frontend/src/zetaoffice/bundled-fonts.js'))return mapFontRequests(code,FONT_URLS);if(id===path.join(root,'vendor/core/frontend/src/composables/zetaOfficeBoot.js'))return mapRuntimeTransport(mapFontFetching(mapLateFontAliases(code,BUNDLED_FACES),path.join(root,'src/font-transport.js')),path.join(root,'src/runtime-transport.js'));if(id===path.join(root,'vendor/core/frontend/src/composables/zetaOfficeImeOverlay.js'))return mapImeCaret(code)}}],build:{outDir:editorDir,emptyOutDir:true,target:'esnext',rollupOptions:{input:path.join(root,'vendor/core/frontend/src/zetaoffice/editor.html')}}});
for(const name of ['office_thread.js','zeta.js']){const file=path.join(editorDir,name);const code=await fs.readFile(file,'utf8');await fs.writeFile(file,brandEditor(name==='office_thread.js'?mapKeepView(mapCaretLineHeight(code)):code,brand))}
const pageFiles=(await fs.readdir(editorDir,{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>path.relative(editorDir,path.join(e.parentPath,e.name)));
const pageHashes={};for(const name of pageFiles)pageHashes[name.replaceAll(path.sep,'/')]=sha256(await fs.readFile(path.join(editorDir,name)));
const pageFolder=`editor/v/${contentId(pageHashes)}`;
await build({configFile:false,root,base:'/web/',define:{__EDITOR_PAGE__:JSON.stringify(`/web/${pageFolder}/editor.html`)},plugins:[brandPlugin(brand)],build:{outDir:out,emptyOutDir:true,target:'es2022'}});
await fs.cp(editorDir,path.join(out,pageFolder),{recursive:true});
const names=publishedNames(assets),published=publishedAssets(assets);
for(const name of Object.keys(assets.files))await fs.cp(path.join(assetDir,name),path.join(out,'editor',names[name]));
await encodeFontRepresentations(out,published);
await fs.copyFile(path.join(root,'UPSTREAM.md'),path.join(out,'UPSTREAM.md'));
await fs.copyFile(path.join(root,'vendor/core/LICENSE'),path.join(out,'LICENSE'));
await fs.copyFile(path.join(root,'source-manifest.json'),path.join(out,'source-manifest.json'));
// Where the engine was fetched from matters while building only; another brand does not publish our address.
await fs.writeFile(path.join(out,'asset-manifest.json'),JSON.stringify(brand.isDefault?published:{...published,files:Object.fromEntries(Object.entries(published.files).map(([name,{url,mirror,...entry}])=>[name,entry]))},null,2)+'\n');
await fs.cp(path.join(root,'licenses'),path.join(out,'licenses'),{recursive:true});
// The licence gets the name the notice gives it, as in the desktop build (fetch-lowa-assets.js, METRIC_FONT_TEXTS).
const fontTexts=path.join(root,'vendor/core/desktop/scripts/fonts');
await fs.copyFile(path.join(fontTexts,'cjk-metric-fonts-NOTICE.txt'),path.join(out,'licenses/cjk-metric-fonts-NOTICE.txt'));
await fs.copyFile(path.join(fontTexts,'OFL-1.1-noto-cjk.txt'),path.join(out,'licenses/cjk-metric-fonts-OFL.txt'));
// Explicit allowlist: never archive the private website, credentials or generated data.
const archive=new JSZip();
async function addSource(relative){
 const file=path.join(root,relative),stat=await fs.lstat(file);
 if(stat.isSymbolicLink())throw Error('Source archive rejects symlinks: '+relative);
 if(stat.isDirectory()){for(const name of (await fs.readdir(file)).sort())await addSource(path.join(relative,name));return}
 archive.file('web-workbench/'+relative.replaceAll(path.sep,'/'),await fs.readFile(file),{date:new Date('2026-01-01T00:00:00Z')});
}
for(const entry of ['src','vendor','scripts','tests','licenses','index.html','package.json','package-lock.json','source-manifest.json','asset-manifest.json','README.md','UPSTREAM.md'])await addSource(entry);
archive.file('web-workbench/brand.json',JSON.stringify(brand,null,1)+'\n',{date:new Date('2026-01-01T00:00:00Z')});
const sourceZip=await archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
await fs.writeFile(path.join(out,'source.zip'),sourceZip);
await fs.writeFile(path.join(out,'source.zip.sha256'),sha256(sourceZip)+'  source.zip\n');
console.log('Web workbench built at public/web/; serve same-origin with COOP/COEP and asset Content-Encoding.');
