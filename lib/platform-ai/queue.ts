// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from '../db';
import { IMAGE_MODEL } from './images-billing';
/**
 * Requests above the limits wait here for their turn instead of being refused. A waiting request holds nothing: no reservation, no row,
 * no transaction. The open rows in platform_ai_request stay the authority on what is running (reserveCostCny checks them again), so a
 * restart leaves no trace of the queue. One Next process serves each site; pictures and text wait in separate lanes.
 */
export type Lane='text'|'image';
/**
 * own/total: requests running at once, per user and per site. waitMs: the longest a request may spend queuing plus backing off; the desktop
 * and nginx give up after 300 s, a picture takes up to about 100 s and a text about 50 s. gapMs: time between two submissions.
 * retryMs: pauses before resending what the supplier refused with a 429.
 * Pictures: Bailian accepts 20 qwen-image-3.0 submissions a minute per account, may apply that by the second (one every 3 s), and has no
 * limit on synchronous calls in progress (https://help.aliyun.com/zh/model-studio/rate-limit, read 2026-12-25). The desktop sends 8 at a
 * time.
 */
export const LANES:Record<Lane,{own:number;total:number;waitMs:number;gapMs:number;retryMs:number[]}>={
  text:{own:4,total:32,waitMs:90_000,gapMs:0,retryMs:[2_000,5_000,10_000]},
  image:{own:8,total:24,waitMs:120_000,gapMs:3_200,retryMs:[5_000,15_000,30_000,30_000]},
};
/** What may wait at once: perUser, total and totalBytes in each lane, perUserBytes in both. Waiting bodies stay in memory. */
export const QUEUE_LIMITS={perUser:16,perUserBytes:96_000_000,total:100,totalBytes:256_000_000,pollMs:200};
/** The 429 codes that mean "too many requests", refused before any work (https://help.aliyun.com/zh/model-studio/error-code, read 2026-12-25).
 * Not among them: throttling.data_inspection (the output may exist already) and the codes for unpaid bills. */
const REFUSED_CODES=new Set(['throttling','throttling.ratequota','throttling.burstrate','throttling.allocationquota','throttling.concurrency','throttling.serviceoverloaded',
  'throttling.resourceexhausted','limitrequests','limit_requests','limit_burst_rate','resourceexhausted','insufficient_quota']);
export const laneOf=(modelId:string):Lane=>modelId===IMAGE_MODEL?'image':'text';
const OPEN="state IN ('reserved','submitted','usage_pending')";
/** Requests running now in one lane, by user. */
export function runningIn(lane:Lane):{total:number;own:(userId:string)=>number} {
  const rows=getDb().prepare(`SELECT userId,COUNT(*) n FROM platform_ai_request WHERE ${OPEN} AND model${lane==='image'?'=':'<>'}? GROUP BY userId`).all(IMAGE_MODEL) as {userId:string;n:number}[];
  const own=new Map(rows.map(r=>[r.userId,r.n]));
  return {total:rows.reduce((sum,r)=>sum+r.n,0),own:userId=>own.get(userId)??0};
}
interface Waiter { seq:number; userId:string; lane:Lane; bytes:number; resend:boolean; grant:()=>void }
interface State { seq:number; waiting:Waiter[]; ids:Map<string,string>; holds:Map<number,{userId:string;lane:Lane;slot:number}>; nextStart:Record<Lane,number>; timer?:ReturnType<typeof setTimeout> }
// On globalThis: every route is its own bundle with its own module instances.
const stateKey=Symbol.for('awd.platform-ai.queue');
const state:State=((globalThis as unknown as Record<symbol,State|undefined>)[stateKey]??={seq:0,waiting:[],ids:new Map(),holds:new Map(),nextStart:{text:0,image:0}});
export const queueSize=()=>state.waiting.length+state.holds.size;
/** Grants turns in order of arrival. A user at their own limit is passed over, so the others do not wait for them. */
function pump() {
  if(state.timer){clearTimeout(state.timer);state.timer=undefined;}
  try {
    for(const lane of ['text','image'] as const) {
      const {own,total,gapMs}=LANES[lane],waiting=state.waiting.filter(w=>w.lane===lane);
      if(!waiting.length||Date.now()<state.nextStart[lane])continue;
      const running=runningIn(lane),held=[...state.holds.values()].filter(h=>h.lane===lane);
      let all=running.total+held.length;
      for(const w of waiting) {
        // A resend already has its row, and is counted there.
        if(!w.resend) {
          if(all>=total||running.own(w.userId)+[...state.holds.values()].filter(h=>h.lane===lane&&h.userId===w.userId).length>=own)continue;
          all++;state.holds.set(w.seq,{userId:w.userId,lane,slot:gapMs?Date.now()+gapMs:0});
        }
        state.waiting.splice(state.waiting.indexOf(w),1);
        w.grant();
        if(gapMs){state.nextStart[lane]=state.holds.get(w.seq)?.slot??Date.now()+gapMs;break;}
      }
    }
  } catch(e) {console.warn(`[platform-ai] queue check failed, trying again: ${e instanceof Error?e.message:'unknown'}`);}
  if(state.waiting.length)state.timer=setTimeout(pump,QUEUE_LIMITS.pollMs);
}
/** Only for a request that has to wait: one with a free place runs, however full the queue is. */
function tooMany(waiter:Waiter):boolean {
  const lane=state.waiting.filter(w=>w.lane===waiter.lane),own=state.waiting.filter(w=>w.userId===waiter.userId),size=(list:Waiter[])=>list.reduce((sum,w)=>sum+w.bytes,0);
  return own.filter(w=>w.lane===waiter.lane).length>QUEUE_LIMITS.perUser||lane.length>QUEUE_LIMITS.total
    ||own.length>1&&size(own)>QUEUE_LIMITS.perUserBytes||lane.length>1&&size(lane)>QUEUE_LIMITS.totalBytes;
}
function wait(entry:Omit<Waiter,'grant'>,deadline:number,signal:AbortSignal,first=false):Promise<void> {
  return new Promise((resolve,reject)=>{
    const finish=(end:()=>void)=>{clearTimeout(timer);signal.removeEventListener('abort',leave);end();};
    const waiter:Waiter={...entry,grant:()=>finish(resolve)};
    const stop=()=>{const at=state.waiting.indexOf(waiter);if(at>=0)state.waiting.splice(at,1);finish(()=>reject(new Error('busy')));};
    const leave=()=>stop();
    const timer=setTimeout(()=>{console.warn(`[platform-ai] no free turn in time lane=${entry.lane} waiting=${state.waiting.length}`);stop();},Math.max(0,deadline-Date.now()));
    if(signal.aborted){stop();return;}
    signal.addEventListener('abort',leave,{once:true});
    const next=state.waiting.findIndex(w=>w.seq>waiter.seq);
    state.waiting.splice(next<0?state.waiting.length:next,0,waiter);
    pump();
    if(first&&state.waiting.includes(waiter)&&tooMany(waiter)){console.warn(`[platform-ai] queue full lane=${entry.lane} waiting=${state.waiting.length}`);stop();}
  });
}
export interface Turn { seq:number; userId:string; lane:Lane; deadline:number; signal:AbortSignal }
/**
 * Waits for a free place, then runs `reserve`, which must make the reservation. If another process took the place meanwhile (`busy`), the
 * request keeps its position and waits on. Rejects with `busy` when the wait is over, the queue is full or the client has gone.
 */
