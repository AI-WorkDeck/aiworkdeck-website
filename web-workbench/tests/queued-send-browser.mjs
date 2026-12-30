// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A message sent while the editor loads waits, can be taken back, and goes out once by itself. Synthetic AI only.
import assert from 'node:assert/strict';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';

const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':true});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:900});
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname==='/api/web/chat')calls++});
 const cdp=await page.createCDPSession();await cdp.send('Network.enable');
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:20,downloadThroughput:3e6,uploadThroughput:1e6});
 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=en`,{waitUntil:'domcontentloaded'});
 const hint=()=>page.$eval('#ai-waiting',e=>e.innerText);
 await page.waitForFunction(()=>!document.querySelector('#ai-waiting').hidden&&!document.querySelector('#send-button').disabled,{timeout:20000});
 assert.match(await hint(),/You can send now/);
 // On a phone the AI panel is behind this button; it must open while the editor still loads
 await page.setViewport({width:390,height:844});
 const shown=()=>page.$eval('.ai-panel',e=>getComputedStyle(e).display!=='none');
 assert.equal(await shown(),false);await page.click('[data-action="toggle-ai"]');assert.equal(await shown(),true,'AI panel opens while loading');
 await page.click('[data-action="toggle-ai"]');await page.setViewport({width:1440,height:900});assert.equal(await shown(),true);
 await page.type('#chat-input','Change the payment term to 45 days.');
 await page.click('#send-button');
 assert.match(await hint(),/sent as soon as the editor is ready/);
 assert.equal(await page.$eval('#send-button',b=>b.disabled),true,'no second send');
 await page.click('[data-action="unqueue"]');
 assert.match(await hint(),/You can send now/);
 assert.equal(await page.$eval('#chat-input',e=>e.value),'Change the payment term to 45 days.','taken back, text kept');
 await page.click('#send-button');
 assert.equal(calls,0,'nothing is sent before the editor is ready');
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await page.waitForFunction(()=>document.querySelectorAll('.chat-message.user').length===1,{timeout:180000});
 await page.waitForFunction(()=>document.querySelector('#stop-button').hidden,{timeout:60000});
 assert.ok(calls>0,'sent by itself');
 assert.equal(await page.$$eval('.chat-message.user',e=>e.length),1,'sent once');
 assert.equal(await page.$eval('#ai-waiting',e=>e.hidden),true);
 console.log('PASS queued send');
}finally{await browser.close();server.close()}
