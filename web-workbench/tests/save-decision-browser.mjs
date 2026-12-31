// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Edits that add no text must be noticed and stored too: formatting only, a comment, accepting and rejecting revisions
// (dev-board#2999). Then an edit after the AI's, a browser that cannot store, and a file taken out and brought back.
// Every step reads the stored DOCX, not the screen. Another DOCX to bring in and out may be given as an argument.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const dir=await fs.mkdtemp(path.join(os.tmpdir(),'save-decision-'));
/** Word's own markup: a table, a header, a footnote, a comment and four revisions by someone else. */
async function wordFile(){
 const zip=new JSZip(),w='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const r=(text,props='')=>`<w:r>${props}<w:t xml:space="preserve">${text}</w:t></w:r>`,p=body=>`<w:p>${body}</w:p>`,who=id=>`w:id="${id}" w:author="张三" w:date="2026-01-02T03:04:05Z"`;
 const ins=(id,text)=>`<w:ins ${who(id)}>${r(text)}</w:ins>`,del=(id,text)=>`<w:del ${who(id)}><w:r><w:delText xml:space="preserve">${text}</w:delText></w:r></w:del>`,type='application/vnd.openxmlformats-officedocument.wordprocessingml.',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
 const parts={document:'document.main',styles:'styles',comments:'comments',footnotes:'footnotes',header1:'header'};
 zip.file('[Content_Types].xml',`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Object.entries(parts).map(([n,t])=>`<Override PartName="/word/${n}.xml" ContentType="${type}${t}+xml"/>`).join('')}</Types>`);
 zip.file('_rels/.rels',`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}officeDocument" Target="word/document.xml"/></Relationships>`);
 zip.file('word/_rels/document.xml.rels',`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${['styles','comments','footnotes','header'].map((n,i)=>`<Relationship Id="rId${i+1}" Type="${rel}${n}" Target="${n==='header'?'header1':n}.xml"/>`).join('')}</Relationships>`);
 zip.file('word/styles.xml',`${head}<w:styles ${w}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
 zip.file('word/header1.xml',`${head}<w:hdr ${w}>${p(r('页眉原文'))}</w:hdr>`);
 zip.file('word/comments.xml',`${head}<w:comments ${w}><w:comment ${who(0)}>${p(r('原有批注'))}</w:comment></w:comments>`);
 zip.file('word/footnotes.xml',`${head}<w:footnotes ${w}><w:footnote w:type="separator" w:id="-1">${p('<w:r><w:separator/></w:r>')}</w:footnote><w:footnote w:type="continuationSeparator" w:id="0">${p('<w:r><w:continuationSeparator/></w:r>')}</w:footnote><w:footnote w:id="1">${p('<w:r><w:footnoteRef/></w:r>'+r('脚注原文'))}</w:footnote></w:footnotes>`);
 const cell=text=>`<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p(r(text))}</w:tc>`;
 zip.file('word/document.xml',`${head}<w:document ${w}><w:body>${p(r('标题一行','<w:rPr><w:b/></w:rPr>'))}${p(`<w:commentRangeStart w:id="0"/>${r('带批注的文字')}<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>`+r('与脚注')+'<w:r><w:footnoteReference w:id="1"/></w:r>')}${p(r('甲段')+ins(11,'接受插入')+r('。'))}${p(r('乙段')+ins(12,'拒绝插入')+r('。'))}${p(r('丙段')+del(13,'接受删除')+r('。'))}${p(r('丁段')+del(14,'拒绝删除')+r('。'))}<w:tbl><w:tblPr><w:tblW w:w="8000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cell('表格左')}${cell('表格右')}</w:tr></w:tbl>${p(r('末尾一行'))}<w:sectPr><w:headerReference w:type="default" r:id="rId4"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
 const file=path.join(dir,'round-trip.docx');await fs.writeFile(file,await zip.generateAsync({type:'nodebuffer'}));return file;
}
const all=(xml,pattern)=>[...xml.matchAll(pattern)].map(m=>m[1]).join('');
async function contents(bytes){
 const zip=await JSZip.loadAsync(Uint8Array.from(bytes)),part=async n=>await zip.file(n)?.async('string')||'',xml=await part('word/document.xml'),others=await Promise.all(Object.keys(zip.files).filter(n=>/^word\/(header|footer)\d*\.xml$/.test(n)).map(part));
 const text=x=>all(x,/<w:t(?:\s[^>]*)?>([^<]*)/g);
 return {text:text(xml),deleted:all(xml,/<w:delText(?:\s[^>]*)?>([^<]*)/g),inserted:text([...xml.matchAll(/<w:ins [^>]*>([\s\S]*?)<\/w:ins>/g)].map(m=>m[1]).join('')),
  italic:text([...xml.matchAll(/<w:r(?: [^>]*)?>(?:(?!<\/w:r>)[\s\S])*?<w:i\/>[\s\S]*?<\/w:r>/g)].map(m=>m[0]).join('')),
  comments:text(await part('word/comments.xml')),footnotes:text(await part('word/footnotes.xml')),headers:others.map(text).join(''),tables:xml.split('<w:tbl>').length-1};
}
const server=createPreviewServer({mockAI:true,testSupport:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,headless:'new',userDataDir:path.join(dir,'profile'),protocolTimeout:120000,args:['--use-mock-keychain','--password-store=basic']});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 await (await browser.target().createCDPSession()).send('Browser.setDownloadBehavior',{behavior:'deny'});
 const idle=async()=>{await waitForSavedEditor(page);await page.waitForFunction(()=>document.querySelector('#preview-badge').hidden&&!document.querySelector('#editor-container iframe').inert);await wait(1200)};
 const ready=async()=>{
  await idle();
  await page.evaluate(async()=>{
   window.engine=(await import('/test-support/useZetaOfficeWebview.js')).createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
   window.wouldAsk=()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented};
   const make=URL.createObjectURL;URL.createObjectURL=blob=>{window.taken=blob.arrayBuffer().then(b=>Array.from(new Uint8Array(b)));return make.call(URL,blob)};
   const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(window.full&&this.name==='files')throw new DOMException('full','QuotaExceededError');return put.apply(this,a)};
  });
 };
 const run=async(action,params={})=>{const r=await page.evaluate((a,p)=>engine.executeCommand(a,p),action,params);assert.ok(r?.success,`${action}: ${JSON.stringify(r)}`);return r};
 const status=()=>page.$eval('#save-button',e=>e.dataset.status);
 const files=()=>page.evaluate(()=>new Promise((resolve,reject)=>{const o=indexedDB.open('ai-workdeck-web-workbench:guest');o.onerror=()=>reject(o.error);o.onsuccess=()=>{const q=o.result.transaction('files').objectStore('files').getAll();q.onsuccess=()=>{o.result.close();resolve(q.result.map(f=>({name:f.name,version:f.version,bytes:Array.from(new Uint8Array(f.bytes))})))}}}));
 let current;const stored=async()=>{const all=await files(),f=current?all.find(f=>f.name===current):all[0];assert.ok(f,'stored file');return f};
 const settled=()=>page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='saved'&&!wouldAsk(),{timeout:30000});
 /** The page must notice the edit by itself: nobody presses Save. */
 const kept=async(name,edit,check,pause=600)=>{
  // The editor page reports edits at most twice a second; one made by a command, with no key or mouse event, must not fall in that gap.
  await wait(pause);
  const before=(await stored()).version;await edit();
  for(let i=0;(await stored()).version===before;i++){assert.ok(i<60,name+': never stored');await wait(250)}
  await settled();check(await contents((await stored()).bytes));console.log('PASS '+name);
 };
 const bringIn=async file=>{current=path.basename(file);await (await page.$('#file-input')).uploadFile(file);await page.waitForFunction(n=>document.querySelector('#breadcrumb')?.textContent.includes(n),{timeout:60000},current);await idle()};
 const takeOut=async()=>{await page.evaluate(()=>{window.taken=null});await page.click('[data-action="download"]');await page.waitForFunction(()=>window.taken,{timeout:20000});return page.evaluate(()=>window.taken)};
 const paragraph=async start=>{const i=(await run('get_document_text',{__agent:true,maxParagraphs:500})).paragraphs.findIndex(p=>p.text.startsWith(start));assert.ok(i>=0,'paragraph '+start);await run('select_paragraph',{index:i})};
 const resolve=async(text,action)=>{const {revisions}=await run('list_revisions'),found=revisions.filter(r=>r.text===text);assert.equal(found.length,1,`${text}: ${JSON.stringify(revisions)}`);await run('resolve_revision',{index:found[0].index,action})};

 await page.goto(`http://127.0.0.1:${server.address().port}/web/?lang=zh`,{waitUntil:'domcontentloaded'});await ready();

 // The AI edits, then the user does: both are in the file.
 await page.$eval('#chat-input',e=>{e.value='请把合同付款期限调整为45日，直接修改并保存。';e.dispatchEvent(new Event('input',{bubbles:true}))});await page.$eval('#send-button',e=>e.click());
 await page.waitForSelector('[data-restore-agent]',{timeout:60000});await page.waitForFunction(()=>document.querySelector('#stop-button').hidden);await settled();
 const byAI=await contents((await stored()).bytes);assert.match(byAI.text,/45/);
 await kept('an edit after the AI’s',async()=>{const b=await (await page.$('#editor-container iframe')).boundingBox();await page.mouse.click(b.x+b.width/2,b.y+b.height/2);await page.keyboard.type('Q')},c=>{assert.match(c.text,/Q/);assert.equal(c.text.replace('Q',''),byAI.text)},0);

 // A file from Word
 await bringIn(await wordFile());const {version}=await stored();await wait(2000);assert.equal((await stored()).version,version,'opening is not an edit');assert.equal(await page.evaluate(()=>wouldAsk()),false);
 await kept('formatting only',async()=>{await paragraph('末尾一行');await run('format_selection',{italic:true})},c=>{assert.match(c.italic,/末尾一行/);assert.match(c.text,/末尾一行$/)});
 await kept('a comment',async()=>{await paragraph('标题一行');await run('add_comment_at_selection',{comment:'新加批注'})},c=>{assert.match(c.comments,/新加批注/);assert.match(c.comments,/原有批注/)});
 await kept('accepting an insertion',()=>resolve('接受插入','accept'),c=>{assert.match(c.text,/甲段接受插入。/);assert.doesNotMatch(c.inserted,/接受插入/);assert.match(c.inserted,/拒绝插入/)});
 await kept('rejecting an insertion',()=>resolve('拒绝插入','reject'),c=>assert.match(c.text,/乙段。/));
 await kept('accepting a deletion',()=>resolve('接受删除','accept'),c=>{assert.doesNotMatch(c.deleted,/接受删除/);assert.match(c.text,/丙段。/)});
 await kept('rejecting a deletion',()=>resolve('拒绝删除','reject'),c=>{assert.doesNotMatch(c.deleted,/拒绝删除/);assert.match(c.text,/丁段拒绝删除。/)});

 // The browser cannot store: said so, leaving asks, the stored file is untouched, and trying again keeps the edit.
 const last=await stored();await page.evaluate(()=>{window.full=true});await run('insert_at_cursor',{text:'未存'});
 await page.waitForFunction(()=>document.querySelector('#save-button').dataset.status==='error'&&!document.querySelector('#save-error').hidden,{timeout:30000});
 assert.equal(await page.evaluate(()=>wouldAsk()),true,'leaving must ask');assert.deepEqual(await stored(),last);
 assert.match((await contents(await takeOut())).text,/未存/,'the current draft can still be taken out');
 await page.evaluate(()=>{window.full=false});await page.click('#save-error [data-action="save"]');await settled();
 assert.match((await contents((await stored()).bytes)).text,/未存/);assert.equal(await page.$eval('#save-error',e=>e.hidden),true);
 console.log('PASS a save that fails, then works');

 // Out, back in under another name, edited, and out again
 const round=async(file,mark)=>{
  const first=await contents(await fs.readFile(file));await bringIn(file);
  await kept(`${path.basename(file)} brought in and edited`,()=>run('insert_at_cursor',{text:mark}),c=>{
   assert.equal(c.text.replace(mark,''),first.text);assert.equal(c.inserted.replace(mark,''),first.inserted);for(const k of ['deleted','comments','footnotes','tables'])assert.equal(c[k],first[k],k);
   if(first.headers)assert.ok(c.headers.includes(first.headers.slice(0,4)),'header');
  });
  const out=await takeOut();assert.deepEqual(await contents(out),await contents((await stored()).bytes),'the download is what is stored');return out;
 };
 const again=path.join(dir,'again.docx');await fs.writeFile(again,Uint8Array.from(await takeOut()));
 const c=await contents(await round(again,'二改'));assert.match(c.headers,/页眉原文/);assert.match(c.footnotes,/脚注原文/);assert.match(c.text,/表格左表格右/);assert.equal(c.tables,1);
 await page.reload({waitUntil:'domcontentloaded'});await ready();
 assert.match((await run('get_document_text',{__agent:true,maxParagraphs:500})).paragraphs.map(p=>p.text).join('\n'),/二改/,'still there after a reload');
 console.log('PASS out and back in, and a reload');
 if(process.argv[2])await round(path.resolve(process.argv[2]),'旧档');
 assert.equal(await status(),'saved');
}finally{await browser.close();server.close();await fs.rm(dir,{recursive:true,force:true})}
process.exit(0);
