// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {brotliCompressSync,brotliDecompressSync,constants} from 'node:zlib';
/** Bundled fonts in the asset manifest: the entries next to editor.html, not the engine folder. */
export const fontNames=assets=>Object.keys(assets.files).filter(name=>!name.includes('/'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const mime=name=>'font/'+({'.ttf':'ttf','.ttc':'collection'}[path.extname(name)]??'otf');
/** bundled-fonts.js: every font to the address of its Brotli copy. Fails when the vendored list and `urls` differ. */
export function mapFontRequests(code,urls){
 const found=[];
 code=code.replace(/\burl: '\.\/([^'/]+)'/g,(_,name)=>{found.push(name);return `url: '${urls[name]}'`});
 if(JSON.stringify([...found].sort())!==JSON.stringify(Object.keys(urls).sort()))throw Error('Bundled font list differs from asset-manifest.json: '+found.join(', '));
 return code;
}
// The engine address is part of the page, so a page opened before a release keeps its own engine.
export function mapEngineAddress(code,base){
 const start="sofficeBaseUrl: q.get('lowa') || 'https://cdn.zetaoffice.net/zetaoffice_latest/'";
 if(code.split(start).length!==2)throw Error('Expected exactly one engine address');
 return code.replace(start,`sofficeBaseUrl: '${base}'`);
}
// The shared editor asks the desktop app for local system fonts before it boots. The web has none: skip the request.
export function mapSystemFonts(code){
 const start='loadSystemFonts().then((systemFonts) => startEditorEndpoint({';
 if(code.split(start).length!==2)throw Error('Expected exactly one system font query');
 return code.replace(start,'Promise.resolve([]).then((systemFonts) => startEditorEndpoint({');
}
// A font added after boot (src/late-fonts.js) must win over the stand-in chosen at boot. So the alias rules name every
// bundled family, wanted ones first; fontconfig passes over the ones this boot does not have.
export function mapLateFontAliases(code,faces){
 const call='buildCjkAliasConf(availableByCategory, systemFamilies)\n';
 if(code.split(call).length!==2)throw Error('Expected exactly one pinned font alias call');
 return code.replace(call,`buildCjkAliasConf(${JSON.stringify(Object.fromEntries(faces.map(face=>[face.category,face.family])))}, systemFamilies)\n`);
}
export function mapFontFetching(code,transportModule){
 const original=`        let r = await fetch(f.url)
        // A collection missing from an older dist: the plain font, without the extra faces.
        if (!r.ok && f.fallbackUrl) { log('CJK font not found at ' + f.url + ', using ' + f.fallbackUrl); f = Object.assign({}, f, { url: f.fallbackUrl, faces: null }); r = await fetch(f.url) }
        if (!r.ok) { log('CJK font not found at ' + f.url + ' (skipping)'); return null }
        const bytes = new Uint8Array(await r.arrayBuffer())`;
 if(code.split(original).length!==2)throw Error('Expected pinned font fetch block');
 const failure="        log('CJK font fetch failed: ' + f.url + ' — ' + e + ' (skipping)')";
 if(code.split(failure).length!==2)throw Error('Expected pinned font failure block');
 return `import {fetchFontBytes} from ${JSON.stringify(transportModule)};\n`+code.replace(original,'        const bytes = await fetchFontBytes(f.url, log)').replace(failure,"        if(e?.code==='REQUIRED_FONT_UNAVAILABLE')throw e\n"+failure);
}
export async function encodeFontRepresentations(root,assets){
 const files={};await fs.mkdir(path.join(root,'editor/compressed'),{recursive:true});
 for(const name of fontNames(assets)){
  const decoded=await fs.readFile(path.join(root,'editor',name)),pinned=assets.files[name];
  if(!pinned||decoded.length!==pinned.bytes||hash(decoded)!==pinned.sha256)throw Error('Original font hash mismatch: '+name);
  const encoded=brotliCompressSync(decoded,{params:{[constants.BROTLI_PARAM_QUALITY]:6}});
  const target='editor/compressed/'+name;
  files[target]={originalPath:'editor/'+name,contentEncoding:'br',contentType:mime(name),encoded:{bytes:encoded.length,sha256:hash(encoded)},decoded:{bytes:decoded.length,sha256:hash(decoded)}};
  await fs.writeFile(path.join(root,target),encoded);
 }
 await fs.writeFile(path.join(root,'representation-manifest.json'),JSON.stringify({version:1,files},null,2)+'\n');
 return verifyFontRepresentations(root,assets);
}
export async function verifyFontRepresentations(root,assets){
 const manifest=JSON.parse(await fs.readFile(path.join(root,'representation-manifest.json'),'utf8'));
 const expected=fontNames(assets).map(name=>'editor/compressed/'+name).sort();
 if(manifest.version!==1||JSON.stringify(Object.keys(manifest.files||{}).sort())!==JSON.stringify(expected))throw Error('Unexpected font representation set');
 for(const name of fontNames(assets)){
  const key='editor/compressed/'+name,r=manifest.files[key],pinned=assets.files[name];
  if(r.originalPath!=='editor/'+name||r.contentEncoding!=='br'||r.contentType!==mime(name)||!pinned||r.decoded.bytes!==pinned.bytes||r.decoded.sha256!==pinned.sha256)throw Error('Invalid font representation contract: '+name);
  const encoded=await fs.readFile(path.join(root,key));
  if(encoded.length!==r.encoded.bytes||hash(encoded)!==r.encoded.sha256)throw Error('Encoded font mismatch: '+name);
  const decoded=brotliDecompressSync(encoded);
  if(decoded.length!==pinned.bytes||hash(decoded)!==pinned.sha256)throw Error('Decoded font mismatch: '+name);
 }
 return manifest;
}
