// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Every editor file is served under a name made from its content, so the bytes behind an address never change:
//   editor/lowa/<id>/soffice.*             the engine; <id> covers all of its files
//   editor/cjk-kai-<id>.ttf                a font, and its Brotli copy editor/compressed/cjk-kai-<id>.ttf
//   editor/v/<id>/editor.html, zeta.js …   the page and its scripts, with the addresses above written into them
// Pages opened before a release keep asking for their own names; the install and rollback scripts keep those files.
// Node built-ins only: the deployment scripts load this file on the server.
import path from 'node:path';
import {createHash} from 'node:crypto';

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
/** One id for a set of files. `hashes`: {name: sha256}. */
export const contentId=hashes=>sha256(Object.keys(hashes).sort().map(name=>name+' '+hashes[name]+'\n').join('')).slice(0,16);
const isEngine=name=>name.startsWith('lowa/');

/** {name in asset-manifest.json: name under /web/editor/} */
export function publishedNames(assets){
 const names=Object.keys(assets.files),engine=names.filter(isEngine);
 const id=contentId(Object.fromEntries(engine.map(name=>[path.posix.basename(name),assets.files[name].sha256])));
 return Object.fromEntries(names.map(name=>{
  if(isEngine(name))return [name,`lowa/${id}/${path.posix.basename(name)}`];
  const {name:stem,ext}=path.posix.parse(name);
  return [name,`${stem}-${assets.files[name].sha256.slice(0,12)}${ext}`];
 }));
}
/** asset-manifest.json as it is published: the same entries under the names they are served as. */
export function publishedAssets(assets){
 const names=publishedNames(assets);
 return {...assets,files:Object.fromEntries(Object.entries(assets.files).map(([name,entry])=>[names[name],entry]))};
}
/** src/engine.js: the addresses for the page code and for the website's prefetch. The build fails when it is out of date. */
export function addressModule(assets){
 const names=publishedNames(assets),engine=Object.keys(names).find(isEngine),fonts=Object.entries(names).filter(([name])=>!isEngine(name));
 return `// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Written by scripts/write-addresses.mjs from asset-manifest.json. The names come from the content; do not edit.
export const ENGINE_BASE='/web/editor/${path.posix.dirname(names[engine])}/';
/** Bundled font files and the addresses of their Brotli copies. */
export const FONT_URLS=Object.freeze({
${fonts.map(([name,published])=>` '${name}':'/web/editor/compressed/${published}',`).join('\n')}
});
`;
}

/** Checks a packaged release: every name fits its content, and every engine, font and page address written into its
 *  scripts leads to a file of this release. `files`: {path: {sha256}} of the release, `read(path)` returns text. */
export async function verifyPublishedNames(files,assets,read){
 const names=Object.keys(files),under=folder=>Object.fromEntries(names.filter(name=>name.startsWith(folder)).map(name=>[name.slice(folder.length),files[name].sha256]));
 const engineNames=Object.keys(assets.files).filter(isEngine),engineFolder='editor/'+path.posix.dirname(engineNames[0]||'lowa/none/x')+'/';
 if(engineFolder!==`editor/lowa/${contentId(under(engineFolder))}/`)throw Error('The engine changed but its address did not: '+engineFolder);
 const fonts=Object.keys(assets.files).filter(name=>!isEngine(name));
 for(const name of fonts)if(!name.includes(`-${files['editor/'+name]?.sha256.slice(0,12)}.`))throw Error('A font changed but its name did not: '+name);
 const pages=names.filter(name=>/^editor\/v\/[^/]+\/editor\.html$/.test(name));
 if(pages.length!==1)throw Error('Expected one editor page, found '+pages.length);
 const page=pages[0],folder=path.posix.dirname(page)+'/';
 if(folder!==`editor/v/${contentId(under(folder))}/`)throw Error('The editor page or a script changed but the address did not: '+folder);
 const stray=names.filter(name=>name.startsWith('editor/')&&!name.startsWith(folder)&&!name.startsWith(engineFolder)&&!fonts.some(font=>name==='editor/'+font||name==='editor/compressed/'+font));
 if(stray.length)throw Error('Editor file without a content name: '+stray.join(', '));
 const addresses=async list=>{const found=new Set();for(const name of list)for(const [address] of (await read(name)).matchAll(/\/web\/editor\/(?:[\w.-]+\/)*[\w.-]*/g))found.add(address.slice('/web/'.length));return found};
 const inEditor=await addresses(names.filter(name=>name.startsWith(folder)&&/\.(?:js|html)$/.test(name))),inPage=await addresses(names.filter(name=>/^assets\/.*\.js$/.test(name)));
 for(const address of [...inEditor,...inPage]){
  if(address===engineFolder){for(const name of ['soffice.js','soffice.wasm','soffice.data','soffice.data.js.metadata'])if(!files[engineFolder+name])throw Error('Missing engine file: '+engineFolder+name)}
  else if(address!=='editor/compressed/'&&!files[address])throw Error('The editor asks for a file that is not in this release: '+address);
 }
 const required=[engineFolder,...fonts.map(name=>'editor/compressed/'+name)].filter(address=>!inEditor.has(address));
 if(required.length)throw Error('The editor scripts do not name '+required.join(', '));
 if(!inPage.has(page))throw Error('The workbench does not open '+page);
}
