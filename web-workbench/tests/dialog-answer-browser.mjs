// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A question counts only its own answer: not the result of an earlier dialog, nor that dialog's late close event.
// Before the fix the document was gone while "Delete this document?" was still waiting. Synthetic AI only.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const ROUNDS=Number(process.env.AWD_DIALOG_ROUNDS||6);
const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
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
try{
 const only=process.argv[2];for(const [name,run]of Object.entries({deleteDocument,otherQuestions}))if(!only||only===name)await run();
 assert.deepEqual(failures,[]);console.log('PASS every question waits for its own answer');
}finally{browser.process()?.kill();server.close()}
