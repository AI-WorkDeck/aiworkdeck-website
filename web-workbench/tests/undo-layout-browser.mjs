// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Undoing an AI run loads the document again: the same page must come back, at the same place and zoom, painted afresh.
// The first width uses the sample at its opening zoom, the others a long document zoomed and scrolled by the user.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {createDocument} from '../src/docx.js';

const temp=await fs.mkdtemp(path.join(os.tmpdir(),'undo-layout-')),long=path.join(temp,'long.docx'),notice=path.join(temp,'notice.docx'),noStyles=path.join(temp,'nostyles-cn.docx');
const clause=(from,to)=>Array.from({length:to-from+1},(_,i)=>`第${from+i}条  合成条款：本条只用于把文档撑到好几页，不涉及任何真实业务或个人数据，双方按约定履行各自义务。`);
await fs.writeFile(long,await createDocument(['服务合同（合成测试）',...clause(1,34),'甲方应在交付后30日内支付全部服务费用。',...clause(36,60)],{title:true}));
await fs.writeFile(notice,await createDocument(['服务合同（多页合成测试）',...Array.from({length:34},(_,i)=>`第${i+1}条  合成条款内容：本条用于生成多页文档以测试滚动位置保持，不涉及任何真实业务或个人数据。双方应当按照本合同约定履行各自义务。`),
 '甲方应在交付后30日内支付全部服务费用。',...Array.from({length:10},(_,i)=>`第${i+36}条  后续条款内容：用于保证付款条款位于页面中段偏下位置，便于滚动后观察视口是否跳回文首。`)],{title:true}));
const noStylesZip=new JSZip();
noStylesZip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
noStylesZip.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
noStylesZip.file('word/document.xml','<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>虚拟服务合同（无样式回归测试）</w:t></w:r></w:p><w:p><w:r><w:t>本文件为虚构合成文档，仅用于自动化回归测试。</w:t></w:r></w:p><w:p><w:r><w:t>甲方应在交付后30日内支付全部服务费用。</w:t></w:r></w:p></w:body></w:document>');
const noStylesBytes=new Uint8Array(await noStylesZip.generateAsync({type:'nodebuffer'}));
await fs.writeFile(noStyles,noStylesBytes);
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
/** How many pixels differ, with the second picture's page `shift` pixels further right. The caret blinks and the marks around a found word follow it: under 200 pixels, while the edited line alone is over 1300. */
const difference=(page,a,b,shift)=>page.evaluate((a,b,shift)=>{
 const x=window.pictures[a],y=window.pictures[b];if(x.width!==y.width||x.height!==y.height)return Infinity;
 // Without the ruler above, which can take seconds to follow the caret, and the scrollbars at the right and bottom
 const edge=28;let n=0;
 for(let row=edge;row<x.height-edge;row++)for(let col=Math.max(0,-shift);col<x.width-edge-Math.max(0,shift);col++){
  const i=(row*x.width+col)*4,j=i+shift*4;if(Math.abs(x.data[i]-y.data[j])+Math.abs(x.data[i+1]-y.data[j+1])+Math.abs(x.data[i+2]-y.data[j+2])>60)n++;
 }return n;
},a,b,shift);
const place=async page=>{const r=await command(page,'get_cursor_rect');
 // `left`: where the page starts on screen, from the caret's place in the document (1/100 mm) and on screen (pixels)
 return {zoom:r.zoom,line:r.pos.Y,top:Math.round(r.nativeCaret.y),left:Math.round(r.nativeCaret.x-r.pos.X*r.zoom/100*96/2540)}};

/** `zoom`: a long document, zoomed and scrolled by the user. `file`: with the notice about the import left to go by itself.
 *  `turned`: the window gets this size between the run and the undo, so there is no earlier picture to compare with.
 *  `slack`: how far the page may move, in pixels. In a phone on its side the bars shown while loading take most of the height. */