export async function reserveInTurn(o:{userId:string;id:string;hash:string;lane:Lane;bytes:number;signal:AbortSignal},reserve:()=>Promise<void>):Promise<Turn> {
  const {userId,lane,bytes,signal}=o,key=`${userId}\n${o.id}`;
  if(state.ids.has(key))throw new Error(state.ids.get(key)===o.hash?'request_already_submitted':'request_id_conflict');
  const turn:Turn={seq:++state.seq,userId,lane,deadline:Date.now()+LANES[lane].waitMs,signal};
  state.ids.set(key,o.hash);
  try {
    for(let first=true;;first=false) {
      await wait({seq:turn.seq,userId,lane,bytes,resend:false},turn.deadline,signal,first);
      const slot=state.holds.get(turn.seq)!.slot;
      try{await reserve();state.holds.delete(turn.seq);return turn;}
      catch(e){
        state.holds.delete(turn.seq);
        // Nothing was submitted, so the next one need not wait for it (unless a pause has been set meanwhile).
        if(state.nextStart[lane]===slot)state.nextStart[lane]=0;
        pump();
        if(!(e instanceof Error&&e.message==='busy')||signal.aborted)throw e;
      }
      await new Promise(r=>setTimeout(r,QUEUE_LIMITS.pollMs));
    }
  } finally {state.ids.delete(key);}
}
/** Refused for too many requests, without usage: no work was done. Anything else may have cost something, or will not pass by itself. */
async function refusedUnbilled(response:Response):Promise<{refused:boolean;code:string;response:Response}> {
  const chunks:Uint8Array[]=[],reader=response.body?.getReader();let bytes=0;
  if(reader)try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>65_536)break;chunks.push(part.value);}}
  catch{bytes=Infinity;}
  finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
  const text=Buffer.concat(chunks).toString('utf8');let refused=false,code='none';
  if(bytes<=65_536)try{const value=JSON.parse(text),error=value?.error||value;if(/^[\w.-]{1,64}$/.test(error.code))code=error.code;refused=!value.usage&&!error.usage&&REFUSED_CODES.has(code.toLowerCase());}catch{/* unknown: not resent */}
  return {refused,code,response:new Response(text,{status:response.status,headers:response.headers.get('content-type')?{'Content-Type':response.headers.get('content-type')!}:{}})};
}
/**
 * Sends the reserved request. Only a refusal that certainly cost nothing is sent again, within the same time limit as the queue. The last
 * answer is returned; when the client leaves during a pause that is the refusal, so the caller gives the reservation back.
 */
export async function sendInTurn(turn:Turn,send:()=>Promise<Response>):Promise<Response> {
  const {lane}=turn;
  for(let attempt=0;;attempt++) {
    const answer=await send();
    if(answer.status!==429)return answer;
    const {refused,code,response}=await refusedUnbilled(answer),pause=LANES[lane].retryMs[attempt];
    const again=refused&&pause!==undefined&&!turn.signal.aborted&&Date.now()+pause<turn.deadline;
    console.warn(`[platform-ai] supplier refused with 429 lane=${lane} code=${code} attempt=${attempt+1} ${again?`again in ${pause} ms`:'giving up'}`);
    if(!again)return response;
    // The picture limit is one for the whole site: nobody submits for a moment. The longer pauses are this request's own.
    if(lane==='image')state.nextStart.image=Math.max(state.nextStart.image,Date.now()+LANES.image.retryMs[0]);
    await pauseFor(pause*(0.8+Math.random()*0.4),turn.signal);
    try{await wait({seq:turn.seq,userId:turn.userId,lane,bytes:0,resend:true},turn.deadline,turn.signal);}catch{return response;}
  }
}
function pauseFor(ms:number,signal:AbortSignal):Promise<void> {
  return new Promise(resolve=>{
    const end=()=>{clearTimeout(timer);signal.removeEventListener('abort',end);resolve();};
    const timer=setTimeout(end,ms);
    if(signal.aborted)end();else signal.addEventListener('abort',end,{once:true});
  });
}
