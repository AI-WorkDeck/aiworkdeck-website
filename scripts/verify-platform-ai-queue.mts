// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Requests above the limits wait for their turn. Execute from an empty cwd. The supplier, accounts and money are synthetic. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import sharp from 'sharp';
assert(!fs.existsSync('package.json')&&!fs.existsSync('data'),'Use a new empty directory');
Object.assign(process.env,{NEXT_PUBLIC_AWD_SITE:'cn',DASHSCOPE_API_KEY:'synthetic-key',BAILIAN_WORKSPACE_ID:'ws-test',BAILIAN_BASE_URL:'https://ws-test.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
  AWD_KEY_ENCRYPTION_SECRET:'synthetic-test-secret',BAILIAN_AUTHORIZED_MODELS_FILE:'data/models.json',BAILIAN_AVAILABLE_MODELS_FILE:'data/models.json'});
fs.mkdirSync('data');
fs.writeFileSync('data/models.json',JSON.stringify({workspaceId:'ws-test',updatedAt:new Date().toISOString(),models:['qwen-image-3.0','qwen3.8-max']}));
fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:7,marginMultiplier:1.2}));
const names=['deck','other','third','guard','poor'];
fs.writeFileSync('data/users.json',JSON.stringify(names.map(id=>({id,username:id,email:`${id}@test.invalid`,passwordHash:'x:y',displayName:id,createdAt:new Date().toISOString()}))));
const {getDb,withTransaction,closeDb}=await import('@/lib/db');
const {grantCredits,getBalance}=await import('@/lib/credits');
const {requestRow}=await import('@/lib/platform-ai/billing');
const {chatCompletion,gatewayError}=await import('@/lib/platform-ai/proxy');
// Not there before the change: the first check then shows the original failure.
const queue=await import('@/lib/platform-ai/queue').catch(()=>null);
for(const userId of names.filter(n=>n!=='poor'))withTransaction(db=>grantCredits(db,{userId,pool:'topup',amountCents:100_000,ledgerKind:'recharge'}));

