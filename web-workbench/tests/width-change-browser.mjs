// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// An engine may count a new window width or zoom as an edit. It is not one: undoing an AI run, the "unsaved" mark,
// and a running AI must not mind; leaving may ask until the comparison is done. A real edit, however small, must still
// stop the undo and must never be lost by leaving. Synthetic AI only.
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[];
const desktop={width:1440,height:900},phone={width:390,height:844,isMobile:true,hasTouch:true},turned={width:844,height:390,isMobile:true,hasTouch:true};
async function open(viewport=desktop){
 const page=await (await browser.createBrowserContext()).newPage();await page.setViewport(viewport);
 // Lets a test hold, fail or lose the engine's next export on its way to the page
 await page.evaluateOnNewDocument(()=>{
  if(window!==top)return;const real=window.setTimeout;
  window.setTimeout=(f,ms,...rest)=>real(f,window.onExport==='timeout'&&ms===180000?1500:ms,...rest);
  window.addEventListener('message',e=>{
   if(!window.onExport||e.data?.type!=='result'||!e.data.result?.bytes)return;
   const mode=window.onExport,{source,origin,data}=e;window.onExport=null;window.exportSeen=true;e.stopImmediatePropagation();
   const send=data=>window.dispatchEvent(new MessageEvent('message',{data,source,origin}));
   if(mode==='hold')window.heldExport=()=>send(data);
   if(mode==='fail')send({...data,result:{success:false,error:'EXPORT_FAILED'}});
  });
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved'&&!document.querySelector('#editor-container').inert,{timeout:90000});
 await wait(1500);return page;
}
const width=page=>page.$eval('#editor-container iframe',e=>e.clientWidth);
const versions=page=>page.evaluate(()=>new Promise(resolve=>{const o=indexedDB.open('ai-workdeck-web-workbench:guest');o.onsuccess=()=>{const q=o.result.transaction('files').objectStore('files').getAll();q.onsuccess=()=>{o.result.close();resolve(q.result.map(f=>f.version).join())}}}));
/** How many letters X the stored document has: the example has none. */
const letters=async page=>{
 const bytes=await page.evaluate(()=>new Promise(resolve=>{const o=indexedDB.open('ai-workdeck-web-workbench:guest');o.onsuccess=()=>{const q=o.result.transaction('files').objectStore('files').getAll();q.onsuccess=()=>{o.result.close();resolve(q.result.map(f=>Array.from(new Uint8Array(f.bytes))))}}}));
 const texts=await Promise.all(bytes.map(async b=>[...(await (await JSZip.loadAsync(Uint8Array.from(b))).file('word/document.xml').async('string')).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)/g)].map(m=>m[1]).join('')));
 return texts.join('').split('X').length-1;
};
const click=(page,selector)=>page.$eval(selector,e=>e.click());
/** An edit the page gets no key press for, as from the editor's own menus. */
const native=(page,action,params)=>page.evaluate(async(action,params)=>{
 const editor=(await import('/test-support/useZetaOfficeWebview.js')).createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
 const result=await editor.executeCommand(action,params);if(!result?.success)throw Error(`${action}: ${JSON.stringify(result)}`);
},action,params);
const ask=async page=>{await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await click(page,'#send-button')};
const edited=async page=>{await page.waitForSelector('[data-restore-agent]',{timeout:60000}).catch(async e=>{throw Error(`no AI edit to undo: ${(await page.$$eval('.chat-message,#status-text,#toast',e=>e.map(x=>x.textContent.replace(/\s+/g,' ')).join(' | ')))}`,{cause:e})});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(1000)};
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
 });
 const before=await versions(page);await resize(1000,1300,900)(page);await wait(1500);
 const seen=(await page.evaluate(()=>[...window.seen])).filter(x=>x!=='saved'),asks=await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented}),after=await versions(page),ok=!seen.length&&!asks&&before===after;
 console.log(`${ok?'ok  ':'FAIL'} ${name}: shown [${seen}], asks before leaving ${asks}, versions ${before} -> ${after}`);if(!ok)failures.push(name);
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
/** The width changes without a pause, as while a divider is dragged: Stop must still end the run at once. */
async function stop(name,working){
 const page=await open(),before=await versions(page);
 const drag=()=>page.evaluate(()=>{const box=document.querySelector('#editor-container');let n=0;setInterval(()=>{box.style.maxWidth=600+(n++%2)*40+'px'},50)});
 await page.evaluate(()=>{const real=window.fetch;window.steps=0;window.fetch=async(url,...rest)=>{if(String(url).includes('/api/web/chat')){window.steps++;await new Promise(r=>setTimeout(r,1500))}return real(url,...rest)}});
 if(!working){await drag();await wait(500)}
 await ask(page);
 if(working){await page.waitForFunction(()=>window.steps===1,{timeout:15000});await drag();await wait(2500)}else await wait(700);
 const running=await page.$eval('#stop-button',e=>!e.hidden),t=Date.now();await click(page,'#stop-button');
 const ended=await page.waitForFunction(()=>document.querySelector('#stop-button').hidden,{timeout:4000}).then(()=>true,()=>false),ms=Date.now()-t;
 const [steps,toast]=await page.evaluate(()=>[window.steps,document.querySelector('#toast').hidden?'':document.querySelector('#toast').textContent]),after=await versions(page);
 const ok=running&&ended&&ms<1500&&!toast&&before===after&&steps===(working?1:0);
 console.log(`${ok?'ok  ':'FAIL'} ${name}: running ${running}, ended ${ended} after ${ms} ms, AI requests ${steps}, message [${toast}], versions ${before} -> ${after}`);if(!ok)failures.push(name);
 await page.browserContext().close();
}
/** Changes the width, adds a letter without a key press while nothing has compared the document yet, and really reloads. */
async function leave(name,compare){
 const page=await open();let asked=0;page.on('dialog',d=>{asked++;return d.dismiss()});
 // The browser only asks on a page that was used, and a click changes nothing.
 await page.click('#save-button');await wait(1200);const before=await versions(page);assert.equal(await letters(page),0);
 await page.evaluate(compare=>{
  window.wouldAsk=()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented};
  if(compare)window.onExport=compare;
 },compare);
 await page.setViewport({...desktop,width:1000});
 // A letter right after the new width is compared before anything is called unsaved: that comparison is held, failed or lost.
 if(compare){await insert(page);await page.waitForFunction(()=>window.exportSeen,{timeout:15000})}
 const lost=compare==='fail'||compare==='timeout';
 if(lost)await page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='error',{timeout:15000});else await insert(page);
 const risk=await page.evaluate(()=>wouldAsk());
 if(!lost){await Promise.race([page.reload({waitUntil:'domcontentloaded',timeout:4000}).catch(()=>{}),wait(4500)]);if(!asked)failures.push(`${name}: the browser did not ask`)}
 // Staying: the letter is stored, after a failed comparison by saving again, and leaving is free again
 const stayed=await page.evaluate(()=>{window.onExport=null;const held=window.heldExport;window.heldExport=null;held?.();return !!window.wouldAsk}).catch(()=>false);
 if(lost)await click(page,'#save-button');
 let settled=false;if(stayed)settled=await page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved'&&!wouldAsk(),{timeout:15000}).then(()=>true,()=>false);
 const after=await versions(page),typed=compare==='hold'?2:1,kept=await letters(page).catch(()=>-1),ok=risk&&stayed&&settled&&after!==before&&kept===typed;
 console.log(`${ok?'ok  ':'FAIL'} ${name}: would ask ${risk}, asked ${asked}, still here ${stayed}, settled ${settled}, letters stored ${kept} of ${typed}, versions ${before} -> ${after}`);if(!ok)failures.push(name);
 await page.browserContext().close();
}
const parts={
 undo:async()=>{
  await undo('same width',true,desktop);
  await undo('narrower',true,desktop,resize(1000));
  await undo('several widths',true,desktop,resize(1000,1300,900,1440));
  await undo('phone turned',true,phone,resize(turned));
 },
 undoAtOnce:undoAfterNarrowing,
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
 stop:async()=>{await stop('Stop while the run is starting and the width keeps changing',false);await stop('Stop while a step waits and the width keeps changing',true)},
 leave:async()=>{
  await leave('narrower, a letter at once, reload');
  await leave('a letter while the comparison is still waiting, reload','hold');
  await leave('the comparison fails','fail');
  await leave('the comparison gets no answer in time','timeout');
 },
};
try{for(const [name,run]of Object.entries(parts))if(process.argv.length<3||process.argv.includes(name))await run()}
finally{await Promise.race([browser.close(),wait(5000)]);browser.process()?.kill('SIGKILL');server.close()}
assert.deepEqual(failures,[]);console.log('PASS');process.exit(0); // a killed browser can leave its pipes open
