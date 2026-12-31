// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Text an input method is still composing is not in the document yet: it must never read as saved, leaving must ask,
// and whatever takes the document away must put the text in first. Chromium CDP composition, not a physical input method.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {FONT_URLS} from '../src/engine.js';
import {createDocument} from '../src/docx.js';
import {waitForSavedEditor} from './browser-observation.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'unfinished-text-'));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:dir,protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),TYPED='ZZ',COMPOSED='候选文字';

async function open(){
 const page=await (await browser.createBrowserContext()).newPage();await page.setViewport({width:1440,height:1000});
 page.asked=0;page.on('dialog',d=>{page.asked++;return d.dismiss()});
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await ready(page);
 page.cdp=await page.createCDPSession();return page;
}
const ready=async page=>{await waitForSavedEditor(page);await page.waitForFunction(()=>document.querySelector('#preview-badge').hidden);await wait(1200)};
const FANGSONG=FONT_URLS['cjk-fangsong.ttf'];
const field=page=>page.frames().find(f=>f.url().includes('/editor.html')&&!f.detached);
const status=page=>page.$eval('#save-button',e=>e.dataset.status);
const saved=page=>page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved'&&!document.querySelector('#editor-container').inert,{timeout:30000});
const wouldAsk=page=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented});
/** Click without moving the focus: the page itself has to finish the text, not a side effect of where the click landed. */
const press=(page,selector)=>page.$eval(selector,e=>e.click());
async function compose(page){
 await page.mouse.click(560,617);await wait(700);await page.keyboard.type(TYPED);
 for(let n=1;n<=COMPOSED.length;n++){await page.cdp.send('Input.imeSetComposition',{text:COMPOSED.slice(0,n),selectionStart:n,selectionEnd:n});await wait(60)}
}
/** The text of a document.xml, tracked deletions too. */
const textOf=xml=>[...xml.matchAll(/<w:(?:t|delText)(?:\s[^>]*)?>([^<]*)/g)].map(m=>m[1]).join('');
/** What a reopened document would contain: the stored files, not the screen. */
async function stored(page){
 const files=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('ai-workdeck-web-workbench:guest');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const q=r.result.transaction('files').objectStore('files').getAll();q.onsuccess=()=>{r.result.close();resolve(q.result.map(f=>({name:f.name,bytes:Array.from(new Uint8Array(f.bytes))})))}}}));
 return Promise.all(files.map(async f=>({name:f.name,text:textOf(await (await JSZip.loadAsync(Uint8Array.from(f.bytes))).file('word/document.xml').async('string'))})));
}
const kept=async(page,what)=>assert.ok((await stored(page)).some(f=>f.text.includes(TYPED+COMPOSED)),what+': the text being composed is in the saved document');

async function openWithFonts(broken){
  const zip=await JSZip.loadAsync(await createDocument(['仿宋文档'])),xml=await zip.file('word/document.xml').async('string');
  zip.file('word/document.xml',xml.replace(/<w:rFonts[^>]+\/>/g,'<w:rFonts w:ascii="仿宋" w:eastAsia="仿宋"/>'));const file=path.join(dir,'fangsong.docx');await fs.writeFile(file,await zip.generateAsync({type:'nodebuffer'}));
  const page=await open();await compose(page);await wait(1300);if(broken){
   let bad=0;await page.setRequestInterception(true);
   page.on('request',r=>{const p=new URL(r.url()).pathname;if(p===FANGSONG&&!bad++)return r.respond({status:200,headers:{'content-encoding':'identity'},body:'x'});if(p===FANGSONG.replace('/compressed/','/')&&bad===1){bad++;return r.respond({status:200,body:'not a font'})}return r.continue()});
  }
  await page.evaluate(()=>{window.oldFrame=document.querySelector('#editor-container iframe')});
  await (await page.$('#file-input')).uploadFile(file);
  await page.waitForFunction(()=>document.querySelector('.tab.active')?.textContent.includes('fangsong'),{timeout:90000});await saved(page);
  assert.equal(await page.evaluate(()=>window.oldFrame.isConnected),!broken,broken?'the editor restarted for the font':'the editor was not restarted');await kept(page,broken?'restarting for a font':'adding a font');
}

