// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Downloads one entry of asset-manifest.json and turns it into the bytes the editor is served.
import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';
export const ROOT=fileURLToPath(new URL('../',import.meta.url));
export const VENDOR=path.join(ROOT,'vendor/core');
export const CACHE=path.join(ROOT,'.cache/editor-assets');
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

/** The desktop scripts are CommonJS, which Node would read as ES modules inside this package. */
export async function loadCommonJs(file,suffix=''){
 const module={exports:{}};
 new Function('module','exports','require','__dirname','__filename',await fs.readFile(file,'utf8')+suffix)(module,module.exports,createRequire(file),path.dirname(file),file);
 return module.exports;
}
function download(url,depth=0){return new Promise((resolve,reject)=>{
 if(depth>8)return reject(Error('Too many asset redirects'));
 const req=https.get(url,{headers:{'Accept-Encoding':'identity','User-Agent':'web-workbench-assets/1.0'}},res=>{
  if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();return resolve(download(new URL(res.headers.location,url).href,depth+1))}
  if(res.statusCode!==200){res.resume();return reject(Error('Asset HTTP '+res.statusCode))}
  const chunks=[];let size=0;res.on('data',c=>{size+=c.length;if(size>200*1024*1024)req.destroy(Error('Asset too large'));else chunks.push(c)});res.on('end',()=>resolve(Buffer.concat(chunks)));res.on('error',reject);
 });req.setTimeout(90000,()=>req.destroy(Error('Asset download timed out')));req.on('error',reject);
})}
/** `sourceSha256` pins the download itself where the served file is made from it. */
export async function fetchAsset(name,entry,vendor=VENDOR){
 const check=bytes=>{if(entry.sourceSha256&&sha256(bytes)!==entry.sourceSha256)throw Error('Asset source hash mismatch: '+name);return bytes};
 let bytes;
 try{bytes=check(await download(entry.url))}
 catch(error){if(!entry.mirror)throw error;console.warn(`${name}: ${error.message}; trying the mirror`);bytes=check(await download(entry.mirror))}
 if(entry.zipEntrySuffix){const zip=await JSZip.loadAsync(bytes);const match=Object.values(zip.files).find(f=>!f.dir&&f.name.endsWith(entry.zipEntrySuffix)&&!f.name.includes('__MACOSX'));if(!match)throw Error('Font archive entry missing');bytes=await match.async('nodebuffer')}
 return deriveAsset(name,entry,bytes,vendor);
}
/** The served bytes of an entry made from its published file; an entry without `derive` is served as published. */
export async function deriveAsset(name,entry,bytes,vendor=VENDOR){
 if(entry.derive==='metric-faces'){
  const {buildCollection,METRIC_COLLECTIONS}=await loadCommonJs(path.join(vendor,'desktop/scripts/cjk-metric-fonts.js'));
  bytes=buildCollection(bytes,METRIC_COLLECTIONS.find(c=>c.dest===name).faces);
 }else if(entry.derive==='strip-leak-warning'){
  const {stripEmbindLeakWarning}=await loadCommonJs(path.join(vendor,'desktop/scripts/lowa-js-patches.js'));
  bytes=Buffer.from(stripEmbindLeakWarning(bytes.toString('utf8')).text);
 }else if(entry.derive)throw Error('Unknown asset derivation: '+entry.derive);
 return bytes;
}
export const validAsset=(bytes,entry)=>bytes.length===entry.bytes&&sha256(bytes)===entry.sha256;
