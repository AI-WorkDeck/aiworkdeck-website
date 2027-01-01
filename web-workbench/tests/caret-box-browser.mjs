// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the box with the unfinished text sits (the system candidate window opens right under it), and the size menu.
// Chromium CDP composition, not an OS IME: the candidate window itself is not visible to this test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.CARET_TEST_OUTPUT||path.join(root,'test-results/caret-box'));
await fs.mkdir(out,{recursive:true});
const server=createPreviewServer({testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const failures=[];
const check=async(name,run)=>{try{await run();console.log('PASS',name)}catch(error){failures.push(name);console.log('FAIL',name,'-',error.message.split('\n')[0])}};
let browser;
try{
 browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',headless:'new',protocolTimeout:180000,args:['--disable-dev-shm-usage','--use-mock-keychain','--password-store=basic']});
 for(const scale of [1,2]){
  const context=await browser.createBrowserContext(),page=await context.newPage();
  await page.setViewport({width:1440,height:900,deviceScaleFactor:scale});
  await page.goto(origin+'/web/?lang=zh',{waitUntil:'domcontentloaded'});
  await waitForSavedEditor(page);
  await page.waitForFunction(()=>document.querySelector('#doc-preview').hidden);
  await page.evaluate(async()=>{
   const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');
   window.testEditor=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
  });
  const command=async(action,params={})=>{const value=await page.evaluate((a,p)=>window.testEditor.executeCommand(a,p),action,params);assert.equal(value.success,true,action+': '+value.message);return value};
  const frame=page.frames().find(candidate=>candidate.url().includes('/editor/editor.html'));
  const at=await page.$eval('#editor-container iframe',node=>{const box=node.getBoundingClientRect();return {left:box.left,top:box.top,width:box.width,height:box.height}});
  const cdp=await page.createCDPSession();
  // The engine's own caret, in CSS pixels of the editor page. Its y is the top of the line.
  const caret=async()=>{const {nativeCaret:c}=await command('get_cursor_rect');const ratio=at.width/c.frameWidth;return {left:c.x*ratio,top:c.y*ratio,height:c.height*ratio}};
  // Lowest painted row of the text just before the caret, read off the screen.
  const inkBottom=async()=>{
   const c=await caret(),clip={x:at.left+c.left-20,y:at.top+c.top,width:18,height:Math.min(c.height*2.4,at.height-c.top)};
   const png=await page.screenshot({clip,encoding:'base64'});
   const row=await page.evaluate(async data=>{
    const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
    const canvas=new OffscreenCanvas(image.width,image.height),g=canvas.getContext('2d');g.drawImage(image,0,0);
    const px=g.getImageData(0,0,image.width,image.height).data;let last=-1;
    for(let i=0;i<px.length;i+=4)if(px[i]+px[i+1]+px[i+2]<450)last=Math.floor(i/4/image.width);
    return last<0?-1:(last+1)/image.height;
   },png);
   assert.ok(row>=0,'text found before the caret');
   return c.top+row*clip.height;
  };
  const compose=async()=>{
   await cdp.send('Input.imeSetComposition',{text:'nihao',selectionStart:5,selectionEnd:5});
   await pause(500);
   return frame.$eval('[data-lo-ime]',input=>{const box=input.getBoundingClientRect();return {left:box.left,top:box.top,bottom:box.bottom,shown:getComputedStyle(input).opacity}});
  };
  const cancel=async()=>{await cdp.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});await pause(200)};
  const under=(box,line,c)=>{
   assert.equal(box.shown,'1');
   assert.ok(Math.abs(box.left-c.left)<=2,`box starts at the caret (box ${box.left}, caret ${c.left})`);
   assert.ok(box.top>=line-1,`box leaves the line being typed uncovered (box ${box.top}, line ends ${line})`);
   assert.ok(box.top-line<=16,`box stays next to the line (box ${box.top}, line ends ${line})`);
  };
  await check(`${scale}x: typing right after the document opens, without a click`,async()=>{
   const c=await caret(),box=await compose();
   await page.screenshot({path:path.join(out,`opened-${scale}x.png`)});await cancel();
   assert.ok(Math.abs(box.left-c.left)<=2,`box starts at the caret (box ${box.left}, caret ${c.left})`);
   assert.ok(box.top>c.top&&box.top-c.top<=c.height*2.4+4,`box is under the caret (box ${box.top}, caret ${c.top})`);
  });
  await check(`${scale}x: after a click far from the text and two lines of typing`,async()=>{
   await page.mouse.click(at.left+at.width/2,at.top+at.height*.4);await pause(500);
   await cdp.send('Input.insertText',{text:'今天我们在本地测试网页版编辑器的中文输入正确检查后选框位置是否准确有没有漏字重复。'.repeat(2)});await pause(800);
   const line=await inkBottom(),c=await caret(),box=await compose();
   await page.screenshot({path:path.join(out,`typed-${scale}x.png`)});await cancel();
   under(box,line,c);
  });
  await check(`${scale}x: the caret was moved by something other than the keyboard`,async()=>{
   await command('goto',{type:'start'});await command('move_cursor',{dir:'down'});await command('ui_command',{name:'line_end'});await pause(300);
   const line=await inkBottom(),c=await caret(),box=await compose();await cancel();
   under(box,line,c);
  });
  await check(`${scale}x: on the last visible line the box goes above it, inside the editor`,async()=>{
   // Click ever higher lines until one stays put close enough to the lower edge that no box fits under it.
   let c,room;for(let up=22;up<80;up+=8){await command('goto',{type:'start'});await pause(200);await page.mouse.click(at.left+at.width/2,at.top+at.height-up);await pause(400);c=await caret();room=at.height-c.top-c.height*1.5;if(room>-c.height&&room<24)break}
   assert.ok(room<24,`a line near the lower edge (room below ${room})`);
   const box=await compose();await page.screenshot({path:path.join(out,`bottom-${scale}x.png`)});await cancel();
   assert.ok(box.bottom<=c.top+1,`box is above the line (box ends ${box.bottom}, line starts ${c.top})`);
  });
  await check(`${scale}x: the size menu changes the size, and the same size can be chosen again`,async()=>{
   const size=async()=>(await command('get_cursor_rect')).charHeightPt;
   for(const index of [1,2]){
    await command('select_paragraph',{index});assert.notEqual(await size(),20);
    await page.focus('#font-size');
    // Picking the size already shown fires no change event, exactly as for a user.
    await page.evaluate(()=>{const menu=document.querySelector('#font-size');if(menu.value!=='20'){menu.value='20';menu.dispatchEvent(new Event('change',{bubbles:true}))}});
    await pause(400);assert.equal(await size(),20,`paragraph ${index} is 20 pt`);
    await frame.$eval('[data-lo-ime]',input=>input.focus());await pause(100);
   }
  });
  await context.close();
 }
}finally{
 if(browser)await browser.close();
 server.closeAllConnections();
 await new Promise(resolve=>server.close(resolve));
}
if(failures.length){console.log(failures.length+' failed');process.exitCode=1}
