// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// "My computers" (dev-board#1918): the projects and conversations on the person's own computer, read-only.
// Names, titles and texts from the computer live in this page's memory only: never in the address, the page title,
// the browser history or any browser storage. The one thing kept in the browser is the key of remote-device.mjs.
import './remote.css';
import brand from 'virtual:brand';
import {brandMark} from '../brand-mark.js';
import {initialLocale} from '../project-locales.js';
import {createApi,RemoteError} from './api.js';
import {remoteLocales} from './locales.js';
import {markdown} from './markdown.js';
import {mergeLatest} from './history.js';
import {createIndexedDbDeviceKeyStore,detectDeviceKeySupport,deviceKeyRecordId,getOrCreateDeviceKey,startPairing} from './remote-device.mjs';

const POLL_MS=2500,RUNNING_MS=2000,CHECK_MS=10_000,FAILED_MS=30_000,MAX_EMPTY_PAGES=5;
const locale=initialLocale({query:new URLSearchParams(location.search).get('lang'),cookie:document.cookie,languages:navigator.languages,offered:brand.locales});
const product=brand.names[locale]??brand.name;
const t=(key,values={})=>remoteLocales[locale][key].replaceAll('[[brand]]',()=>product).replace(/\{(\w+)\}/g,(all,name)=>values[name]??all);
const zone=locale==='ar'?'ar-u-ca-gregory':{zh:'zh-CN','zh-hant':'zh-TW'}[locale]??locale;
document.documentElement.lang=locale;
document.documentElement.dir=locale==='ar'?'rtl':'ltr';
document.title=`${t('title')} · ${product}`;

