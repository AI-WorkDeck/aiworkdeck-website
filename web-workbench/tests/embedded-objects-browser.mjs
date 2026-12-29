// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A workbook embedded in a contract must survive an edit (dev-board#2999). Where the engine cannot write it back
// (a footnote), the file opens read-only: said so on the page, nothing typed, and the download is the original.
// Fixtures: synthetic files from the core repository at v0.99.0, frontend/tests/lowa-e2e/fixtures/embedded-office.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const fixture=name=>fileURLToPath(new URL('fixtures/'+name,import.meta.url));
const out=path.resolve('test-results/embedded-objects');await fs.mkdir(out,{recursive:true});
const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'embedded-objects-'));
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:dir,protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const workbook=async bytes=>{const zip=await JSZip.loadAsync(bytes),name=Object.keys(zip.files).find(n=>/^word\/embeddings\/.*\.xlsx$/.test(n));return name&&Buffer.from(await zip.file(name).async('uint8array'))};
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 let agentRequests=0;page.on('request',r=>{if(['/api/web/agent','/api/web/chat'].includes(new URL(r.url()).pathname)&&r.method()==='POST')agentRequests++});
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await waitForSavedEditor(page);
 const stored=name=>page.evaluate(name=>new Promise((resolve,reject)=>{const open=indexedDB.open('ai-workdeck-web-workbench:guest');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const request=open.result.transaction('files').objectStore('files').getAll();request.onsuccess=()=>{open.result.close();const f=request.result.find(f=>f.name===name);resolve(f&&{version:f.version,bytes:Array.from(f.bytes)})}}}),name);
 const openFile=async name=>{
  await (await page.$('#file-input')).uploadFile(fixture(name));
  await page.waitForFunction(name=>document.querySelector('#breadcrumb')?.textContent.includes(name),{timeout:60000},name);
  await waitForSavedEditor(page);await page.waitForFunction(()=>document.querySelector('#preview-badge').hidden);await wait(1200);
 };
 const type=async text=>{const box=await (await page.$('#editor-container iframe')).boundingBox();await page.mouse.click(box.x+300,box.y+150);await wait(500);await page.keyboard.type(text);await wait(2500)};
 const note=()=>page.$eval('#format-note',e=>e.hidden?null:e.textContent);

 await openFile('xlsx-body.docx');assert.equal(await note(),null);
 await type('ABC');await waitForSavedEditor(page);
 const edited=await stored('xlsx-body.docx');assert.ok(edited.version>1,'the edit was saved');
 assert.match(await (await JSZip.loadAsync(Uint8Array.from(edited.bytes))).file('word/document.xml').async('string'),/ABC/);
 assert.ok((await workbook(await fs.readFile(fixture('xlsx-body.docx')))).equals(await workbook(Uint8Array.from(edited.bytes))),'the workbook is still in the file, byte for byte');
 console.log('PASS a workbook in the body survives an edit and save');

 await openFile('xlsx-footnote.docx');assert.match(await note(),/只能阅读/);
 await page.screenshot({path:path.join(out,'read-only.png')});
 await type('ABC');
 assert.equal(await page.$eval('#save-button',e=>e.dataset.status),'saved');
 const kept=await stored('xlsx-footnote.docx'),original=await fs.readFile(fixture('xlsx-footnote.docx'));
 assert.equal(kept.version,1);assert.ok(original.equals(Buffer.from(kept.bytes)));
 await page.type('#chat-input','把付款期限改为45日');await page.click('#send-button');await wait(1500);
 assert.equal(agentRequests,0,'no AI request for a file that cannot be changed');
 await page.screenshot({path:path.join(out,'read-only-ai.png')});
 console.log('PASS a workbook in a footnote: read-only, said so, original kept, no AI request');

 await page.evaluate(()=>{window.saved=null;const make=URL.createObjectURL;URL.createObjectURL=blob=>{window.saved=blob.arrayBuffer().then(b=>Array.from(new Uint8Array(b)));return make.call(URL,blob)}});
 // Only the bytes matter; a real download would keep the browser from closing.
 await (await browser.target().createCDPSession()).send('Browser.setDownloadBehavior',{behavior:'deny'});
 await page.click('[data-action="download"]');await page.waitForFunction(()=>window.saved,{timeout:20000});
 assert.ok(original.equals(Buffer.from(await page.evaluate(()=>window.saved))),'the download is the original file');
 console.log('PASS the download of a read-only file is the original');
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
process.exit(0);
