// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A contract in 仿宋/楷体/宋体 opened after boot, real engine, headless: the editor is not restarted, what was typed just
// before is saved, the contract can be read meanwhile, and its layout equals a boot that had the fonts from the start.
// Also: unusable font bytes fall back to a restart, a failed download still opens the document.
// Requires `npm run build`. Same environment as preview-browser.mjs; `node tests/late-fonts-browser.mjs <case>` runs one case.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {FONT_URLS} from '../src/engine.js';
import {createDocument} from '../src/docx.js';

const only=process.argv[2],shots=process.env.SHOTS;if(shots)await fs.mkdir(shots,{recursive:true});
const FONTS=['仿宋','楷体','仿宋_GB2312','宋体'],LINES=['技术服务合同','第一条 乙方按本合同提供技术服务。','第二条 甲方应当在三十日内支付全部款项，逾期按日计收违约金。','第三条 本合同自双方签字之日起生效。'];
const zip=await JSZip.loadAsync(await createDocument(LINES,{title:true}));let n=0;
zip.file('word/document.xml',(await zip.file('word/document.xml').async('string')).replace(/w:eastAsia="[^"]*"/g,()=>`w:eastAsia="${FONTS[n++]}"`));assert.equal(n,4);
const contract=await zip.generateAsync({type:'nodebuffer'});

const FANGSONG=FONT_URLS['cjk-fangsong.ttf'];
async function run(label,intercept,check){
 if(only&&only!==label)return;
 const server=createPreviewServer({testSupport:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'awd-late-fonts-')),fixture=path.join(dir,'技术服务合同.docx');await fs.writeFile(fixture,contract);
 const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:process.env.PUPPETEER_HEADLESS==='shell'?'shell':'new',userDataDir:path.join(dir,'profile'),protocolTimeout:180000,args:['--use-mock-keychain','--password-store=basic','--no-first-run']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});const boots=[];
  page.on('request',r=>{if(r.url().includes('/editor.html'))boots.push(r.url())});
  if(intercept){await page.setRequestInterception(true);page.on('request',r=>intercept(r,new URL(r.url()).pathname)||r.continue())}
  await page.evaluateOnNewDocument(()=>{if(window===top)setInterval(()=>{const p=document.querySelector('#doc-preview');if(p&&!p.hidden)(window.__seen??=new Set()).add(p.innerText.trim().slice(0,6)+'|'+document.querySelector('#prep-text').textContent)},20)});
  const t={page,boots,
   ready:()=>page.waitForFunction(()=>document.querySelector('#save-button')?.dataset.status==='saved'&&document.querySelector('#doc-preview').hidden&&document.querySelector('#editor-cover').hidden,{timeout:90000,polling:50}),
   opened:name=>page.waitForFunction(name=>document.querySelector('.tab.active')?.textContent.includes(name)&&document.querySelector('#doc-preview').hidden&&document.querySelector('#save-button').dataset.status==='saved',{timeout:90000,polling:50},name),
   upload:async()=>(await page.$('#file-input')).uploadFile(fixture),
   cmd:(action,params={})=>page.evaluate(async(a,p)=>{const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');const ex=createIframeEditorExecutor(document.querySelector('#editor-container iframe'));const r=await ex.executeCommand(a,p);ex.dispose();if(r.bytes)r.bytes=Array.from(new Uint8Array(r.bytes));return r},action,params),
   type:async text=>{const b=await (await page.$('#editor-container iframe')).boundingBox();await page.mouse.click(b.x+b.width/2,b.y+320);await new Promise(r=>setTimeout(r,300));await page.keyboard.type(text)},
   // The page area only: menus, caret blink and scroll bars are not layout.
   sheet:async name=>{await t.cmd('goto',{type:'end'});await page.evaluate(()=>document.querySelector('#chat-input').focus());await new Promise(r=>setTimeout(r,1500));const b=await (await page.$('#editor-container iframe')).boundingBox();const clip={x:b.x+100,y:b.y+240,width:460,height:200};if(shots)await page.screenshot({path:path.join(shots,name+'.png')});return page.screenshot({clip,encoding:'base64'})},
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await t.ready();
  await check(t);console.log('PASS',label);
 }finally{await Promise.race([browser.close(),new Promise(r=>setTimeout(r,8000))]);browser.process()?.kill('SIGKILL');server.closeAllConnections();server.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:5})}
}
const documentXml=async r=>(await JSZip.loadAsync(Uint8Array.from(r.bytes)));
/** Share of pixels that differ visibly between two PNGs of the same size. */
const difference=(page,a,b)=>page.evaluate(async(a,b)=>{const px=async s=>{const i=await createImageBitmap(await (await fetch('data:image/png;base64,'+s)).blob());const g=new OffscreenCanvas(i.width,i.height).getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,i.width,i.height).data};const [x,y]=[await px(a),await px(b)];let d=0;for(let k=0;k<x.length;k+=4)if(Math.abs(x[k]-y[k])+Math.abs(x[k+1]-y[k+1])+Math.abs(x[k+2]-y[k+2])>90)d++;return d/(x.length/4)},a,b);