const el=(tag,attributes={},...kids)=>{
 const node=document.createElement(tag);
 for(const [name,value] of Object.entries(attributes))if(name==='onclick')node.addEventListener('click',value);else if(value!==undefined&&value!==false)node.setAttribute(name,value===true?'':value);
 node.append(...kids.flat().filter(kid=>kid!==null&&kid!==undefined&&kid!==false));
 return node;
};
const fromTree=node=>typeof node==='string'?node:el(node[0],node[1],...node.slice(2).map(fromTree));
const button=(key,onclick,cls='secondary')=>el('button',{type:'button',class:cls,onclick},t(key));
function when(value,always=false){
 const date=new Date(value??NaN);
 if(Number.isNaN(date.getTime()))return null;
 const now=new Date(),today=!always&&date.toDateString()===now.toDateString();
 return new Intl.DateTimeFormat(zone,today?{hour:'2-digit',minute:'2-digit'}:{...(date.getFullYear()!==now.getFullYear()&&{year:'numeric'}),month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(date);
}
const stamp=(value,cls='meta')=>{const text=when(value);return text&&el('time',{class:cls,datetime:new Date(value).toISOString()},text)};

// ---------------------------------------------------------------- the frame of the page
const where=el('div',{class:'where',hidden:true}),status=el('div',{class:'status','aria-live':'polite'}),main=el('main',{tabindex:'-1'});
const markup=el('a',{class:'brand',href:`/${locale}`,'aria-label':product});
markup.innerHTML=brandMark(brand); // built from the brand's own values only
markup.append(el('strong',{},t('title')));
document.querySelector('#app').append(
 el('header',{},el('div',{class:'bar'},markup,el('nav',{},el('a',{href:`/web?lang=${locale}`},t('workbench')),el('a',{href:`/${locale}/account`},t('account')))),where,status),
 main);

const api=createApi();
let keys=null;
// Where the person is: the list of computers, then one computer, a project on it, a conversation in that.
// The browser history holds only how deep that is.
let stack=[{kind:'computers'}];
const top=()=>stack.at(-1);
history.replaceState({depth:0},'');

function close(){clearTimeout(top()?.timer);for(const frame of stack){frame.stop?.abort();clearTimeout(frame.timer);clearTimeout(frame.expiry)}}
function show(notice=null){
 const frame=top();
 Object.assign(frame,{stop:new AbortController(),queue:Promise.resolve(),failure:null,notice,waiting:0});
 frame.signal=frame.stop.signal;
 const device=stack[1]?.device;
 where.hidden=!device;
 where.replaceChildren(...(device?[el('div',{class:'bar'},el('button',{type:'button',class:'back',onclick:()=>history.back(),'aria-label':t('back'),title:t('back')},el('span',{'aria-hidden':'true'})),el('strong',{dir:'auto'},device.name),button('switchComputer',()=>goTo(0),'link'))]:[]));
 draw();
 window.scrollTo(0,0);
 main.focus({preventScroll:true});
 if(frame.mode!=='ask'&&frame.kind!=='blocked')load(frame,{loud:!frame.items});
}
function push(frame){close();stack.push(frame);history.pushState({depth:stack.length-1},'');show()}
/** Back to an earlier step; the screen changes at once, the browser history follows. */
function goTo(depth,notice){
 const steps=stack.length-1-depth;
 close();stack.length=depth+1;show(notice);
 if(steps)history.go(-steps);
}
addEventListener('popstate',({state})=>{
 const depth=state?.depth??0,now=stack.length-1;
 if(depth<now){close();stack.length=depth+1;show()}
 else if(depth>now)history.go(now-depth); // what was there is no longer in memory
});
// A page brought back from the browser's own copy may show content from before a sign-out or a removal.
addEventListener('pagehide',()=>{close();main.replaceChildren();where.replaceChildren();status.replaceChildren()});
addEventListener('pageshow',event=>{if(event.persisted)location.reload()});

// ---------------------------------------------------------------- what to say when something is in the way
const WORDS={
 REMOTE_DISABLED:'disabled',REMOTE_OFF:'remoteOff',UPDATE_REQUIRED:'update',DEVICE_NOT_ALLOWED:'notAllowed',REQUEST_EXPIRED:'clock',REQUEST_INVALID:'invalid',
 ADDING_CLOSED:'addingClosed',PAIRING_LIMIT:'usedUp',PAIRING_GONE:'pairingGone',PROJECT_GONE:'projectGone',CONVERSATION_GONE:'conversationGone',CONTENT_WITHHELD:'withheld',
 RELAY_BUSY:'busy',RATE_LIMITED:'busy',UNAVAILABLE:'unavailable',NO_NETWORK:'noNetwork',SIGN_IN_AGAIN:'signInAgain',PHONE:'phone',OLD_BROWSER:'oldBrowser',
};
function words({kind,info={}}){
 const name=info.name||stack[1]?.device.name||t('unnamed');
 if(kind==='OFFLINE'){const time=when(info.lastSeenAt);return time?t('isOffline',{name,time}):t('isOfflineNoTime',{name})}
 if(kind==='TIMEOUT')return t('timeout',{name});
 if(kind==='BLOCKED')return t('blocked',{host:info.host});
 return t(WORDS[kind]??'failed');
}
const signInAddress=()=>`/${locale}/account?next=${encodeURIComponent(`/web/remote?lang=${locale}`)}`;
/** Nothing on this page works until the person does something elsewhere: drop everything and say what. */
function block(error){
 close();
 const steps=stack.length-1;
 stack=[{kind:'blocked',error}];
 show();
 if(steps)history.go(-steps);
}
function handle(frame,error,loud){
 if(frame.signal.aborted)return;
 if(!(error instanceof RemoteError))error=new RemoteError('FAILED');
 const {kind}=error,depth=stack.length-1;
 if(kind==='SIGN_IN'||kind==='ACCOUNT_CHANGED'){close();stack=[{kind:'blocked',error:new RemoteError('SIGN_IN_AGAIN')}];show();return kind==='SIGN_IN'?location.replace(signInAddress()):location.reload()}
 if(['SIGN_IN_AGAIN','PHONE','REMOTE_DISABLED','OLD_BROWSER'].includes(kind))return block(error);
 if(kind==='NO_DESKTOP')return goTo(0);
 if(kind==='DEVICE_NOT_ALLOWED'&&depth){const left=depth>1||stack[1].items||stack[1].entered;stack[1].items=null;stack[1].mode='ask';return goTo(1,left?error:null)}
 if((kind==='REMOTE_OFF'||kind==='UPDATE_REQUIRED')&&depth){
  stack[1].items=null;
  if(depth>1)return goTo(1,error);
  frame.pairing=null;frame.mode=null;frame.failure=error;return draw();
 }
 if((kind==='PROJECT_GONE'||kind==='CONTENT_WITHHELD')&&depth>1)return goTo(1,error);
 if(kind==='CONVERSATION_GONE'&&depth>2)return goTo(2,error);
 // One quiet check that met a busy moment is not worth a message.
 if(!loud&&(kind==='RELAY_BUSY'||kind==='RATE_LIMITED'))return;
 frame.failure=error;drawStatus();
 if(!frame.items)draw();
}

// ---------------------------------------------------------------- reading, one request at a time
const pause=(ms,signal)=>new Promise(done=>{const timer=setTimeout(done,ms);signal.addEventListener('abort',()=>{clearTimeout(timer);done()},{once:true})});
function job(frame,work,loud=true){
 const {signal}=frame;
 if(loud){frame.waiting++;drawStatus()}
 const run=async()=>{
  if(signal.aborted)return;
  try{
   try{await work(signal)}
   catch(error){
    if(!loud||!['RELAY_BUSY','RATE_LIMITED'].includes(error?.kind)||signal.aborted)throw error;
    await pause(3000,signal);if(signal.aborted)return;await work(signal);
   }
   if(signal.aborted)return;
   frame.failure=null;
  }catch(error){if(signal.aborted)return;handle(frame,error,loud)}
  finally{if(!signal.aborted){if(loud)frame.waiting--;drawStatus()}}
 };
 return frame.queue=frame.queue.then(run,run);
}
async function read(signal,action,body){
 const {device}=stack[1];
 const data=await api.read(await keyFor(device,signal),device.id,action,body,signal);
 if(data.deviceName&&data.deviceName!==device.name&&!signal.aborted){device.name=data.deviceName;where.querySelector('strong').textContent=data.deviceName}
 return data;
}
async function keyFor(device,signal){
 if(!api.accountId)await api.devices(signal);
 try{
  if(!keys){if(!await detectDeviceKeySupport())throw 0;keys=createIndexedDbDeviceKeyStore()}
  return await getOrCreateDeviceKey(keys,deviceKeyRecordId(api.accountId,device.id));
 }catch{throw new RemoteError('OLD_BROWSER')}
}
const loaders={
 async computers(frame,signal){
  frame.items=await api.devices(signal);
  if(!signal.aborted&&!keys){if(!await detectDeviceKeySupport())throw new RemoteError('OLD_BROWSER');keys=createIndexedDbDeviceKeyStore()}
 },
 async projects(frame,signal){frame.items=(await read(signal,'WB_PROJECTS',{})).projects??[]},
 async conversations(frame,signal){
  const data=await read(signal,'WB_CONVERSATIONS',{projectId:frame.project.id});
  frame.items=data.conversations??[];frame.next=data.nextCursor??null;
 },
 async history(frame,signal){
  const body={projectId:frame.project.id,conversationId:frame.conversation.id},first=!frame.items;
  const data=await read(signal,'WB_HISTORY',body);
  let messages=data.messages??[],before=data.nextBefore??null;
  for(let i=0;first&&!messages.length&&before&&i<MAX_EMPTY_PAGES;i++){const page=await read(signal,'WB_HISTORY',{...body,before});messages=page.messages??[];before=page.nextBefore??null}
  Object.assign(frame,mergeLatest(frame,{items:messages,next:before}),{running:data.running===true,question:data.question??null});
 },
};
function load(frame,{loud=true}={}){
 clearTimeout(frame.timer);
 return job(frame,async signal=>{
  const before=JSON.stringify([frame.items,frame.running,frame.question,frame.next]);
  await loaders[frame.kind](frame,signal);
  if(!signal.aborted&&(before!==JSON.stringify([frame.items,frame.running,frame.question,frame.next])||frame.failure))draw();
 },loud).then(()=>again(frame));
}
/** While the page is in view: is the computer still there, and may this device still look? */
function again(frame){
 clearTimeout(frame.timer);
 if(frame!==top()||frame.signal.aborted||frame.mode||frame.kind==='blocked'||document.hidden)return;
 frame.timer=setTimeout(()=>{
  frame.checks=(frame.checks??0)+1;
  if(frame.failure||frame.running||frame.kind==='computers'||(frame.kind==='history'&&frame.checks%3===0))return load(frame,{loud:false});
  job(frame,signal=>read(signal,'WB_HELLO',{}),false).then(()=>again(frame));
 },frame.failure?FAILED_MS:frame.running?RUNNING_MS:CHECK_MS);
}
function reconnect(){const frame=top();if(document.hidden||frame.kind==='blocked')return;if(frame.mode){frame.failure=null;return drawStatus()}frame.back=true;load(frame).then(()=>{frame.back=false})}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(top().timer);else reconnect()});
addEventListener('online',reconnect);
addEventListener('offline',()=>{const frame=top();if(frame.kind!=='blocked'){frame.failure=new RemoteError('NO_NETWORK');drawStatus();if(!frame.items&&!frame.mode)draw()}});

