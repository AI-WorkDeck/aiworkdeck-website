// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real engine in Firefox: open, type, save, reopen; and an open that never finishes offers a retry.
// Requires `npm run build` first. Headless only; FIREFOX_PATH is a released Firefox, ROUNDS repeats the first part.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({testSupport:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/web/?lang=en`;
const within=(promise,ms,what)=>{let timer;return Promise.race([promise,new Promise((_,no)=>{timer=setTimeout(()=>no(Error(`${what}: no result in ${ms} ms`)),ms)})]).finally(()=>clearTimeout(timer))};
async function withPage(run){
 const browser=await puppeteer.launch({browser:'firefox',executablePath:process.env.FIREFOX_PATH||'/usr/bin/firefox',headless:true});
 try{const page=await browser.newPage();await page.setViewport({width:1440,height:900});return await run(page)}
 finally{await within(browser.close(),5000,'close').catch(()=>browser.process()?.kill('SIGKILL'))}
}
const status=page=>page.evaluate(()=>({save:document.querySelector('#save-button')?.dataset.status,preview:!document.querySelector('#doc-preview')?.hidden,cover:!document.querySelector('#editor-cover')?.hidden,note:document.querySelector('#prep-text')?.textContent,slow:document.querySelector('#prep-error')?.hidden===false}));
/** Polls from here: a page that hangs or navigates cannot take the check down with it, and the last answer is reported. */
async function until(page,test,ms,what){
 const end=Date.now()+ms;let last='no answer';
 while(Date.now()<end){const now=await within(status(page),5000,what).catch(e=>String(e.message));if(typeof now==='object'&&test(now))return;last=now;await new Promise(r=>setTimeout(r,100))}
 throw Error(`${what}: not reached in ${ms} ms, last ${JSON.stringify(last)}`);
}
const editable=(page,what)=>until(page,s=>s.save==='saved'&&!s.preview&&!s.cover,90000,what);
const text=page=>page.evaluate(async()=>{const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');const ex=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));try{return JSON.stringify(await ex.executeCommand('get_document_text',{__agent:true}))}finally{ex.dispose()}});
try{
 for(let round=1;round<=Number(process.env.ROUNDS||1);round++)await withPage(async page=>{
  let start=Date.now();await page.goto(url,{waitUntil:'domcontentloaded'});await editable(page,'first open');const opened=Date.now()-start;
  assert.equal(await page.$eval('#doc-preview',e=>e.dataset.swapReason),'answered');
  const box=await (await page.$('#editor-container iframe')).boundingBox();
  await page.mouse.click(box.x+box.width/2,box.y+box.height/3);await page.keyboard.type('Typed');
  for(let i=0;i<50&&!/Typed/.test(await text(page));i++)await new Promise(r=>setTimeout(r,100));
  assert.match(await text(page),/Typed/,'typed into the page');
  await new Promise(r=>setTimeout(r,1500));await editable(page,'save'); // saving starts 0.9 s after the last key
  start=Date.now();await page.reload({waitUntil:'domcontentloaded'});await editable(page,'reopen');
  assert.match(await text(page),/Typed/,'what was typed is still there after reopening');
  console.log('PASS open, type, save, reopen',round,opened,'ms,',Date.now()-start,'ms');
 });
 await withPage(async page=>{
  // The engine never hears about the document; the 45 s wait is shortened.
  await page.evaluateOnNewDocument(()=>{
   if(window!==top)addEventListener('message',e=>{if(e.data?.action==='load_document'&&!sessionStorage.getItem('answer'))e.stopImmediatePropagation()},true);
   else{const real=setTimeout;window.setTimeout=(f,ms,...a)=>real(f,ms===45000?1000:ms,...a)}
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await until(page,s=>s.slow,60000,'retry offered');
  assert.match(await page.$eval('#prep-error-text',e=>e.textContent),/taking longer than usual/);
  assert.equal(await page.$eval('#doc-preview',e=>e.hidden),false,'the document stays readable');
  await page.$eval('#chat-input',e=>{e.value='Unsent words';sessionStorage.setItem('answer','1')});
  await page.$eval('#prep-error [data-action="reload"]',e=>e.click());
  await until(page,s=>!s.slow,10000,'reload');await editable(page,'open after retry');
  assert.equal(await page.$eval('#prep-error',e=>e.hidden),true);
  assert.equal(await page.$eval('#chat-input',e=>e.value),'Unsent words');
  console.log('PASS retry after an open that never finishes');
 });
}finally{server.closeAllConnections();server.close()}
