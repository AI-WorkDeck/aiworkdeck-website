// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real engine: a blank document and a one-line document can be edited within seconds of a reload. The preview steps
// aside when the page is painted, and these pages have next to no dark pixels to tell that by.
// Requires `npm run build` first. Headless only; set PUPPETEER_EXECUTABLE_PATH to a bundled Chromium.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {createDocument} from '../src/docx.js';

const server=createPreviewServer({testSupport:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`,dir=await fs.mkdtemp(path.join(os.tmpdir(),'awd-short-'));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true,args:['--use-mock-keychain','--password-store=basic']});
const saved=page=>page.waitForFunction(()=>document.querySelector('#doc-preview').hidden&&!document.querySelector('.document-toolbar').classList.contains('asleep')&&document.querySelector('#save-button').dataset.status==='saved',{timeout:60000});
try{for(const width of [1440,390])for(const [name,lines] of [['blank',['']],['one line',['One line.']]]){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setViewport({width,height:844});
 await page.goto(`${base}/web/?lang=en`,{waitUntil:'domcontentloaded'});await saved(page);
 const file=path.join(dir,`${name}.docx`);await fs.writeFile(file,await createDocument(lines));
 await (await page.$('input[type=file]')).uploadFile(file);
 await page.waitForFunction(n=>document.querySelector('#tabs .tab.active')?.textContent.includes(n)&&document.querySelector('#import-status').dataset.phase==='complete',{timeout:60000},name);await saved(page);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>/Opening your document/.test(document.querySelector('#prep-text')?.textContent),{timeout:60000,polling:50});
 const start=Date.now();await saved(page);const ms=Date.now()-start;
 assert.equal(await page.$eval('#doc-preview',e=>e.dataset.swapReason),'painted',`${width} ${name}: page recognised as painted`);
 assert.ok(ms<8000,`${width} ${name}: editable ${ms} ms after the engine started`);
 if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,`short-${width}-${name.replace(' ','-')}.png`)});
 const box=await (await page.$('#editor-container iframe')).boundingBox();await page.mouse.click(box.x+box.width/2,box.y+box.height/3);await page.keyboard.type('Typed');
 await page.waitForFunction(async()=>{window.ex??=(await import('/test-support/useZetaOfficeWebview.js')).createIframeEditorExecutor(document.querySelector('#editor-container iframe'));return JSON.stringify(await window.ex.executeCommand('get_document_text',{__agent:true})).includes('Typed')},{timeout:10000,polling:300});
 console.log('PASS',width,name,ms,'ms');await context.close();
}}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
