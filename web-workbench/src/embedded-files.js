// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// This engine drops files embedded in a document (an Excel sheet, a PDF…) when it saves, without a word
// (dev-board#2999). A document that has any, wherever it is, opens read-only. In doubt the answer is yes.
import JSZip from 'jszip';

const RELATIONSHIP=/\/(?:oleObject|package|control|aFChunk)["']/i;
const MARKUP=/<(?:[\w.-]+:)?(?:OLEObject|altChunk)\b|<w:(?:object|control)\b/;

export async function hasEmbeddedFiles(bytes){
 try{
  const zip=await JSZip.loadAsync(bytes),parts=Object.values(zip.files).filter(f=>!f.dir);
  if(parts.some(f=>/(^|[\\/])(?:embeddings|activeX)[\\/]/i.test(f.name)))return true;
  // Every part of the document has its own relationships: headers, footers, notes and charts too.
  for(const part of parts){
   const rels=/\.rels$/i.test(part.name);
   if(!rels&&!/\.xml$/i.test(part.name))continue;
   const text=await part.async('string');
   if(rels&&!text.includes('Relationships'))return true; // e.g. UTF-16: cannot be read here
   if((rels?RELATIONSHIP:MARKUP).test(text))return true;
  }
  return !zip.file('word/document.xml');
 }catch{return true}
}