// Times are a fiftieth of the real ones; the relations between them are the real ones.
const GAP=40,PICTURE=1600,TEXT=250;
if(queue) {
  assert.deepEqual([queue.LANES.image.gapMs*20>60_000,queue.LANES.image.waitMs+100_000<240_000,queue.LANES.text.waitMs+50_000<240_000],[true,true,true],'20 a minute is kept, and the total stays well below 300 s');
  Object.assign(queue.LANES.image,{gapMs:GAP*2,waitMs:10_000,retryMs:[100,300,600,600]});Object.assign(queue.LANES.text,{waitMs:10_000,retryMs:[40,100,200]});queue.QUEUE_LIMITS.pollMs=10;
}
const png=await sharp({create:{width:2048,height:1152,channels:3,background:'#ff0000'}}).png().toBuffer();
const price=(type:string,amount:string,unit:string)=>({type,price:amount,price_unit:unit,time_band:'standard'});
const imageModel={model:'qwen-image-3.0',capabilities:['IG'],prices:[{range_name:'Default',prices:[['qima_input_1k','0.02'],['qima_input_2k','0.02'],['qima_output_1k','0.18'],['qima_output_2k','0.18']].map(([t,p])=>price(t,p,'每张'))}]};
const textModel={model:'qwen3.8-max',name:'Synthetic',capabilities:['TG'],features:['function-calling'],inference_metadata:{request_modality:['Text'],response_modality:['Text']},model_info:{context_window:1000000,max_input_tokens:991808,max_output_tokens:131072},
  prices:[{range_name:'Default',prices:[price('input_token','10','每百万tokens'),price('output_token','40','每百万tokens')]}]};
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let sent={text:0,image:0},refused=0,running={text:0,image:0},most={text:0,image:0},lastImage=0,refuse:(kind:'text'|'image',n:number)=>Response|undefined=()=>undefined;
let hold:Promise<void>|undefined;
const reset=()=>{sent={text:0,image:0};refused=0;most={text:0,image:0};refuse=()=>undefined;};
const busyBody={code:'Throttling.RateQuota',message:'Requests rate limit exceeded, please try again later.',request_id:'synthetic'};
globalThis.fetch=async(input,init)=>{
  const url=String(input);
  if(url.includes('/api/v1/models'))return Response.json({success:true,output:{total:2,page_no:1,page_size:100,models:url.includes('model=qwen-image')?[imageModel]:[textModel,imageModel]}});
  if(url.startsWith('https://dashscope-a717.oss-accelerate.aliyuncs.com/'))return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png'}});
  const kind=url.endsWith('/multimodal-generation/generation')?'image' as const:'text' as const;
  assert(kind==='image'||url.endsWith('/chat/completions'),`unexpected request ${url}`);
  const own=refuse(kind,++sent[kind]);if(own){refused++;return own;}
  // Bailian spreads the 20 submissions a minute: two at the same moment are one too many.
  if(kind==='image'){const early=Date.now()-lastImage<GAP;if(early){refused++;return Response.json(busyBody,{status:429});}lastImage=Date.now();}
  running[kind]++;most[kind]=Math.max(most[kind],running[kind]);
  await sleep(kind==='image'?PICTURE:TEXT);if(kind==='text')await hold;running[kind]--;
  if(kind==='text') {
    const usage={prompt_tokens:1000,completion_tokens:500};
    return JSON.parse(String(init?.body)).stream?new Response(`data: ${JSON.stringify({choices:[{delta:{content:'Slide'},finish_reason:'stop'}]})}\n\ndata: ${JSON.stringify({choices:[],usage})}\n\ndata: [DONE]\n\n`)
      :Response.json({choices:[{message:{role:'assistant',content:'Slide'}}],usage});
  }
  return Response.json({request_id:'synthetic',usage:{input_image_count:0,input_image_type:'qima_input_2k',output_image_count:1,output_image_type:'qima_output_2k',output_width:2048,output_height:1152},
    output:{choices:[{message:{content:[{image:'https://dashscope-a717.oss-accelerate.aliyuncs.com/synthetic.png?Expires=1'}]}}]}});
};
const textBody=(stream=false)=>({model:'qwen3.8-max',messages:[{role:'user',content:'Write one slide'}],max_tokens:2000,stream});
const imageBody={model:'qwen-image-3.0',modalities:['text','image'],image_config:{aspect_ratio:'16:9',image_size:'2K'},messages:[{role:'user',content:[{type:'text',text:'A red rectangle'}]}]};
/** As the route answers, with a full read of the reply. */
async function call(userId:string,kind:'text'|'image',id:string,o:{signal?:AbortSignal;stream?:boolean;allowed?:()=>boolean;body?:unknown}={}) {
  const request=new Request('https://www.aiworkdeck.com/api/account/ai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','X-Request-Id':id},body:JSON.stringify(o.body??(kind==='image'?imageBody:textBody(o.stream))),signal:o.signal});
  let response:Response;try{response=await chatCompletion(userId,request,globalThis.fetch,o.allowed);}catch(e){response=gatewayError(e,request);}
  return {status:response.status,text:await response.text()};
}
/** The desktop: `width` requests at a time until all are done, nothing is tried twice. */
async function pool<T>(width:number,count:number,job:(n:number)=>Promise<T>):Promise<T[]> {
  const results:T[]=[];let next=0;
  await Promise.all(Array.from({length:Math.min(width,count)},async()=>{while(next<count){const n=next++;results[n]=await job(n);}}));
  return results;
}
const rows=(userId:string,prefix:string)=>getDb().prepare('SELECT * FROM platform_ai_request WHERE userId=? AND requestId LIKE ?').all(userId,`${prefix}%`) as {state:string;chargedCents:number;requestId:string}[];
const open=()=>(getDb().prepare("SELECT COUNT(*) n FROM platform_ai_request WHERE state IN ('reserved','submitted','usage_pending')").get() as {n:number}).n;
const drained=()=>{assert.equal(open(),0,'no request stays open');assert.equal(queue!.queueSize(),0,'nobody stays in the queue');};
let checks=0;const check=async(name:string,fn:()=>Promise<void>)=>{reset();const from=Date.now();await fn();console.log(`OK ${name} (${Date.now()-from} ms)`);checks++;};
const warn=console.warn;const warnings:string[]=[];console.warn=(...a:unknown[])=>{warnings.push(a.join(' '));};
const deck=async(userId:string,prefix:string)=>{
  const [texts,images]=await Promise.all([pool(5,10,n=>call(userId,'text',`${prefix}-text-${n}`)),pool(8,10,n=>call(userId,'image',`${prefix}-image-${n}`))]);
  return {texts,images,failed:[...texts,...images].filter(r=>r.status!==200).length};
};

