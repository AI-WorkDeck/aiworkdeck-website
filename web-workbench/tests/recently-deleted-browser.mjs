// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A deleted document can be brought back at once or for 30 days, and nothing else removes it silently (dev-board#3008).
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const ready=page=>page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved',{timeout:90000});
const started=page=>page.waitForFunction(()=>document.querySelector('#editor-cover')?.hidden,{timeout:90000});
async function open(lang='en'){
 const page=await (await browser.createBrowserContext()).newPage();await page.setViewport({width:1440,height:1000});
 await page.goto(`${origin}/web/?lang=${lang}`,{waitUntil:'domcontentloaded'});await ready(page);await wait(1000);return page;
}
/** A second tab on the same storage. */
async function secondTab(page){
 const other=await page.browserContext().newPage();await other.setViewport({width:1440,height:1000});
 await other.goto(`${origin}/web/?lang=en`,{waitUntil:'domcontentloaded'});await started(other);return other;
}
const rows=page=>page.$$eval('.tree-row',e=>e.length);
const rowsBecome=(page,n)=>page.waitForFunction(n=>document.querySelectorAll('.tree-row').length===n,{timeout:15000},n);
const askDelete=async page=>{await page.click('.tree-row .file-menu');await page.waitForSelector('dialog[open] [data-menu-choice=delete]');await page.click('[data-menu-choice=delete]');await page.waitForSelector('dialog[open] .danger-button',{visible:true});await wait(200)};
const remove=async page=>{const n=await rows(page);await askDelete(page);await page.click('dialog[open] .danger-button');await rowsBecome(page,n-1)};
const list=async page=>{await page.click('[data-action="recently-deleted"]');await page.waitForSelector('dialog[open] .deleted-list',{visible:true})};
const click=async(page,selector)=>{await page.bringToFront();await page.waitForSelector(selector,{visible:true});await wait(200);await page.click(selector)};
const confirm=page=>click(page,'dialog[open] .danger-button');
/** Another tab puts the first deleted document back while this one is still being asked about it. */
const restoreIn=async other=>{await other.bringToFront();await list(other);const n=await entries(other);await other.click('dialog[open] [data-restore-file]');await other.waitForFunction(n=>document.querySelectorAll('dialog[open] [data-restore-file]').length===n-1,{timeout:15000},n)};
const saysChanged=page=>page.waitForFunction(()=>/Something changed in the meantime/.test(document.querySelector('dialog[open]')?.textContent||''),{timeout:15000});
const entries=page=>page.$$eval('dialog[open] [data-restore-file]',e=>e.length);
/** Every stored document, whatever its state, straight from the browser's database. */
const stored=(page,edit)=>page.evaluate(async edit=>{
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('ai-workdeck-web-workbench:guest');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 const tx=db.transaction('files','readwrite'),store=tx.objectStore('files'),all=await new Promise(ok=>{store.getAll().onsuccess=e=>ok(e.target.result)});
 if(edit)for(const f of all)if(f.deletedAt)store.put({...f,deletedAt:Date.now()-edit*86400000});
 await new Promise(ok=>{tx.oncomplete=ok});db.close();return all.map(f=>({id:f.id,version:f.version,deleted:!!f.deletedAt}));
},edit);
/** Two conversations, as stored by earlier visits; `old` is the one that gets deleted. */
const chats=async page=>{
 await page.evaluate(async()=>{const db=await new Promise(ok=>{indexedDB.open('ai-workdeck-web-workbench:guest').onsuccess=e=>ok(e.target.result)}),tx=db.transaction('settings','readwrite');
  const chat=(id,content)=>({id,title:id,updatedAt:new Date().toISOString(),messages:[{role:'user',content}]});
  tx.objectStore('settings').put({key:'conversations:temporary-project',value:{version:1,activeId:'open',items:[chat('old','OLD CHAT'),chat('open','OPEN CHAT')]}});await new Promise(ok=>{tx.oncomplete=ok});db.close()});
 await page.reload();await started(page);await page.waitForFunction(()=>/OPEN CHAT/.test(document.querySelector('#chat-messages').textContent),{timeout:15000});
};
const settings=page=>page.evaluate(async()=>{const db=await new Promise(ok=>{indexedDB.open('ai-workdeck-web-workbench:guest').onsuccess=e=>ok(e.target.result)});
 const all=await new Promise(ok=>{db.transaction('settings').objectStore('settings').getAll().onsuccess=e=>ok(e.target.result)});db.close();return JSON.stringify(all)});
const clearAll=async page=>{await page.bringToFront();await page.$eval('[data-action="clear-local"]',e=>e.click());await page.waitForSelector('dialog[open] [value=delete]',{visible:true});await wait(200);
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('dialog[open] [value=delete]')]);await ready(page)};
// Asked while the page is loading again: there may be no toast yet, and waiting by animation frame then sometimes never answers
const saysCleared=page=>page.waitForFunction(()=>{const toast=document.querySelector('#toast');return !!toast&&!toast.hidden&&/cleared in another tab/.test(toast.textContent)},{timeout:30000,polling:100});
const text=async page=>{await page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved');return page.evaluate(async()=>{
 const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');window.engine??=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
 return (await engine.executeCommand('get_document_text',{__agent:true,maxParagraphs:500})).paragraphs.map(p=>p.text).join('\n')})};