const parts={
 async leave(){
  const page=await open();await compose(page);await wait(1300);
  assert.notEqual(await status(page),'saved','not shown as saved while text is being composed');
  // A save that started before the last letter may still be running: once it ends the label says unsaved, not saved.
  await page.waitForFunction(()=>document.querySelector('#status-text').textContent.includes('尚未保存'),{timeout:10000});
  await wait(2500);assert.notEqual(await status(page),'saved','still not shown as saved later');
  await page.evaluate(()=>{window.stayed=true;setTimeout(()=>location.reload())});await wait(1500);
  assert.equal(await page.evaluate(()=>window.stayed===true).catch(()=>false),true,'reload asks first');assert.equal(page.asked,1);
  // Finished text: saved as before, and no further question
  await page.cdp.send('Input.insertText',{text:COMPOSED});await wait(300);await saved(page);assert.equal(await wouldAsk(page),false);await kept(page,'finished');
  await page.reload({waitUntil:'domcontentloaded'});await ready(page);assert.equal(page.asked,1);
  // Cancelled text leaves nothing behind that would ask
  await page.mouse.click(560,617);await wait(700);await page.cdp.send('Input.imeSetComposition',{text:'取消',selectionStart:2,selectionEnd:2});await wait(300);assert.equal(await wouldAsk(page),true);
  await page.cdp.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});await wait(1500);await saved(page);
  assert.equal(await wouldAsk(page),false,'cancelled text does not ask');assert.ok(!(await stored(page)).some(f=>f.text.includes('取消')));
 },
 /** The editor takes the keyboard before the preview over it goes away, so text can already be on its way in by then. */
 async preview(){
  const page=await (await browser.createBrowserContext()).newPage();await page.setViewport({width:1440,height:500});
  // The preview stays until the page reads the editor as painted: hold that until released.
  await page.evaluateOnNewDocument(()=>{const read=CanvasRenderingContext2D.prototype.getImageData;window.hold=true;CanvasRenderingContext2D.prototype.getImageData=function(...a){const r=read.apply(this,a);if(window.hold&&a[2]===160)r.data.fill(0);return r}});
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
  // Not waitForSavedEditor: that also waits for the preview to go.
  await page.waitForFunction(()=>document.querySelector('#save-button')?.dataset.status==='saved'&&document.querySelector('#editor-cover').hidden,{timeout:90000});page.cdp=await page.createCDPSession();
  const covered=()=>page.$eval('#doc-preview',e=>!e.hidden),composing=()=>field(page).$eval('[data-lo-ime]',e=>e.value);
  await page.$eval('#doc-preview',e=>{e.scrollTop=300});assert.ok(await page.$eval('#doc-preview',e=>e.scrollTop>0),'the reader has scrolled');
  await page.waitForFunction(()=>document.activeElement?.tagName==='IFRAME'&&!document.activeElement.inert);await wait(500);
  await page.keyboard.type(TYPED);await page.cdp.send('Input.imeSetComposition',{text:COMPOSED,selectionStart:1,selectionEnd:3});await wait(200);
  assert.equal(await covered(),true);assert.equal(await composing(),COMPOSED);
  await page.evaluate(()=>{window.hold=false});await page.waitForFunction(()=>document.querySelector('#doc-preview').hidden);await wait(500);
  assert.equal(await composing(),COMPOSED,'the text is still being composed after the preview has gone');
  assert.deepEqual(await field(page).$eval('[data-lo-ime]',e=>[e.selectionStart,e.selectionEnd]),[1,3]);
  await page.cdp.send('Input.insertText',{text:COMPOSED});await wait(300);await saved(page);await kept(page,'typed under the preview');
  assert.equal((await stored(page)).map(f=>f.text.split(COMPOSED).length-1).reduce((a,b)=>a+b),1,'in the document once');
 },
 async switch(){
  const page=await open(),first=await page.$eval('.tab.active [data-file]',e=>e.dataset.file);
  await page.click('#tabs [data-action="new-file"]');await page.waitForSelector('dialog[open] input');await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelectorAll('.tab').length===2);await saved(page);
  const other=await page.$eval('.tab.active [data-file]',e=>e.dataset.file);await press(page,`.tab [data-file="${first}"]`);await page.waitForFunction(id=>document.querySelector('.tab.active [data-file]').dataset.file===id,{},first);await saved(page);await wait(500);
  await compose(page);await wait(1300);await press(page,`.tab [data-file="${other}"]`);
  await page.waitForFunction(id=>document.querySelector('.tab.active [data-file]').dataset.file===id,{timeout:20000},other);await saved(page);await kept(page,'switching documents');
  assert.equal((await stored(page)).filter(f=>f.text.includes(COMPOSED)).length,1,'only in the document it was typed into');
 },
 async close(){
  const page=await open();await compose(page);await wait(1300);await press(page,'.tab.active [data-close]');
  await page.waitForFunction(()=>!document.querySelector('.tab'),{timeout:20000});await wait(300);await kept(page,'closing the tab');assert.equal(await wouldAsk(page),false);
 },
 // Fonts are normally added to the running editor; if one cannot be registered, the editor restarts.
 fonts:()=>openWithFonts(false),
 fontsRestart:()=>openWithFonts(true),
 /** A press beside the editor: Safari would drop the text when the focus goes, so the page puts it in first. */
 async outside(){
  const page=await open();await compose(page);await wait(300);
  // No browser takes the focus for an event made by script, so only the page itself can have finished the text.
  await page.evaluate(()=>document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));
  await wait(300);assert.equal(await field(page).$eval('[data-lo-ime]',e=>e.value),'','the text left the input field');
  await saved(page);await kept(page,'pressing beside the editor');assert.equal(await wouldAsk(page),false);
 },
 /** Only the width moved in the document, but text is still being composed: the comparison must not call that saved. */
 async narrower(){
  const page=await open();await page.mouse.click(560,617);await wait(700);await page.cdp.send('Input.imeSetComposition',{text:COMPOSED,selectionStart:4,selectionEnd:4});
  await page.setViewport({width:1000,height:1000});await wait(3500);
  assert.notEqual(await status(page),'saved','not shown as saved after the width changed');assert.equal(await wouldAsk(page),true,'leaving asks after the width changed');
  await page.evaluate(()=>{window.stayed=true;setTimeout(()=>location.reload())});await wait(1500);
  assert.equal(await page.evaluate(()=>window.stayed===true).catch(()=>false),true,'reload asks first');assert.equal(page.asked,1);
  await press(page,'#save-button');await wait(300);await saved(page);assert.ok((await stored(page)).some(f=>f.text.includes(COMPOSED)),'the text is saved');assert.equal(await wouldAsk(page),false);
 },
 async save(){
  const page=await open();await compose(page);await wait(1300);await press(page,'#save-button');await wait(300);await saved(page);await kept(page,'Save');
  // The cursor stays in the document
  await page.keyboard.type('QQ');await wait(300);await saved(page);assert.ok((await stored(page)).some(f=>f.text.includes(TYPED+COMPOSED+'QQ')),'typing continues after Save');
 },
 async download(){
  const page=await open(),downloads=path.join(dir,'downloads');await (await browser.target().createCDPSession()).send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads,browserContextId:page.browserContext().id});
  await compose(page);await wait(1300);await press(page,'.download-button');let name;for(let i=0;i<50&&!name;i++){await wait(200);name=(await fs.readdir(downloads).catch(()=>[])).find(n=>n.endsWith('.docx'))}
  assert.ok(name,'a file was downloaded');const xml=await (await JSZip.loadAsync(await fs.readFile(path.join(downloads,name)))).file('word/document.xml').async('string');
  assert.ok(textOf(xml).includes(TYPED+COMPOSED),'the download has the text being composed');
 },
};
let failed=0;
try{
 const only=process.argv.slice(2);
 for(const [name,run]of Object.entries(parts))if(!only.length||only.includes(name))try{await run();console.log('PASS',name)}catch(error){failed++;console.log('FAIL',name+':',[error.message,error.cause].filter(Boolean).join(' ').replace(/\s+/g,' '))}
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
if(failed)process.exit(1);
