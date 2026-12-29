// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A browser without WebGL (graphics acceleration off): the page says why the editor cannot run, in the user's
// language, and keeps the document readable and downloadable. The editor would otherwise stay blank.
// Requires `npm run build` first. Headless only; set PUPPETEER_EXECUTABLE_PATH to a bundled Chromium.
import assert from 'node:assert/strict';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({testSupport:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:true,args:['--use-mock-keychain','--password-store=basic','--disable-gpu','--disable-software-rasterizer']});
try{for(const [lang,width,message] of [['zh',1440,/图形加速/],['en',390,/graphics acceleration/i],['fr',1440,/accélération graphique/],['ar',1440,/تسريع الرسومات/]]){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setViewport({width,height:900});
 await page.goto(`${base}/web/?lang=${lang}`,{waitUntil:'domcontentloaded'});
 assert.equal(await page.evaluate(()=>[document.createElement('canvas'),document.createElement('canvas'),new OffscreenCanvas(1,1),new OffscreenCanvas(1,1)].some((c,i)=>c.getContext(i%2?'webgl':'webgl2'))),false,'this browser has no WebGL at all');
 await page.waitForFunction(()=>!document.querySelector('#prep-error').hidden,{timeout:20000}).catch(()=>assert.fail(lang+': the page says the editor cannot run'));
 assert.match(await page.$eval('#prep-error-text',e=>e.textContent),message,lang+': names graphics acceleration');
 const shown=await page.evaluate(()=>{const seen=s=>{const e=document.querySelector(s);return !!e&&!e.hidden&&e.getClientRects().length>0};return {desktop:seen('#prep-desktop'),preview:seen('#doc-preview'),text:document.querySelector('#doc-preview').textContent.trim().length,wide:document.documentElement.scrollWidth>innerWidth,frames:document.querySelectorAll('#editor-container iframe').length}});
 assert.ok(shown.desktop&&shown.preview&&shown.text>50,lang+': the document stays readable and the desktop app is offered '+JSON.stringify(shown));
 assert.equal(shown.wide,false,lang+': nothing runs off the page');assert.equal(shown.frames,0,lang+': the editor is not started');
 if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,`no-webgl-${lang}.png`)});
 console.log('PASS '+lang);await context.close();
}}finally{await browser.close();server.close()}
