// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A usage receipt that has arrived is never lost. Delivered text or a tool call: charged exactly the receipt, once.
 * Nothing delivered: not charged, hold returned, recorded as our cost. No receipt: refunded after 15 minutes, as before.
 * Run in an empty directory. Synthetic data, every network call is mocked.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
assert.ok(!fs.existsSync('data')&&!fs.existsSync('package.json'),'Use a fresh temporary cwd');
const IMAGE='qwen-image-3.0',MODEL='qwen3.8-max';
for(const f of ['authorized.json','available.json'])fs.writeFileSync(f,JSON.stringify({workspaceId:'ws-test',models:[MODEL,IMAGE]}));
fs.mkdirSync('data');fs.writeFileSync('data/users.json','[]');
fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1.2}));
Object.assign(process.env,{NEXT_PUBLIC_AWD_SITE:'cn',NODE_ENV:'production',DASHSCOPE_API_KEY:'synthetic',BAILIAN_BASE_URL:'https://ws-test.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
  BAILIAN_AUTHORIZED_MODELS_FILE:process.cwd()+'/authorized.json',BAILIAN_AVAILABLE_MODELS_FILE:process.cwd()+'/available.json',AWD_KEY_ENCRYPTION_SECRET:'synthetic-platform-encryption'});
const {getDb,withTransaction,closeDb}=await import('@/lib/db');
const {grantCredits,getBalance}=await import('@/lib/credits');
const {generateApiKey}=await import('@/lib/api-keys');
const {issueRuntimeToken}=await import('@/lib/platform-ai/auth');
const {requestRow,recoverPending,saveReceipt,settleCostCny}=await import('@/lib/platform-ai/billing');
const {connectPostpaidSkill}=await import('@/lib/platform-ai/postpaid-skill');
const {POST:chat}=await import('@/app/api/account/ai/v1/chat/completions/route');
const {NextRequest}=await import('next/server');
const price=(type:string,amount:number)=>({type,price:String(amount),price_unit:'每百万tokens',time_band:'standard'});
const raw={model:MODEL,name:'Synthetic',capabilities:['TG','Reasoning'],features:['function-calling'],inference_metadata:{request_modality:['Text'],response_modality:['Text']},model_info:{context_window:1000000,max_input_tokens:991808,max_output_tokens:131072},
  prices:[{range_name:'Default',prices:[price('input_token',10),price('output_token',30),price('input_token_cache',0.5)]}]};
let reply:()=>Response;
globalThis.fetch=async resource=>{const url=String(resource);assert.ok(url.startsWith('https://ws-test.cn-beijing.maas.aliyuncs.com/')||url==='https://openrouter.ai/api/v1/chat/completions','Unexpected network blocked');
  return url.includes('/api/v1/models')?Response.json({success:true,output:{total:1,models:[raw]}}):reply();};
// 1,000 input and 200 output tokens: 0.016 yuan, x 1.2 = 1.92 fen: 1 fen now, 0.92 carried
const usage={prompt_tokens:1000,completion_tokens:200},text={choices:[{delta:{content:'OK'}}]},tool={choices:[{delta:{tool_calls:[{index:0,id:'c1',type:'function',function:{name:'f',arguments:'{}'}}]}}]},thought={choices:[{delta:{reasoning_content:'hm'}}]};
const receipt={choices:[],usage},failure={error:{message:'internal error'}},DONE='[DONE]';
const frames=(...parts:(object|string)[])=>parts.map(p=>`data: ${typeof p==='string'?p:JSON.stringify(p)}\n\n`).join('');
const stream=(...parts:(object|string)[])=>()=>new Response(frames(...parts),{headers:{'Content-Type':'text/event-stream'}});
/** The connection breaks after these frames have been read. */
const broken=(...parts:(object|string)[])=>()=>{let sent=false;return new Response(new ReadableStream({pull(c){if(sent)c.error(new Error('connection_lost'));else{sent=true;c.enqueue(new TextEncoder().encode(frames(...parts)));}}}),{headers:{'Content-Type':'text/event-stream'}});};
function user(){const id=randomUUID(),users=JSON.parse(fs.readFileSync('data/users.json','utf8'));users.push({id,username:id,displayName:'T',passwordHash:'unused',createdAt:new Date().toISOString()});fs.writeFileSync('data/users.json',JSON.stringify(users));
  withTransaction(db=>grantCredits(db,{userId:id,pool:'topup',amountCents:10000,ledgerKind:'recharge'}));const key=generateApiKey(id).key!.plaintextKey;
  return {id,token:issueRuntimeToken(id,new NextRequest('https://www.aiworkdeck.com/api/account/ai-key',{method:'POST',headers:{Authorization:`Bearer ${key}`}}))};}
