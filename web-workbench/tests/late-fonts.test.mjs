// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import JSZip from 'jszip';
import {fontCarrier,registerFonts,singleFace,BUNDLED_FACES} from '../src/late-fonts.js';
import {buildCjkAliasConf} from '../vendor/core/frontend/src/composables/zetaOfficeBoot.js';
import {mapLateFontAliases} from '../scripts/asset-representations.mjs';

const vendor=new URL('../vendor/core/frontend/src/',import.meta.url),read=p=>fs.readFile(new URL(p,vendor),'utf8');
const bytes=new Uint8Array([1,2,3]),font=[{category:'fangsong',bytes}],FAMILIES=Object.fromEntries(BUNDLED_FACES.map(f=>[f.category,f.family])),name=FAMILIES.fangsong;
const session=(families,extra={})=>{const calls=[];return {calls,file:null,run:fn=>fn(),exec:async(action,params)=>{calls.push([action,params]);return action==='list_fonts'?{families}:{}},...extra}};

test('a collection is split into its faces, each with its own tables',()=>{
 // Two faces sharing table 'aaaa' (4 bytes at 72), with their own 'bbbb' (3 and 4 bytes).
 const ttc=new Uint8Array(88),v=new DataView(ttc.buffer),tag=(at,text)=>[...text].forEach((c,i)=>ttc[at+i]=c.charCodeAt());
 tag(0,'ttcf');v.setUint32(8,1);v.setUint32(12,20);v.setUint32(16,20);
 v.setUint32(20,0x00010000);v.setUint16(24,2);tag(32,'aaaa');v.setUint32(40,72);v.setUint32(44,4);tag(48,'bbbb');v.setUint32(56,76);v.setUint32(60,3);ttc.set([1,2,3,4,5,6,7],72);
 const face=singleFace(ttc,1),out=new DataView(face.buffer);
 assert.equal(out.getUint32(0),0x00010000);assert.equal(face.length,12+32+4+4);
 const table=at=>[...face.subarray(out.getUint32(at+8),out.getUint32(at+8)+out.getUint32(at+12))];
 assert.deepEqual(table(12),[1,2,3,4]);assert.deepEqual(table(28),[5,6,7]);
 assert.equal(singleFace(bytes,0),bytes,'a plain font is left alone');
});
test('the serif collection brings the family that 宋体 asks for',async()=>{
 const table=await (await JSZip.loadAsync(await fontCarrier([{category:'serif',bytes}]))).file('word/fontTable.xml').async('string');
 assert.deepEqual([...table.matchAll(/w:name="([^"]*)"/g)].map(m=>m[1]),['Noto Serif SC','AWD Song Metric']);
 assert.equal(await registerFonts(session(['Noto Serif SC']),[{category:'serif',bytes}]),false,'every face must be there');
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
 const call=code=>/const alias = buildCjkAliasConf\((.*), systemFamilies\)/.exec(code)[1],code=await read('composables/zetaOfficeBoot.js');
 assert.equal(call(code),'availableByCategory');assert.deepEqual(JSON.parse(call(mapLateFontAliases(code,BUNDLED_FACES))),FAMILIES);
 const {conf}=buildCjkAliasConf(FAMILIES);
 const targets=family=>[...conf.split(`<string>${family}</string></test>`)[1].split('</edit>')[0].matchAll(/<string>([^<]+)</g)].map(m=>m[1]);
 const booted=['Noto Sans SC'],best=(family,has)=>targets(family).find(f=>has.includes(f));
 for(const family of ['仿宋_GB2312','宋体','楷体','思源宋体'])assert.equal(best(family,booted),'Noto Sans SC');
 assert.equal(best('仿宋_GB2312',[...booted,name]),name);assert.equal(best('宋体',[...booted,'Noto Serif SC','AWD Song Metric']),'AWD Song Metric');
});
