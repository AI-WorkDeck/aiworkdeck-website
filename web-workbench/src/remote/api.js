// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Requests of the "my computers" page (dev-board#1918): this site for the sign-in, its cloud backend for everything else.
// Everything that is not a plain answer is thrown as a RemoteError; the page decides by `kind` only.
// The token stays in this module's memory.
import {signRequest} from './remote-device.mjs';

const WAIT_MS=45_000; // the cloud itself waits up to 30 s for the computer

export class RemoteError extends Error{constructor(kind,info={}){super(kind);this.kind=kind;this.info=info}}

export function createApi({request=(...a)=>fetch(...a),online=()=>navigator.onLine,base=location.href}={}){
 let token=null,backend=null,accountId=null,signingIn=null;

 async function send(url,init,signal){
  const stop=new AbortController(),abort=()=>stop.abort();
  if(signal?.aborted)abort();
  signal?.addEventListener('abort',abort);
  let late=false;
  const timer=setTimeout(()=>{late=true;abort()},WAIT_MS);
  let res,text;
  try{res=await request(url,{cache:'no-store',...init,signal:stop.signal});text=await res.text()}
  catch(e){
   if(signal?.aborted)throw e;
   if(late)throw new RemoteError('UNAVAILABLE');
   throw new RemoteError(online()?'BLOCKED':'NO_NETWORK',{host:new URL(url,base).host});
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  try{return {status:res.status,body:JSON.parse(text)}}catch{throw new RemoteError('UNAVAILABLE')}
 }

 async function signIn(){
  const me=await send('/api/auth/me',{});
  if(me.status!==200)throw new RemoteError('UNAVAILABLE');
  const id=me.body?.user?.id;
  if(id==null)throw new RemoteError('SIGN_IN');
  if(accountId!==null&&accountId!==String(id))throw new RemoteError('ACCOUNT_CHANGED');
  const {status,body}=await send('/api/web/agent-session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  if(status===200&&body?.token&&body.backend){accountId=String(id);token=body.token;backend=body.backend;return}
  // Signed in here, yet no token for this session: sending the person to the sign-in page would only bounce back.
  if(status===401)throw new RemoteError('SIGN_IN_AGAIN');
  if(status===403&&body?.error==='phone_binding_required')throw new RemoteError('PHONE');
  if(status===404)throw new RemoteError('REMOTE_DISABLED');
  throw new RemoteError('UNAVAILABLE');
 }

 /** `init()` is called again for a second try, so that a signed request gets a fresh signature. */
 async function cloud(path,init,signal){
  for(let again=false;;again=true){
   if(!token)await (signingIn??=signIn().finally(()=>{signingIn=null}));
   const used=token,given=await init();
   const {status,body}=await send(backend+path,{credentials:'omit',...given,headers:{'X-Session-Id':used,...given.headers}},signal);
   if(status!==401&&body?.code!==4010){if(status>=500)throw new RemoteError('UNAVAILABLE');return body}
   if(token===used)token=null;
   if(again)throw new RemoteError('SIGN_IN_AGAIN');
  }
 }

 async function call(deviceId,action,params,signal){
  const body=await cloud('/api/mobile/workbench/call',async()=>({method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({deviceId,action,params:typeof params==='function'?await params():params})}),signal);
  if(body?.code!==0||!body.data)throw new RemoteError(body?.kind||'FAILED');
  const {desktopStatus,deviceName,lastSeenAt}=body.data;
  if(desktopStatus!=='ONLINE')throw new RemoteError(desktopStatus||'FAILED',{name:deviceName,lastSeenAt});
  return body.data;
 }

 return {
  get accountId(){return accountId},
  forget(){token=null},
  async devices(signal){
   const rows=await cloud('/api/mobile/devices',async()=>({}),signal);
   if(!Array.isArray(rows))throw new RemoteError('UNAVAILABLE');
   return rows.map(({deviceId,deviceName,online})=>({deviceId,name:deviceName||'',online:online===true}));
  },
  call,
  /** One signed action; the computer checks the signature before it answers. */
  read(key,deviceId,action,given,signal){
   const body=JSON.stringify(given);
   return call(deviceId,action,()=>signRequest({key,deviceId,action,body}),signal);
  },
 };
}
