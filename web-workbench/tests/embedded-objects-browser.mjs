// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A file embedded in a document must survive an edit, byte for byte (dev-board#2999). Where the engine cannot write it
// back (a footnote), the document opens read-only: said so on the page, nothing typed, no AI request, nothing written
// back, and the download is the original.
// Fixtures: synthetic files from the core repository at v0.99.0, frontend/tests/lowa-e2e/fixtures/embedded-office.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const fixture=name=>fileURLToPath(new URL('fixtures/'+name,import.meta.url));
const out=path.resolve('test-results/embedded-objects');await fs.mkdir(out,{recursive:true});
const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'embedded-objects-'));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:dir,protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 let agentRequests=0;page.on('request',r=>{if(['/api/web/agent','/api/web/chat'].includes(new URL(r.url()).pathname)&&r.method()==='POST')agentRequests++});
 // Only the bytes of a download matter; a real one would keep the browser from closing.
 await (await browser.target().createCDPSession()).send('Browser.setDownloadBehavior',{behavior:'deny'});
 const idle=async()=>{await waitForSavedEditor(page);await page.waitForFunction(()=>document.querySelector('#preview-badge').hidden&&!document.querySelector('#editor-container iframe').inert);await wait(800)};
 const start=async()=>{
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await idle();
  await page.evaluate(()=>{const make=URL.createObjectURL;URL.createObjectURL=blob=>{window.saved=blob.arrayBuffer().then(b=>Array.from(new Uint8Array(b)));return make.call(URL,blob)}});
 };
 const shown=name=>page.waitForFunction(name=>document.querySelector('#breadcrumb')?.textContent.includes(name),{timeout:60000},name);
 const stored=name=>page.evaluate(name=>new Promise((resolve,reject)=>{const open=indexedDB.open('ai-workdeck-web-workbench:guest');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const request=open.result.transaction('files').objectStore('files').getAll();request.onsuccess=()=>{open.result.close();const f=request.result.find(f=>f.name===name);resolve(f&&{version:f.version,bytes:Array.from(f.bytes)})}}}),name);
 const note=()=>page.$eval('#format-note',e=>e.hidden?null:e.textContent);
 const downloaded=async()=>{await page.evaluate(()=>{window.saved=null});await page.click('[data-action="download"]');await page.waitForFunction(()=>window.saved,{timeout:20000});return Buffer.from(await page.evaluate(()=>window.saved))};
 const type=async(text,y=150)=>{const box=await (await page.$('#editor-container iframe')).boundingBox();await page.mouse.click(box.x+300,box.y+y);await wait(300);await page.keyboard.type(text);await page.keyboard.press('Enter');await page.keyboard.press('Backspace');await wait(1500)};
 const unchanged=async name=>{
  const original=await fs.readFile(fixture(name));
  assert.match(await note(),/只能阅读/,name);
  await type('ABC');
  await page.click('[data-action="bold"]');await page.waitForFunction(()=>!document.querySelector('#toast').hidden&&/只能阅读/.test(document.querySelector('#toast').textContent),{timeout:10000});
  await page.click('[data-action="undo"]');await wait(300);await page.click('#save-button');await wait(700);
  assert.equal(await page.$eval('#save-button',e=>e.dataset.status),'saved',name);
  const kept=await stored(name);assert.equal(kept.version,1,name);assert.ok(original.equals(Buffer.from(kept.bytes)),name+': stored file is the original');
  assert.ok(original.equals(await downloaded()),name+': the download is the original');
 };

 await start();
 const open=async name=>{await (await page.$('#file-input')).uploadFile(fixture(name));await shown(name);await idle()};
 const embedded=async bytes=>{const zip=await JSZip.loadAsync(bytes),found=[];for(const n of Object.keys(zip.files))if(/^word\/embeddings\/./.test(n))found.push(createHash('sha256').update(await zip.file(n).async('uint8array')).digest('hex'));return found.sort()};
 for(const name of ['xlsx-body.docx','pdf-body.docx','xlsx-footer.docx','docx-header.docx','chart-workbook.docx']){
  await open(name);assert.equal(await note(),null,name);
  await type('ABC',name.startsWith('chart')?600:150);await page.click('#save-button');await waitForSavedEditor(page); // below the chart
  const before=await embedded(await fs.readFile(fixture(name))),edited=await stored(name);
  assert.ok(before.length&&edited.version>1,name+': the edit was saved');
  for(const bytes of [Uint8Array.from(edited.bytes),await downloaded()]){
   assert.match(await (await JSZip.loadAsync(bytes)).file('word/document.xml').async('string'),/ABC/,name);
   // The engine writes a header or footer once for the first page and once for the others, each with its own copy of the file.
   const kept=await embedded(bytes);assert.deepEqual([...new Set(kept)],[...new Set(before)],name+': the embedded file is still there, byte for byte');
   assert.ok(kept.length>=before.length&&kept.length<=before.length*(/header|footer/.test(name)?2:1),name+': no further copies');
  }
  console.log('PASS '+name+': edited and saved, the embedded file is unchanged');
 }
 // An equation is not an embedded file: the document opens for editing and keeps it.
 await open('equation.docx');assert.equal(await note(),null);await type('ABC');await page.click('#save-button');await waitForSavedEditor(page);
 const equation=await (await JSZip.loadAsync(Uint8Array.from((await stored('equation.docx')).bytes))).file('word/document.xml').async('string');
 assert.match(equation,/ABC/);assert.equal((equation.match(/<m:sSup>/g)||[]).length,3,'the equation is still there');
 console.log('PASS equation.docx: edited and saved, the equation is unchanged');
 const names=['xlsx-footnote.docx','xlsx-endnote.docx','xlsx-grouped-textbox.docx'];
 for(const name of names){
  await open(name);assert.match(await page.$eval('#import-detail',e=>e.textContent),/只能阅读/);
  await unchanged(name);
  console.log('PASS '+name+': read-only, said so, stored file and download are the original');
 }
 await page.screenshot({path:path.join(out,'read-only.png')});
 await page.type('#chat-input','把付款期限改为45日');await page.click('#send-button');await wait(1500);
 assert.equal(agentRequests,0,'no AI request for a file that cannot be changed');
 await page.screenshot({path:path.join(out,'read-only-ai.png')});
 console.log('PASS no AI request');

 // The engine calls a new width an edit. The page must not wait for a save that never comes: the next document still opens.
 const width=()=>page.$eval('#editor-container iframe',e=>e.clientWidth),wide=await width();
 for(const next of [1000,1300]){
  await page.setViewport({width:next,height:1000});await wait(1200);
  assert.equal(await page.$eval('#save-button',e=>e.dataset.status),'saved');
  assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented}),false,'leaving does not ask');
 }
 assert.notEqual(await width(),wide);
 await open('contract.docx');
 console.log('PASS the next document opens after the width changed');
 assert.equal(await note(),null);await type('ABC');await waitForSavedEditor(page);
 const edited=await stored('contract.docx');assert.ok(edited.version>1,'the edit was saved');
 for(const bytes of [Uint8Array.from(edited.bytes),await downloaded()])assert.match(await (await JSZip.loadAsync(bytes)).file('word/document.xml').async('string'),/ABC/);
 console.log('PASS a document without embedded files is edited, saved and downloaded as before');

 // Text an input method has not finished is stored before a read-only document takes the editor, and is there on coming back.
 const cdp=await page.createCDPSession(),compose=text=>cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
 const asks=()=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented});
 const openTab=async name=>{await page.evaluate(name=>[...document.querySelectorAll('.tab [data-file]')].find(e=>e.textContent.includes(name)).click(),name);await page.waitForFunction(name=>document.querySelector('.tab.active').textContent.includes(name),{timeout:60000},name);await idle()};
 const xml=async bytes=>[...(await (await JSZip.loadAsync(bytes)).file('word/document.xml').async('string')).matchAll(/<w:(?:t|delText)(?:\s[^>]*)?>([^<]*)/g)].map(m=>m[1]).join('');
 const box=await (await page.$('#editor-container iframe')).boundingBox();
 await page.mouse.click(box.x+300,box.y+150);await wait(500);
 await compose('候选文字');await wait(300);assert.equal(await asks(),true,'unfinished text asks before leaving');
 await openTab(names[0]);
 assert.match(await xml(Uint8Array.from((await stored('contract.docx')).bytes)),/候选文字/,'stored before the switch');
 // The same things in the read-only document: typing, composing, a shortcut that edits, the menu.
 const before=await stored(names[0]);
 await page.mouse.click(box.x+300,box.y+150);await page.keyboard.type('ABC');await compose('只读');await wait(300);
 assert.equal(await asks(),false,'composing in a read-only document does not ask');await compose('');
 await page.keyboard.down('Control');await page.keyboard.press('Enter');await page.keyboard.up('Control');assert.equal(await asks(),false);
 await page.mouse.click(box.x+300,box.y+150,{button:'right'});await wait(300);await page.mouse.click(box.x+330,box.y+165);
 for(let i=0;i<10;i++){assert.equal(await asks(),false,'a gesture in a read-only document does not ask');await wait(150)}
 assert.equal(await page.$eval('#save-button',e=>e.dataset.status),'saved');assert.deepEqual(await stored(names[0]),before);
 await openTab('contract.docx');assert.equal(await note(),null);
 assert.match(await xml(await downloaded()),/候选文字/,'the text is still in the document');assert.equal(await asks(),false);
 console.log('PASS unfinished text survives a visit to a read-only document, which never asks before leaving');

 // Files that were already in this browser when the page opens.
 await start();
 for(const name of names.slice(0,2)){
  await page.evaluate(name=>[...document.querySelectorAll('[data-file]')].find(e=>e.textContent.includes(name)).click(),name);
  await shown(name);await idle();await unchanged(name);
 }
 console.log('PASS files already stored in this browser are protected too');
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
process.exit(0);
