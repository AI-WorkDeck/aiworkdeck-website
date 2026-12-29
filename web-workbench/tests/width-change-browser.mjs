// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The engine counts a new window width or zoom as an edit. It is not one: undoing an AI run, the "unsaved" mark,
// the leave warning and a running AI must not mind. A real edit, however small, must still stop the undo. Synthetic AI only.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[];
const desktop={width:1440,height:900},phone={width:390,height:844,isMobile:true,hasTouch:true},turned={width:844,height:390,isMobile:true,hasTouch:true};
async function open(viewport=desktop){
 const page=await (await browser.createBrowserContext()).newPage();await page.setViewport(viewport);
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved'&&!document.querySelector('#editor-container').inert,{timeout:90000});
 await wait(1500);return page;
}
const width=page=>page.$eval('#editor-container iframe',e=>e.clientWidth);
const versions=page=>page.evaluate(()=>new Promise(resolve=>{const o=indexedDB.open('ai-workdeck-web-workbench:guest');o.onsuccess=()=>{const q=o.result.transaction('files').objectStore('files').getAll();q.onsuccess=()=>{o.result.close();resolve(q.result.map(f=>f.version).join())}}}));
const click=(page,selector)=>page.$eval(selector,e=>e.click());
/** An edit the page gets no key press for, as from the editor's own menus. */
const native=(page,action,params)=>page.evaluate(async(action,params)=>{
 const editor=(await import('/test-support/useZetaOfficeWebview.js')).createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
 const result=await editor.executeCommand(action,params);if(!result?.success)throw Error(`${action}: ${JSON.stringify(result)}`);
},action,params);
const ask=async page=>{await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await click(page,'#send-button')};
const edited=async page=>{await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(1000)};
const resize=(...widths)=>async page=>{const seen=new Set([await width(page)]);for(const next of widths){await page.setViewport(typeof next==='number'?{...desktop,width:next}:next);await wait(900);seen.add(await width(page))}assert.ok(seen.size>1,`the editor width changed: ${[...seen]}`);await wait(1200)};
const type=async page=>{const b=await (await page.$('#editor-container iframe')).boundingBox();await page.mouse.click(b.x+b.width/2,b.y+b.height/2);await wait(300);await page.keyboard.type('X');await wait(300)};
const insert=page=>native(page,'insert_at_cursor',{text:'X'});
const bold=async page=>{await native(page,'select_paragraph',{index:2});await native(page,'format_selection',{bold:true})};

async function undo(name,expected,viewport,...steps){
 const page=await open(viewport);await ask(page);await edited(page);
 for(const step of steps)await step(page);
 await undoNow(page,name,expected);
}
async function undoNow(page,name,expected){
 await click(page,'[data-restore-agent]');await page.waitForSelector('dialog[open] [value=ok]',{visible:true});await wait(400);await page.click('dialog[open] [value=ok]');
 const restored=await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:6000}).then(()=>true,()=>false);
 console.log(`${restored===expected?'ok  ':'FAIL'} undo ${restored?'done':'refused'}: ${name}`);if(restored!==expected)failures.push(`undo, ${name}`);
 await page.browserContext().close();
}
/** The page is fitted to the new width only when the AI has ended, so the zoom changes between its edit and the undo. */
async function undoAfterNarrowing(){
 const page=await open();await page.setViewport({...desktop,width:600});await ask(page);await edited(page);await wait(1500);
 await undoNow(page,'narrower, then an AI edit at once',true);
}
async function unsaved(name,prepare){
 const page=await open();await prepare(page);
 await page.evaluate(()=>{
  const button=document.querySelector('#save-button');window.seen=new Set();new MutationObserver(()=>window.seen.add(button.dataset.status)).observe(button,{attributes:true});
  window.asked=setInterval(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);if(e.defaultPrevented)window.seen.add('leave warning')},50);
 });
 const before=await versions(page);await resize(1000,1300,900)(page);await wait(1500);
 const seen=(await page.evaluate(()=>{clearInterval(window.asked);return [...window.seen]})).filter(x=>x!=='saved'),after=await versions(page),ok=!seen.length&&before===after;
 console.log(`${ok?'ok  ':'FAIL'} ${name}: shown [${seen}], versions ${before} -> ${after}`);if(!ok)failures.push(name);
 // A real edit is still noticed and kept
 await insert(page);await page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved');await wait(2500);
 if(await versions(page)===after)failures.push(`${name}: a real edit was not saved`);
 await page.browserContext().close();
}
async function whileWorking(){
 const page=await open();
 // Holds each step of the AI long enough to change the width in between
 await page.evaluate(()=>{const real=window.fetch;window.steps=0;window.fetch=async(url,...rest)=>{if(String(url).includes('/api/web/chat')){window.steps++;await new Promise(r=>setTimeout(r,3500))}return real(url,...rest)}});
 await ask(page);let next=1000;
 for(const step of [1,2,3]){await page.waitForFunction(n=>window.steps>=n,{timeout:15000},step).catch(()=>{});await page.setViewport({...desktop,width:next});next=next===1000?1300:1000;await wait(1000)}
 await page.waitForFunction(()=>document.querySelector('#stop-button').hidden,{timeout:60000});await wait(500);
 const text=await page.$eval('#chat-messages, .chat-messages, [role=log]',e=>e.textContent).catch(()=>page.$$eval('.chat-message',e=>e.map(x=>x.textContent).join(' '))),ok=text.includes('已将付款期限改为45日');
 console.log(`${ok?'ok  ':'FAIL'} the AI goes on when the width changes: ${text.slice(-120).replace(/\s+/g,' ')}`);if(!ok)failures.push('running AI');
 await page.browserContext().close();
}
const parts={
 undo:async()=>{
  await undo('same width',true,desktop);
  await undo('narrower',true,desktop,resize(1000));
  await undo('several widths',true,desktop,resize(1000,1300,900,1440));
  await undo('phone turned',true,phone,resize(turned));
  await undoAfterNarrowing();
 },
 refuse:async()=>{
  await undo('narrower, then a letter typed',false,desktop,resize(1000),type);
  await undo('a letter typed, then narrower',false,desktop,type,resize(1000));
  await undo('narrower, then a letter without a key press',false,desktop,resize(1000),insert);
  await undo('a letter without a key press, then narrower',false,desktop,insert,resize(1000));
  await undo('narrower, then bold',false,desktop,resize(1000),bold);
  await undo('bold and narrower at once',false,desktop,async page=>{await Promise.all([bold(page),page.setViewport({...desktop,width:1000})]);await wait(100)});
 },
 unsaved:async()=>{await unsaved('new width after opening',async()=>{});await unsaved('new width after an AI edit',async page=>{await ask(page);await edited(page)})},
 whileWorking,
};
try{for(const [name,run]of Object.entries(parts))if(process.argv.length<3||process.argv.includes(name))await run()}
finally{await Promise.race([browser.close(),wait(5000)]);browser.process()?.kill('SIGKILL');server.close()}
assert.deepEqual(failures,[]);console.log('PASS');