await check('10 slides with pictures, 5 texts and 8 pictures at a time: every one arrives and is charged once',async()=>{
  const before=getBalance('deck'),result=await deck('deck','deck-one');
  if(result.failed)console.log([...new Set([...result.texts,...result.images].filter(r=>r.status!==200).map(r=>`${r.status} ${r.text}`))].join("\n"));
  assert.equal(result.failed,0,`${result.failed} of 20 requests were refused`);
  assert(result.images.every(r=>JSON.parse(r.text).choices[0].message.images[0].image_url.url.startsWith('data:image/png;base64,')));
  const list=rows('deck','deck-one');assert.equal(list.length,20);assert(list.every(r=>r.state==='settled'));
  assert.equal(before-getBalance('deck'),list.reduce((sum,r)=>sum+r.chargedCents,0),'the balance moved by exactly what was charged');
  assert.equal(list.filter(r=>r.requestId.includes('image')).reduce((sum,r)=>sum+r.chargedCents,0)>=10*21,true);
  assert.deepEqual(sent,{text:10,image:10+refused});assert(refused<=2,`pictures are spaced, so the supplier refuses hardly any: ${refused}`);
  assert(most.text<=4&&most.image<=8,`at most ${JSON.stringify(most)} at once`);drained();
});
if(!queue)throw new Error('lib/platform-ai/queue.ts is missing');
const {LANES,QUEUE_LIMITS,queueSize}=queue;
const settings=structuredClone({LANES,QUEUE_LIMITS});
const restore=()=>{for(const lane of ['text','image'] as const)Object.assign(LANES[lane],settings.LANES[lane]);Object.assign(QUEUE_LIMITS,settings.QUEUE_LIMITS);};
/** Conditions instead of fixed pauses: the test machine may be slow. */
const until=async(done:()=>boolean)=>{const end=Date.now()+5000;while(!done()){assert(Date.now()<end,'did not happen in time');await sleep(5);}};
/** Fills the user's four text places until released. */
const fill=async(userId:string,prefix:string)=>{let free=()=>{};hold=new Promise<void>(r=>{free=r;});const calls=Array.from({length:4},(_,n)=>call(userId,'text',`${prefix}-${n}`));await until(()=>running.text===4);
  return async()=>{free();hold=undefined;assert((await Promise.all(calls)).every(r=>r.status===200));};};

