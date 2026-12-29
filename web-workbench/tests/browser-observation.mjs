// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Public editor resources only: never record headers, bodies, credentials or query strings.
export async function observeEditorResources(page,origin,records){
 const cdp=await page.createCDPSession(),pending=new Map();let first;
 const relative=timestamp=>{first??=timestamp;return Math.round((timestamp-first)*1000)};
 const request=e=>{
  const u=new URL(e.request.url);if(u.origin!==origin||!u.pathname.startsWith('/web/editor/')||records.length>=500)return;
  const item={path:u.pathname,startMs:relative(e.timestamp),state:'pending',receivedBytes:0};records.push(item);pending.set(e.requestId,{item,start:e.timestamp});
 };
 const response=e=>{const p=pending.get(e.requestId);if(p){p.item.status=e.response.status;p.item.fromDiskCache=!!e.response.fromDiskCache;p.item.responseMs=relative(e.timestamp)}};
 const data=e=>{const p=pending.get(e.requestId);if(p)p.item.receivedBytes+=e.encodedDataLength};
 const finish=e=>{const p=pending.get(e.requestId);if(p){Object.assign(p.item,{state:'completed',durationMs:Math.round((e.timestamp-p.start)*1000),transferBytes:e.encodedDataLength});pending.delete(e.requestId)}};
 const fail=e=>{const p=pending.get(e.requestId);if(p){Object.assign(p.item,{state:'failed',durationMs:Math.round((e.timestamp-p.start)*1000),canceled:!!e.canceled});pending.delete(e.requestId)}};
 const handlers={requestWillBeSent:request,responseReceived:response,dataReceived:data,loadingFinished:finish,loadingFailed:fail};
 for(const [event,handler] of Object.entries(handlers))cdp.on('Network.'+event,handler);
 await cdp.send('Network.enable');
 return async()=>{for(const [event,handler] of Object.entries(handlers))cdp.off('Network.'+event,handler);await cdp.detach()};
}
export async function waitForSavedEditor(page){
 // Product stops at ten minutes; allow its error state to render before our deadline.
 await page.waitForFunction(()=>document.querySelector('#editor-cover')?.dataset.bootStatus==='error'||(document.querySelector('#save-button')?.dataset.status==='saved'&&document.querySelector('#editor-cover')?.hidden&&document.querySelector('#doc-preview')?.hidden!==false),{timeout:610000});
 if(await page.$eval('#editor-cover',e=>e.dataset.bootStatus==='error'))throw Error('EDITOR_STARTUP_FAILED');
}
/** With a document open, the read-only preview covers the loading screen. Leave a workspace with no open tab. */
export async function closeAllTabs(browser,url){
 const page=await browser.newPage();await page.setRequestInterception(true);
 page.on('request',r=>new URL(r.url()).pathname==='/web/editor/editor.html'?r.abort():r.continue());
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#doc-preview')?.hidden===false);
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('ai-workdeck-web-workbench:guest');open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('settings','readwrite'),settings=tx.objectStore('settings'),all=settings.getAll();
   all.onsuccess=()=>{for(const row of all.result)if(row.key.startsWith('tabs:'))settings.put({...row,value:{tabs:[],activeId:null}})};
   tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error);
  };
 }));
 await page.close();
}