async function check(name,viewport,{zoom,file=long,turned,slack=0}={}){
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,args:['--use-mock-keychain','--password-store=basic']});
 try{
  const page=await browser.newPage();await page.setViewport(viewport);
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden,{timeout:90000});await saved(page);
  if(zoom){
   await (await page.$('#file-input')).uploadFile(file);await page.waitForFunction(name=>document.querySelector('#breadcrumb').textContent.includes(name),{timeout:60000},path.basename(file));await saved(page);
   // The notice about the import takes height from the page: it must be gone before the pictures are taken.
   if(file===long)await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭提示')?.click());await wait(file===long?500:5000);
   await command(page,'set_zoom',{value:zoom});
   const {matches}=await command(page,'find_text_locations',{keyword:'甲方应在交付后',matchCase:true});
   await command(page,'set_selection',{anchor:matches[0].anchorId});await command(page,'collapse_selection',{to:'start'});await saved(page);
  }
  await wait(1500);await command(page,'get_cursor_rect');await wait(500);
  for(const round of turned?['']:['','again: ']){
   const start=await place(page);await picture(page,'start');
   await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await click(page,'#send-button');
   await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await wait(1000);if(turned){await page.setViewport(turned);await wait(2500);await saved(page)}
   const before=await place(page);
   await click(page,'[data-restore-agent]');await page.waitForSelector('dialog[open] [value=ok]',{visible:true});await wait(400);
   // Every state shown from the end of the undo on: a saved document may not look unsaved, nor make leaving ask
   await page.evaluate(()=>{const seen=window.seen=[];clearInterval(window.watching);window.watching=setInterval(()=>{if(document.querySelector('[data-restore-agent]'))return;
    const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);const now=document.querySelector('#save-button').dataset.status+(e.defaultPrevented?', leaving asks':'');if(seen.at(-1)!==now)seen.push(now)},20)});
   await page.click('dialog[open] [value=ok]');
   await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:30000});await wait(2500);
   await picture(page,'after');const after=await place(page);
   // On a page wider than the window the run itself scrolls sideways to its edit, and undo leaves that as it is.
   const pixels=turned?0:await difference(page,'start','after',after.left-start.left),seen=await page.evaluate(()=>window.seen);
   if(process.env.SHOT)await page.screenshot({path:`${process.env.SHOT}-${name.replace(/\W+/g,'-')}${round?'-2':''}.png`});
   const ok=pixels<300&&Math.abs(before.left-after.left)<=1&&['zoom','line'].every(k=>before[k]===after[k])&&Math.abs(before.top-after.top)<=slack&&seen.join()==='saved';
   console.log(`${ok?'ok  ':'FAIL'} ${name}: ${round}${pixels} pixels differ from before the run; start ${JSON.stringify(start)}, before undo ${JSON.stringify(before)}, after ${JSON.stringify(after)}; shown ${seen.join(' > ')}`);if(!ok)failures.push(round+name);
  }
 }finally{const closing=browser.close();await Promise.race([closing,wait(5000)]);browser.process()?.kill('SIGKILL')}
}
/** Captures the canvas RGBA in Node memory so it can be compared across a full page reload. */
const captureCanvas=page=>page.evaluate(()=>{
 const c=document.querySelector('#editor-container iframe').contentDocument.querySelector('#qtcanvas'),g=new OffscreenCanvas(c.width,c.height).getContext('2d');g.drawImage(c,0,0);
 const img=g.getImageData(0,0,c.width,c.height);return {width:img.width,height:img.height,data:Array.from(img.data)};
});
const diffImages=(x,y)=>{
 if(!x||!y||x.width!==y.width||x.height!==y.height)return Infinity;
 const edge=28;let n=0;
 for(let row=edge;row<x.height-edge;row++)for(let col=edge;col<x.width-edge;col++){
  const i=(row*x.width+col)*4;if(Math.abs(x.data[i]-y.data[i])+Math.abs(x.data[i+1]-y.data[i+1])+Math.abs(x.data[i+2]-y.data[i+2])>60)n++;
 }return n;
};
const storedFileBytes=(page,fileName)=>page.evaluate(async name=>{
 const dbs=(await indexedDB.databases()).filter(d=>d.name?.startsWith('ai-workdeck-web-workbench'));
 for(const entry of dbs){
  const bytes=await new Promise((resolve,reject)=>{
   const r=indexedDB.open(entry.name);r.onerror=()=>reject(r.error);
   r.onsuccess=()=>{const db=r.result;if(!db.objectStoreNames.contains('files')){db.close();resolve(null);return}
    const tx=db.transaction('files').objectStore('files').getAll();
    tx.onsuccess=()=>{const hit=tx.result.find(f=>f.name===name&&!f.deletedAt);db.close();resolve(hit?Array.from(hit.bytes):null)};
   };
  });
  if(bytes)return bytes;
 }return null;
},fileName);
const downloadedFileBytes=async page=>{
 await page.evaluate(()=>{window.__dl=null;const orig=URL.createObjectURL;URL.createObjectURL=blob=>{window.__dl=blob.arrayBuffer().then(b=>Array.from(new Uint8Array(b)));return orig.call(URL,blob)}});
 await click(page,'[data-action="download"]');await page.waitForFunction(()=>!!window.__dl,{timeout:30000});
 return new Uint8Array(await page.evaluate(()=>window.__dl));
};
async function checkNoStylesExactBytes(){
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,args:['--use-mock-keychain','--password-store=basic']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden,{timeout:90000});await saved(page);
  await (await page.$('#file-input')).uploadFile(noStyles);
  await page.waitForFunction(name=>document.querySelector('#breadcrumb').textContent.includes(name),{timeout:60000},path.basename(noStyles));await saved(page);
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭提示')?.click());await wait(1200);
  const beforeImg=await captureCanvas(page);
  await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await click(page,'#send-button');
  await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await saved(page);await wait(800);
  await click(page,'[data-restore-agent]');await page.waitForSelector('dialog[open] [value=ok]',{visible:true});await wait(400);
  await page.click('dialog[open] [value=ok]');await page.waitForFunction(()=>!document.querySelector('[data-restore-agent]'),{timeout:30000});await saved(page);await wait(2000);
  const afterUndoImg=await captureCanvas(page),diffUndo=diffImages(beforeImg,afterUndoImg);
  const storedUndo=new Uint8Array(await storedFileBytes(page,path.basename(noStyles))),dlUndo=await downloadedFileBytes(page);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('.tree-row.selected')&&document.querySelector('#doc-preview').hidden,{timeout:90000});await saved(page);await wait(1200);
  const afterReloadImg=await captureCanvas(page),diffReload=diffImages(beforeImg,afterReloadImg);
  const storedReload=new Uint8Array(await storedFileBytes(page,path.basename(noStyles))),dlReload=await downloadedFileBytes(page);
  const bytesOk=Buffer.from(storedUndo).equals(Buffer.from(noStylesBytes))&&Buffer.from(dlUndo).equals(Buffer.from(noStylesBytes))&&Buffer.from(storedReload).equals(Buffer.from(noStylesBytes))&&Buffer.from(dlReload).equals(Buffer.from(noStylesBytes));
  const ok=bytesOk&&diffUndo<300&&diffReload<300;
  console.log(`${ok?'ok  ':'FAIL'} no-styles cn exact bytes: undo diff=${diffUndo}px, reload diff=${diffReload}px, stored=${storedUndo.length}/${noStylesBytes.length}B, download=${dlUndo.length}/${noStylesBytes.length}B`);
  if(!ok)failures.push('no-styles cn exact bytes');
 }finally{const closing=browser.close();await Promise.race([closing,wait(5000)]);browser.process()?.kill('SIGKILL')}
}
const phone={width:390,height:844,isMobile:true,hasTouch:true};
const cases=[['1440 px',{width:1440,height:900}],['1440 px, long, 125%',{width:1440,height:900},{zoom:125}],['1024 px, long, 125%',{width:1024,height:800},{zoom:125}],['390 px, long, 75%',phone,{zoom:75}],
 ['390 px, notice, 75%',phone,{zoom:75,file:notice}],['1440 to 1000 px',{width:1440,height:900},{turned:{width:1000,height:900}}],['1024 to 640 px',{width:1024,height:800},{turned:{width:640,height:800},slack:5}],['390 to 844 px',phone,{turned:{...phone,width:844,height:390},slack:50}]];
try{
 // Two at a time
 const queue=cases.filter(c=>!process.env.ONLY||c[0].startsWith(process.env.ONLY));
 await Promise.all([0,1].map(async()=>{while(queue.length)await check(...queue.shift())}));
 if(!process.env.ONLY||'no-styles cn exact bytes'.startsWith(process.env.ONLY))await checkNoStylesExactBytes();
 assert.deepEqual(failures,[]);console.log('PASS undo layout');
}finally{server.close();server.closeAllConnections();await fs.rm(temp,{recursive:true,force:true})}
process.exit(0); // a killed browser can leave its pipes open
