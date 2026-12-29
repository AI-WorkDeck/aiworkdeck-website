// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {build} from 'vite';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {encodeFontRepresentations,fontNames,mapFontRequests,mapFontFetching,mapLateFontAliases,mapSystemFonts} from './asset-representations.mjs';
import {mapRuntimeTransport} from './runtime-transform.mjs';
import {resourceSizes} from './progress-sizes.mjs';
import {ENGINE_BASE} from '../src/engine.js';
import {BUNDLED_FACES} from '../src/late-fonts.js';
import {brandEditor,brandPlugin,readBrand} from './brand.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(root,'../public/web');
const brand=await readBrand(root);
const source=JSON.parse(await fs.readFile(path.join(root,'source-manifest.json'),'utf8'));
for(const [name,hash] of Object.entries(source.files)){
 const bytes=await fs.readFile(path.join(root,'vendor/core',name));
 if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Vendored source changed: '+name);
}
const assetDir=path.join(root,'.cache/editor-assets');
const assets=JSON.parse(await fs.readFile(path.join(root,'asset-manifest.json'),'utf8'));
if(ENGINE_BASE!==`/web/editor/lowa/${assets.engineVersion}/`)throw Error('src/engine.js and asset-manifest.json name different engines');
for(const name of Object.keys(assets.files))try{await fs.access(path.join(assetDir,name))}catch{throw Error('Editor assets missing. Run npm run prepare:assets in web-workbench first.')}
const sizes=await resourceSizes(assetDir,assets);
await build({configFile:false,root,base:'/web/',plugins:[brandPlugin(brand)],build:{outDir:out,emptyOutDir:true,target:'es2022'}});
await build({configFile:false,root:path.join(root,'vendor/core/frontend/src/zetaoffice'),base:'./',plugins:[brandPlugin(brand),{name:'web-editor-transport',transform(code,id){if(id===path.join(root,'vendor/core/frontend/src/zetaoffice/editor-main.js'))return `import {configureBootProgress} from ${JSON.stringify(path.join(root,'src/load-progress.js'))};\nconfigureBootProgress(${JSON.stringify(sizes)});\n`+mapSystemFonts(code);if(id===path.join(root,'vendor/core/frontend/src/zetaoffice/bundled-fonts.js'))return mapFontRequests(code,fontNames(assets));if(id===path.join(root,'vendor/core/frontend/src/composables/zetaOfficeBoot.js'))return mapRuntimeTransport(mapFontFetching(mapLateFontAliases(code,BUNDLED_FACES),path.join(root,'src/font-transport.js')),path.join(root,'src/runtime-transport.js'))}}],build:{outDir:path.join(out,'editor'),emptyOutDir:true,target:'esnext',rollupOptions:{input:path.join(root,'vendor/core/frontend/src/zetaoffice/editor.html')}}});
for(const name of Object.keys(assets.files))await fs.cp(path.join(assetDir,name),path.join(out,'editor',name));
for(const name of ['office_thread.js','zeta.js']){const file=path.join(out,'editor',name);await fs.writeFile(file,brandEditor(await fs.readFile(file,'utf8'),brand))}
await encodeFontRepresentations(out,assets);
await fs.copyFile(path.join(root,'UPSTREAM.md'),path.join(out,'UPSTREAM.md'));
await fs.copyFile(path.join(root,'vendor/core/LICENSE'),path.join(out,'LICENSE'));
await fs.copyFile(path.join(root,'source-manifest.json'),path.join(out,'source-manifest.json'));
// Where the engine was fetched from matters while building only; another brand does not publish our address.
if(brand.isDefault)await fs.copyFile(path.join(root,'asset-manifest.json'),path.join(out,'asset-manifest.json'));
else await fs.writeFile(path.join(out,'asset-manifest.json'),JSON.stringify({...assets,files:Object.fromEntries(Object.entries(assets.files).map(([name,{url,mirror,...entry}])=>[name,entry]))},null,2)+'\n');
await fs.cp(path.join(root,'licenses'),path.join(out,'licenses'),{recursive:true});
await fs.cp(path.join(root,'vendor/core/desktop/scripts/fonts'),path.join(out,'licenses'),{recursive:true});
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
await fs.writeFile(path.join(out,'source.zip.sha256'),createHash('sha256').update(sourceZip).digest('hex')+'  source.zip\n');
console.log('Web workbench built at public/web/; serve same-origin with COOP/COEP and asset Content-Encoding.');
