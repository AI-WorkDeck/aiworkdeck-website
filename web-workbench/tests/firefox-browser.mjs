// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real engine in Firefox: open, type, save, reopen; and an open that never finishes offers a retry.
// Requires `npm run build` first. Headless only; FIREFOX_PATH is a released Firefox, ROUNDS repeats the first part.
// Every step prints and has its own limit. A failure leaves a screenshot and the console log in ARTIFACT_DIR.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({testSupport:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/web/?lang=en`;
const within=(promise,ms,what)=>{let timer;return Promise.race([promise,new Promise((_,no)=>{timer=setTimeout(()=>no(Error(`${what}: no result in ${ms} ms`)),ms)})]).finally(()=>clearTimeout(timer))};
const began=Date.now(),artifacts=process.env.ARTIFACT_DIR||'.cache/firefox-browser';
const say=text=>console.log(`${((Date.now()-began)/1000).toFixed(1)}s ${text}`);
/** One named step: prints when it starts and ends, and never outlives its limit. */
async function step(name,ms,run){say(`start ${name}`);const at=Date.now();const result=await within(run(),ms,name);say(`done ${name} (${Date.now()-at} ms)`);return result}
async function withPage(name,run){
 const browser=await step(`${name}: start Firefox`,40000,()=>puppeteer.launch({browser:'firefox',executablePath:process.env.FIREFOX_PATH||'/usr/bin/firefox',headless:true,extraPrefsFirefox:{'webgl.force-enabled':true}}));
 const log=[];let page;
 try{
  page=await step(`${name}: new page`,15000,async()=>{const p=await browser.newPage();await p.setViewport({width:1440,height:900});return p});
  page.on('console',m=>log.push(`${((Date.now()-began)/1000).toFixed(1)}s ${m.type()} ${m.text()}`));page.on('pageerror',e=>log.push(`page error ${e.message}`));
  // The engine draws with WebGL; without it the editor stays blank and stops at the first click.
  assert.equal(await step(`${name}: WebGL`,20000,()=>page.evaluate(()=>!!new OffscreenCanvas(1,1).getContext('webgl'))),true,'this machine gives Firefox no WebGL');
  return await run(page);
 }catch(error){
  say(`FAILED ${name}: ${error.message}`);
  const file=path.join(artifacts,name.replace(/\W+/g,'-'));await fs.mkdir(artifacts,{recursive:true});await fs.writeFile(`${file}.log`,log.join('\n'));
  console.log(`--- last console lines\n${log.slice(-25).join('\n')}`);
  if(page)await within(page.screenshot({path:`${file}.png`}),8000,'screenshot').then(()=>say(`screenshot ${file}.png`),e=>say(e.message));
  throw error;
 }finally{await within(browser.close(),5000,'close').catch(()=>browser.process()?.kill('SIGKILL'))}
}
const status=page=>page.evaluate(()=>({save:document.querySelector('#save-button')?.dataset.status,preview:!document.querySelector('#doc-preview')?.hidden,cover:!document.querySelector('#editor-cover')?.hidden,note:document.querySelector('#prep-text')?.textContent,slow:document.querySelector('#prep-error')?.hidden===false}));
/** Polls from here: a page that hangs or navigates cannot take the check down with it, and the last answer is reported. */
async function until(page,test,ms,what){
 const end=Date.now()+ms;let last='no answer';
 while(Date.now()<end){const now=await within(status(page),5000,what).catch(e=>String(e.message));if(typeof now==='object'&&test(now))return;last=now;await new Promise(r=>setTimeout(r,100))}
 throw Error(`${what}: not reached in ${ms} ms, last ${JSON.stringify(last)}`);
}
const editable=(page,what)=>until(page,s=>s.save==='saved'&&!s.preview&&!s.cover,60000,what);
const text=page=>page.evaluate(async()=>{const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');const ex=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));try{return JSON.stringify(await ex.executeCommand('get_document_text',{__agent:true}))}finally{ex.dispose()}});
try{
 for(let round=1;round<=Number(process.env.ROUNDS||1);round++)await withPage(`round ${round}`,async page=>{
  let start=Date.now();await step('open',65000,async()=>{await page.goto(url,{waitUntil:'domcontentloaded'});await editable(page,'first open')});const opened=Date.now()-start;
  assert.equal(await step('preview left',10000,()=>page.$eval('#doc-preview',e=>e.dataset.swapReason)),'answered');
  await step('type',20000,async()=>{
   const box=await (await page.$('#editor-container iframe')).boundingBox();
   await page.mouse.click(box.x+box.width/2,box.y+box.height/3);await page.keyboard.type('Typed');
   for(let i=0;i<50&&!/Typed/.test(await text(page));i++)await new Promise(r=>setTimeout(r,100));
   assert.match(await text(page),/Typed/,'typed into the page');
  });
  await step('save',65000,async()=>{await new Promise(r=>setTimeout(r,1500));await editable(page,'save')}); // saving starts 0.9 s after the last key
  start=Date.now();await step('reopen',65000,async()=>{await page.reload({waitUntil:'domcontentloaded'});await editable(page,'reopen')});const reopened=Date.now()-start;
  assert.match(await step('read back',10000,()=>text(page)),/Typed/,'what was typed is still there after reopening');
  console.log('PASS open, type, save, reopen',round,opened,'ms,',reopened,'ms');
 });
 await withPage('retry',async page=>{
  // The engine never hears about the document; the 45 s wait is shortened.
  await step('hold back the engine',10000,()=>page.evaluateOnNewDocument(()=>{
   if(window!==top)addEventListener('message',e=>{if(e.data?.action==='load_document'&&!sessionStorage.getItem('answer'))e.stopImmediatePropagation()},true);
   else{const real=setTimeout;window.setTimeout=(f,ms,...a)=>real(f,ms===45000?1000:ms,...a)}
  }));
  await step('retry offered',65000,async()=>{await page.goto(url,{waitUntil:'domcontentloaded'});await until(page,s=>s.slow,60000,'retry offered')});
  await step('press retry',20000,async()=>{
   assert.match(await page.$eval('#prep-error-text',e=>e.textContent),/taking longer than usual/);
   assert.equal(await page.$eval('#doc-preview',e=>e.hidden),false,'the document stays readable');
   await page.$eval('#chat-input',e=>{e.value='Unsent words';sessionStorage.setItem('answer','1')});
   await page.$eval('#prep-error [data-action="reload"]',e=>e.click());
   await until(page,s=>!s.slow,10000,'reload');
  });
  await step('open after retry',65000,()=>editable(page,'open after retry'));
  await step('unsent words kept',10000,async()=>{
   assert.equal(await page.$eval('#prep-error',e=>e.hidden),true);
   assert.equal(await page.$eval('#chat-input',e=>e.value),'Unsent words');
  });
  console.log('PASS retry after an open that never finishes');
 });
}finally{server.closeAllConnections();server.close()}