await run('no-restart',null,async t=>{
 await t.type('TYPEDJUSTBEFORE');await t.upload(); // no pause: the autosave timer has not fired yet
 await t.opened('技术服务合同');
 assert.equal(t.boots.length,1,'the editor was not restarted');
 const seen=await t.page.evaluate(()=>[...window.__seen]);assert.ok(seen.some(s=>s.startsWith('技术服务合同|正在加载这份文档的字体')),'the contract is readable while its fonts load: '+seen);
 const families=(await t.cmd('list_fonts',{includeHidden:true})).families;for(const f of ['霞鹜文楷','朱雀仿宋（预览测试版）','Noto Serif SC','AWD Song Metric'])assert.ok(families.includes(f),'registered: '+f);
 const late=await t.sheet('late');
 const out=await documentXml(await t.cmd('export_document',{name:'x.docx'}));assert.deepEqual(Object.keys(out.files).filter(f=>/fonts\//.test(f)),[],'the download carries no font files');
 const xml=await out.file('word/document.xml').async('string');for(const f of new Set(FONTS))assert.ok(xml.includes(f),'keeps the name '+f);
 await t.page.evaluate(()=>[...document.querySelectorAll('#tabs [data-file]')].find(b=>!b.textContent.includes('技术服务合同')).click());await t.page.waitForFunction(()=>!document.querySelector('.tab.active')?.textContent.includes('技术服务合同')&&document.querySelector('#save-button').dataset.status==='saved');
 assert.match(JSON.stringify(await t.cmd('get_document_text',{__agent:true})),/TYPEDJUSTBEFORE/,'what was typed right before the import is saved');
 await t.page.evaluate(()=>[...document.querySelectorAll('#tabs [data-file]')].find(b=>b.textContent.includes('技术服务合同')).click());await t.opened('技术服务合同');assert.equal(t.boots.length,1);
 await t.page.reload({waitUntil:'domcontentloaded'});await t.ready();assert.match(t.boots.at(-1),/fonts=sans%2Cserif%2Ckai%2Cfangsong/);
 const share=await difference(t.page,late,await t.sheet('boot'));console.log('  pixels different from a boot with the fonts:',(share*100).toFixed(3)+'%');assert.ok(share<0.002);
});
let bad=0;
await run('restart-fallback',(r,p)=>{if(p===FANGSONG&&!bad++){r.respond({status:200,headers:{'content-encoding':'identity'},body:'x'});return true}if(p===FANGSONG.replace('/compressed/','/')&&bad===1){bad++;r.respond({status:200,body:'not a font'});return true}},async t=>{
 await t.type('TYPEDJUSTBEFORE');await t.upload();await t.opened('技术服务合同');
 assert.equal(t.boots.length,2,'restarted once');
 await t.page.evaluate(()=>[...document.querySelectorAll('#tabs [data-file]')].find(b=>!b.textContent.includes('技术服务合同')).click());await t.page.waitForFunction(()=>!document.querySelector('.tab.active')?.textContent.includes('技术服务合同')&&document.querySelector('#save-button').dataset.status==='saved');
 assert.match(JSON.stringify(await t.cmd('get_document_text',{__agent:true})),/TYPEDJUSTBEFORE/);
});
let offline=true;
await run('download-fails',(r,p)=>{if(offline&&p.includes('cjk-fangsong')){r.respond({status:404,body:''});return true}},async t=>{
 await t.upload();await t.opened('技术服务合同');assert.equal(t.boots.length,1);
 assert.match(await t.page.$eval('#toast',e=>e.hidden?'':e.textContent),/字体没有下载成功/);
 await t.type('STILLEDITABLE');await t.page.click('#save-button');await t.page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved');
 assert.match(JSON.stringify(await t.cmd('get_document_text',{__agent:true})),/STILLEDITABLE/);
 offline=false;const tab=has=>t.page.evaluate(has=>[...document.querySelectorAll('#tabs [data-file]')].find(b=>b.textContent.includes('技术服务合同')===has).click(),has);
 await tab(false);await t.page.waitForFunction(()=>!document.querySelector('.tab.active')?.textContent.includes('技术服务合同')&&document.querySelector('#save-button').dataset.status==='saved');
 await tab(true);await t.opened('技术服务合同');assert.ok((await t.cmd('list_fonts',{includeHidden:true})).families.includes('朱雀仿宋（预览测试版）'),'opening it again gets the font');assert.equal(t.boots.length,1);
});
