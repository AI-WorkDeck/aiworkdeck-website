// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Adds bundled fonts to an editor that is already running. The engine scans its font folder only at boot, but it also
// registers the fonts embedded in a document it opens. So a small "carrier" DOCX brings the font in, under the family
// name a boot would have given it; the aliases (mapLateFontAliases in scripts/asset-representations.mjs) then resolve
// 仿宋, FangSong, 仿宋_GB2312… to it.
import JSZip from 'jszip';
import {fetchFontBytes} from './font-transport.js';
import {getAssetBundle} from './asset-bundle-state.js';
import {webEditorAssetUrl} from './asset-origin.js';
import {LATE_FONT_FAMILIES} from './late-font-families.js';

const FILES={sans:'cjk.ttc',serif:'cjk-serif.otf',kai:'cjk-kai.ttf',fangsong:'cjk-fangsong.ttf'};
/** The engine remembers its last 256 font lookups. A name used before the font arrived would keep its stand-in, so the
 *  carrier looks up more made-up names than that. */
const FLUSH_LOOKUPS=300;

export const downloadFont=async(category,assetOrigin='',options={})=>{
 const bundle=getAssetBundle();
 const fileName=FILES[category];
 const dir=bundle.compressedDir||'/web/editor/compressed/';
 return {
  category,
  bytes:await fetchFontBytes(webEditorAssetUrl(`${dir}${fileName}`,assetOrigin),()=>{},{
   expected:bundle.files?.[fileName]||null,
   allowSameOriginFallback:true,
   cdnSignal:options?.cdnSignal,
   onCdnFallback:options?.onCdnFallback,
   connectTimeoutMs:options?.connectTimeoutMs,
   idleTimeoutMs:options?.idleTimeoutMs,
   slowWindowMs:options?.slowWindowMs,
   minBytesPerSec:options?.minBytesPerSec,
   throughputMonitor:options?.throughputMonitor||null,
  }),
 };
};

/** `fonts`: [{category,bytes}]. Stored, not compressed: it never leaves this page. */
export async function fontCarrier(fonts){
 const zip=new JSZip(),W='http://schemas.openxmlformats.org/wordprocessingml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006/relationships',T='application/vnd.openxmlformats-officedocument';
 zip.file('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="odttf" ContentType="${T}.obfuscatedFont"/><Override PartName="/word/document.xml" ContentType="${T}.wordprocessingml.document.main+xml"/><Override PartName="/word/fontTable.xml" ContentType="${T}.wordprocessingml.fontTable+xml"/></Types>`);
 zip.file('_rels/.rels',`<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
 const run=(_,i)=>`<w:r><w:rPr><w:rFonts w:ascii="awd${i}" w:hAnsi="awd${i}" w:eastAsia="awd${i}"/><w:sz w:val="8"/></w:rPr><w:t>一</w:t></w:r>`;
 zip.file('word/document.xml',`<w:document xmlns:w="${W}"><w:body><w:p>${Array.from({length:FLUSH_LOOKUPS},run).join('')}</w:p></w:body></w:document>`);
 zip.file('word/_rels/document.xml.rels',`<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/fontTable" Target="fontTable.xml"/></Relationships>`);
 fonts.forEach(({bytes},i)=>zip.file(`word/fonts/font${i+1}.odttf`,bytes));
 // An all-zero key means the font is not obfuscated.
 zip.file('word/fontTable.xml',`<w:fonts xmlns:w="${W}" xmlns:r="${R}">${fonts.map(({category},i)=>`<w:font w:name="${LATE_FONT_FAMILIES[category]}"><w:embedRegular r:id="rId${i+1}" w:fontKey="{00000000-0000-0000-0000-000000000000}"/></w:font>`).join('')}</w:fonts>`);
 zip.file('word/_rels/fontTable.xml.rels',`<Relationships xmlns="${P}">${fonts.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${R}/font" Target="fonts/font${i+1}.odttf"/>`).join('')}</Relationships>`);
 return zip.generateAsync({type:'uint8array',compression:'STORE'});
}

/** Registers the fonts in a running session that has no document open. False when the engine did not take them all. */
export async function registerFonts(session,fonts){
 const bytes=await fontCarrier(fonts);
 try{return await session.run(async()=>{
  if(session.file)return false; // never replace a document someone is working in
  await session.exec('load_document',{name:'fonts.docx',bytes,authorName:'Web user'});
  const {families}=await session.exec('list_fonts');
  return fonts.every(f=>families.includes(LATE_FONT_FAMILIES[f.category]));
 },{busy:true})}catch{return false}
}
