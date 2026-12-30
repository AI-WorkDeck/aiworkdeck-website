// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The "my computers" page in a real browser: every situation once, with screenshots at phone and desktop width.
// The website, the cloud and the computer are a stand-in with invented data; nothing leaves this machine.
// The clock of the page runs ten times as fast, so that waiting for its checks stays short.
//   npm run test:remote-browser [-- part of a scenario's name]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
import {build} from 'vite';
import {brandPlugin,readBrand} from '../scripts/brand.mjs';
import {remoteLocales} from '../src/remote/locales.js';
import {bytesToBase64,decodeCanonicalBase64,deviceKeyId,pairingCode,pairingCommitment,pairingMessage,requestMessage} from '../src/remote/remote-device.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.AWD_BROWSER_TEST_OUTPUT||path.join(root,'test-results/remote'));
await fs.mkdir(out,{recursive:true});
const work=await fs.mkdtemp(path.join(os.tmpdir(),'awd-remote-browser-'));
const brand=await readBrand(root);
await build({configFile:false,logLevel:'warn',root,base:'/web/',plugins:[brandPlugin(brand)],build:{outDir:path.join(work,'site'),emptyOutDir:true,target:'es2022',rollupOptions:{input:path.join(root,'remote.html')}}});
const page_html=await fs.readFile(path.join(work,'site/remote.html'),'utf8');
assert.doesNotMatch(page_html,/editor/,'the page must not load the document editor');

