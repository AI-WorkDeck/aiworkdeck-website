// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {createDocument} from '../src/docx.js';
import {docxFontFamilies,fontCategoriesFor,fontCategoriesForFile,ALL_FONT_CATEGORIES} from '../src/font-needs.js';
import {SCRIPT_FONT_CATEGORIES} from '../src/font-transport.js';
import {BUNDLED_FONTS} from '../vendor/core/frontend/src/zetaoffice/bundled-fonts.js';

async function docx({fontTable=[],themeEa=null,runFont=null,text='第一条 合同双方'}={}){
 const zip=await JSZip.loadAsync(await createDocument([text]));
 zip.file('word/fontTable.xml',`<?xml version="1.0"?><w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${fontTable.map(n=>`<w:font w:name="${n}"/>`).join('')}</w:fonts>`);
 if(themeEa)zip.file('word/theme/theme1.xml',`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:fontScheme><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:font script="Hans" typeface="${themeEa}"/></a:minorFont></a:fontScheme></a:theme>`);
 if(runFont){const d=await zip.file('word/document.xml').async('string');zip.file('word/document.xml',d.replace('<w:r>',`<w:r><w:rPr><w:rFonts w:eastAsia="${runFont}"/></w:rPr>`))}
 return new Uint8Array(await zip.generateAsync({type:'uint8array'}));
}

test('a Latin-only document boots with the small sans fallback only',async()=>{
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({fontTable:['Calibri','宋体','仿宋'],text:'Service Agreement'})}),['sans'],'CJK fonts listed but no CJK text: base only');
 assert.deepEqual(await fontCategoriesForFile({bytes:await createDocument(['Service Agreement · Example'])}),['sans'],'the English sample');
 assert.deepEqual(await fontCategoriesForFile({bytes:await createDocument(['服务合同（示例）'])}),['sans'],'the Chinese sample needs no font beyond the base one');
 assert.deepEqual(await fontCategoriesForFile(null),['sans'],'no document yet: base font so typed Chinese never shows as boxes');
});
test('fonts named anywhere in the document map to their category, never to a substitute',async()=>{
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({fontTable:['仿宋_GB2312','宋体']})}),['sans','serif','fangsong']);
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({themeEa:'宋体'})}),['sans','serif'],'theme East Asian font counts');
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({runFont:'楷体'})}),['sans','kai'],'run-level eastAsia font counts over the base one');
 assert.ok((await docxFontFamilies(await docx({fontTable:['Microsoft YaHei']}))).includes('Microsoft YaHei'));
 assert.deepEqual(fontCategoriesFor([['microsoft  yahei','FANGSONG']]),['sans','fangsong'],'case and spacing insensitive');
});
test('unreadable bytes load every Chinese font rather than render with the wrong one',async()=>{
 assert.deepEqual(await fontCategoriesForFile({bytes:new Uint8Array([1,2,3])}),['sans','serif','kai','fangsong']);
});
test('Korean fonts load only for Korean text, whatever the font table lists',async()=>{
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({fontTable:['바탕'],text:'제1조 계약'})}),['sans','kr','kr-serif']);
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({fontTable:['맑은 고딕','仿宋'],text:'제1조 계약'})}),['sans','kr'],'no Chinese text: no Chinese font');
 assert.deepEqual(await fontCategoriesForFile({bytes:await docx({fontTable:['바탕','微软雅黑']})}),['sans'],'Chinese text only: no Korean font');
});
test('the theme font of another script does not count',async()=>{
 const zip=await JSZip.loadAsync(await docx());
 zip.file('word/theme/theme1.xml','<a:theme><a:ea typeface=""/><a:font script="Hang" typeface="바탕"/><a:font script="Hant" typeface="標楷體"/><a:font script="Hans" typeface="仿宋"/></a:theme>');
 const names=async()=>docxFontFamilies(await zip.generateAsync({type:'uint8array'}));
 assert.ok((await names()).includes('仿宋'));assert.ok(!(await names()).includes('標楷體'));
 zip.file('word/settings.xml','<w:settings><w:themeFontLang w:val="en-US" w:eastAsia="zh-TW"/></w:settings>');
 assert.ok((await names()).includes('標楷體'));assert.ok(!(await names()).includes('仿宋'));
});
test('every bundled font is either chosen per document or loaded with all of them',()=>{
 assert.deepEqual([...ALL_FONT_CATEGORIES,...SCRIPT_FONT_CATEGORIES].sort(),BUNDLED_FONTS.map(f=>f.category).sort());
});
test('a new document is plain body text in the base font; only the sample gets a heading',async()=>{
 const read=async(bytes,name)=>(await JSZip.loadAsync(bytes)).file(name).async('string');
 const blank=await createDocument(['']),sample=await createDocument(['服务合同','正文'],{title:true});
 assert.deepEqual(await fontCategoriesForFile({bytes:await createDocument(['新建文档'])}),['sans']);
 assert.doesNotMatch(await read(blank,'word/document.xml'),/<w:jc|<w:b\/>|w:val="32"/);
 assert.match(await read(blank,'word/styles.xml'),/w:eastAsia="Noto Sans SC"/);
 assert.equal((await read(sample,'word/document.xml')).match(/<w:b\/>/g).length,1);
});
