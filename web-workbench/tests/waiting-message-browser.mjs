// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// While the editor loads: the notice can be agreed to, a failed start gives the message back, and a waiting message
// never reaches another document. In a name field Enter means OK. Synthetic AI only.
import assert from 'node:assert/strict';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true});
const hint=page=>page.$eval('#ai-waiting',e=>e.hidden?'':e.innerText);
const canSend=page=>page.$eval('#send-button',b=>!b.disabled);
async function open({slow,intercept,before,lang='en'}){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setViewport({width:1440,height:900});
 const chats=[];page.on('request',r=>{if(new URL(r.url()).pathname==='/api/web/chat')chats.push(JSON.parse(r.postData()))});
 if(before)await page.evaluateOnNewDocument(before);
 if(intercept){await page.setRequestInterception(true);page.on('request',r=>{if(!intercept(r))r.continue()})}
 if(slow){const cdp=await page.createCDPSession();await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:20,downloadThroughput:3e6,uploadThroughput:1e6})}
 await page.goto(`${base}/web/?lang=${lang}`,{waitUntil:'domcontentloaded'});
 return {page,chats,close:()=>context.close()};
}
async function consent(){
 let agreed=false;const json=(r,body)=>{r.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});return true};
 const {page,close}=await open({slow:true,lang:'zh',intercept:r=>{
  const path=new URL(r.url()).pathname;
  if(path==='/api/web/consent'){agreed=true;return json(r,{ok:true})}
  if(path==='/api/web/capabilities')return json(r,{authenticated:true,aiEnabled:agreed,agentEnabled:agreed,reason:agreed?null:'consent_required',agentReason:agreed?null:'consent_required',consent:{required:!agreed,consentAt:agreed?new Date().toISOString():null},agent:{maxChargeCents:25,maxRunChargeCents:100},currency:'TEST',maxChargeCents:100,loginUrl:'/zh/account'});
 }});
 await page.waitForSelector('.consent-accept',{visible:true,timeout:20000});
 assert.equal(await hint(page),'','no promise while Send does not work');assert.equal(await canSend(page),false);
 await page.click('.consent-link');assert.equal(await page.$eval('.consent-notice',e=>e.hidden),false,'the notice opens while loading');
 await page.click('.consent-accept');await page.waitForFunction(()=>!document.querySelector('#send-button').disabled,{timeout:5000});
 assert.match(await hint(page),/现在就可以发送/);
 await page.click('[data-prompt]');assert.ok(await page.$eval('#chat-input',e=>e.value),'a suggestion fills the box while loading');
 assert.equal(await page.$eval('#doc-preview',e=>e.hidden),false,'the editor was still loading all the time');await close();
}
async function failedStart(){
 const held=[];const {page,chats,close}=await open({intercept:r=>/soffice/.test(r.url())&&(held.push(r),true)});
 await page.waitForFunction(()=>!document.querySelector('#send-button').disabled,{timeout:20000});
 await page.type('#chat-input','Keep this text.');await page.click('#send-button');assert.match(await hint(page),/sent as soon as/);
 const stop=setInterval(()=>{for(const r of held.splice(0))r.abort().catch(()=>{})},100);
 await page.waitForSelector('#prep-error:not([hidden])',{timeout:90000});clearInterval(stop);
 assert.equal(await hint(page),'','no promise after a failed start');assert.equal(await canSend(page),false);
 assert.deepEqual(await page.$eval('#chat-input',e=>[e.value,e.readOnly]),['Keep this text.',false],'the text is given back');assert.equal(chats.length,0);await close();
}
async function otherDocument(){
 // Hold the moment between "editor started" and "page shown": the page counts as not painted yet
 const {page,chats,close}=await open({before:()=>{window.__hold=true;const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(...a){if(window.__hold&&this.canvas.width===160&&this.canvas.height===120)throw Error('held');return draw.apply(this,a)}}});
 await page.waitForFunction(()=>!document.querySelector('#send-button').disabled,{timeout:20000});
 await page.type('#chat-input','Meant for the first document.');await page.click('#send-button');
 await page.waitForFunction(()=>document.querySelector('.tab.active')&&document.querySelector('.tree-row.selected')&&!document.querySelector('#doc-preview').hidden,{timeout:90000});
 await page.click('#tabs [data-action="new-file"]');await page.waitForSelector('dialog[open] input',{visible:true});await page.click('dialog[open] button[value=ok]');
 await page.waitForFunction(()=>document.querySelectorAll('#tabs .tab').length===2&&document.querySelectorAll('#tabs .tab')[1].classList.contains('active'),{timeout:30000});
 await page.evaluate(()=>{window.__hold=false});
 await page.waitForFunction(()=>document.querySelector('#ai-waiting').hidden,{timeout:40000});await new Promise(r=>setTimeout(r,1500));
 assert.equal(chats.length,0,'nothing goes to the other document');assert.equal(await page.$$eval('.chat-message',e=>e.length),0);
 assert.deepEqual(await page.$eval('#chat-input',e=>[e.value,e.readOnly]),['',false],'it does not follow to the other document');
 assert.match(await page.$eval('#toast',e=>e.innerText),/not sent/);
 await page.click('#tabs .tab .tab-label, #tabs .tab');await page.waitForFunction(()=>document.querySelector('#chat-input').value==='Meant for the first document.',{timeout:30000});
 assert.equal(chats.length,0,'it waits with its own document');await close();
}
async function nameDialog(){
 const {page,close}=await open({});
 await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved',{timeout:90000});
 const tabs=()=>page.$$eval('#tabs .tab',e=>e.length),dialog=()=>page.$eval('#dialog',d=>d.open);
 const ask=async()=>{await page.click('#tabs [data-action="new-file"]');await page.waitForSelector('dialog[open] input',{visible:true})};
 await ask();await page.click('dialog[open] [value=cancel]');await new Promise(r=>setTimeout(r,500));assert.deepEqual([await dialog(),await tabs()],[false,1],'cancel makes nothing');
 await ask();await page.keyboard.press('Escape');await new Promise(r=>setTimeout(r,500));assert.deepEqual([await dialog(),await tabs()],[false,1],'neither does Escape');
 await ask();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelectorAll('#tabs .tab').length===2,{timeout:20000});
 // A question without a name field: Enter must not delete
 await page.click('.tree-row.selected .file-menu');await page.waitForSelector('dialog[open] [data-menu-choice=delete]',{visible:true});await page.click('[data-menu-choice=delete]');
 await page.waitForSelector('dialog[open] .danger-button',{visible:true});await page.keyboard.press('Enter');await new Promise(r=>setTimeout(r,800));assert.deepEqual([await dialog(),await tabs()],[false,2],'Enter does not delete');await close();
}
try{const only=process.argv[2];for(const [name,run] of Object.entries({consent,failedStart,otherDocument,nameDialog}))if(!only||only===name){await run();console.log('PASS',name)}}
finally{await browser.close();server.close()}