type User=ReturnType<typeof user>;
const send=(u:User,id:string,streamed=true,signal?:AbortSignal)=>chat(new Request('https://www.aiworkdeck.com/api/account/ai/v1/chat/completions',{method:'POST',signal,headers:{Authorization:`Bearer ${u.token}`,'Content-Type':'application/json','X-Request-Id':id},
  body:JSON.stringify({model:MODEL,messages:[{role:'user',content:'x'.repeat(1000)}],max_tokens:500,stream:streamed})}));
const carried=(u:User)=>(getDb().prepare("SELECT carryCents c FROM ai_charge_carry WHERE userId=? AND payer='wallet'").get(u.id) as {c:string}|undefined)?.c;
const audit=(id:string)=>(getDb().prepare("SELECT detail FROM admin_audit WHERE action='platform_ai_cost_absorbed'").all() as {detail:string}[]).map(r=>JSON.parse(r.detail)).filter(d=>d.requestId===id);
const age=(id:string)=>getDb().prepare('UPDATE platform_ai_request SET createdAt=? WHERE requestId=?').run(new Date(Date.now()-16*60_000).toISOString(),id);
const settledOnce=(u:User,id:string)=>{const row=requestRow(u.id,id)!;assert.equal(row.state,'settled');assert.deepEqual(JSON.parse(row.usageJson!),usage);assert.equal(row.costCny,0.016);assert.equal(row.chargeExact,'1.92');assert.equal(row.chargedCents,1);
  assert.equal(getBalance(u.id),9999);assert.equal(carried(u),'0.92');assert.equal(audit(id).length,0);
  age(id);recoverPending();settleCostCny(u.id,id,0.016,usage);assert.equal(getBalance(u.id),9999,'recovery and a repeated settlement charge nothing more');assert.equal(carried(u),'0.92');};
const ourCost=(u:User,id:string,reason='nothing_delivered',cost:number|null=0.016,kept:object=usage)=>{const row=requestRow(u.id,id)!;assert.equal(row.state,'released');assert.equal(row.errorCode,reason);assert.equal(row.chargedCents,0);assert.equal(row.costCny,cost);assert.deepEqual(JSON.parse(row.usageJson!),kept);
  assert.equal(getBalance(u.id),10000,'hold returned');assert.equal(carried(u),undefined);
  assert.deepEqual(audit(id).map(d=>[d.reason,d.costCny,d.usage]),[[reason,cost,kept]]);
  age(id);recoverPending();assert.throws(()=>settleCostCny(u.id,id,0.016,usage),/uncertain_request/);assert.equal(getBalance(u.id),10000);assert.equal(audit(id).length,1);};
let failed=0,counted=0;
const check=async(name:string,fn:(u:User,id:string)=>unknown)=>{counted++;try{await fn(user(),randomUUID());console.log('OK  ',name);}catch(e){failed++;console.log('FAIL',name,'|',(e as Error).message.split('\n').slice(0,4).join(' '));}};
const run=async(u:User,id:string,r:()=>Response,streamed=true)=>{reply=r;const response=await send(u,id,streamed);return {status:response.status,body:await response.text()};};