// ---------------------------------------------------------------- asking the computer to allow this device
function thisDevice(){
 const agent=navigator.userAgent;
 const browser=/MicroMessenger/.test(agent)?'WeChat':/Edg(?:e|A|iOS)?\//.test(agent)?'Edge':/OPR\//.test(agent)?'Opera':/Firefox|FxiOS/.test(agent)?'Firefox':/Chrome|CriOS/.test(agent)?'Chrome':/Safari/.test(agent)?'Safari':'';
 const system=/iPhone/.test(agent)?'iPhone':/iPad/.test(agent)||(/Macintosh/.test(agent)&&navigator.maxTouchPoints>1)?'iPad':/Android/.test(agent)?'Android':/Windows/.test(agent)?'Windows':/Macintosh/.test(agent)?'Mac':/CrOS/.test(agent)?'ChromeOS':/Linux/.test(agent)?'Linux':'';
 return [browser,system].filter(Boolean).join(' · ');
}
/** Runs only when the person presses the button; a failed try is never repeated by itself. */
function ask(frame){
 if(frame.waiting)return;
 frame.notice=null;frame.failure=null;draw();
 job(frame,async signal=>{
  const {device}=stack[1],key=await keyFor(device,signal);
  let pairing;
  try{pairing=await startPairing({store:keys,key,deviceId:device.id,name:thisDevice(),call:(action,params)=>api.call(device.id,action,params,signal)})}
  catch(error){
   if(['ADDING_CLOSED','PAIRING_LIMIT','PAIRING_GONE','DEVICE_NOT_ALLOWED','REQUEST_INVALID','RELAY_BUSY','RATE_LIMITED'].includes(error?.kind)){frame.notice=error.kind==='DEVICE_NOT_ALLOWED'?new RemoteError('FAILED'):error;return draw()}
   throw error;
  }
  if(signal.aborted)return;
  if(pairing.limited){frame.notice=t('limitHere',{time:when(pairing.retryAt)});return draw()}
  const left=pairing.expiresAt-Date.now();
  if(left<=0){frame.notice=new RemoteError('REQUEST_EXPIRED');return draw()}
  frame.pairing=pairing;
  frame.expiry=setTimeout(()=>endAsking(frame,new RemoteError('PAIRING_GONE')),left);
  draw();waitForAnswer(frame);
 }).then(()=>{if(!frame.signal.aborted&&!frame.pairing)draw()}); // the button comes back
}
function endAsking(frame,notice=null){
 if(frame.signal.aborted)return;
 clearTimeout(frame.expiry);clearTimeout(frame.timer);
 frame.pairing=null;frame.notice=notice;frame.failure=null;draw();
}
function waitForAnswer(frame){
 const {pairing}=frame;
 frame.timer=setTimeout(()=>job(frame,async signal=>{
  if(frame.pairing!==pairing)return;
  let state;
  try{({state}=await api.call(stack[1].device.id,'WB_PAIR_STATUS',{pairingId:pairing.pairingId},signal))}
  catch(error){if(error?.kind==='PAIRING_GONE'&&frame.pairing===pairing)return endAsking(frame,error);throw error}
  if(signal.aborted||frame.pairing!==pairing)return;
  if(state==='DENIED')return endAsking(frame,t('denied'));
  // The number stays: only the person can see that it is the one on the computer, and only then go on.
  if(state==='ALLOWED'){pairing.allowed=true;draw()}
 },false).then(()=>{if(frame.pairing===pairing&&!pairing.allowed&&!frame.signal.aborted)waitForAnswer(frame)}),POLL_MS);
}
function enter(frame){clearTimeout(frame.expiry);frame.pairing=null;frame.mode=null;frame.notice=null;frame.entered=true;draw();load(frame)}

