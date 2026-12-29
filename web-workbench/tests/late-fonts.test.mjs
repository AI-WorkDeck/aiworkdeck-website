// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import JSZip from 'jszip';
import {fontCarrier,registerFonts} from '../src/late-fonts.js';
import {LATE_FONT_FAMILIES} from '../src/late-font-families.js';
import {mapLateFontAliases} from '../scripts/asset-representations.mjs';

const vendor=new URL('../vendor/core/frontend/src/',import.meta.url),read=p=>fs.readFile(new URL(p,vendor),'utf8');
const bytes=new Uint8Array([1,2,3]),font=[{category:'fangsong',bytes}],name=LATE_FONT_FAMILIES.fangsong;
const session=(families,extra={})=>{const calls=[];return {calls,file:null,run:fn=>fn(),exec:async(action,params)=>{calls.push([action,params]);return action==='list_fonts'?{families}:{}},...extra}};

test('late fonts carry the same family names as a boot',async()=>{
 const main=await read('zetaoffice/editor-main.js');
 for(const [category,family] of Object.entries(LATE_FONT_FAMILIES))assert.ok(main.includes(`family: '${family}', category: '${category}'`),category);
});
test('the carrier embeds each font and flushes the 256 remembered lookups',async()=>{
 const zip=await JSZip.loadAsync(await fontCarrier([...font,{category:'kai',bytes:new Uint8Array([9])}]));
 const table=await zip.file('word/fontTable.xml').async('string');
 assert.deepEqual([...table.matchAll(/w:name="([^"]*)"><w:embedRegular r:id="(rId\d)"/g)].map(m=>[m[1],m[2]]),[[name,'rId1'],['霞鹜文楷','rId2']]);
 assert.deepEqual(await zip.file('word/fonts/font1.odttf').async('uint8array'),bytes);
 assert.ok(new Set((await zip.file('word/document.xml').async('string')).match(/w:eastAsia="[^"]*"/g)).size>256);
});
test('registration succeeds only when the engine lists every font',async()=>{
 assert.equal(await registerFonts(session(['Noto Sans SC',name]),font),true);
 assert.equal(await registerFonts(session(['Noto Sans SC']),font),false);
 assert.equal(await registerFonts(session([],{exec:async()=>{throw Error('engine gone')}}),font),false);
});
test('the carrier never replaces an open document',async()=>{
 const open=session([name],{file:{id:'a'}});
 assert.equal(await registerFonts(open,font),false);assert.deepEqual(open.calls,[]);
});
test('aliases prefer a font added later, and are unchanged when every font was booted',async()=>{
 const code=await read('composables/zetaOfficeBoot.js'),dir=await fs.mkdtemp(path.join(os.tmpdir(),'awd-alias-'));
 try{
  const load=async(source,file)=>{const from=source.indexOf('const normFamily'),to=source.indexOf('/**\n * Boot ZetaOffice');const tail=source.indexOf('\nconst LATE_FAMILIES');await fs.writeFile(path.join(dir,file),source.slice(from,to)+(tail<0?'':source.slice(tail)));return (await import(pathToFileURL(path.join(dir,file)))).buildCjkAliasConf};
  const before=await load(code,'a.mjs'),after=await load(mapLateFontAliases(code),'b.mjs');
  assert.deepEqual(after(LATE_FONT_FAMILIES),before(LATE_FONT_FAMILIES));
  const {conf}=after({sans:'Noto Sans SC'});
  const targets=family=>[...conf.split(`<string>${family}</string></test>`)[1].split('</edit>')[0].matchAll(/<string>([^<]+)</g)].map(m=>m[1]);
  assert.deepEqual(targets('仿宋_GB2312'),[name,'Noto Serif SC','Noto Sans SC']);assert.deepEqual(targets('宋体'),['Noto Serif SC','Noto Sans SC']);assert.deepEqual(targets('黑体'),['Noto Sans SC']);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});
