// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A deleted document can be brought back at once or for 30 days, and nothing else removes it silently (dev-board#3008).
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const ready=page=>page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved',{timeout:90000});
async function open(lang='en'){
 const page=await (await browser.createBrowserContext()).newPage();await page.setViewport({width:1440,height:1000});
 await page.goto(`${origin}/web/?lang=${lang}`,{waitUntil:'domcontentloaded'});await ready(page);await wait(1000);return page;
}
const rows=page=>page.$$eval('.tree-row',e=>e.length);
const rowsBecome=(page,n)=>page.waitForFunction(n=>document.querySelectorAll('.tree-row').length===n,{timeout:15000},n);
const askDelete=async page=>{await page.click('.tree-row .file-menu');await page.waitForSelector('dialog[open] [data-menu-choice=delete]');await page.click('[data-menu-choice=delete]');await page.waitForSelector('dialog[open] .danger-button',{visible:true});await wait(200)};
const remove=async page=>{const n=await rows(page);await askDelete(page);await page.click('dialog[open] .danger-button');await rowsBecome(page,n-1)};
const list=async page=>{await page.click('[data-action="recently-deleted"]');await page.waitForSelector('dialog[open] .deleted-list',{visible:true})};
const entries=page=>page.$$eval('dialog[open] [data-restore-file]',e=>e.length);
/** Every stored document, whatever its state, straight from the browser's database. */
const stored=(page,edit)=>page.evaluate(async edit=>{
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('ai-workdeck-web-workbench:guest');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 const tx=db.transaction('files','readwrite'),store=tx.objectStore('files'),all=await new Promise(ok=>{store.getAll().onsuccess=e=>ok(e.target.result)});
 if(edit)for(const f of all)if(f.deletedAt)store.put({...f,deletedAt:Date.now()-edit*86400000});
 await new Promise(ok=>{tx.oncomplete=ok});db.close();return all.map(f=>({id:f.id,version:f.version,deleted:!!f.deletedAt}));
},edit);
const text=async page=>{await page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved');return page.evaluate(async()=>{
 const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');window.engine??=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
 return (await engine.executeCommand('get_document_text',{__agent:true,maxParagraphs:500})).paragraphs.map(p=>p.text).join('\n')})};

const parts={
 async undo(){
  const page=await open(),id=(await stored(page))[0].id;
  // Deleted in the same moment as the last keystroke: that keystroke comes back too
  await page.mouse.click(520,643);await wait(300);await page.keyboard.type('KEPT');await remove(page);
  assert.equal(await page.$eval('#toast',e=>e.hidden),false,'the message offers Undo');
  await page.click('#toast [data-restore-file]');await rowsBecome(page,1);await ready(page);
  assert.equal((await stored(page))[0].id,id);assert.match(await text(page),/KEPT/);
  assert.equal(await page.$('#toast [data-restore-file]'),null,'Undo is offered once');
  await remove(page);await page.reload();await page.waitForSelector('[data-action="recently-deleted"]');await page.waitForFunction(()=>document.querySelector('#editor-cover').hidden,{timeout:90000});
  assert.equal(await rows(page),0);await list(page);assert.equal(await entries(page),1);
  await page.click('dialog[open] [data-restore-file]');await rowsBecome(page,1);await page.waitForFunction(()=>!document.querySelector('dialog[open] [data-restore-file]'));
  await page.click('dialog[open] [value=close]');await page.click('.file-open');await ready(page);assert.match(await text(page),/KEPT/);
 },
 async erase(){
  const page=await open();await remove(page);await list(page);
  if(process.env.AWD_SHOT)await page.screenshot({path:process.env.AWD_SHOT+'-list.png'});
  for(const answer of ['Escape','Enter']){
   await page.click('dialog[open] [data-erase-file]');await page.waitForSelector('dialog[open] .danger-button',{visible:true});await page.keyboard.press(answer);await page.waitForSelector('dialog[open] .deleted-list',{visible:true});
   assert.equal(await entries(page),1,`${answer} keeps it`);
  }
  await page.click('dialog[open] [data-erase-file]');await page.waitForSelector('dialog[open] .danger-button',{visible:true});await wait(200);await page.click('dialog[open] .danger-button');
  await page.waitForSelector('dialog[open] .deleted-list',{visible:true});assert.equal(await entries(page),0);assert.deepEqual(await stored(page),[]);
 },
 async expiry(){
  const page=await open();await remove(page);
  const again=async()=>{await page.reload();await page.waitForFunction(()=>document.querySelector('#editor-cover')?.hidden,{timeout:90000});await wait(500);return (await stored(page)).length};
  await stored(page,29);assert.equal(await again(),1,'29 days: kept');
  await stored(page,31);assert.equal(await again(),0,'31 days: removed');
 },
 async clear(){
  const page=await open(),old=(await stored(page))[0].id;await remove(page);
  await page.$eval('[data-action="clear-local"]',e=>e.click());await page.waitForSelector('dialog[open] [value=delete]',{visible:true});
  assert.match(await page.$eval('dialog[open]',e=>e.textContent),/Recently deleted/,'the question names what else goes');await wait(200);
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('dialog[open] [value=delete]')]);await ready(page);
  assert.equal((await stored(page)).some(f=>f.id===old),false);await list(page);assert.equal(await entries(page),0);
 },
 async full(){
  const page=await open('zh');await remove(page);const cdp=await page.createCDPSession();
  const {usage}=await cdp.send('Storage.getUsageAndQuota',{origin});
  await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:Math.ceil(usage*1.02)});
  await page.click('#toast [data-restore-file]');await ready(page);await remove(page);
  await page.waitForFunction(()=>!document.querySelector('#storage-notice').hidden,{timeout:10000});
  if(process.env.AWD_SHOT)await page.screenshot({path:process.env.AWD_SHOT+'-low.png'});
  assert.equal((await stored(page)).length,1,'a warning deletes nothing');
  await page.click('#storage-notice [data-action="dismiss-storage-notice"]');assert.equal(await page.$eval('#storage-notice',e=>e.hidden),true);
  // No room left even to move the document: ask, never delete it instead
  await page.click('#toast [data-restore-file]');await ready(page);
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v){if(v.deletedAt)throw new DOMException('full','QuotaExceededError');return put.call(this,v)}});
  await askDelete(page);await page.click('dialog[open] .danger-button');await page.waitForFunction(()=>/无法恢复/.test(document.querySelector('dialog[open]')?.textContent||''),{timeout:10000});
  await page.keyboard.press('Escape');await wait(500);assert.equal(await rows(page),1);assert.deepEqual((await stored(page)).map(f=>f.deleted),[false]);
  await askDelete(page);await page.click('dialog[open] .danger-button');await page.waitForFunction(()=>/无法恢复/.test(document.querySelector('dialog[open]')?.textContent||''));await wait(200);
  await page.click('dialog[open] .danger-button');await rowsBecome(page,0);assert.deepEqual(await stored(page),[]);
 },
};
// The parts are independent: name one to run it alone, or several processes side by side.
try{
 const only=process.argv[2];for(const [name,run]of Object.entries(parts))if(!only||only===name){await run();console.log('PASS '+name)}
}finally{browser.process()?.kill();server.close()}