await check('no [DONE], answer text received: charged once',async(u,id)=>{const r=await run(u,id,stream(text,receipt));settledOnce(u,id);assert.match(r.body,/upstream_failed/);});
await check('no [DONE], but the model said it had finished: charged once, no error shown',async(u,id)=>{const r=await run(u,id,stream({choices:[{delta:{content:'OK'},finish_reason:'stop'}]},receipt));settledOnce(u,id);assert.doesNotMatch(r.body,/error/);assert.equal(r.body.match(/\[DONE\]/g)!.length,1);});
await check('no [DONE], only a tool call received: charged once',async(u,id)=>{await run(u,id,stream(tool,receipt));settledOnce(u,id);});
await check('no [DONE], nothing received: our cost',async(u,id)=>{await run(u,id,stream(receipt));ourCost(u,id);});
await check('no [DONE], only thinking received: our cost',async(u,id)=>{await run(u,id,stream(thought,receipt));ourCost(u,id);});
await check('read error after the receipt, answer text received: charged once',async(u,id)=>{const r=await run(u,id,broken(text,receipt));settledOnce(u,id);assert.match(r.body,/upstream_failed/);});
await check('read error after the receipt, nothing received: our cost',async(u,id)=>{await run(u,id,broken(receipt));ourCost(u,id);});
await check('error frame after the receipt, answer text received: charged once',async(u,id)=>{const r=await run(u,id,stream(text,receipt,failure,DONE));settledOnce(u,id);assert.match(r.body,/upstream_failed/);});
await check('error frame that carries the receipt, answer text received: charged once',async(u,id)=>{await run(u,id,stream(text,{...failure,usage},DONE));settledOnce(u,id);});
await check('error frame that carries the receipt, nothing received: our cost',async(u,id)=>{await run(u,id,stream({...failure,usage},DONE));ourCost(u,id);});
await check('the user left before any text and the stream then broke: our cost',async(u,id)=>{
  let go!:()=>void;const gone=new Promise<void>(r=>go=r);
  reply=()=>new Response(new ReadableStream({async start(c){await gone;c.enqueue(new TextEncoder().encode(frames(text,receipt)));c.close();}}));
  const response=await send(u,id);await response.body!.cancel();go();
  for(let i=0;i<200&&requestRow(u.id,id)!.state==='submitted';i++)await new Promise(r=>setTimeout(r,5));ourCost(u,id);});
await check('the user left before any text and the stream then finished normally: our cost',async(u,id)=>{
  let go!:()=>void;const gone=new Promise<void>(r=>go=r);
  reply=()=>new Response(new ReadableStream({async start(c){await gone;c.enqueue(new TextEncoder().encode(frames(text,receipt,DONE)));c.close();}}));
  const response=await send(u,id);await response.body!.cancel();go();
  for(let i=0;i<200&&requestRow(u.id,id)!.state==='submitted';i++)await new Promise(r=>setTimeout(r,5));ourCost(u,id);});
await check('the user left before a reply in one piece was ready: our cost',async(u,id)=>{
  const gone=new AbortController();reply=()=>{gone.abort();return Response.json({choices:[{message:{role:'assistant',content:'OK'}}],usage});};
  await send(u,id,false,gone.signal);ourCost(u,id);});
await check('a finished reply without text stays charged, with and without [DONE]',async(u,id)=>{
  const finish={choices:[{delta:{},finish_reason:'stop'}]};await run(u,id,stream(finish,receipt,DONE));settledOnce(u,id);
  const v=user(),other=randomUUID();await run(v,other,stream(finish,receipt));settledOnce(v,other);});
await check('the connection breaks inside an event: the event is closed first, so the answer and the error both arrive',async(u,id)=>{
  let sent=0;const parts=[frames(receipt)+`data: ${JSON.stringify(text)}\n`];
  const r=await run(u,id,()=>new Response(new ReadableStream({pull(c){if(sent<parts.length)c.enqueue(new TextEncoder().encode(parts[sent++]));else c.error(new Error('connection_lost'));}})));
  settledOnce(u,id);const events=r.body.split('\n\n').filter(e=>e.trim()&&!e.startsWith(':'));
  for(const e of events){const data=e.split('\n').filter(l=>l.startsWith('data:'));assert.equal(data.length,1,'one data line per event: '+e);if(!data[0].includes('[DONE]'))JSON.parse(data[0].slice(5));}});
