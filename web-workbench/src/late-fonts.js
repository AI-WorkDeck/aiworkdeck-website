// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Adds bundled fonts to an editor that is already running. The engine scans its font folder only at boot, but it also
// registers the fonts embedded in a document it opens. So a small "carrier" DOCX brings the font in, under the family
// name a boot would have given it; the aliases (mapLateFontAliases in scripts/asset-representations.mjs) then resolve
// 仿宋, FangSong, 仿宋_GB2312… to it.
import JSZip from 'jszip';
import {fetchFontBytes} from './font-transport.js';
import {FONT_URLS} from './engine.js';
import {BUNDLED_FONTS} from '../vendor/core/frontend/src/zetaoffice/bundled-fonts.js';

/** Every family the bundled fonts register. A collection carries more than one: 宋体 asks for "AWD Song Metric". */
export const BUNDLED_FACES=BUNDLED_FONTS.flatMap(font=>[font,...(font.faces||[])].map(({category,family},index)=>({file:font.category,category,family,index})));
const facesOf=category=>BUNDLED_FACES.filter(face=>face.file===category);
/** The engine remembers its last 256 font lookups. A name used before the font arrived would keep its stand-in, so the
 *  carrier looks up more made-up names than that. */
const FLUSH_LOOKUPS=300;

export const downloadFont=async category=>({category,bytes:await fetchFontBytes(FONT_URLS[BUNDLED_FONTS.find(f=>f.category===category).url.replace('./','')])});

/** One face of a font collection as a font file of its own: the engine gives all faces of an embedded file one name. */
export function singleFace(bytes,index){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<12||view.getUint32(0)!==0x74746366)return bytes; // 'ttcf'
 const start=view.getUint32(12+4*index),head=12+16*view.getUint16(start+4),directory=bytes.slice(start,start+head),out=new DataView(directory.buffer),parts=[];
 let size=head;
 for(let entry=12;entry<head;entry+=16){
  const from=out.getUint32(entry+8),length=out.getUint32(entry+12);
  parts.push([size,bytes.subarray(from,from+length)]);out.setUint32(entry+8,size);size+=(length+3)&~3;
 }
 const font=new Uint8Array(size);font.set(directory);for(const [at,part] of parts)font.set(part,at);return font;
}

/** `fonts`: [{category,bytes}]. Stored, not compressed: it never leaves this page. */
export async function fontCarrier(fonts){
 const faces=fonts.flatMap(({category,bytes})=>facesOf(category).map(face=>({family:face.family,bytes:singleFace(bytes,face.index)})));
 const zip=new JSZip(),W='http://schemas.openxmlformats.org/wordprocessingml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006/relationships',T='application/vnd.openxmlformats-officedocument';
 zip.file('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="odttf" ContentType="${T}.obfuscatedFont"/><Override PartName="/word/document.xml" ContentType="${T}.wordprocessingml.document.main+xml"/><Override PartName="/word/fontTable.xml" ContentType="${T}.wordprocessingml.fontTable+xml"/></Types>`);
 zip.file('_rels/.rels',`<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
 const run=(_,i)=>`<w:r><w:rPr><w:rFonts w:ascii="awd${i}" w:hAnsi="awd${i}" w:eastAsia="awd${i}"/><w:sz w:val="8"/></w:rPr><w:t>一</w:t></w:r>`;
 zip.file('word/document.xml',`<w:document xmlns:w="${W}"><w:body><w:p>${Array.from({length:FLUSH_LOOKUPS},run).join('')}</w:p></w:body></w:document>`);
 zip.file('word/_rels/document.xml.rels',`<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/fontTable" Target="fontTable.xml"/></Relationships>`);
 faces.forEach(({bytes},i)=>zip.file(`word/fonts/font${i+1}.odttf`,bytes));
 // An all-zero key means the font is not obfuscated.
 zip.file('word/fontTable.xml',`<w:fonts xmlns:w="${W}" xmlns:r="${R}">${faces.map(({family},i)=>`<w:font w:name="${family}"><w:embedRegular r:id="rId${i+1}" w:fontKey="{00000000-0000-0000-0000-000000000000}"/></w:font>`).join('')}</w:fonts>`);
 zip.file('word/_rels/fontTable.xml.rels',`<Relationships xmlns="${P}">${faces.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${R}/font" Target="fonts/font${i+1}.odttf"/>`).join('')}</Relationships>`);
 return zip.generateAsync({type:'uint8array',compression:'STORE'});
}

/** Registers the fonts in a running session that has no document open. False when the engine did not take them all. */
export async function registerFonts(session,fonts){
 const bytes=await fontCarrier(fonts);
 try{return await session.run(async()=>{
  if(session.file)return false; // never replace a document someone is working in
  await session.exec('load_document',{name:'fonts.docx',bytes,authorName:'Web user'});
  const {families}=await session.exec('list_fonts',{includeHidden:true});
  return fonts.flatMap(f=>facesOf(f.category)).every(face=>families.includes(face.family));
 },{busy:true})}catch{return false}
}
