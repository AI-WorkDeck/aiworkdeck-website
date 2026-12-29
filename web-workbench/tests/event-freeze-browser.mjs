// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real engine: the first event sent to it while a worker is allocating memory must not freeze the page.
// By chance this happens in about 1 of 10 opens in WebKit. Here a worker arranges it: the page finds the engine's call
// queue locked, gets it 50 ms later, and then finds the memory lock taken for 300 ms while it holds the queue.
// Requires `npm run build` first. PUPPETEER_EXECUTABLE_PATH is Chrome; with BROWSER=firefox it is Firefox.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

// Lock words in the pinned soffice.wasm: memory (malloc) and the system call queue. 10 is "held".
const worker=`const memory=60492500>>2,queue=60479300>>2;postMessage(0);
const pause=ms=>{const t=performance.now();while(performance.now()-t<ms);};
onmessage=e=>{const h=new Int32Array(e.data),free=lock=>{Atomics.store(h,lock,0);Atomics.notify(h,lock)};
 pause(50);while(Atomics.compareExchange(h,memory,0,10)!==0);free(queue);
 pause(300);if(Atomics.load(h,queue)!==0)fetch(origin+'/__caught');free(memory)}`;
const holdLock=`;{const send=__emscripten_run_callback_on_thread;let first=true,ready=false;
// Started early: a page that is waiting cannot start a worker.
const w=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(worker)}])));w.onmessage=()=>{ready=true};
__emscripten_run_callback_on_thread=(...event)=>{
 if(first&&ready){first=false;while(Atomics.compareExchange(HEAP32,60479300>>2,0,10)!==0);w.postMessage(HEAP32.buffer)}
 return send(...event)}}`;
// Keep strict production SRI verification active while instrumenting soffice.js:
// compute the exact SHA-256 SRI of the instrumented soffice.js and substitute only
// that pinned digest in the test server's editor bundle response.
const publicWeb=new URL('../../public/web/',import.meta.url);
const bundle=JSON.parse(await fs.readFile(new URL('asset-bundle.json',publicWeb),'utf8'));
const origSri=bundle.files?.['soffice.js']?.sri||'';
const origSoffice=await fs.readFile(new URL(`${bundle.lowaDir.slice('/web/'.length)}soffice.js`,publicWeb));
const patchedSri='sha256-'+createHash('sha256').update(Buffer.concat([origSoffice,Buffer.from(holdLock)])).digest('base64');
let caught=0;
const server=createPreviewServer({testSupport:true}),app=server.listeners('request')[0];
server.removeAllListeners('request');
server.on('request',(q,s)=>{
 if(q.url==='/__caught'){caught++;s.writeHead(204);return s.end()}
 const isSoffice=/\/soffice\.js(\?|$)/.test(q.url);
 const isEditorJs=Boolean(origSri)&&/^\/web\/editor\/assets\/editor-.*\.js(\?|$)/.test(q.url);
 if(!isSoffice&&!isEditorJs)return app(q,s);
 const {end,writeHead}=s,parts=[];
 s.writeHead=(code,...rest)=>{const headers=rest.at(-1);if(headers&&typeof headers==='object')for(const k of Object.keys(headers))if(k.toLowerCase()==='content-length')delete headers[k];s.removeHeader('content-length');return writeHead.call(s,code,...rest)};
 s.write=c=>{parts.push(Buffer.from(c));return true};
 s.end=c=>{
  if(c)parts.push(Buffer.from(c));
  const body=Buffer.concat(parts);
  if(isSoffice)return end.call(s,Buffer.concat([body,Buffer.from(holdLock)]));
  const text=body.toString('utf8');
  assert.ok(text.includes(origSri),'editor bundle must carry pinned soffice.js SRI');
  return end.call(s,Buffer.from(text.replaceAll(origSri,patchedSri),'utf8'));
 };
 return app(q,s);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const firefox=process.env.BROWSER==='firefox',executablePath=process.env.PUPPETEER_EXECUTABLE_PATH;
const browser=await puppeteer.launch(firefox?{browser:'firefox',executablePath,headless:true,extraPrefsFirefox:{'webgl.force-enabled':true}}
 :{executablePath,headless:true,args:['--use-mock-keychain','--password-store=basic']});
const within=(p,ms)=>{let t;return Promise.race([p,new Promise(r=>{t=setTimeout(r,ms,null)})]).finally(()=>clearTimeout(t))};
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:900});
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=en`,{waitUntil:'domcontentloaded'});
 const end=Date.now()+60000;let answered=Date.now(),state;
 while(state!=='saved,true'){
  const r=await within(page.evaluate(()=>[document.querySelector('#save-button')?.dataset.status,document.querySelector('#doc-preview')?.hidden].join()),3000);
  if(r!==null){answered=Date.now();state=r}
  assert.ok(Date.now()-answered<10000,`the page froze for good on the first event (memory was busy: ${caught>0})`);
  assert.ok(Date.now()<end,`not open in 60 s, ${state}`);await new Promise(r=>setTimeout(r,200));
 }
 assert.equal(caught,1,'the page had to wait for memory while it held the queue');
 console.log('PASS the first event while memory is busy does not freeze the page');
}finally{await within(browser.close(),5000);browser.process()?.kill('SIGKILL');server.closeAllConnections();server.close()}