await check('two decks at once, and a third user chats without waiting for them',async()=>{
  const decks=Promise.all([deck('deck','two-a'),deck('other','two-b')]);await sleep(150);
  const times:number[]=[];
  for(let n=0;n<4;n++){const from=Date.now();assert.equal((await call('third','text',`two-chat-${n}`,{stream:true})).status,200);times.push(Date.now()-from);}
  assert(Math.max(...times)<PICTURE,`chat took ${times}`);
  assert(running.image>0,'pictures were still running');
  assert.deepEqual((await decks).map(d=>d.failed),[0,0]);drained();
});
await check('a waiting request holds nothing; when the wait is over it gets the known 429',async()=>{
  LANES.text.waitMs=1000;const release=await fill('deck','timeout-run'),before=getBalance('deck');
  const from=Date.now(),waiting=call('deck','text','timeout-wait');await until(()=>queueSize()===1);await sleep(100);
  assert.equal(queueSize(),1);assert.equal(getBalance('deck'),before,'no money is held');assert.equal(requestRow('deck','timeout-wait'),undefined,'no row');assert.equal(getDb().inTransaction,false);
  const answer=await waiting;assert.equal(answer.status,429);assert.equal(JSON.parse(answer.text).error.code,'busy');assert(Date.now()-from<4000);
  assert.equal(getBalance('deck'),before);assert.equal(requestRow('deck','timeout-wait'),undefined);assert.equal(sent.text,4,'never sent');
  await release();assert.equal((await call('deck','text','timeout-wait')).status,200,'the same number can be used again');restore();drained();
});
await check('a client that leaves is out of the queue at once',async()=>{
  const release=await fill('deck','leave-run'),before=getBalance('deck'),client=new AbortController();
  const waiting=call('deck','text','leave-wait',{signal:client.signal});await until(()=>queueSize()===1);
  client.abort();assert.equal(queueSize(),0);await waiting;await release();await sleep(50);
  assert.equal(sent.text,4);assert.equal(requestRow('deck','leave-wait'),undefined);assert(before<=getBalance('deck')+1000);drained();
});
await check('a repeat of a waiting or accepted request is refused at once, never sent twice',async()=>{
  const release=await fill('deck','repeat-run');const first=call('deck','text','repeat-wait');await until(()=>queueSize()===1);
  for(const id of ['repeat-wait','repeat-run-0']){const answer=await call('deck','text',id);assert.equal(answer.status,409);assert.equal(JSON.parse(answer.text).error.code,'request_already_submitted');}
  for(const id of ['repeat-wait','repeat-run-0']){const conflict=await call('deck','text',id,{body:{...textBody(),max_tokens:1}});assert.equal(JSON.parse(conflict.text).error.code,'request_id_conflict',id);}
  await release();assert.equal((await first).status,200);assert.equal(sent.text,5);drained();
});
await check('a user can only queue so many, and the others still get in',async()=>{
  QUEUE_LIMITS.perUser=3;const release=await fill('deck','full-run');const waiting=Array.from({length:3},(_,n)=>call('deck','text',`full-wait-${n}`));await until(()=>queueSize()===3);
  const from=Date.now();assert.equal((await call('deck','text','full-over')).status,429);assert(Date.now()-from<3000);assert.equal(requestRow('deck','full-over'),undefined);
  const other=call('other','text','full-other');await until(()=>requestRow('other','full-other')?.state==='submitted');
  await release();assert((await Promise.all([...waiting,other])).every(r=>r.status===200));
  QUEUE_LIMITS.perUser=16;QUEUE_LIMITS.perUserBytes=1000;const again=await fill('deck','bytes-run');const small=call('deck','text','bytes-one');await until(()=>queueSize()===1);
  assert.equal((await call('deck','text','bytes-two',{body:{...textBody(),messages:[{role:'user',content:'x'.repeat(2000)}]}})).status,429);
  await again();assert.equal((await small).status,200);restore();drained();
});
await check('a full queue does not refuse a user who has a free place',async()=>{
  Object.assign(QUEUE_LIMITS,{total:1,totalBytes:1});const release=await fill('deck','site-run'),waiting=call('deck','text','site-wait');await until(()=>queueSize()===1);
  const free=call('other','text','site-free');await until(()=>requestRow('other','site-free')?.state==='submitted');
  assert.equal((await call('deck','text','site-over')).status,429);
  await release();assert((await Promise.all([waiting,free])).every(r=>r.status===200));restore();drained();
});
await check('first come, first served',async()=>{
  const release=await fill('deck','order-run');const waiting=[];
  for(let n=0;n<6;n++){waiting.push(call('deck','text',`order-wait-${n}`));await until(()=>queueSize()===n+1);}
  await release();assert((await Promise.all(waiting)).every(r=>r.status===200));
  const ledger=getDb().prepare("SELECT requestId FROM platform_ai_request WHERE requestId LIKE 'order-wait-%' ORDER BY rowid").all() as {requestId:string}[];
  assert.deepEqual(ledger.map(r=>r.requestId),[0,1,2,3,4,5].map(n=>`order-wait-${n}`));drained();
});
await check('pictures that cannot be paid do not hold up the others',async()=>{
  LANES.image.gapMs=2000;const poor=Array.from({length:12},(_,n)=>call('poor','image',`poor-user-${n}`));
  const from=Date.now(),paid=await call('other','image','poor-other');assert.equal(paid.status,200);assert(Date.now()-from<PICTURE+3000,`took ${Date.now()-from}`);
  assert.deepEqual([...new Set((await Promise.all(poor)).map(r=>r.status))],[402]);assert.equal(sent.image,1);restore();drained();
});
await check('one picture that is always refused does not stop the others',async()=>{
  LANES.image.retryMs=[100,2000,2000,2000];refuse=(kind,n)=>kind==='image'&&n===1?Response.json(busyBody,{status:429}):undefined;
  const bad=call('deck','image','stuck-request');await until(()=>refused===1);refuse=(kind,n)=>kind==='image'&&n===2?Response.json(busyBody,{status:429}):undefined;await until(()=>refused===2);
  const from=Date.now(),others=await Promise.all([0,1,2,3].map(n=>call('other','image',`stuck-other-${n}`)));
  assert(others.every(r=>r.status===200));assert(Date.now()-from<PICTURE+1900);assert.equal((await bad).status,200);restore();drained();
});
await check('refused by the supplier without a charge: sent again, charged once',async()=>{
  for(const kind of ['text','image'] as const) {
    reset();refuse=(_,n)=>n<=2?Response.json(kind==='text'?{error:busyBody}:busyBody,{status:429}):undefined;
    const before=getBalance('deck'),id=`again-${kind}`;assert.equal((await call('deck',kind,id)).status,200);assert.equal(sent[kind],3);
    const row=requestRow('deck',id)!;assert.equal(row.state,'settled');assert.equal(before-getBalance('deck'),row.chargedCents);
  }
  drained();
});
await check('refused every time: a few tries, then 429 and all the money back',async()=>{
  for(const kind of ['text','image'] as const) {
    reset();refuse=()=>Response.json({error:busyBody},{status:429});const before=getBalance('deck'),id=`never-${kind}`;
    const answer=await call('deck',kind,id);assert.equal(answer.status,429);assert.equal(JSON.parse(answer.text).error.code,'busy');assert.equal(sent[kind],LANES[kind].retryMs.length+1);
    assert.equal(getBalance('deck'),before);assert.equal(requestRow('deck',id)!.state,'released');
  }
  drained();
});
await check('possibly charged: never sent again',async()=>{
  const usage={prompt_tokens:10,completion_tokens:10};
  const cases:[string,()=>Response,string][]=[['usage',()=>Response.json({error:busyBody,usage},{status:429}),'released'],['empty',()=>new Response('',{status:429}),'released'],['unnamed',()=>new Response('{}',{status:429}),'released'],['inspection',()=>Response.json({error:{code:'throttling.data_inspection',message:'Output inspection rate limit exceeded.'}},{status:429}),'released'],['bill',()=>Response.json({error:{code:'PostpaidBillOverdue',message:'overdue'}},{status:429}),'released'],
    ['server',()=>Response.json({error:busyBody},{status:503}),'usage_pending'],['network',()=>{throw new Error('reset');},'usage_pending']];
  for(const [name,reply,state] of cases){reset();refuse=()=>reply();await call('third','text',`unsure-${name}`);assert.equal(sent.text,1,name);assert.equal(requestRow('third',`unsure-${name}`)!.state,state,name);}
  assert.equal(requestRow('third','unsure-usage')!.errorCode,'nothing_delivered');
  getDb().prepare("UPDATE platform_ai_request SET createdAt='2026-01-01T00:00:00.000Z' WHERE userId='third' AND state='usage_pending'").run();
  reset();assert.equal((await call('third','text','unsure-after')).status,200);drained();
});
await check('a client that leaves during a pause: no further try, money back',async()=>{
  LANES.image.retryMs=[3000];refuse=()=>Response.json(busyBody,{status:429});const before=getBalance('deck'),client=new AbortController();
  const waiting=call('deck','image','pause-leave',{signal:client.signal});await until(()=>refused===1);await sleep(30);const from=Date.now();client.abort();await waiting;
  assert(Date.now()-from<2000);assert.equal(sent.image,1);assert.equal(getBalance('deck'),before);assert.equal(requestRow('deck','pause-leave')!.state,'released');restore();
  // A pause for pictures holds back no text.
  const text=Date.now();reset();assert.equal((await call('deck','text','pause-text')).status,200);assert(Date.now()-text<3000);drained();
});
await check('the account is asked again when its turn comes',async()=>{
  assert.equal((await call('guard','image','guard-image',{allowed:()=>false})).status,401);assert.equal(sent.image,0);
  const release=await fill('guard','guard-run');let allowed=true;const waiting=call('guard','text','guard-wait',{allowed:()=>allowed});await until(()=>queueSize()===1);allowed=false;await release();
  assert.equal((await waiting).status,401);assert.equal(requestRow('guard','guard-wait'),undefined);assert.equal(sent.text,4);drained();
});
await check('places taken by another process count, and one it takes in between only means waiting on',async()=>{
  const row=getDb().prepare('SELECT * FROM platform_ai_request WHERE userId=? LIMIT 1').get('deck') as Record<string,unknown>;
  const insert=getDb().prepare(`INSERT INTO platform_ai_request(${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(k=>`@${k}`).join(',')})`);
  const occupy=(n:number)=>insert.run({...row,userId:'other',requestId:`foreign-${n}`,state:'submitted',model:'qwen3.8-max',createdAt:new Date().toISOString()});
  for(let n=0;n<3;n++)occupy(n);let taken=false;
  const waiting=call('other','text','foreign-wait',{allowed:()=>{if(!taken){taken=true;occupy(3);}return true;}});await until(()=>taken);await sleep(100);
  assert.equal(taken,true);assert.equal(requestRow('other','foreign-wait'),undefined);assert.equal(queueSize()<=1,true);
  getDb().prepare("DELETE FROM platform_ai_request WHERE requestId LIKE 'foreign-_'").run();assert.equal((await waiting).status,200);drained();
});
await check('the log names no user and no text',async()=>{assert(warnings.length>5);assert(!warnings.some(w=>/deck|other|third|guard|poor|Slide|rectangle/.test(w)),warnings.join('\n'));});
console.warn=warn;
closeDb();
console.log(`PASS: platform AI queue, ${checks} checks`);
