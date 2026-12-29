// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real engine: the first event sent to it while a worker is allocating memory must not freeze the page.
// The engine must let go of its call queue before it allocates. Here a worker arranges the bad moment: the page finds the
// queue locked, gets it 50 ms later, and then finds the memory lock taken for 300 ms. Nobody may hold the queue then.
// Requires `npm run build` first. PUPPETEER_EXECUTABLE_PATH is Chrome; with BROWSER=firefox it is Firefox.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {ENGINE_LOCKS} from './engine-locks.mjs';

// 10 is "held", 0 is free.
const worker=`const memory=${ENGINE_LOCKS.memory}>>2,queue=${ENGINE_LOCKS.queue}>>2;postMessage(0);
const pause=ms=>{const t=performance.now();while(performance.now()-t<ms);};
onmessage=e=>{const h=new Int32Array(e.data),free=lock=>{Atomics.store(h,lock,0);Atomics.notify(h,lock)};
 pause(50);while(Atomics.compareExchange(h,memory,0,10)!==0);free(queue);
 pause(300);fetch(origin+'/__busy?queue='+Atomics.load(h,queue));free(memory)}`;
const holdLock=`;{const send=__emscripten_run_callback_on_thread;let first=true,ready=false;
// Started early: a page that is waiting cannot start a worker.
const w=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(worker)}])));w.onmessage=()=>{ready=true};
__emscripten_run_callback_on_thread=(...event)=>{
 if(first&&ready){first=false;while(Atomics.compareExchange(HEAP32,${ENGINE_LOCKS.queue}>>2,0,10)!==0);w.postMessage(HEAP32.buffer);
  const t=performance.now();try{return send(...event)}finally{fetch('/__sent?ms='+Math.round(performance.now()-t))}}
 return send(...event)}}`;
const busy=[],sent=[];
const server=createPreviewServer({testSupport:true}),app=server.listeners('request')[0];
server.removeAllListeners('request');
server.on('request',(q,s)=>{
 const report=/^\/__(busy|sent)\?\w+=(\d+)$/.exec(q.url);
 if(report){(report[1]==='busy'?busy:sent).push(+report[2]);s.writeHead(204);return s.end()}
 if(!/\/soffice\.js(\?|$)/.test(q.url))return app(q,s);
 const {end,writeHead}=s,parts=[];
 s.writeHead=(code,...rest)=>{const headers=rest.at(-1);if(headers&&typeof headers==='object')for(const k of Object.keys(headers))if(k.toLowerCase()==='content-length')delete headers[k];s.removeHeader('content-length');return writeHead.call(s,code,...rest)};
 s.write=c=>{parts.push(Buffer.from(c));return true};
 s.end=c=>{if(c)parts.push(Buffer.from(c));return end.call(s,Buffer.concat([...parts,Buffer.from(holdLock)]))};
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
  assert.ok(Date.now()-answered<10000,`the page froze for good on the first event (queue lock while memory was busy: ${busy})`);
  assert.ok(Date.now()<end,`not open in 60 s, ${state}`);await new Promise(r=>setTimeout(r,200));
 }
 assert.deepEqual(busy,[0],'memory was busy once, and the queue was free meanwhile');
 assert.equal(sent.length,1);assert.ok(sent[0]>=300,`the page had to wait for memory, it took ${sent[0]} ms`);
 console.log('PASS the first event while memory is busy does not freeze the page');
}finally{await within(browser.close(),5000);browser.process()?.kill('SIGKILL');server.closeAllConnections();server.close()}