// ---------------------------------------------------------------- the stand-in
const iso=ago=>new Date(Date.now()-ago).toISOString();
const MIN=60_000,HOUR=60*MIN,DAY=24*HOUR;
const SECRET='机密标记';
const EVIL=`先看结论。<img src=x onerror="window.pwned=1"><script>window.pwned=2</script>\n\n[点这里](javascript:window.pwned=3) 和 [正常链接](https://example.com/a)`;
const ANSWER=`## 付款条款的主要问题\n\n合同第 5.2 条把**全部款项**放在验收之后支付，而验收标准没有写明，${SECRET}。建议：\n\n1. 分三期付款：签约 30%，交付 50%，验收 20%。\n2. 写明验收期限，逾期未提出异议视为通过。\n\n| 条款 | 现在 | 建议 |\n| --- | --- | --- |\n| 5.2 | 验收后付清 | 分三期 |\n| 5.4 | 未写期限 | 10 个工作日 |\n\n> 依据：《民法典》第五百一十条。\n\n\`\`\`\n第五条 付款方式\n\`\`\``;
const message=(n,role,text,more={})=>({id:'m'+n,role,text,createdAt:iso((200-n)*MIN),truncated:false,stopped:false,...more});
function computer(more={}){
 const long=[];
 for(let i=1;i<=60;i++)long.push(message(i,i%2?'user':'assistant',i===60?ANSWER:i===58?EVIL:i%2?`第 ${i} 个问题：这一条要不要改？`:`第 ${i} 条回答：可以保留，建议补一句通知方式。`));
 return {
  status:'ONLINE',allowed:new Set(),adding:true,answer:'ALLOWED',pairings:new Map(),calls:[],fail:{},
  projects:[{id:'p1',name:'星河科技 服务合同审查',updatedAt:iso(20*MIN)},{id:'p2',name:'远山集团 股权转让',updatedAt:iso(2*DAY)},{id:'p3',name:'张某诉某公司 劳动争议',updatedAt:iso(30*DAY),contentWithheld:true},{id:'p4',name:'',updatedAt:iso(400*DAY)}],
  conversations:Array.from({length:60},(_,i)=>({id:'c'+(i+1),title:i===0?'付款条款怎么改':i===1?'把这份很长的合同从头到尾检查一遍，重点看违约责任、保密、知识产权归属和争议解决':i===3?'':`第 ${i+1} 次讨论`,updatedAt:iso((i+1)*3*HOUR),pinned:i===0})),
  history:{c1:long,c2:[]},running:false,question:null,...more,
 };
}
async function standIn(given={}){
 const state={user:{id:7},session:null,devices:[{deviceId:'pc-1',deviceName:'办公室的 Mac',online:true},{deviceId:'pc-2',deviceName:'家里的电脑',online:false}],pc:computer(),seen:[],sessions:0,cloud:null,...given};
 const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))};
 const readBody=async req=>{let text='';for await(const part of req)text+=part;return text};
 const bad=kind=>({code:1,kind,message:'the page must not show this text'});
 async function relay({deviceId,action,params}){
  const {pc}=state;pc.calls.push(action);
  if(pc.delay)await new Promise(done=>setTimeout(done,pc.delay));
  const fail=pc.fail[action]??pc.fail.all;
  if(fail)return bad(fail);
  const good=data=>({code:0,data:{desktopStatus:'ONLINE',deviceName:pc.name??'办公室的 Mac',lastSeenAt:iso(0),...data}});
  if(pc.status!=='ONLINE')return {code:0,data:{desktopStatus:pc.status,deviceName:'办公室的 Mac',lastSeenAt:pc.noTime?null:'2026-12-28T06:05:00Z'}};
  if(action==='WB_PAIR_START'){
   if(!pc.adding)return bad('ADDING_CLOSED');
   const pairingId=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join(''),nonce=crypto.getRandomValues(new Uint8Array(32));
   pc.pairings.set(pairingId,{commitment:params.commitment,nonce,state:'PENDING'});
   return good({pairingId,desktopNonce:bytesToBase64(nonce),expiresAt:Date.now()+(pc.window??10*MIN)});
  }
  if(action==='WB_PAIR_REVEAL'||action==='WB_PAIR_STATUS'){
   const pairing=pc.pairings.get(params.pairingId);
   if(!pairing)return bad('PAIRING_GONE');
   if(action==='WB_PAIR_STATUS')return good({state:pairing.state});
   const publicKey=decodeCanonicalBase64(params.publicKey,32),clientNonce=decodeCanonicalBase64(params.clientNonce,32),commitment=await pairingCommitment({deviceId,publicKey,clientNonce,name:params.name});
   assert.equal(bytesToBase64(commitment),pairing.commitment,'the reveal must match the commitment');
   const key=await crypto.subtle.importKey('raw',publicKey,'Ed25519',true,['verify']);
   assert.ok(await crypto.subtle.verify('Ed25519',key,decodeCanonicalBase64(params.sig,64),pairingMessage({deviceId,pairingId:params.pairingId,commitment,desktopNonce:pairing.nonce})));
   Object.assign(pairing,{key,keyId:await deviceKeyId(publicKey),name:params.name,code:await pairingCode({deviceId,publicKey,clientNonce,name:params.name,pairingId:params.pairingId,desktopNonce:pairing.nonce})});
   pc.last=pairing;return good({state:'PENDING'});
  }
  const known=pc.pairings.size&&[...pc.pairings.values()].find(p=>p.keyId===params.keyId);
  if(!known||!pc.allowed.has(params.keyId))return bad('DEVICE_NOT_ALLOWED');
  assert.ok(await crypto.subtle.verify('Ed25519',known.key,decodeCanonicalBase64(params.sig,64),await requestMessage({deviceId,action,body:params.body,ts:params.ts,nonce:decodeCanonicalBase64(params.nonce,16)})),'every request is signed');
  const body=JSON.parse(params.body);
  if(action==='WB_HELLO')return good({});
  if(action==='WB_PROJECTS')return good({projects:pc.projects});
  if(action==='WB_CONVERSATIONS'){const from=Number(body.cursor??0),items=pc.conversations.slice(from,from+50);return good({conversations:items,nextCursor:from+50<pc.conversations.length?String(from+50):null})}
  if(action==='WB_HISTORY'){const all=pc.history[body.conversationId]??[],end=Number(body.before??all.length),from=Math.max(0,end-20);return good({messages:all.slice(from,end),running:pc.running,question:pc.question,nextBefore:from?String(from):null})}
  throw Error('unknown action '+action);
 }
 let origin;
 const cloud=http.createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','x-session-id,content-type');res.setHeader('Vary','Origin');
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
  const text=await readBody(req);
  assert.equal(req.headers.cookie,undefined,'no cookies go to the cloud');
  if(state.cloud)return state.cloud(req,res,json);
  if(state.expired||req.headers['x-session-id']!=='awdt_test'+state.sessions)return json(res,200,{code:4010,message:'x'});
  if(req.url==='/api/mobile/devices')return json(res,200,state.devices);
  try{json(res,200,await relay(JSON.parse(text)))}catch(error){state.seen.push(String(error.stack));json(res,500,{})}
 });
 await new Promise(done=>cloud.listen(0,'127.0.0.1',done));
 const backend='http://127.0.0.1:'+cloud.address().port;
 const mime={'.js':'text/javascript','.css':'text/css'};
 const site=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://site');
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Embedder-Policy','require-corp');res.setHeader('Cache-Control','no-cache');
  // As next.config.ts, with the stand-in as the cloud backend.
  res.setHeader('Content-Security-Policy',`default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: ${state.blockCloud?'':backend}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`);
  if(url.pathname==='/web/remote'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(page_html)}
  if(url.pathname.startsWith('/web/assets/')){res.writeHead(200,{'Content-Type':mime[path.extname(url.pathname)]});return res.end(await fs.readFile(path.join(work,'site/assets',path.basename(url.pathname))))}
  if(url.pathname==='/api/auth/me')return json(res,200,{user:state.user});
  if(url.pathname==='/api/web/agent-session'){if(state.session)return json(res,...state.session);state.sessions++;return json(res,200,{token:'awdt_test'+state.sessions,backend,expiresAt:Date.now()+HOUR})}
  if(/^\/[a-z-]+\/account$/.test(url.pathname)){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<title>account</title>')}
  res.writeHead(404);res.end();
 });
 await new Promise(done=>site.listen(0,'127.0.0.1',done));
 origin='http://127.0.0.1:'+site.address().port;
 return Object.assign(state,{origin,close(){site.closeAllConnections();cloud.closeAllConnections();site.close();cloud.close()}});
}

