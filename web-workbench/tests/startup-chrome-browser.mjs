// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real LOWA startup with synthetic local data. No account or model request is used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './launch-browser.mjs';
import {createPreviewServer} from '../scripts/preview.mjs';
import {waitForSavedEditor} from './browser-observation.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.STARTUP_CHROME_TEST_OUTPUT||path.join(root,'test-results/startup-chrome'));
const runs=Math.max(1,Math.min(20,Number(process.env.STARTUP_CHROME_RUNS)||2));
const verify=process.env.STARTUP_CHROME_ASSERT!=='0';
await fs.mkdir(out,{recursive:true});
const server=createPreviewServer({testSupport:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'awd-startup-chrome-'));
const browser=await launchBrowser({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',headless:'new',userDataDir:profile,protocolTimeout:180000,args:['--no-sandbox','--disable-dev-shm-usage','--use-mock-keychain','--password-store=basic']});
const results=[];const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function probe(page,holdMs){
 await page.evaluateOnNewDocument(({holdMs})=>{
  if(window!==window.top)return;
  const p=window.startupProbe={events:[],preChrome:null,samples:[],held:false,chromeDone:false,holdMs};let loadReq=null,chromeReq=null,held=false,seq=0;
  const query=frame=>{const reqId='__startup_probe_'+(++seq);frame.contentWindow.postMessage({__lo:'lo-relay',type:'exec',reqId,action:'set_chrome',params:{}},location.origin)};
  window.addEventListener('message',e=>{
   const m=e.data;if(m?.__lo!=='lo-relay'||m.type!=='result')return;
   if(m.reqId===loadReq){
    const frames=[...document.querySelectorAll('#editor-container iframe')],frame=frames[0];
    p.preChromeDom={iframeCount:frames.length,hidden:frame?.hidden,visibility:frame?getComputedStyle(frame).visibility:null,canvasCount:frame?.contentDocument?.querySelectorAll('#qtcanvas').length,imeCount:frame?.contentDocument?.querySelectorAll('[data-lo-ime]').length};
    p.events.push({event:'load_document result',at:performance.now(),...p.preChromeDom});if(frame){query(frame);p.sampleTimer=setInterval(()=>query(frame),100)}
   }
   if(m.reqId===chromeReq){p.chromeDone=true;p.events.push({event:'set_chrome result',at:performance.now()})}
   if(m.reqId?.startsWith('__startup_probe_')){const sample={at:performance.now(),success:m.result?.success,visible:m.result?.visible};if(!p.preChrome){p.preChrome=sample;p.events.push({event:'pre-chrome state',...p.preChrome})}else if(p.chromeDone)p.samples.push(sample)}
  });
  const patch=frame=>{
   if(frame.__startupProbePatched||!frame.contentWindow)return;frame.__startupProbePatched=true;
   const original=frame.contentWindow.postMessage.bind(frame.contentWindow);
   frame.contentWindow.postMessage=(data,...args)=>{
    if(data?.__lo==='lo-relay'&&data.type==='exec'){
     p.events.push({event:'command',action:data.action,reqId:data.reqId,at:performance.now()});if(data.action==='load_document')loadReq=data.reqId;
     if(data.action==='set_chrome'&&data.params?.all===false){chromeReq=data.reqId;if(holdMs&&!held){held=true;p.held=true;setTimeout(()=>original(data,...args),holdMs);return}}
    }
    return original(data,...args);
   };
  };
  const scan=()=>document.querySelectorAll('#editor-container iframe').forEach(patch);
  new MutationObserver(scan).observe(document,{childList:true,subtree:true});scan();
 },{holdMs});
}
async function canvasShot(page,file){
 const data=await page.evaluate(()=>{const c=document.querySelector('#editor-container iframe')?.contentDocument?.querySelector('#qtcanvas');if(!c?.width)return null;const out=document.createElement('canvas');out.width=c.width;out.height=c.height;out.getContext('2d').drawImage(c,0,0);return out.toDataURL('image/png').split(',')[1]});
 if(data)await fs.writeFile(file,Buffer.from(data,'base64'));
}
async function command(page,action,params={}){
 const result=await page.evaluate((action,params)=>window.startupTestEditor.executeCommand(action,params),action,params);assert.equal(result.success,true,action+': '+result.message);return result;
}
try{
 for(let index=1;index<=runs;index++){
  const holdMs=index===1?3000:0,dir=path.join(out,String(index).padStart(2,'0'));await fs.mkdir(dir,{recursive:true});
  const context=await browser.createBrowserContext(),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setViewport({width:1440,height:1000,deviceScaleFactor:index===2?2:1});await probe(page,holdMs);
  const cdp=await page.createCDPSession(),frames=[];let recording=false;
  cdp.on('Page.screencastFrame',event=>{if(recording&&frames.length<40)frames.push(event.data);void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{})});
  await cdp.send('Page.enable');await cdp.send('Page.startScreencast',{format:'jpeg',quality:65,maxWidth:1440,maxHeight:1000,everyNthFrame:1});
  const started=Date.now();await page.goto(origin+'/web/?lang=en',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.startupProbe?.preChrome,{timeout:180000});recording=true;
  await canvasShot(page,path.join(dir,'before-chrome-canvas.png'));await page.screenshot({path:path.join(dir,'before-chrome-page.png')});
  await waitForSavedEditor(page);await page.waitForFunction(()=>document.querySelector('#doc-preview').hidden,{timeout:60000});
  await page.evaluate(async()=>{const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');window.startupTestEditor=createIframeEditorExecutor(document.querySelector('#editor-container iframe'))});
  const finalChrome=await command(page,'set_chrome');const finalUi=await command(page,'get_ui_state');
  await page.screenshot({path:path.join(dir,'after-open.png')});await canvasShot(page,path.join(dir,'after-open-canvas.png'));
  const finalDom=await page.evaluate(()=>{const f=document.querySelector('#editor-container iframe');return {iframeCount:document.querySelectorAll('#editor-container iframe').length,hidden:f.hidden,visibility:getComputedStyle(f).visibility,canvasCount:f.contentDocument.querySelectorAll('#qtcanvas').length,imeCount:f.contentDocument.querySelectorAll('[data-lo-ime]').length,previewHidden:document.querySelector('#doc-preview').hidden,coverHidden:document.querySelector('#editor-cover').hidden}});
  if(index===runs){
   await command(page,'goto',{type:'end'});await command(page,'insert_at_cursor',{text:'STARTUP_SAVE_PROBE'});await page.click('#save-button');await waitForSavedEditor(page);
   await page.reload({waitUntil:'domcontentloaded'});await waitForSavedEditor(page);await page.evaluate(async()=>{const {createIframeEditorExecutor}=await import('/test-support/useZetaOfficeWebview.js');window.startupTestEditor=createIframeEditorExecutor(document.querySelector('#editor-container iframe'))});
   assert.match(JSON.stringify(await command(page,'get_document_text',{__agent:true})),/STARTUP_SAVE_PROBE/);
  }
  await pause(300);await page.evaluate(()=>clearInterval(window.startupProbe.sampleTimer));recording=false;await cdp.send('Page.stopScreencast');
  for(let n=0;n<frames.length;n++)await fs.writeFile(path.join(dir,'frame-'+String(n).padStart(3,'0')+'.jpg'),Buffer.from(frames[n],'base64'));
  const state=await page.evaluate(()=>window.startupProbe),visible=finalChrome.visible||{},native=v=>!!(v?.all||v?.menubar||v?.statusbar||Object.values(v?.toolbars||{}).some(Boolean));
  const transientNativeToolbar=state.samples.some(sample=>native(sample.visible));
  const result={run:index,holdMs,durationMs:Date.now()-started,preChrome:state.preChrome,preChromeDom:state.preChromeDom,held:state.held,finalVisible:visible,finalDom,finalUi,errors,screencastFrames:frames.length,transientNativeToolbarSamples:state.samples.filter(sample=>native(sample.visible)).length};
  result.anomalies={twoRulers:!!(visible.rulers?.ShowHoriRuler&&visible.rulers?.ShowVertRuler),nativeToolbar:native(visible)||transientNativeToolbar,duplicateSurface:finalDom.iframeCount!==1||finalDom.canvasCount!==1||finalDom.imeCount!==1};
  results.push(result);await fs.writeFile(path.join(dir,'result.json'),JSON.stringify({...result,events:state.events},null,2));console.log('RUN',index,JSON.stringify({holdMs,pre:state.preChrome?.visible,preDom:state.preChromeDom,final:visible,anomalies:result.anomalies}));
  if(verify){assert.equal(result.preChromeDom.iframeCount,1);assert.equal(result.preChromeDom.canvasCount,1);assert.equal(result.preChromeDom.imeCount,1);assert.equal(state.held,index===1);
  assert.equal(finalDom.visibility,'visible');assert.equal(await page.$eval('#doc-preview',e=>e.dataset.chromeAtSwap),'clean');assert.equal(visible.rulers?.ShowHoriRuler,true,'the normal horizontal ruler stays available');assert.equal(visible.rulers?.ShowVertRuler,false);assert.deepEqual(result.anomalies,{twoRulers:false,nativeToolbar:false,duplicateSurface:false});assert.deepEqual(errors,[]);}
  await context.close();
 }
 await fs.writeFile(path.join(out,'summary.json'),JSON.stringify({runs,results},null,2));
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await fs.rm(profile,{recursive:true,force:true})}