for(const status of [500,503,400,429])for(const streamed of [true,false])
  await check(`HTTP ${status} with usage, ${streamed?'stream':'one piece'}: our cost`,async(u,id)=>{const r=await run(u,id,()=>Response.json({...failure,usage},{status}),streamed);assert.ok(r.status>=400);ourCost(u,id);});
await check('HTTP errors without a priced receipt behave as before',async(u,id)=>{
  await run(u,id,()=>Response.json(failure,{status:400}));assert.equal(requestRow(u.id,id)!.state,'released');assert.equal(getBalance(u.id),10000);assert.equal(audit(id).length,0);
  for(const none of [{prompt_tokens:0,completion_tokens:0},{prompt_tokens:'x'}]){const n=randomUUID();await run(u,n,()=>Response.json({...failure,usage:none},{status:400}));assert.equal(requestRow(u.id,n)!.state,'released');assert.equal(getBalance(u.id),10000);assert.equal(audit(n).length,0);}
  const five=randomUUID();await run(u,five,()=>Response.json(failure,{status:500}));assert.equal(requestRow(u.id,five)!.state,'usage_pending');age(five);recoverPending();assert.equal(getBalance(u.id),10000);});
/** Runs `between` right after recovery has read its list of old calls, as a second server process could. */
const during=(between:()=>void,fn:()=>void)=>{const db=getDb(),prepare=db.prepare;let done=false;
  (db as any).prepare=function(sql:string){const st=prepare.call(db,sql);if(done||!/^SELECT[^]*createdAt<\?/.test(sql))return st;
    return new Proxy(st,{get:(t,k)=>k==='all'?(...a:unknown[])=>{const rows=(t as any).all(...a);if(!done){done=true;between();}return rows;}:typeof (t as any)[k]==='function'?(t as any)[k].bind(t):(t as any)[k]});};
  try{fn();}finally{(db as any).prepare=prepare;}assert.ok(done,'the interleaving happened');};
const openCall=async(u:User,id:string)=>{let end!:()=>void;const wait=new Promise<void>(r=>end=r);reply=()=>new Response(new ReadableStream({async start(c){await wait;c.close();}}));const response=await send(u,id);age(id);return async()=>{end();await response.text();};};
await check('a receipt that arrives while recovery runs is charged, not refunded',async(u,id)=>{
  const end=await openCall(u,id);during(()=>saveReceipt(u.id,id,usage,0.016,true),()=>recoverPending());settledOnce(u,id);await end();settledOnce(u,id);});
await check('recovery uses the newest receipt and never forgets that text was delivered',async(u,id)=>{
  const end=await openCall(u,id);saveReceipt(u.id,id,{prompt_tokens:10,completion_tokens:1},0.00013,false);
  during(()=>{saveReceipt(u.id,id,{prompt_tokens:900,completion_tokens:100},0.012,true);saveReceipt(u.id,id,usage,0.016,false);},()=>recoverPending());settledOnce(u,id);await end();settledOnce(u,id);});
await check('a receipt above the hold: not charged beyond it, kept, refunded by recovery, as before',async(u,id)=>{
  const huge={prompt_tokens:900000,completion_tokens:10000};await run(u,id,stream(text,{choices:[],usage:huge},DONE));
  let row=requestRow(u.id,id)!;assert.equal(row.state,'usage_pending');assert.equal(row.errorCode,'cost_cap_exceeded');assert.deepEqual(JSON.parse(row.usageJson!),huge);
  age(id);recoverPending();row=requestRow(u.id,id)!;assert.equal(row.state,'refunded_pending');assert.equal(getBalance(u.id),10000);assert.equal(audit(id).length,0);assert.equal(row.costCny,9.3);});