// ---------------------------------------------------------------- drawing
const note=(value,cls='notice')=>value&&el('p',{class:cls,role:'status'},typeof value==='string'?value:words(value));
function drawStatus(){
 const frame=top(),{failure}=frame;
 if(frame.kind==='blocked')return status.replaceChildren();
 document.body.classList.toggle('cut-off',failure?.kind==='OFFLINE'); // then nothing is being answered any more
 const parts=[];
 if(frame.waiting&&(frame.items||frame.pairing||failure))parts.push(el('div',{class:'banner calm'},el('span',{class:'dot'}),t(frame.back||failure?'reconnecting':'loading')));
 else if(failure){
  parts.push(el('div',{class:'banner'},
   el('div',{},el('p',{},words(failure)),failure.kind==='OFFLINE'&&frame.running&&el('p',{},t('broken'))),
   !frame.mode&&button('checkAgain',()=>{frame.back=true;load(frame).then(()=>{frame.back=false})})));
 }
 status.replaceChildren(...parts);
}
function draw(){
 const frame=top();
 drawStatus();
 const nearEnd=frame.kind==='history'&&(!frame.drawn||innerHeight+scrollY>document.documentElement.scrollHeight-120);
 main.className=frame.kind;
 main.replaceChildren(...screens[frame.kind](frame).filter(Boolean));
 if(frame.kind==='history'&&frame.items){if(nearEnd)scrollTo(0,document.documentElement.scrollHeight);frame.drawn=true}
}
const heading=text=>el('h1',{dir:'auto'},text);
const waitingText=(frame,name)=>!frame.items&&!frame.failure&&el('p',{class:'quiet',role:'status'},el('span',{class:'dot'}),name?t('connecting',{name}):t('loading'));
const row=(open,title,...details)=>el('li',{},el(open?'button':'div',{class:'row',...(open&&{type:'button',onclick:open})},el('span',{class:'row-title',dir:'auto'},title),...details));
const steps=(...items)=>el('ol',{class:'steps'},items.map(item=>el('li',{},item)));