const parts={
 async undo(){
  const page=await open(),id=(await stored(page))[0].id;
  // Deleted in the same moment as the last keystroke: that keystroke comes back too
  await page.mouse.click(520,617);await wait(300);await page.keyboard.type('KEPT');await remove(page);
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
  const page=await open();await remove(page);const clear='dialog[open] [data-action="clear-expired"]';
  const again=async()=>{await page.reload();await started(page);await wait(500);return (await stored(page)).length};
  await stored(page,29);assert.equal(await again(),1,'29 days: kept');await list(page);assert.equal(await page.$(clear),null);
  await stored(page,31);assert.equal(await again(),1,'31 days: still kept');
  await list(page);assert.match(await page.$eval('dialog[open]',e=>e.textContent),/Older than 30 days/);
  if(process.env.AWD_SHOT)await page.screenshot({path:process.env.AWD_SHOT+'-expired.png'});
  await click(page,clear);await page.waitForSelector('dialog[open] .danger-button',{visible:true});await page.keyboard.press('Escape');await page.waitForSelector(clear,{visible:true});
  assert.equal((await stored(page)).length,1,'asking deletes nothing');
  await click(page,clear);await confirm(page);await page.waitForSelector('dialog[open] .deleted-list',{visible:true});
  assert.equal(await entries(page),0);assert.deepEqual(await stored(page),[]);
 },
 /** The clock is corrected by a month right after a deletion. */
 async clock(){
  const page=await open();await remove(page);
  await page.evaluateOnNewDocument(()=>{const now=Date.now;Date.now=()=>now()+31*86400000});
  await page.reload();await started(page);await wait(500);assert.equal((await stored(page)).length,1);
  await list(page);await page.click('dialog[open] [data-restore-file]');await rowsBecome(page,1);
 },
 async 'tabs-erase'(){
  const page=await open(),id=(await stored(page))[0].id;await remove(page);await list(page);await click(page,'dialog[open] [data-erase-file]');
  await restoreIn(await secondTab(page));await confirm(page);await wait(1000);
  assert.deepEqual((await stored(page)).map(f=>[f.id,f.deleted]),[[id,false]],'restored in the other tab: kept');
  await saysChanged(page);assert.equal(await entries(page),0,'the list is up to date');
 },
 async 'tabs-expired'(){
  const page=await open();await remove(page);
  await page.evaluate(async()=>{const db=await new Promise(ok=>{indexedDB.open('ai-workdeck-web-workbench:guest').onsuccess=e=>ok(e.target.result)});
   const tx=db.transaction('files','readwrite'),store=tx.objectStore('files');store.getAll().onsuccess=e=>store.put({...e.target.result[0],id:'second',name:'second.docx'});await new Promise(ok=>{tx.oncomplete=ok});db.close()});
  await stored(page,31);await list(page);await click(page,'dialog[open] [data-action="clear-expired"]');
  await restoreIn(await secondTab(page));await confirm(page);await wait(1000);
  assert.deepEqual((await stored(page)).map(f=>f.deleted),[false],'only the one still deleted is gone');await saysChanged(page);
 },
 async 'tabs-clear'(){
  const page=await open(),id=(await stored(page))[0].id;await remove(page);await page.$eval('[data-action="clear-local"]',e=>e.click());await page.waitForSelector('dialog[open] [value=delete]',{visible:true});
  const other=await secondTab(page);await restoreIn(other);await confirm(page);await wait(1500);
  assert.equal(await page.evaluate(()=>!!document.querySelector('dialog[open] [value=delete]')),true,'asked again, not cleared');
  await saysChanged(page);assert.ok((await stored(page)).some(f=>f.id===id&&!f.deleted),'restored in the other tab: kept');
  // Asked again, and nothing changed since: cleared, while the other tab is still open
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),confirm(page)]);await ready(page);
  assert.equal((await stored(page)).some(f=>f.id===id),false);
 },
 /** Everything is cleared in one tab; the other still shows the old conversations and starts a new one. */
 async 'cleared-chat'(){
  const page=await open();await chats(page);const other=await secondTab(page);await ready(other);await wait(1000);await other.$eval('#chat-input',e=>{e.value='NOT SENT YET'});
  await clearAll(page);assert.doesNotMatch(await settings(page),/OLD CHAT|OPEN CHAT/);
  await other.evaluate(()=>{window.stale=true;document.querySelector('[data-action="clear-chat"]').click()});await wait(1500);
  assert.doesNotMatch(await settings(page),/OLD CHAT|OPEN CHAT/,'the old conversations are not stored again');
  await other.bringToFront();await other.waitForFunction(()=>!window.stale,{timeout:15000});await saysCleared(other);
  if(process.env.AWD_SHOT)await other.screenshot({path:process.env.AWD_SHOT+'-cleared.png'});
  await started(other);assert.equal(await other.$eval('#chat-input',e=>e.value),'NOT SENT YET','what was being written is still there');
  assert.doesNotMatch(await other.$eval('#chat-messages',e=>e.textContent),/OPEN CHAT/);
  await other.$eval('#chat-input',e=>{e.value=''});await wait(500);assert.doesNotMatch(await settings(page),/OLD CHAT|OPEN CHAT/);
 },
 /** Same, but the other tab has a document that is changed after the clearing. */
 async 'cleared-edit'(){
  const page=await open(),old=(await stored(page))[0].id,other=await secondTab(page);await ready(other);await wait(1000);await clearAll(page);
  // Changes keep coming before that tab has noticed anything
  await other.evaluate(()=>{window.stale=true;window.saved=[];const make=URL.createObjectURL;URL.createObjectURL=blob=>{saved.push(blob);return make(blob)}});
  await other.bringToFront();
  if(await other.evaluate(()=>window.stale===true).catch(()=>false)){await other.mouse.click(520,617);await wait(200);await other.keyboard.type('UNSAVED').catch(()=>{})}
  await other.waitForSelector('dialog[open] [value=copy]',{visible:true,timeout:30000});if(process.env.AWD_SHOT)await other.screenshot({path:process.env.AWD_SHOT+'-unsaved.png'});
  await wait(300);await other.click('dialog[open] [value=copy]');await other.waitForFunction(()=>saved.length,{timeout:15000});
  const copy=await JSZip.loadAsync(Buffer.from(await other.evaluate(async()=>{const bytes=new Uint8Array(await saved[0].arrayBuffer());let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s)}),'base64'));
  assert.match((await copy.file('word/document.xml').async('string')).replace(/<[^>]+>/g,''),/UNSAVED/,'the downloaded copy has the changes');
  assert.equal(await other.evaluate(()=>window.stale),true,'nothing is given up before the answer');
  await other.click('dialog[open] [value=proceed]');await other.waitForFunction(()=>!window.stale,{timeout:15000});await saysCleared(other);await ready(other);
  assert.equal((await stored(page)).some(f=>f.id===old),false);assert.doesNotMatch(await text(other),/UNSAVED/);
 },
 async 'deleted-chat'(){
  const page=await open();await chats(page);const other=await secondTab(page);await ready(other);const remove=async id=>{await page.bringToFront();await page.$eval(`[data-delete-conversation="${id}"]`,e=>e.click());await confirm(page);await page.waitForFunction(id=>!document.querySelector(`[data-delete-conversation="${id}"]`),{timeout:15000},id)};
  await remove('old');await other.bringToFront();await other.$eval('[data-action="clear-chat"]',e=>e.click());await wait(1000);
  assert.doesNotMatch(await settings(page),/OLD CHAT/,'deleted in the other tab: stays deleted');assert.match(await settings(page),/OPEN CHAT/);
  // The one shown here is deleted there
  await other.$eval('[data-conversation="open"]',e=>e.click());await other.waitForFunction(()=>/OPEN CHAT/.test(document.querySelector('#chat-messages').textContent));
  await remove('open');await other.bringToFront();await other.$eval('#chat-input',e=>{e.value='NOT SENT YET'});await other.$eval('[data-action="clear-chat"]',e=>e.click());
  await other.waitForFunction(()=>/conversation was deleted in another tab/.test(document.querySelector('#toast').textContent),{timeout:10000});
  await other.waitForFunction(()=>!/OPEN CHAT/.test(document.querySelector('#chat-messages').textContent),{timeout:10000});
  assert.doesNotMatch(await settings(page),/OLD CHAT|OPEN CHAT/);assert.equal(await other.$eval('#chat-input',e=>e.value),'NOT SENT YET');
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
  const again=async()=>{await askDelete(page);await page.click('dialog[open] .danger-button');await page.waitForFunction(()=>/无法恢复/.test(document.querySelector('dialog[open]')?.textContent||''));await wait(200)};
  // Saved in another tab since the question: it is not that version any more
  await again();await page.evaluate(async()=>{const db=await new Promise(ok=>{indexedDB.open('ai-workdeck-web-workbench:guest').onsuccess=e=>ok(e.target.result)});
   const tx=db.transaction('files','readwrite'),store=tx.objectStore('files');store.getAll().onsuccess=e=>store.put({...e.target.result[0],version:e.target.result[0].version+1});await new Promise(ok=>{tx.oncomplete=ok});db.close()});
  await page.click('dialog[open] .danger-button');await page.waitForFunction(()=>/刚刚有变化/.test(document.querySelector('#toast').textContent),{timeout:10000});assert.equal((await stored(page)).length,1);
  await again();
  await page.click('dialog[open] .danger-button');await rowsBecome(page,0);assert.deepEqual(await stored(page),[]);
 },
};
// The parts are independent: name one to run it alone, or several processes side by side.
try{
 const only=process.argv[2];for(const [name,run]of Object.entries(parts))if(!only||only===name){await run();console.log('PASS '+name)}
}finally{await browser.close();server.closeAllConnections();server.close()}
