// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Which bundled CJK fonts a DOCX needs (POLISH W6 step 2). The host decides before creating the editor and passes
// ?fonts=… (bundled-fonts.js); late-fonts.js adds more later.
// Which name belongs to which font is read from the editor's own alias rules, so an editor sync cannot leave
// this list behind; a document naming 宋体 must get the serif font, never the sans one (different metrics move
// line breaks and pages).
import JSZip from 'jszip';
import {buildCjkAliasConf} from '../vendor/core/frontend/src/composables/zetaOfficeBoot.js';
import {BUNDLED_FONTS} from '../vendor/core/frontend/src/zetaoffice/bundled-fonts.js';

const norm=s=>String(s).trim().toLowerCase().replace(/\s+/g,' ');
/** Registered family (and its extra faces) → category of the file that carries it. */
const CATEGORY_BY_TARGET=new Map(BUNDLED_FONTS.flatMap(f=>[f,...(f.faces||[])].map(face=>[face.family,f.category])));
const CATEGORY_BY_FAMILY=(()=>{
 const {conf}=buildCjkAliasConf(Object.fromEntries(BUNDLED_FONTS.flatMap(f=>[f,...(f.faces||[])].map(face=>[face.category,face.family]))));
 const rules=[...conf.matchAll(/<test qual="any" name="family"><string>([^<]+)<\/string><\/test>\s*<edit[^>]*><string>([^<]+)</g)];
 return new Map(rules.map(([,family,target])=>[norm(family),CATEGORY_BY_TARGET.get(target)]));
})();
/** Always booted: typing Chinese into any document needs a CJK fallback, and it is the smallest (7 MB). */
export const BASE_FONT_CATEGORIES=Object.freeze(['sans']);
const CHINESE_FONT_CATEGORIES=Object.freeze(['sans','serif','kai','fangsong']);
/** Fonts chosen per document. */
export const ALL_FONT_CATEGORIES=Object.freeze([...CHINESE_FONT_CATEGORIES,'kr','kr-serif']);
// The theme lists one font for every script; only the one for the document's East Asian language is used.
const themeScript=lang=>/^zh-(TW|HK|MO|Hant)/i.test(lang)?'Hant':/^ja/i.test(lang)?'Jpan':/^ko/i.test(lang)?'Hang':'Hans';

/** Font family names a DOCX refers to: font table, theme East Asian fonts, and run/style font attributes. */
export async function docxFontFamilies(bytes){
 const zip=await JSZip.loadAsync(bytes);const names=new Set();
 const read=async p=>zip.file(p)?.async('string')??'';
 for(const m of (await read('word/fontTable.xml')).matchAll(/<w:font\b[^>]*\bw:name="([^"]+)"/g))names.add(m[1]);
 const script=themeScript((await read('word/settings.xml')).match(/<w:themeFontLang\b[^>]*\bw:eastAsia="([^"]+)"/)?.[1]??'');
 for(const p of Object.keys(zip.files).filter(p=>/^word\/theme\/theme\d*\.xml$/.test(p)))
  for(const m of (await read(p)).matchAll(/<a:(?:ea|font script="(\w+)")\s[^>]*?\btypeface="([^"]+)"/g))if(!m[1]||m[1]===script)names.add(m[2]);
 for(const p of ['word/styles.xml','word/document.xml','word/numbering.xml'])
  for(const m of (await read(p)).matchAll(/\bw:(?:eastAsia|ascii|hAnsi|cs)="([^"]+)"/g))names.add(m[1]);
 return [...names].map(n=>n.replace(/&amp;/g,'&'));
}

/** Bundled font categories to boot with for these documents (always includes the base). */
export function fontCategoriesFor(familyLists){
 const wanted=new Set(BASE_FONT_CATEGORIES);
 for(const families of familyLists)for(const f of families){const c=CATEGORY_BY_FAMILY.get(norm(f));if(c)wanted.add(c)}
 return ALL_FONT_CATEGORIES.filter(c=>wanted.has(c));
}

/** Which of these scripts the body, headers, footers, notes and comments contain; other CJK fonts would render nothing. */
export async function docxScripts(bytes){
 const zip=await JSZip.loadAsync(bytes);const found={cjk:false,hangul:false};
 for(const p of Object.keys(zip.files).filter(p=>/^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(p)))
  // Test only the text between tags (never markup, never rendered: nothing is sanitized here).
  for(const m of (await zip.file(p).async('string')).matchAll(/>([^<]+)</g)){
   if(/[\u3400-\u9fff\uf900-\ufaff\u3000-\u30ff\uff00-\uffef]/.test(m[1]))found.cjk=true;
   if(/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(m[1]))found.hangul=true;
  }
 return found;
}

/** Categories for a stored file; unreadable bytes fall back to every Chinese font rather than rendering wrongly. */
export async function fontCategoriesForFile(file){
 if(!file?.bytes)return [...BASE_FONT_CATEGORIES];
 try{
  const {cjk,hangul}=await docxScripts(file.bytes);
  if(!cjk&&!hangul)return [...BASE_FONT_CATEGORIES];
  const named=fontCategoriesFor([await docxFontFamilies(file.bytes)]);
  return ALL_FONT_CATEGORIES.filter(c=>c==='sans'||(c.startsWith('kr')?hangul&&(c==='kr'||named.includes(c)):cjk&&named.includes(c)));
 }catch{return [...CHINESE_FONT_CATEGORIES]}
}