await check('a running total is saved at once when it comes without text',async(u,id)=>{
  let end!:()=>void;const wait=new Promise<void>(r=>end=r);
  reply=()=>new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode(frames({...text,usage:{prompt_tokens:1000,completion_tokens:1}},receipt)));await wait;c.close();}}));
  const response=await send(u,id),reader=response.body!.getReader();let seen='';while(!seen.includes('"completion_tokens":200'))seen+=new TextDecoder().decode((await reader.read()).value);
  assert.deepEqual(JSON.parse(requestRow(u.id,id)!.usageJson!),usage);end();while(!(await reader.read()).done);settledOnce(u,id);});
await check('reply in one piece with error and usage: our cost, error returned',async(u,id)=>{const r=await run(u,id,()=>Response.json({...failure,usage}),false);assert.equal(r.status,502);ourCost(u,id);});
await check('reply in one piece with usage but no answer: our cost',async(u,id)=>{const r=await run(u,id,()=>Response.json({usage}),false);assert.equal(r.status,502);ourCost(u,id);});
for(const field of ['cache_creation_tokens','cache_write_tokens','cache_creation_input_tokens'])for(const streamed of [true,false])
  await check(`cache write under ${field}, ${streamed?'stream':'one piece'}: kept, flagged, not charged, answer delivered`,async(u,id)=>{
    const written={...usage,prompt_tokens_details:{[field]:500}};
    const r=await run(u,id,streamed?stream(text,{choices:[],usage:written},DONE):()=>Response.json({choices:[{message:{role:'assistant',content:'OK'}}],usage:written}),streamed);
    assert.equal(r.status,200);assert.match(r.body,/OK/);assert.doesNotMatch(r.body,/"error"/);ourCost(u,id,'cache_write_receipt',null,written);});
await check('the receipt is in the database as soon as it arrives; if the server stops there, recovery charges it once',async(u,id)=>{
  let end!:()=>void;const wait=new Promise<void>(r=>end=r);
  reply=()=>new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode(frames(text,receipt)));await wait;c.enqueue(new TextEncoder().encode(frames(DONE)));c.close();}}));
  const response=await send(u,id),reader=response.body!.getReader();let seen='';while(!seen.includes('prompt_tokens'))seen+=new TextDecoder().decode((await reader.read()).value);
  try{const row=requestRow(u.id,id)!;assert.equal(row.state,'submitted');assert.deepEqual(JSON.parse(row.usageJson??'null'),usage);
    age(id);recoverPending();settledOnce(u,id);}
  finally{end();}
  while(!(await reader.read()).done);settledOnce(u,id);});
await check('the same with nothing received: recovery records our cost once',async(u,id)=>{
  let end!:()=>void;const wait=new Promise<void>(r=>end=r);
  reply=()=>new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode(frames(receipt)));await wait;c.close();}}));
  const response=await send(u,id),reader=response.body!.getReader();let seen='';while(!seen.includes('prompt_tokens'))seen+=new TextDecoder().decode((await reader.read()).value);
  age(id);recoverPending();end();while(!(await reader.read()).done);ourCost(u,id);});
await check('a receipt after the refund is kept but never charged',async(u,id)=>{
  let go!:()=>void;const wait=new Promise<void>(r=>go=r);
  reply=()=>new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode(frames(text)));await wait;c.enqueue(new TextEncoder().encode(frames(receipt,DONE)));c.close();}}));
  const response=await send(u,id);age(id);recoverPending();assert.equal(requestRow(u.id,id)!.state,'refunded_pending');assert.equal(getBalance(u.id),10000);
  go();await response.text();const row=requestRow(u.id,id)!;assert.equal(row.state,'refunded_pending');assert.equal(getBalance(u.id),10000);assert.deepEqual(JSON.parse(row.usageJson??'null'),usage);assert.equal(row.costCny,0.016);});
await check('no receipt at all: refunded after 15 minutes, as before',async(u,id)=>{
  const r=await run(u,id,stream(text));assert.match(r.body,/usage_pending/);assert.equal(requestRow(u.id,id)!.state,'usage_pending');assert.ok(getBalance(u.id)<10000);
  recoverPending();assert.ok(getBalance(u.id)<10000,'not before 15 minutes');age(id);recoverPending();assert.equal(requestRow(u.id,id)!.state,'refunded_pending');assert.equal(getBalance(u.id),10000);});
