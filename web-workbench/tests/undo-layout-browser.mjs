// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Undoing an AI run loads the document again: the same page must come back, at the same place and zoom, painted afresh.
// The first width uses the sample at its opening zoom, the others a long document zoomed and scrolled by the user.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {createDocument} from '../src/docx.js';

const temp=await fs.mkdtemp(path.join(os.tmpdir(),'undo-layout-')),long=path.join(temp,'long.docx');
const clause=(from,to)=>Array.from({length:to-from+1},(_,i)=>`第${from+i}条  合成条款：本条只用于把文档撑到好几页，不涉及任何真实业务或个人数据，双方按约定履行各自义务。`);
await fs.writeFile(long,await createDocument(['服务合同（合成测试）',...clause(1,34),'甲方应在交付后30日内支付全部服务费用。',...clause(36,60)],{title:true}));
const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),failures=[];
const click=(page,selector)=>page.$eval(selector,e=>e.click());
const command=(page,action,params={})=>page.evaluate(async(action,params)=>{
 const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');const executor=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
 try{return await executor.executeCommand(action,params)}finally{executor.dispose()}
},action,params);
const saved=page=>page.waitForFunction(()=>document.querySelector('#save-button')?.dataset.status==='saved'&&!document.querySelector('#editor-container iframe')?.inert,{timeout:60000});
/** What is on screen, kept in the page: undo has to bring back the picture from before the run. */
const picture=(page,name)=>page.evaluate(name=>{
 const c=document.querySelector('#editor-container iframe').contentDocument.querySelector('#qtcanvas'),g=new OffscreenCanvas(c.width,c.height).getContext('2d');g.drawImage(c,0,0);
 (window.pictures||={})[name]=g.getImageData(0,0,c.width,c.height);
},name);
/** How many pixels differ, with the second picture's page `shift` pixels further right. The caret blinks, and the paragraph marks and rulers follow it: a few hundred pixels. */
const difference=(page,a,b,shift)=>page.evaluate((a,b,shift)=>{
 const x=window.pictures[a],y=window.pictures[b];if(x.width!==y.width||x.height!==y.height)return Infinity;
 // The ruler above and the scrollbars at the right and bottom do not move with the page
 const edge=shift?28:0;let n=0;
 for(let row=edge;row<x.height-edge;row++)for(let col=Math.max(0,-shift);col<x.width-edge-Math.max(0,shift);col++){
  const i=(row*x.width+col)*4,j=i+shift*4;if(Math.abs(x.data[i]-y.data[j])+Math.abs(x.data[i+1]-y.data[j+1])+Math.abs(x.data[i+2]-y.data[j+2])>60)n++;
 }return n;
},a,b,shift);
const place=async page=>{const r=await command(page,'get_cursor_rect');
 // `left`: where the page starts on screen, from the caret's place in the document (1/100 mm) and on screen (pixels)
 return {zoom:r.zoom,line:r.pos.Y,top:Math.round(r.nativeCaret.y),left:Math.round(r.nativeCaret.x-r.pos.X*r.zoom/100*96/2540)}};

async function check(name,viewport,zoom){
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,args:['--use-mock-keychain','--password-store=basic']});
 try{
  const page=await browser.newPage();await page.setViewport(viewport);
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden,{timeout:90000});await saved(page);
  if(zoom){
   await (await page.$('#file-input')).uploadFile(long);await page.waitForFunction(()=>document.querySelector('#breadcrumb').textContent.includes('long.docx'),{timeout:60000});await saved(page);
   // The notice about the import takes height from the page: it must be gone before the pictures are taken.
   await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭提示')?.click());await wait(500);
   await command(page,'set_zoom',{value:zoom});
   const {matches}=await command(page,'find_text_locations',{keyword:'甲方应在交付后',matchCase:true});
   await command(page,'set_selection',{anchor:matches[0].anchorId});await command(page,'collapse_selection',{to:'start'});await saved(page);
  }
  await wait(1500);await command(page,'get_cursor_rect');await wait(500);
  for(const round of ['','again: ']){
   const start=await place(page);await picture(page,'start');
   await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await click(page,'#send-button');
   await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(1000);
   const before=await place(page);
   await click(page,'[data-restore-agent]');await page.waitForSelector('dialog[open] [value=ok]',{visible:true});await wait(400);await page.click('dialog[open] [value=ok]');
   await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:30000});await wait(2500);
   await picture(page,'after');const after=await place(page);
   // On a page wider than the window the run itself scrolls sideways to its edit, and undo leaves that as it is.
   const pixels=await difference(page,'start','after',after.left-start.left);
   if(process.env.SHOT)await page.screenshot({path:`${process.env.SHOT}-${viewport.width}${round?'-2':''}.png`});
   const ok=pixels<1500&&Math.abs(before.left-after.left)<=1&&['zoom','line','top'].every(k=>before[k]===after[k]);
   console.log(`${ok?'ok  ':'FAIL'} ${name}: ${round}${pixels} pixels differ from before the run; start ${JSON.stringify(start)}, before undo ${JSON.stringify(before)}, after ${JSON.stringify(after)}`);if(!ok)failures.push(round+name);
   // Loading and painting count as revisions for the engine, not as edits
   assert.equal(await page.$eval('#save-button',e=>e.dataset.status),'saved',name+': shown as saved');
   assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented}),false,name+': leaving does not ask');
  }
 }finally{const closing=browser.close();await Promise.race([closing,wait(5000)]);browser.process()?.kill('SIGKILL')}
}
const cases=[['1440 px',{width:1440,height:900}],['1440 px, long, 125%',{width:1440,height:900},125],['1024 px, long, 125%',{width:1024,height:800},125],['390 px, long, 75%',{width:390,height:844,isMobile:true,hasTouch:true},75]];
try{
 // Two at a time
 const queue=cases.filter(c=>!process.env.ONLY||c[0].startsWith(process.env.ONLY));
 await Promise.all([0,1].map(async()=>{while(queue.length)await check(...queue.shift())}));
 assert.deepEqual(failures,[]);console.log('PASS undo layout');
}finally{server.close();server.closeAllConnections();await fs.rm(temp,{recursive:true,force:true})}
process.exit(0); // a killed browser can leave its pipes open
