// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Undoing an AI run loads the document again: the page must be where it was, at the same zoom, without a dark strip above it.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[];
const click=(page,selector)=>page.$eval(selector,e=>e.click());
/** What the engine painted: whether its top is dark, and the edges of the white sheet, in canvas pixels. */
const layout=page=>page.evaluate(()=>{
 const c=document.querySelector('#editor-container iframe').contentDocument.querySelector('#qtcanvas'),g=new OffscreenCanvas(c.width,c.height).getContext('2d');g.drawImage(c,0,0);
 const {data}=g.getImageData(0,0,c.width,c.height),sum=(x,y)=>{const i=(y*c.width+x)*4;return data[i]+data[i+1]+data[i+2]};
 // The longest white run of a row is the sheet; the first row that has it is its top edge.
 const run=y=>{let best=[0,0],start=-1;for(let x=0;x<=c.width;x++){const white=x<c.width&&sum(x,y)===765;if(white&&start<0)start=x;if(!white&&start>=0){if(x-start>best[1]-best[0])best=[start,x];start=-1}}return best};
 for(let y=0;y<c.height;y++){const [left,right]=run(y);if(right-left>c.width*.6&&[4,8,12].every(d=>{const r=run(y+d);return r[0]===left&&r[1]===right}))return {dark:sum(c.width>>1,4)<300,left,right,top:y}}
 return {dark:sum(c.width>>1,4)<300};
});
try{
 for(const [name,viewport]of [['1440 px',{width:1440,height:900}],['390 px',{width:390,height:844,isMobile:true,hasTouch:true}]]){
  const page=await (await browser.createBrowserContext()).newPage();await page.setViewport(viewport);
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button')?.dataset.status==='saved'&&!document.querySelector('#editor-container').inert,{timeout:90000});
  await wait(1500);
  await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await click(page,'#send-button');
  await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(1500);
  const before=await layout(page);assert.equal(before.dark,false,name+': no strip to begin with');assert.ok(before.right>before.left,name+': the sheet is found');
  await click(page,'[data-restore-agent]');await page.waitForSelector('dialog[open] [value=ok]',{visible:true});await wait(400);await page.click('dialog[open] [value=ok]');
  await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:30000});await wait(2500);
  const after=await layout(page);if(process.env.SHOT)await page.screenshot({path:`${process.env.SHOT}-${viewport.width}.png`});
  const same=JSON.stringify(before)===JSON.stringify(after);console.log(`${same?'ok  ':'FAIL'} ${name}: before ${JSON.stringify(before)}, after undo ${JSON.stringify(after)}`);if(!same)failures.push(name);
  // Laying the window out again counts as a revision for the engine, not as an edit
  assert.equal(await page.$eval('#save-button',e=>e.dataset.status),'saved',name+': shown as saved');
  assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented}),false,name+': leaving does not ask');
 }
 assert.deepEqual(failures,[]);console.log('PASS undo layout');
}finally{const closing=browser.close();await Promise.race([closing,wait(5000)]);browser.process()?.kill('SIGKILL');server.close()}
