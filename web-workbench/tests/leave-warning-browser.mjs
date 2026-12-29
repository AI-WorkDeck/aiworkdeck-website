// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Leaving in the same moment as an edit must ask first and keep the edit; a document nobody changed must never ask (dev-board#2812).
// Real reloads and the browser's own dialog, timed inside the page from the last key or mouse event of the edit.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'leave-warning-'));
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:dir,protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[];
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
 const LINE=619; // 「甲方应在交付后30日内支付全部服务费用。」
 // Each time on a word not touched yet: on a tracked change the menu is longer and opens upwards. Pastes go right to left, as they push the text on.
 let word=0;const cuts=[420,475,570],pastes=[655,625,597];
 const menu=async select=>{word=(select?cuts:pastes).shift();await page.mouse.click(700,900);await wait(700);await page.mouse.click(word,LINE,{count:select?2:1});await wait(300);await page.mouse.click(word,LINE,{button:'right'});await wait(400)};
 const firstItem=()=>page.mouse.click(word+50,LINE+14); // Cut with a selection, Paste without one

 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await ready();

 // The two halves are independent; `unchanged` or `changed` runs only one, so they can run side by side.
 const only=process.argv[2];
 // Nothing changed: no question at any moment, and the document is never shown as unsaved.
 if(only!=='changed'){
 const start=await read();
 for(const [name,prepare,act,brief]of [
  ['click',null,()=>page.mouse.click(520,LINE)],
  ['double click',null,()=>page.mouse.click(520,LINE,{count:2})],
  ['arrow key',null,()=>page.keyboard.press('ArrowLeft')],
  ['select all',null,chord('Control','a')],
  ['copy',null,chord('Control','c')],
  ['browser reload key',null,()=>page.keyboard.press('F5')],
  ['open the menu',null,()=>page.mouse.click(520,LINE,{button:'right'})],
  // These could have been an edit: a check decides within a moment, without showing anything.
  ['close the menu',null,()=>page.mouse.click(700,560),1800],
  // A click within three clicks of a menu may still be a menu command, so use those up first.
  ['select by dragging',async()=>{for(let i=0;i<3;i++){await page.mouse.click(700,900);await wait(600)}await wait(1300)},()=>drag(430,LINE,560,LINE),600],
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
 await page.mouse.click(520,LINE,{button:'right'});await wait(400);await page.mouse.click(700,560);await wait(1500);
 await drag(430,LINE,560,LINE);await wait(600);await page.keyboard.press('ArrowLeft');await wait(300);
 await page.click('[data-restore-agent]');await page.waitForSelector('dialog[open]');await page.click('dialog button[value="ok"]');
 await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:30000});await saved();
 assert.equal((await read()).text,start.text,'undo of the AI edit still works');
 console.log('AI edit, then the same gestures: undo works');
 }

 // Changed: every way of editing, at every moment.
 if(only!=='unchanged'){
 await wait(4000); // undoing the AI edit reloads the document, and the engine draws the ruler's indent marks a few seconds later
 let edge=944;const edited=new Set();
 for(const [name,prepare,act]of [
  ['drag on the ruler',async()=>{await page.mouse.click(520,LINE);await wait(700)},async()=>{const to=edge===944?900:944;await drag(edge,192,to,192);edge=to}],
  ['cut from the menu',()=>menu(true),firstItem],
  ['paste from the menu',()=>menu(false),firstItem],
  ['Alt+Backspace',()=>page.mouse.click(560,LINE).then(()=>wait(700)),chord('Alt','Backspace')],
  ['Ctrl+Enter',()=>page.mouse.click(560,LINE).then(()=>wait(700)),chord('Control','Enter')],
 ])for(const delay of [0,150,600]){
  await saved();const before=await read();await prepare();asked=0; // reading first: it would close an open menu
  await page.evaluate(ms=>{window.stayed=true;window.onGesture=()=>{window.onGesture=null;setTimeout(()=>location.reload(),ms)}},delay);
  await act();await wait(delay+800);
  const label=`${name}, leaving after ${delay} ms`,stayed=await page.evaluate(()=>window.stayed===true).catch(()=>false);
  if(!stayed){failures.push(`${label}: left without a question`);console.log(label+': LEFT WITHOUT A QUESTION');await ready();edge=944;continue}
  assert.equal(asked,1,label+': asks once');
  await saved();const after=await read();
  console.log(label+`: asked, ${after.revision===before.revision?'the question came before the edit, which did not happen':'edit kept and saved'}`);
  if(after.revision===before.revision){assert.ok(name.endsWith('menu')&&after.text===before.text,label+': the gesture edited the document')}else edited.add(name);
 }
 assert.equal(edited.size,5,'every way of editing changed the document at least once');
 const kept=await read();await page.reload({waitUntil:'domcontentloaded'});await ready();
 assert.equal((await read()).text,kept.text,'the saved document has every edit');
 }
 assert.deepEqual(failures,[]);
 console.log('PASS leave warning');
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
