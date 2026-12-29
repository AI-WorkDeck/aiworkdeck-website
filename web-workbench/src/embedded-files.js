// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// This engine drops files embedded in a document (an Excel sheet, a PDF…) when it saves, without a word
// (dev-board#2999). A document that has any, wherever it is, opens read-only. In doubt the answer is yes.
import JSZip from 'jszip';

const RELATIONSHIP=/\/(?:oleObject|package|control|aFChunk)\s*["']/i;
const MARKUP=/<(?:[^\s<>\/:]+:)?(?:OLEObject|altChunk)\b|<[^\s<>\/:]+:(?:object|control)\b/;
const NOT_A_FILE=/\.(?:png|jpe?g|gif|bmp|tiff?|svg|webp|[ew]m[fz]|odttf|ttf|otf)$/i;
// Office files are zip or compound files. Wherever the part is kept and whatever points to it, its first bytes tell.
const PAYLOADS=[[0x50,0x4b,3,4],[0xd0,0xcf,0x11,0xe0],[0x25,0x50,0x44,0x46]];

/** Text of an XML part with its character references resolved, or null when this cannot be done here with certainty. */
function xmlText(bytes){
 const utf16=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':null;
 const text=new TextDecoder(utf16||'utf-8').decode(bytes);
 if(text.includes('\0')||/<!(?:DOCTYPE|ENTITY)/i.test(text))return null; // another encoding, or names defined in the file itself
 return text.replace(/&#(?:x([0-9a-f]+)|(\d+));/gi,(_,hex,decimal)=>String.fromCodePoint(hex?parseInt(hex,16):Number(decimal)));
}

export async function hasEmbeddedFiles(bytes){
 try{
  const zip=await JSZip.loadAsync(bytes),parts=Object.values(zip.files).filter(f=>!f.dir);
  if(parts.some(f=>/(^|[\\/])(?:embeddings|activeX)[\\/]/i.test(f.name)))return true;
  // Every part of the document has its own relationships: headers, footers, notes and charts too.
  for(const part of parts){
   if(NOT_A_FILE.test(part.name))continue;
   const rels=/\.rels$/i.test(part.name),content=await part.async('uint8array');
   if(PAYLOADS.some(start=>start.every((byte,i)=>content[i]===byte)))return true;
   if(!rels&&!/\.xml$/i.test(part.name))continue;
   const text=xmlText(content);
   if(text===null||(rels&&!text.includes('Relationships')))return true;
   if((rels?RELATIONSHIP:MARKUP).test(text))return true;
  }
  return !zip.file('word/document.xml');
 }catch{return true}
}
