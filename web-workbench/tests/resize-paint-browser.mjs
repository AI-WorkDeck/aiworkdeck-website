// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The editor area changes height when the "imported" box goes away. That clears the canvas, and the engine used to leave
// it black: 0.7 to 0.8 seconds with these files, up to five with others. It has to be painted again at once.
// Requires `npm run build`. Same environment as preview-browser.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const fixture=name=>fileURLToPath(new URL('fixtures/'+name,import.meta.url)),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const server=createPreviewServer({testSupport:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'resize-paint-'));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:dir,protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:900});
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await waitForSavedEditor(page);await wait(1000);
 for(const name of ['contract.docx','xlsx-footnote.docx','contract.docx']){
  await (await page.$('#file-input')).uploadFile(fixture(name));
  await page.waitForFunction(name=>document.querySelector('#breadcrumb').textContent.includes(name.slice(0,-5)),{timeout:60000},name);await waitForSavedEditor(page);
  const seen=await page.evaluate(()=>new Promise(resolve=>{
   const frame=document.querySelector('#editor-container iframe'),canvas=frame.contentDocument.querySelector('#qtcanvas'),g=new OffscreenCanvas(80,60).getContext('2d',{willReadFrequently:true});
   const started=performance.now(),opened=frame.clientHeight;let resized=0,black=0,since=0;
   const timer=setInterval(()=>{
    const now=performance.now();if(!resized&&frame.clientHeight!==opened)resized=now-started;
    g.drawImage(canvas,0,0,80,60);const d=g.getImageData(0,0,80,60).data;let dark=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]<30)dark++;
    if(dark<2400)since=0;else{since||=now;if(resized)black=Math.max(black,now-since)}
    if(now-started>10000){clearInterval(timer);resolve({resized:Math.round(resized),black:Math.round(black)})}
   },50);
  }));
  console.log(name,JSON.stringify(seen));
  assert.ok(seen.resized,'the editor area changed height');
  assert.ok(seen.black<400,`${name}: black for ${seen.black} ms after the height changed`);
 }
 console.log('PASS the page is painted again after the editor area changed height');
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
process.exit(0);
