// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A question counts only its own answer: not the result of an earlier dialog, nor that dialog's late close event.
// Before the fix the document was gone while "Delete this document?" was still waiting. Synthetic AI only.
import assert from 'node:assert/strict';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';

const ROUNDS=Number(process.env.AWD_DIALOG_ROUNDS||6);
const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[];
async function open(lang='en'){
 const page=await (await browser.createBrowserContext()).newPage();await page.setViewport({width:1440,height:900});
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=${lang}`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved',{timeout:90000});
 return page;
}
const isOpen=page=>page.$eval('#dialog',d=>d.open),rows=page=>page.$$eval('.tree-row',e=>e.length);
const create=async page=>{const n=await rows(page);await page.click('#tabs [data-action="new-file"]');await page.waitForSelector('dialog[open] input',{visible:true});await page.keyboard.press('Enter');await page.waitForFunction(n=>document.querySelectorAll('.tree-row').length===n+1&&document.querySelector('#save-button').dataset.status==='saved'&&!document.querySelector('#editor-container').inert,{timeout:20000},n);await wait(300)};
const menu=async page=>{await page.click('.tree-row.selected .file-menu');await page.waitForSelector('dialog[open] [data-menu-choice=delete]',{visible:true})};
// Ends a dialog with OK, which is what a later question must not inherit.
const rename=async page=>{await menu(page);await page.click('[data-menu-choice=rename]');await page.waitForSelector('dialog[open] input',{visible:true});await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('#dialog').open);await wait(100)};
const cancel=async page=>{if(await isOpen(page))await page.click('dialog[open] [value=cancel]');await wait(100)};

// Escape clears the result in current Chrome but not in every browser, so the leftover itself is checked too.
const fresh=async(page,name)=>{const left=await page.$eval('dialog[open]',d=>d.returnValue);if(left)failures.push(`${name}: opens with the answer "${left}" of an earlier question`)};

async function deleteDocument(){
 const page=await open();await create(page);
 const answers={
  'no answer yet':async()=>assert.equal(await isOpen(page),true,'the question is still there'),
  'Enter (Cancel)':()=>page.keyboard.press('Enter'),
  Escape:()=>page.keyboard.press('Escape'),
  'click outside':()=>page.mouse.click(5,5),
  Cancel:()=>page.click('dialog[open] [value=cancel]'),
  'double click on the menu item':null,
  // The question can open right under the pointer: this is the second half of that double click
  'second half of a double click on Delete':async()=>{const b=await (await page.$('dialog[open] .danger-button')).boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down({clickCount:2});await page.mouse.up({clickCount:2})},
 };
 let count=0;
 for(let round=0;round<ROUNDS;round++)for(const [name,answer]of Object.entries(answers)){
  await rename(page);const before=await rows(page);await menu(page);
  await page.click('[data-menu-choice=delete]',answer?{}:{count:2});
  await wait(round%2?250:20);const early=await rows(page)<before;
  if(!early)await answer?.();await wait(500);count++;
  if(await rows(page)<before){failures.push(`${name}: deleted${early?' before any answer':''}`);await cancel(page);await create(page)}else await cancel(page);
 }
 console.log(`document: ${count} questions, ${failures.length} deleted without consent`);
 // The answer itself still works
 const before=await rows(page);await menu(page);await page.click('[data-menu-choice=delete]');await page.waitForSelector('dialog[open] .danger-button',{visible:true});await wait(300);await page.click('.danger-button');
 await page.waitForFunction(n=>document.querySelectorAll('.tree-row').length===n-1,{timeout:10000},before).catch(()=>failures.push('Delete does not delete'));
}
async function otherQuestions(){
 const page=await open('zh'),text=()=>page.$$eval('.chat-message',e=>e.length);
 await page.type('#chat-input','Change the payment term to 45 days.');await page.click('#send-button'); // Chinese: the synthetic AI edits the Chinese sample
 await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(500);
 for(const key of ['Escape','Enter']){
  await rename(page);await page.click('[data-restore-agent]');await page.waitForSelector('dialog[open]');await fresh(page,'undo of an AI run');await page.keyboard.press(key);await wait(1500);
  if(!await page.$('[data-restore-agent]')){failures.push(`undo of an AI run: ${key} counted as yes`);break}
 }
 await page.click('[data-action="history"]');
 for(const key of ['Escape','Enter']){
  const before=await text();await rename(page);if(!await page.$eval('[data-delete-conversation]',e=>e.checkVisibility()))await page.click('[data-action="history"]');
  await page.click('[data-delete-conversation]');await page.waitForSelector('dialog[open]');await fresh(page,'delete a conversation');await page.keyboard.press(key);await wait(1000);
  if(await text()<before){failures.push(`conversation: ${key} deleted it`);break}
 }
 for(const [name,answer]of Object.entries({Escape:()=>page.keyboard.press('Escape'),Enter:()=>page.keyboard.press('Enter'),'click outside':()=>page.mouse.click(5,5)})){
  await rename(page);await page.evaluate(()=>{window.sameVisit=true});await page.$eval('[data-action="clear-local"]',e=>e.click());await page.waitForSelector('dialog[open] [value=delete]');await fresh(page,'clear local data');
  await answer();await wait(1000);if(!await page.evaluate(()=>window.sameVisit)){failures.push(`clear local data: ${name} cleared it`);break}await cancel(page);
 }
 console.log('other questions: undo of an AI run, delete a conversation, clear local data');
}
// In a narrow window the question can open right under the button that asked it.
async function narrowUndo(){
 const page=await open('zh');await page.setViewport({width:600,height:900});
 const undo='[data-restore-agent]',visible=selector=>page.$eval(selector,e=>e.checkVisibility()).catch(()=>false),box=async selector=>(await page.$(selector)).boundingBox();
 if(!await visible('#chat-input'))await page.click('[data-action="toggle-ai"]');
 await page.type('#chat-input','请把合同付款期限调整为45日，直接修改并保存。');await page.click('#send-button');
 await page.waitForSelector(undo,{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(500);
 await page.$eval(undo,e=>e.scrollIntoView({block:'center'}));await page.click(undo);await page.waitForSelector('dialog[open] [value=ok]',{visible:true});const ok=await box('dialog[open] [value=ok]');await cancel(page);
 const y=ok.y+ok.height/2;await page.$eval(undo,(e,y)=>{const r=e.getBoundingClientRect();document.querySelector('#chat-messages').scrollTop+=r.y+r.height/2-y},y);await wait(200);
 const at=await box(undo),x=(Math.max(at.x,ok.x)+Math.min(at.x+at.width,ok.x+ok.width))/2;
 assert.ok(x>at.x&&x<at.x+at.width&&x>ok.x&&x<ok.x+ok.width&&y>at.y&&y<at.y+at.height,'the undo button is not under the confirm button, so this proves nothing');
 await page.evaluate(()=>{window.hits=[];document.addEventListener('click',e=>window.hits.push(e.detail+' '+e.target.textContent),true)});
 await page.mouse.click(x,y,{count:2,delay:40});await wait(4000);
 console.log('narrow window, double click on undo:',JSON.stringify(await page.evaluate(()=>window.hits)));
 if(!await page.$(undo))failures.push('undo of an AI run: a double click in a narrow window restored the document');
 else if(!await isOpen(page))failures.push('undo of an AI run: a double click closed the question');
 else{await page.mouse.click(x,y);await page.waitForFunction(s=>!document.querySelector(s),{timeout:20000},undo).catch(()=>failures.push('Restore does not restore'))}
}
async function nameField(){
 const page=await open('zh'),cdp=await page.createCDPSession(),projects=()=>page.$$eval('#project-select option',e=>e.length),before=await projects();
 const ask=async()=>{await page.click('[data-action="new-project"]');await page.waitForSelector('dialog[open] input',{visible:true})};
 // A double click elsewhere must not press OK in a name question either
 await ask();const b=await (await page.$('dialog[open] [value=ok]')).boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down({clickCount:2});await page.mouse.up({clickCount:2});await wait(500);
 if(!await isOpen(page)||await projects()!==before)failures.push('name: the second half of a double click counted as OK');
 await cancel(page);
 // Enter that picks a candidate of the input method belongs to the input method
 await ask();const named=await projects();await page.$eval('#dialog-input',e=>{e.value=''});await cdp.send('Input.imeSetComposition',{text:'中文候选',selectionStart:4,selectionEnd:4});await page.keyboard.press('Enter');await wait(500);
 if(!await isOpen(page)||await projects()!==named)failures.push('name: Enter submitted text that was still being composed');
 else{
  await cdp.send('Input.insertText',{text:'中文候选'});await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#project-select').selectedOptions[0].textContent==='中文候选',{timeout:10000}).catch(()=>failures.push('name: Enter does not submit the finished name'));
 }
 // Screen readers announce the question by its title
 await page.waitForFunction(()=>!document.querySelector('#editor-container').inert);await cancel(page);await ask();
 const node=(await cdp.send('Accessibility.getFullAXTree')).nodes.find(n=>n.role?.value==='dialog');
 if(node?.name?.value!=='新建项目')failures.push(`name: a screen reader hears "${node?.name?.value||''}" instead of the title`);
}
try{
 const only=process.argv[2];for(const [name,run]of Object.entries({deleteDocument,otherQuestions,narrowUndo,nameField}))if(!only||only===name)await run();
 assert.deepEqual(failures,[]);console.log('PASS every question waits for its own answer');
}finally{browser.process()?.kill();server.close()}