function more(frame,label,work){
 const press=el('button',{type:'button',class:'secondary wide',onclick:()=>{if(press.dataset.busy)return;press.dataset.busy='1';press.textContent=t('loading');job(frame,work).then(()=>{if(press.isConnected){delete press.dataset.busy;press.textContent=t(label)}again(frame)})}},t(label));
 return press;
}
const screens={
 blocked({error}){
  const {kind}=error;
  const action=kind==='SIGN_IN_AGAIN'?el('a',{class:'primary',href:signInAddress()},t('signIn'))
   :kind==='PHONE'?el('a',{class:'primary',href:signInAddress()},t('openAccount'))
   :kind==='REMOTE_DISABLED'?null:button('checkAgain',()=>location.reload(),'primary');
  return [heading(t('title')),el('section',{class:'card'},el('p',{role:'alert'},words(error)),action)];
 },
 computers(frame){
  const list=frame.items;
  if(!list)return [heading(t('title')),waitingText(frame)];
  if(!list.length)return [heading(t('title')),el('section',{class:'card'},el('h2',{},t('noComputers')),steps(t('noComputers1'),t('noComputers2'),t('noComputers3')),button('checkAgain',()=>load(frame),'primary'))];
  return [heading(t('title')),el('p',{class:'quiet'},t('choose')),el('ul',{class:'rows'},list.map(({deviceId,name,online})=>
   row(()=>push({kind:'projects',device:{id:deviceId,name:name||t('unnamed')}}),name||t('unnamed'),el('span',{class:online?'state on':'state'},t(online?'online':'offline')))))];
 },
 projects(frame){
  const {name}=frame.device;
  if(frame.pairing)return codeScreen(frame,name);
  if(frame.mode==='ask')return [heading(t('askTitle',{name})),note(frame.notice),el('section',{class:'card'},
   steps(t('askStep1'),t('askStep2')),
   frame.waiting?el('p',{class:'quiet',role:'status'},el('span',{class:'dot'}),t('connecting',{name})):button('ask',()=>ask(frame),'primary'))];
  if(!frame.items)return [heading(t('projects')),note(frame.notice),waitingText(frame,name)];
  return [heading(t('projects')),note(frame.notice),frame.items.length?el('ul',{class:'rows'},frame.items.map(project=>project.contentWithheld
   ?row(null,project.name||t('unnamedProject'),el('span',{class:'meta'},t('withheld')))
   :row(()=>push({kind:'conversations',project}),project.name||t('unnamedProject'),stamp(project.updatedAt)))):el('p',{class:'empty'},t('projectsEmpty')),
   el('p',{class:'foot'},t('projectsNote'))];
 },
 conversations(frame){
  const {items,project}=frame,head=heading(project.name||t('unnamedProject'));
  if(!items)return [head,waitingText(frame)];
  return [head,note(frame.notice),el('h2',{},t('conversations')),items.length?el('ul',{class:'rows'},items.map(conversation=>
   row(()=>push({kind:'history',project,conversation}),conversation.title||t('untitled'),el('span',{class:'meta'},[conversation.pinned&&t('pinned'),when(conversation.updatedAt)].filter(Boolean).join(' · '))))):el('p',{class:'empty'},t('conversationsEmpty')),
   frame.next&&more(frame,'more',async signal=>{
    const data=await read(signal,'WB_CONVERSATIONS',{projectId:project.id,cursor:frame.next}),known=new Set(frame.items.map(item=>item.id));
    if(signal.aborted)return;
    frame.items=[...frame.items,...(data.conversations??[]).filter(item=>!known.has(item.id))];frame.next=data.nextCursor??null;
    const at=scrollY;draw();scrollTo(0,at);
   })];
 },
 history(frame){
  const {items,project,conversation}=frame,head=heading(conversation.title||t('untitled'));
  if(!items)return [head,waitingText(frame)];
  return [head,frame.next&&more(frame,'older',async signal=>{
    let before=frame.next,found=[];
    for(let i=0;before&&!found.length&&i<MAX_EMPTY_PAGES;i++){const page=await read(signal,'WB_HISTORY',{projectId:project.id,conversationId:conversation.id,before});found=page.messages??[];before=page.nextBefore??null}
    if(signal.aborted)return;
    const known=new Set(frame.items.map(item=>item.id));
    frame.items=[...found.filter(item=>!known.has(item.id)),...frame.items];frame.next=before;
    const fromEnd=document.documentElement.scrollHeight-scrollY;draw();scrollTo(0,document.documentElement.scrollHeight-fromEnd);
   }),
   items.length?el('ol',{class:'messages'},items.map(message=>bubble(frame,message))):!frame.running&&el('p',{class:'empty'},t('messagesEmpty')),
   frame.running&&el('p',{class:'running'},el('span',{class:'dot'}),t('running')),
   frame.question&&el('section',{class:'card question'},el('h2',{},t('onComputer')),el('p',{dir:'auto',class:'plain'},String(frame.question.text??'')),
    frame.question.options?.length>0&&el('ul',{},frame.question.options.map(option=>el('li',{dir:'auto'},typeof option==='string'?option:String(option?.text??option?.label??''))))),
   el('p',{class:'foot'},t('readOnly'))];
 },
};
function bubble(frame,message){
 frame.bubbles??=new Map();
 const known=JSON.stringify(message),kept=frame.bubbles.get(message.id);
 if(kept?.known===known)return kept.node;
 const mine=message.role==='user',text=String(message.text??'');
 const node=el('li',{class:mine?'message mine':'message'},el('div',{class:'who'},el('strong',{},mine?t('you'):'AI'),stamp(message.createdAt)),
  mine?el('div',{class:'text plain',dir:'auto'},text):el('div',{class:'text',dir:'auto'},markdown(text).map(fromTree)),
  message.stopped&&el('p',{class:'meta'},t('stopped')),message.truncated&&el('p',{class:'meta'},t('truncated')));
 frame.bubbles.set(message.id,{known,node});
 return node;
}
function codeScreen(frame,name){
 const {code,expiresAt,allowed}=frame.pairing;
 return [heading(t('askTitle',{name})),el('section',{class:'card code'},
  el('h2',{},t('codeLabel')),
  el('p',{class:'number',dir:'ltr','aria-label':[...code].join(' ')},`${code.slice(0,3)} ${code.slice(3)}`),
  el('p',{class:'meta'},t('codeUntil',{time:when(expiresAt)})),
  el('p',{role:'status',class:allowed?'allowed':''},t(allowed?'codeAllowed':'codeWait')),
  allowed&&el('p',{},t('codeDiffer')),
  el('div',{class:'actions'},allowed&&button('continue',()=>enter(frame),'primary'),button('cancel',()=>goTo(0))))];
}
show();
