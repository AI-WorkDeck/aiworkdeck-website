// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Leaving in the same moment as an edit must ask first and keep the edit; a document nobody changed must never ask (dev-board#2812).
// Real reloads and the browser's own dialog, timed inside the page from the last key or mouse event of the edit.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'leave-warning-'));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:dir,protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[],notTested=[];
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 let asked=0;page.on('dialog',d=>{asked++;return d.dismiss()});
 const ready=async()=>{
  await waitForSavedEditor(page);await page.waitForFunction(()=>document.querySelector('#preview-badge').hidden);await wait(1200);
  await page.evaluate(async()=>{
   const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js'),frame=document.querySelector('#editor-container iframe'),save=document.querySelector('#save-button');
   window.engine=createIframeEditorExecutor(frame);window.unsaved=0;
   new MutationObserver(()=>{if(save.dataset.status!=='saved')unsaved++}).observe(save,{attributes:true,attributeFilter:['data-status']});
   window.wouldAsk=()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented};
   for(const type of ['keydown','pointerup'])frame.contentDocument.addEventListener(type,e=>{if(window.onGesture&&!['Control','Alt','Shift','Meta'].includes(e.key))window.onGesture()},true);
  });
 };
 const saved=()=>page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved'&&!wouldAsk(),{timeout:30000});
 const read=()=>page.evaluate(async()=>{const r=await engine.executeCommand('get_document_text',{__agent:true,maxParagraphs:500});return {revision:r.revision+r.editGen,text:r.paragraphs.map(p=>p.text).join('\n')}});
 const chord=(modifier,key)=>async()=>{await page.keyboard.down(modifier);await page.keyboard.press(key);await page.keyboard.up(modifier)};
 const drag=async(x1,y1,x2,y2)=>{await page.mouse.move(x1,y1);await page.mouse.down();await wait(150);await page.mouse.move(x2,y2,{steps:8});await wait(150);await page.mouse.up()};
 const run=(action,params={})=>page.evaluate((action,params)=>engine.executeCommand(action,params),action,params);
 // Positions come from the engine: where it draws the caret in a paragraph, and the ruler right above the visible text.
 const at=async(start,offset=0)=>{
  const index=(await run('get_document_text',{__agent:true,maxParagraphs:500})).paragraphs.findIndex(p=>p.text.startsWith(start));assert.ok(index>=0,'paragraph '+start);
  await run('select_paragraph',{index});await run('collapse_selection',{to:'start'});for(let i=0;i<offset;i++)await run('move_cursor',{dir:'right'});
  const raw=await run('get_cursor_rect'),caret=raw.nativeCaret,box=await (await page.$('#editor-container iframe')).boundingBox();assert.ok(caret,'caret position');
  return {x:box.x+caret.x+2,y:box.y+caret.y+caret.height/2,ruler:box.y+caret.viewport.y-9,twip:caret.height/raw.charHeightPt/20};
 };
 // What is in the saved file, not what the screen shows.
 const stored=async()=>{
  const bytes=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('ai-workdeck-web-workbench:guest');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const q=r.result.transaction('files').objectStore('files').getAll();q.onsuccess=()=>{r.result.close();resolve(Array.from(new Uint8Array(q.result[0].bytes)))}}}));
  const xml=await (await JSZip.loadAsync(Buffer.from(bytes))).file('word/document.xml').async('string'),all=(from,pattern)=>[...from.matchAll(pattern)].map(m=>m[1]).join('');
  return {text:all(xml,/<w:t(?:\s[^>]*)?>([^<]*)/g),deleted:all(xml,/<w:delText(?:\s[^>]*)?>([^<]*)/g),paragraphs:xml.split(/<w:p[ >]/).length-1,
   indent:start=>{const p=xml.split(/<w:p[ >]/).find(p=>all(p,/<w:t(?:\s[^>]*)?>([^<]*)/g).startsWith(start));return Number(p?.match(/<w:ind [^>]*w:(?:end|right)="(-?\d+)"/)?.[1]||0)},
   width:['w','right','left'].map((name,i)=>Number(xml.match(i?/<w:pgMar [^>]*>/:/<w:pgSz [^>]*>/)[0].match(new RegExp(`w:${name}="(\\d+)"`))[1])).reduce((a,b)=>a-b)};
 };

 // The browser's own question about reading the clipboard is not what this tests.
 const origin=`http://127.0.0.1:${server.address().port}`;await browser.defaultBrowserContext().overridePermissions(origin,['clipboard-read','clipboard-write','clipboard-sanitized-write']);
 await page.goto(`${origin}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await ready();

 // The two halves are independent; `unchanged` or `changed` runs only one, so they can run side by side.
 const only=process.argv[2];
 // Nothing changed: no question at any moment, and the document is never shown as unsaved.
 if(only!=='changed'){
 const start=await read(),title=await at('服务合同'),above=await at('第二条'),from=await at('甲方应在',1),to=await at('甲方应在',9),middle=await at('甲方应在',5);
 for(const [name,prepare,act,brief]of [
  ['click',null,()=>page.mouse.click(middle.x,middle.y)],
  ['double click',null,()=>page.mouse.click(middle.x,middle.y,{count:2})],
  ['arrow key',null,()=>page.keyboard.press('ArrowLeft')],
  ['select all',null,chord('Control','a')],
  ['copy',null,chord('Control','c')],
  ['browser reload key',null,()=>page.keyboard.press('F5')],
  ['open the menu',null,()=>page.mouse.click(middle.x,middle.y,{button:'right'})],
  // These could have been an edit: a check decides within a moment, without showing anything.
  ['close the menu',null,()=>page.mouse.click(above.x,above.y),1800],
  // A click within three clicks of a menu may still be a menu command, so use those up first.
  ['select by dragging',async()=>{for(let i=0;i<3;i++){await page.mouse.click(title.x,title.y);await wait(600)}await wait(1300)},()=>drag(from.x,from.y,to.x,to.y),600],
 ]){
  await prepare?.();await wait(700);
  await page.evaluate(()=>{window.samples=[];window.onGesture=()=>{window.onGesture=null;const t0=performance.now();const timer=setInterval(()=>{const t=performance.now()-t0;samples.push([Math.round(t),wouldAsk()]);if(t>1900)clearInterval(timer)},5)}});
  await act();await wait(brief?2100:1100);
  const last=(await page.evaluate(()=>samples)).filter(([,ask])=>ask).at(-1)?.[0]??-1;
  console.log(`unchanged, ${name}: ${last<0?'never asks':`asks until ${last} ms`}`);
  if(brief?last>=brief:last>=0)failures.push(`unchanged, ${name}: asks until ${last} ms`);
 }
 assert.equal(await page.evaluate(()=>unsaved),0,'an unchanged document is never shown as unsaved');
 assert.equal((await read()).text,start.text);

 // The same gestures after an AI edit leave it undoable.
 await page.type('#chat-input','把付款期限改为45日');await page.click('#send-button');
 await page.waitForSelector('[data-restore-agent]',{timeout:60000});await saved();
 assert.match((await read()).text,/45日内支付/);
 await page.mouse.click(middle.x,middle.y,{button:'right'});await wait(400);await page.mouse.click(above.x,above.y);await wait(1500);
 await drag(from.x,from.y,to.x,to.y);await wait(600);await page.keyboard.press('ArrowLeft');await wait(300);
 await page.click('[data-restore-agent]');await page.waitForSelector('dialog[open]');await page.click('dialog button[value="ok"]');
 await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:30000});await saved();
 assert.equal((await read()).text,start.text,'undo of the AI edit still works');
 console.log('AI edit, then the same gestures: undo works');
 await wait(2000); // the engine paints the ruler's markers a moment after loading a document; the next part drags one
 }

 // Changed: every way of editing, at every moment.
 if(only!=='unchanged'){
 // A paragraph of its own for each menu: on a tracked change the menu is longer and its first item is another one.
 const LINE='甲方应在',cuts=['本文件为','乙方：云','乙方向甲'],pastes=['甲方：星','第一条','第二条'],keyPastes=['甲方收到','双方对合','试一试：'],splits=['第四条','第三条','第二条'];
 let word='';
 // Right after the pointer, or above it when there is no room below; Cut with a selection, Paste without one.
 const pick=async place=>{await page.mouse.click(place.x,place.y,{count:2});await wait(500);word=await page.evaluate(async()=>(await engine.executeCommand('get_selection',{})).text);assert.ok(word,'a selected word')};
 // A word of the title on the clipboard, then the caret in the paragraph.
 const readyToPaste=async start=>{const title=await at('服务合同',2),spot=await at(start,5);await pick(title);await chord('Control','c')();await wait(500);await page.mouse.click(spot.x,spot.y);await wait(700);return spot};
 const readyToCut=async start=>{const title=await at('服务合同'),spot=await at(start,7);await page.mouse.click(title.x,title.y);await wait(700);await pick(spot);return spot};
 const openMenu=async spot=>{await page.mouse.click(spot.x,spot.y,{button:'right'});await wait(400);return spot;
 };
 const firstItem=spot=>page.mouse.click(spot.x+50,spot.y+14);
 const caretIn=async(start=LINE)=>{const spot=await at(start,3);await page.mouse.click(spot.x,spot.y);await wait(700)};
 const pasted=(before,after)=>after.text.length===before.text.length+word.length;
 // prepare, the gesture, and what the saved file must show if it really edited.
 for(const [name,prepare,act,edited]of [
  ['drag on the ruler',async before=>{await caretIn();const start=await at(LINE),edge=start.x-2+(before.width-before.indent(LINE))*start.twip;return {y:start.ruler,from:edge,to:edge+(before.indent(LINE)?44:-44),moved:44/start.twip}},
   mark=>drag(mark.from,mark.y,mark.to,mark.y),(before,after,mark)=>Math.abs(Math.abs(after.indent(LINE)-before.indent(LINE))-mark.moved)<150&&after.text===before.text],
  ['cut from the menu',async()=>openMenu(await readyToCut(cuts.shift())),firstItem,(before,after)=>word&&after.deleted.length===before.deleted.length+word.length&&after.text.length===before.text.length-word.length],
  ['paste from the menu',async()=>openMenu(await readyToPaste(pastes.shift())),firstItem,pasted],
  ['Ctrl+V',()=>readyToPaste(keyPastes.shift()),chord('Control','v'),pasted],
  ['Alt+Backspace',async before=>{await caretIn();await page.keyboard.type('x');await wait(1500);await saved();assert.equal((await stored()).text.length,before.text.length+1)},chord('Alt','Backspace'),(before,after)=>after.text===before.text],
  ['Ctrl+Enter',()=>caretIn(splits.shift()),chord('Control','Enter'),(before,after)=>after.paragraphs===before.paragraphs+1&&after.text===before.text],
 ])for(const delay of [0,150,600]){
  // On a page of its own: the engine often ignores the second command chosen from a menu. It draws the ruler's marks a few seconds after opening.
  await saved();await page.reload({waitUntil:'domcontentloaded'});await ready();await wait(3000);
  await saved();const onScreen=(await read()).text,before=await stored(),target=await prepare(before),label=`${name}, leaving after ${delay} ms`;asked=0; // reading first: it would close an open menu
  await page.evaluate(ms=>{window.stayed=true;window.onGesture=()=>{window.onGesture=null;setTimeout(()=>location.reload(),ms)}},delay);
  await act(target);await wait(delay+800);
  const stayed=await page.evaluate(()=>window.stayed===true).catch(()=>false);
  if(!stayed)await ready();else await saved();
  // Without a real edit the question proves nothing, so that comes first.
  const after=await stored(),done=!!edited(before,after,target);
  // The engine often ignores Paste from its menu altogether (dev-board#3033): nothing was edited, so nothing could be lost, and that is not a pass.
  if(!done&&name==='paste from the menu'&&stayed&&asked===1&&after.text===before.text&&(await read()).text===onScreen){notTested.push(label);console.log(`${label}: NOT TESTED, the engine ignored the command; asked once`);continue}
  const result=!done?'THE EDIT IS NOT IN THE SAVED FILE':!stayed?'LEFT WITHOUT A QUESTION':asked!==1?`ASKED ${asked} TIMES`:'';
  console.log(`${label}: ${result||'edit made and saved, asked once'}`);
  if(result){failures.push(`${label}: ${result}`);if(process.env.LEAVE_SHOTS){await page.screenshot({path:path.join(process.env.LEAVE_SHOTS,label.replace(/\W+/g,'-')+'.png')});console.log(JSON.stringify({target,word,before:[before.text,before.deleted,before.indent(LINE)],after:[after.text,after.deleted,after.indent(LINE)]}))}}
 }
 const kept=await read();await page.reload({waitUntil:'domcontentloaded'});await ready();
 assert.equal((await read()).text,kept.text,'the saved document has every edit');
 }
 assert.deepEqual(failures,[]);
 console.log(`PASS leave warning${notTested.length?`, NOT TESTED: ${notTested.join('; ')}`:''}`);
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