await check('a normal answer and a stop after some text are charged as before',async(u,id)=>{
  await run(u,id,stream(text,receipt,DONE));settledOnce(u,id);
  const v=user(),stopped=randomUUID();let go!:()=>void;const wait=new Promise<void>(r=>go=r);
  reply=()=>new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode(frames(text)));await wait;c.enqueue(new TextEncoder().encode(frames(receipt,DONE)));c.close();}}));
  const reader=(await send(v,stopped)).body!.getReader();await reader.read();await reader.cancel();go();
  for(let i=0;i<200&&requestRow(v.id,stopped)!.state==='submitted';i++)await new Promise(r=>setTimeout(r,5));settledOnce(v,stopped);});
// Paid Skill writing uses the same ledger.
const skill=async(u:User,r:()=>Response,international=false,leave=false)=>{reply=r;const result=await connectPostpaidSkill({userId:u.id,apiKey:'unused',model:MODEL,messages:[{role:'user',content:'x'.repeat(1000)}],maxTokens:500,temperature:0.3,timeoutMs:5000,origin:'https://www.aiworkdeck.com'},international);
  const id=(getDb().prepare('SELECT requestId r FROM platform_ai_request WHERE userId=?').get(u.id) as {r:string}).r;if(!result.ok)return {id,body:result.error,bill:()=>{throw new Error('no bill');}};
  if(leave){await result.res.body!.cancel();for(let i=0;i<200&&requestRow(u.id,id)!.state==='submitted';i++)await new Promise(x=>setTimeout(x,5));return {id,body:'',bill:()=>result.billing!()};}
  return {id,body:await result.res.text(),bill:()=>result.billing!()};};
for(const international of [false,true]){
  // OpenRouter reports the cost in USD; at the test rate of 10 it is the same 0.016 yuan.
  const site=international?'international':'mainland',paid=international?{...usage,cost:0.0016}:usage,last={choices:[],usage:paid};
  const once=(u:User,id:string)=>{const row=requestRow(u.id,id)!;assert.equal(row.state,'settled');assert.deepEqual(JSON.parse(row.usageJson!),paid);assert.equal(row.chargeExact,'1.92');assert.equal(getBalance(u.id),9999);age(id);recoverPending();assert.equal(getBalance(u.id),9999);};
  await check(`paid Skill (${site}), no [DONE], text received: charged once and shown on the bill`,async u=>{const r=await skill(u,stream(text,last),international);once(u,r.id);assert.deepEqual(r.bill(),{costCents:2,charged:true,balanceCents:9999});});
  await check(`paid Skill (${site}), error frame, nothing received: our cost, bill says not charged`,async u=>{const r=await skill(u,stream({...failure,usage:paid},DONE),international);ourCost(u,r.id,'nothing_delivered',0.016,paid);assert.deepEqual(r.bill(),{costCents:0,charged:false,balanceCents:10000});});
  await check(`paid Skill (${site}), page left before any text, normal end: our cost`,async u=>{let go!:()=>void;const gone=new Promise<void>(x=>go=x);setTimeout(()=>go(),50);
    const r=await skill(u,()=>new Response(new ReadableStream({async start(c){await gone;c.enqueue(new TextEncoder().encode(frames(text,last,DONE)));c.close();}})),international,true);ourCost(u,r.id,'nothing_delivered',0.016,paid);});
  await check(`paid Skill (${site}), HTTP 500 with usage: our cost`,async u=>{const r=await skill(u,()=>Response.json({...failure,usage:paid},{status:500}),international);ourCost(u,r.id,'nothing_delivered',0.016,paid);});
}
closeDb();
if(failed){console.log(`FAILED ${failed} of ${counted}`);process.exit(1);}
console.log(`PASS ${counted} lost-receipt checks; synthetic data only`);