// ---------------------------------------------------------------- driving the page
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,userDataDir:path.join(work,'profile'),args:['--no-sandbox','--disable-dev-shm-usage','--use-mock-keychain','--password-store=basic','--disable-background-networking']});
const PHONE={width:390,height:844},DESKTOP={width:1280,height:800};
const shots=[];
async function open(given={},{lang='zh',before}={}){
 const state=await standIn(given),context=await browser.createBrowserContext(),page=await context.newPage(),errors=[];
 const words=remoteLocales[lang],t=(key,values={})=>words[key].replaceAll('[[brand]]',brand.names[lang]??brand.name).replace(/\{(\w+)\}/g,(all,name)=>values[name]??all);
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>{errors.push('dialog '+dialog.message());dialog.dismiss()});
 await page.setViewport(PHONE);
 await page.evaluateOnNewDocument(()=>{const real=window.setTimeout.bind(window);window.setTimeout=(work,ms,...rest)=>real(work,ms/10,...rest)});
 if(before)await page.evaluateOnNewDocument(before);
 await page.goto(`${state.origin}/web/remote?lang=${lang}`);
 const text=()=>page.evaluate(()=>document.body.innerText);
 const see=async(...parts)=>{for(const part of parts)try{await page.waitForFunction(p=>document.body.innerText.replace(/\s+/g,' ').includes(p),{timeout:20_000},part.replace(/\s+/g,' '))}catch{throw Error(`not on the page: ${part}\n--- the page:\n${await text()}\n--- calls: ${state.pc.calls.slice(-8)} ${state.seen}`)}};
 const press=async label=>{
  const found=await page.waitForFunction(l=>[...document.querySelectorAll('button,a')].find(node=>(node.getAttribute('aria-label')||node.innerText).trim().startsWith(l)),{timeout:20_000},label).catch(async()=>{throw Error(`no button: ${label}\n${await text()}`)});
  await found.asElement().evaluate(node=>node.click());
 };
 const shot=async(name,{end=false}={})=>{
  for(const [size,view] of [['phone',PHONE],['desktop',DESKTOP]]){
   await page.setViewport(view);
   if(end)await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
   const file=`${name}-${size}.png`;
   await page.screenshot({path:path.join(out,file)});shots.push(file);
   const wrong=await page.evaluate(()=>({wide:document.documentElement.scrollWidth-innerWidth,left:/\{\w+\}|\[\[|undefined|\[object/.exec(document.body.innerText)?.[0],
    small:[...document.querySelectorAll('button,main a.primary,header a')].filter(node=>node.offsetParent&&!node.closest('.text')&&node.getBoundingClientRect().height<43.5).map(node=>node.innerText)}));
   assert.ok(wrong.wide<=0,`${file}: ${wrong.wide}px too wide`);assert.equal(wrong.left,undefined,file);assert.deepEqual(wrong.small,[],`${file}: too small to press`);
  }
  await page.setViewport(PHONE);
 };
 /** From the list of computers through the check of the number to the projects. */
 const pair=async()=>{
  await press('办公室的 Mac');await press(t('ask'));await see(t('codeWait'));
  state.pc.last.state='ALLOWED';state.pc.allowed.add(state.pc.last.keyId);
  await see(t('codeAllowed'));await press(t('continue'));await see(t('projectsNote'));
 };
 return {state,page,context,t,see,press,shot,pair,text,errors};
}
const PC='办公室的 Mac';
const scenarios={
 'sign-in':async()=>{
  const it=await open({user:null});
  await it.page.waitForFunction(()=>location.pathname.endsWith('/account'));
  assert.equal(await it.page.evaluate(()=>location.pathname+location.search),'/zh/account?next=%2Fweb%2Fremote%3Flang%3Dzh');
  return it;
 },
 'before-the-computers':async()=>{
  const wanted=[['signed-out-meanwhile',{session:[401,{error:'unauthorized'}]},'signInAgain'],['phone-needed',{session:[403,{error:'phone_binding_required'}]},'phone'],['service-down',{session:[503,{error:'backend_unavailable'}]},'unavailable'],['switched-off',{session:[404,{error:'not_found'}]},'disabled'],['token-refused',{expired:true},'signInAgain'],['no-computer',{devices:[]},'noComputers']];
  let last;
  for(const [name,given,key] of wanted){if(last)await finish(last);last=await open(given);await last.see(last.t(key));await last.shot(name)}
  return last;
 },
 'network-blocks-service':async()=>{
  const it=await open({blockCloud:true});
  await it.see(it.t('blocked',{host:''}).trim());await it.shot('network-blocks-service');return it;
 },
 'old-browser':async()=>{
  const it=await open({},{before:()=>{Object.defineProperty(window,'indexedDB',{value:undefined})}});
  await it.see(it.t('oldBrowser'));await it.shot('old-browser');return it;
 },
 'new-device':async()=>{
  const it=await open(),{state,t,see,press,shot,page}=it;
  await see(PC,t('choose'),t('online'),t('offline'));await shot('computers');
  await press(PC);await see(t('askStep1'));assert.equal(state.pc.calls.includes('WB_PAIR_START'),false,'nothing is asked before the person presses the button');
  await shot('new-device');
  await press(t('ask'));await see(t('codeWait'));
  const shown=()=>page.$eval('.number',node=>node.innerText.replace(/\D/g,''));
  assert.equal(await shown(),state.pc.last.code,'both sides show the same number');
  await shot('code-waiting');
  state.pc.last.state='ALLOWED';state.pc.allowed.add(state.pc.last.keyId);
  await see(t('codeAllowed'),t('codeDiffer'));
  await new Promise(done=>setTimeout(done,1500));
  assert.equal(await shown(),state.pc.last.code,'the number stays until the person goes on');
  assert.equal(state.pc.calls.includes('WB_PROJECTS'),true);assert.equal((await it.text()).includes('星河科技'),false);
  await shot('code-allowed');
  await press(t('continue'));await see('星河科技 服务合同审查');
  assert.equal(await page.$('.number'),null);
  // The next visit needs no number.
  await page.reload();await press(PC);await see('星河科技 服务合同审查');
  return it;
 },
 'refused':async()=>{
  const it=await open(),{state,t,see,press,shot}=it;
  await press(PC);await press(t('ask'));await see(t('codeWait'));state.pc.last.state='DENIED';await see(t('denied'));
  await new Promise(done=>setTimeout(done,1500));assert.equal(state.pc.pairings.size,1,'no second try by itself');
  await shot('refused');return it;
 },
 'number-expired':async()=>{
  const it=await open(),{state,t,see,press,shot}=it;
  await press(PC);await press(t('ask'));await see(t('codeWait'));state.pc.pairings.clear();await see(t('pairingGone'));await shot('number-expired');
  state.pc.window=20_000;await press(t('ask'));await see(t('codeWait'));await see(t('pairingGone')); // the page keeps the time itself
  return it;
 },
 'adding-closed':async()=>{
  const it=await open({pc:computer({adding:false})}),{t,see,press,shot,page}=it;
  await press(PC);await press(t('ask'));await see(t('addingClosed'),t('ask'));await page.waitForSelector('main button.primary');await shot('adding-closed');return it;
 },
 'tries-used-up':async()=>{
  const it=await open({pc:computer({fail:{WB_PAIR_START:'PAIRING_LIMIT'}})}),{state,t,see,press,shot,page}=it;
  await press(PC);await press(t('ask'));await see(t('usedUp'));await page.waitForSelector('main button.primary');await shot('tries-used-up-computer');
  for(let i=0;i<4;i++){await page.reload();await press(PC);await press(t('ask'));await see(t('usedUp'))}
  await page.reload();await press(PC);await press(t('ask'));await see(t('limitHere',{time:'|'}).split('|')[0].trim());await page.waitForSelector('main button.primary');
  assert.equal(state.pc.calls.filter(name=>name==='WB_PAIR_START').length,5,'reloading does not give more tries');
  await shot('tries-used-up-browser');return it;
 },
 'computer-not-there':async()=>{
  const wanted=[['offline',{status:'OFFLINE'},'isOffline'],['offline-no-time',{status:'OFFLINE',noTime:true},'isOfflineNoTime'],['no-answer',{status:'TIMEOUT'},'timeout'],['update-computer',{status:'UPDATE_REQUIRED'},'update'],['remote-access-off',{fail:{all:'REMOTE_OFF'}},'remoteOff'],['clock-wrong',{fail:{all:'REQUEST_EXPIRED'}},'clock'],['busy',{fail:{all:'RATE_LIMITED'}},'busy']];
  let last;
  for(const [name,given,key] of wanted){if(last)await finish(last);last=await open({pc:computer(given)});await last.press(PC);await last.see(last.t(key,{name:PC,time:'|'}).split('|')[0].trim());await last.shot(name)}
  return last;
 },
 'reading':async()=>{
  const it=await open(),{state,t,see,press,shot,page}=it;
  await it.pair();await shot('projects');
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('button.row')].some(node=>node.innerText.includes('劳动争议'))),false,'a withheld project cannot be opened');
  await press('星河科技');await see('付款条款怎么改',t('pinned'),t('untitled'));await shot('conversations');
  await press(t('more'));await see('第 60 次讨论');
  await press('付款条款怎么改');await see('付款条款的主要问题',t('readOnly'));
  await new Promise(done=>setTimeout(done,300));
  assert.ok(await page.evaluate(()=>innerHeight+scrollY>document.documentElement.scrollHeight-5),'a conversation opens at its end');
  await shot('history',{end:true});
  assert.equal(await page.evaluate(()=>window.pwned),undefined,'nothing in an answer runs');
  assert.deepEqual(await page.$$eval('.text a',nodes=>nodes.map(node=>node.getAttribute('href'))),['https://example.com/a']);
  assert.equal(await page.$('.text img, .text script'),null);
  // Older messages arrive above; what the person is reading stays where it is.
  await page.evaluate(()=>scrollTo(0,0));
  const place=()=>page.evaluate(()=>[...document.querySelectorAll('.message')].find(node=>node.innerText.includes('第 41 个问题'))?.getBoundingClientRect().top);
  const was=await place();await press(t('older'));await see('第 21 个问题');
  assert.ok(Math.abs(await place()-was)<60,`the text moved by ${await place()-was}px`);
  await shot('history-older');
  await press(t('older'));await see('第 1 个问题');assert.equal(await page.evaluate(label=>document.body.innerText.includes(label),t('older')),false);
  assert.equal((await page.$$('.message')).length,60);
  // Nothing from the computer anywhere outside the page itself.
  const kept=await page.evaluate(async()=>{
   const all=[location.href,document.title,JSON.stringify(history.state),JSON.stringify({...localStorage}),JSON.stringify({...sessionStorage}),document.cookie,JSON.stringify(await caches.keys())];
   const names=(await indexedDB.databases()).map(d=>d.name);
   const rows=await new Promise(done=>{const r=indexedDB.open('awd-remote-device-keys');r.onsuccess=()=>{const q=r.result.transaction('keys').objectStore('keys').getAll();q.onsuccess=()=>done(q.result)}});
   const key=rows.find(row=>row.privateKey);let exported=false;try{await crypto.subtle.exportKey('pkcs8',key.privateKey);exported=true}catch{}
   return {all:all.join('\n'),names,rows:rows.map(row=>Object.keys(row).join()),extractable:key.privateKey.extractable,exported};
  });
  assert.doesNotMatch(kept.all,/星河|付款|机密标记|p1|c1|awdt_/);assert.deepEqual(kept.names,['awd-remote-device-keys']);
  assert.deepEqual(kept.rows.sort(),['id,privateKey,publicKey','id,times']);assert.equal(kept.extractable,false);assert.equal(kept.exported,false);
  // The browser's own back button goes one step at a time, and forward does not bring content back.
  await page.goBack();await see(t('conversations'));await page.goBack();await see(t('projectsNote'));
  await page.goForward();await new Promise(done=>setTimeout(done,500));await see(t('projectsNote'));
  await press('远山集团');await see('付款条款怎么改');await press('把这份很长的合同');await see(t('messagesEmpty'));
  await press(t('switchComputer'));await see(t('choose'));assert.equal((await it.text()).includes('远山'),false);
  assert.equal(await page.evaluate(()=>history.state.depth),0);
  return it;
 },
 'answering':async()=>{
  const it=await open(),{state,t,see,press,shot,page}=it;
  await it.pair();await press('星河科技');
  const talk=state.pc.history.c1;state.pc.running=true;talk.push(message(61,'user','请直接改好，给我看结果。'));
  await press('付款条款怎么改');await see(t('running'));await shot('answering',{end:true});
  state.pc.status='OFFLINE';await see(t('broken'));assert.equal((await it.text()).includes(t('running')),false);await shot('answer-interrupted',{end:true});
  state.pc.status='ONLINE';state.pc.running=false;
  talk.push(message(62,'assistant','已改好第 5.2 条，',{stopped:true}),message(63,'user','继续'),message(64,'assistant','下面是全文。'.repeat(30),{truncated:true}));
  state.pc.question={id:'q1',text:'要按哪一种付款方式改？',options:['分三期','验收后一次付清'],multiple:false,onComputer:true};
  await press(t('checkAgain'));await see(t('stopped'),t('truncated'),t('onComputer'),'分三期');await shot('stopped-long-question',{end:true});
  assert.equal(await page.$('input,textarea,.question button'),null,'read-only: nothing to type or answer');
  return it;
 },
 'connection-lost':async()=>{
  const it=await open(),{state,t,see,press,shot,page}=it;
  await it.pair();await press('星河科技');await see('付款条款怎么改');
  await page.setOfflineMode(true);await see(t('noNetwork'),'付款条款怎么改');await shot('own-device-offline');
  state.pc.delay=1500;state.pc.conversations[0].title='断网时新改的标题';
  await page.setOfflineMode(false);await see(t('reconnecting'));await shot('reconnecting');
  await see('断网时新改的标题');assert.equal((await it.text()).includes(t('noNetwork')),false);
  state.pc.delay=0;state.pc.status='OFFLINE';await see(t('isOffline',{name:PC,time:'|'}).split('|')[0].trim(),'断网时新改的标题');await shot('went-offline-while-reading');
  state.pc.status='ONLINE';await page.waitForFunction(()=>!document.querySelector('.banner'),{timeout:20_000}); // by itself
  return it;
 },
 'taken-away':async()=>{
  const it=await open(),{state,t,see,press,shot,page}=it;
  await it.pair();await press('星河科技');await press('付款条款怎么改');await see('付款条款的主要问题');
  const at=Date.now();state.pc.allowed.clear();
  await see(t('notAllowed'));console.log(`     left ${((Date.now()-at)/100).toFixed(0)} s of page time after the removal`);
  assert.doesNotMatch(await page.evaluate(()=>document.documentElement.outerHTML),/星河|付款|机密标记/);await shot('taken-away');
  await page.goForward().catch(()=>{});await new Promise(done=>setTimeout(done,300));assert.doesNotMatch(await it.text(),/星河|付款/);
  return it;
 },
 'gone':async()=>{
  const it=await open(),{state,t,see,press,shot}=it;
  await it.pair();await press('星河科技');await see('付款条款怎么改');
  state.pc.fail={WB_HISTORY:'CONVERSATION_GONE'};await press('付款条款怎么改');await see(t('conversationGone'));await shot('conversation-gone');
  state.pc.fail={WB_HELLO:'PROJECT_GONE'};await see(t('projectGone'));await shot('project-gone');
  state.pc.fail={WB_CONVERSATIONS:'CONTENT_WITHHELD'};await press('远山集团');await see(t('withheld'));
  state.pc.fail={all:'REMOTE_OFF'};await see(t('remoteOff'));assert.equal((await it.text()).includes('远山'),false);
  return it;
 },
 'account-changed':async()=>{
  const it=await open(),{state,page}=it;
  await it.pair();state.user={id:8};state.sessions++; // someone else signed in here; the old token is refused
  await page.waitForFunction(()=>!document.body.innerText.includes('星河'),{timeout:20_000});
  await it.see(it.t('choose'));await it.press(PC);await it.see(it.t('askStep1')); // the other account has its own key
  return it;
 },
 'empty':async()=>{
  const it=await open({pc:computer({projects:[],conversations:[]})}),{t,see,shot}=it;
  await it.pair();await see(t('projectsEmpty'));await shot('no-projects');return it;
 },
 'languages':async()=>{
  let last;
  for(const lang of Object.keys(remoteLocales)){
   if(last)await finish(last);last=await open({},{lang});const {t,press,see,shot,state,page}=last;
   await see(t('choose'));assert.equal(await page.evaluate(()=>document.documentElement.dir),lang==='ar'?'rtl':'ltr');
   if(['ar','de','en','th'].includes(lang))await shot(`lang-${lang}-computers`);
   await press(PC);await see(t('askStep2'));if(['ar','de'].includes(lang))await shot(`lang-${lang}-new-device`);
   await press(t('ask'));await see(t('codeWait'));state.pc.last.state='ALLOWED';state.pc.allowed.add(state.pc.last.keyId);await see(t('codeAllowed'));await shot(`lang-${lang}-code`);
   if(lang==='ar'){await press(t('continue'));await see(t('projectsNote'));await shot('lang-ar-projects');await press('星河科技');await press('付款条款怎么改');await see(t('readOnly'));await shot('lang-ar-history',{end:true})}
  }
  return last;
 },
};
async function finish(it){
 assert.deepEqual(it.errors,[]);assert.deepEqual(it.state.seen,[]);
 await it.context.close();it.state.close();
}
const wanted=Object.entries(scenarios).filter(([name])=>name.includes(process.argv[2]??'')),failed=[];
const lanes=Array.from({length:4},async()=>{
 for(let next;next=wanted.shift();){
  const [name,run]=next;
  try{await finish(await run());console.log('PASS',name)}catch(error){failed.push(name);console.error('FAIL',name,error.stack)}
 }
});
await Promise.all(lanes);
await browser.close();
await fs.rm(work,{recursive:true,force:true});
console.log(`${failed.length?'FAILED: '+failed.join(', '):'all passed'}; ${shots.length} screenshots in ${out}`);
process.exit(failed.length?1:0);
