// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {build} from 'vite';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {encodeFontRepresentations,mapAssetOrigin,mapFontRequests,mapFontFetching,mapLateFontAliases,mapFontSelection,mapSystemFonts} from './asset-representations.mjs';
import {computeAssetBundleFromSource,engineManifestKey,ENGINE_FILES} from './asset-bundle.mjs';
import {mapReadOnlyLoad,mapRuntimeTransport} from './runtime-transform.mjs';
import {mapCaretLineHeight,mapImeCaret} from './ime-caret-transform.mjs';
import {resourceSizes} from './progress-sizes.mjs';
import {brandEditor,brandPlugin,readBrand} from './brand.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=process.env.AWD_WEB_BUILD_OUT?path.resolve(process.env.AWD_WEB_BUILD_OUT):path.resolve(root,'../public/web');
const brand=await readBrand(root);
const source=JSON.parse(await fs.readFile(path.join(root,'source-manifest.json'),'utf8'));
for(const [name,hash] of Object.entries(source.files)){
 const bytes=await fs.readFile(path.join(root,'vendor/core',name));
 if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Vendored source changed: '+name);
}
const assetDir=process.env.AWD_WEB_BUILD_ASSETS?path.resolve(process.env.AWD_WEB_BUILD_ASSETS):path.join(root,'.cache/editor-assets');
const manifestPath=process.env.AWD_WEB_BUILD_MANIFEST?path.resolve(process.env.AWD_WEB_BUILD_MANIFEST):path.join(root,'asset-manifest.json');
try{await fs.access(path.join(assetDir,'lowa/soffice.wasm'))}catch{throw Error('Editor assets missing. Run npm run prepare:assets in web-workbench first.')}
const assets=JSON.parse(await fs.readFile(manifestPath,'utf8'));
const sizes=await resourceSizes(assetDir,assets);
const assetBundle=await computeAssetBundleFromSource(assetDir,assets);
const bundleStateModule=path.join(root,'src/asset-bundle-state.js');
const bundleInit=`import {configureAssetBundle} from ${JSON.stringify(bundleStateModule)};\nconfigureAssetBundle(${JSON.stringify(assetBundle)});\n`;
await build({
 configFile:false,
 root,
 base:'/web/',
 plugins:[
  brandPlugin(brand),
  {
   name:'web-shell-asset-bundle',
   transform(code,id){
    if(id===path.join(root,'src/main.js'))return bundleInit+code;
   },
  },
 ],
 build:{outDir:out,emptyOutDir:true,target:'es2022'},
});
await build({
 configFile:false,
 root:path.join(root,'vendor/core/frontend/src/zetaoffice'),
 base:'./',
 plugins:[
  brandPlugin(brand),
  {
   name:'web-editor-transport',
   transform(code,id){
    if(id===path.join(root,'vendor/core/frontend/src/zetaoffice/editor-main.js'))return bundleInit+`import {configureBootProgress} from ${JSON.stringify(path.join(root,'src/load-progress.js'))};\nimport {bootProgressSizesFromBundle as __bootProgressSizesFromBundle} from ${JSON.stringify(bundleStateModule)};\nconst __fallbackBootSizes=${JSON.stringify(sizes)};\nconst __configureEditorBootProgress=(b)=>configureBootProgress(__bootProgressSizesFromBundle(b,__fallbackBootSizes));\n`+mapSystemFonts(mapAssetOrigin(mapFontSelection(mapFontRequests(code,assetBundle.setId)),path.join(root,'src/asset-origin.js'),bundleStateModule),{syncBundle:true,onBundleReady:'__configureEditorBootProgress(__activeBundle)'});
    if(id===path.join(root,'vendor/core/frontend/src/composables/zetaOfficeBoot.js'))return mapRuntimeTransport(mapFontFetching(mapLateFontAliases(code),path.join(root,'src/font-transport.js'),bundleStateModule),path.join(root,'src/runtime-transport.js'),bundleStateModule);
    if(id===path.join(root,'vendor/core/frontend/src/composables/zetaOfficeImeOverlay.js'))return mapImeCaret(code);
   },
  },
 ],
 build:{outDir:path.join(out,'editor'),emptyOutDir:true,target:'esnext',rollupOptions:{input:path.join(root,'vendor/core/frontend/src/zetaoffice/editor.html')}},
});
// Copy non-lowa assets (original raw fonts, etc.) into editor/, and place the
// LOWA engine files under versioned editor/lowa/<setId>/ so engine + fonts share
// one atomic release-set identity across CDN and same-origin fallback.
for(const entry of await fs.readdir(assetDir,{withFileTypes:true})){
 if(entry.name==='lowa')continue;
 await fs.cp(path.join(assetDir,entry.name),path.join(out,'editor',entry.name),{recursive:true});
}
const versionedLowaOut=path.join(out,'editor','lowa',assetBundle.setId);
await fs.mkdir(versionedLowaOut,{recursive:true});
const engineSrcDir=path.dirname(path.join(assetDir,engineManifestKey(assets,ENGINE_FILES[0])));
for(const entry of await fs.readdir(engineSrcDir,{withFileTypes:true})){
 if(entry.isFile())await fs.copyFile(path.join(engineSrcDir,entry.name),path.join(versionedLowaOut,entry.name));
}
const thread=path.join(out,'editor','office_thread.js');
await fs.writeFile(thread,brandEditor(mapCaretLineHeight(mapReadOnlyLoad(await fs.readFile(thread,'utf8'))),brand));
await encodeFontRepresentations(out,assets,{setId:assetBundle.setId});
const bundleJson=JSON.stringify(assetBundle,null,2)+'\n';
await fs.writeFile(path.join(out,'asset-bundle.json'),bundleJson);
await fs.writeFile(path.join(versionedLowaOut,'bundle.json'),bundleJson);
await fs.copyFile(path.join(root,'UPSTREAM.md'),path.join(out,'UPSTREAM.md'));
await fs.copyFile(path.join(root,'vendor/core/LICENSE'),path.join(out,'LICENSE'));
await fs.copyFile(path.join(root,'source-manifest.json'),path.join(out,'source-manifest.json'));
// Where the engine was fetched from matters while building only; another brand does not publish our address.
if(brand.isDefault)await fs.copyFile(manifestPath,path.join(out,'asset-manifest.json'));
else await fs.writeFile(path.join(out,'asset-manifest.json'),JSON.stringify({...assets,files:Object.fromEntries(Object.entries(assets.files).map(([name,{url,...entry}])=>[name,entry]))},null,2)+'\n');
await fs.cp(path.join(root,'licenses'),path.join(out,'licenses'),{recursive:true});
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
console.log(`Web workbench built at public/web/ (asset set ${assetBundle.setId}); serve same-origin with COOP/COEP and asset Content-Encoding.`);
