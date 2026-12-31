// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('data')&&!fs.existsSync('package.json'),'Use a fresh temporary cwd');
process.env.NEXT_PUBLIC_AWD_SITE='intl';process.env.OPENROUTER_MODEL='new-provider/new-model';
const model=(id:string,price:unknown='0.000001',output=['text'])=>({id,name:id,context_length:32000,pricing:{prompt:price,completion:'0.000002'},architecture:{input_modalities:['text'],output_modalities:output},supported_parameters:['tools']});
const host=(model_id:string,provider_name:string,safety_retention:unknown=false,prompt='0.000001',tag=provider_name.toLowerCase().replace(/ /g,'-'),service_tier:string|null=null)=>({model_id,service_tier,provider_name,tag:`${tag}/fp8`,safety_retention,pricing:{prompt,completion:'0.000003'}});
let hosts=[host('new-provider/new-model','Parasail'),host('qwen/test-free','DeepInfra')],listUp=true,listCalls=0;
let menu=[model('new-provider/new-model'),model('qwen/test-free','0'),model('no-price',null),model('image-only','0',['image'])];
globalThis.fetch=async(url)=>{
  if(String(url)==='https://openrouter.ai/api/v1/endpoints/zdr'){listCalls++;return listUp?Response.json({data:hosts}):new Response('',{status:503});}
  assert.equal(String(url),'https://openrouter.ai/api/v1/models');return Response.json({data:menu});};
const skillMenu=await import('@/lib/ai-models');
const region=(on:boolean)=>({country:on?'US':null,closedWeight:{anthropic:on,openai:on,google:on},familiesEnabled:{anthropic:true,openai:true,google:true},checkedAt:''});
const listAiModels=()=>skillMenu.listAiModels(region(true)),defaultAiModel=()=>skillMenu.defaultAiModel(region(true)),resolveAiModel=(id:unknown)=>skillMenu.resolveAiModel(id,region(true));
assert.deepEqual((await listAiModels()).map(m=>m.id),['new-provider/new-model','qwen/test-free']);
assert.equal((await defaultAiModel()).id,'new-provider/new-model');assert.equal((await resolveAiModel('qwen/test-free')).id,'qwen/test-free');assert.equal((await resolveAiModel('unknown')).id,'new-provider/new-model');
process.env.OPENROUTER_MODEL='removed-model';assert.equal((await defaultAiModel()).id,'new-provider/new-model');

// Only models with a provider that keeps nothing are offered, by the provider rules of the main repository.
const {clearCatalogCache,platformModels}=await import('@/lib/platform-ai/catalog');
const {clearZeroRetentionCache,zeroRetentionRouting,zeroRetentionMaxPrice}=await import('@/lib/platform-ai/zero-retention');
const reset=()=>{clearCatalogCache();clearZeroRetentionCache();};
const IGNORE=['DeepSeek','Moonshot AI','Alibaba','Baidu','SiliconFlow','StreamLake'];
menu=['a/none','a/only-excluded','a/only-safety','a/mixed','a/good','deepseek/deepseek-v4-pro','x-ai/grok-4.3','a/two-prices','a/priority-only','a/flex-only'].map(id=>model(id));
hosts=[host('a/only-excluded','Alibaba'),host('a/only-excluded','SiliconFlow'),host('a/only-safety','Google',true,'0.000001','google-vertex'),
  host('a/mixed','Google',true,'0.000001','google-vertex'),host('a/mixed','Parasail',false,'0.000002'),host('a/mixed','Together',false,'0.000005'),host('a/good','Parasail'),
  host('deepseek/deepseek-v4-pro','Relace'),host('deepseek/deepseek-v4-pro','DeepInfra',false,'0.0000013'),host('x-ai/grok-4.3','Elsewhere'),
  host('a/two-prices','xAI',false,'0.000002','xai'),host('a/two-prices','xAI',false,'0.000004','xai','priority'),host('a/priority-only','Parasail',false,'0.000001','parasail','ultrafast'),host('a/flex-only','Parasail',false,'0.000001','parasail','flex'),host('a/good','Together',false,'0.000009','together','flex')];
reset();
assert.deepEqual((await listAiModels()).map(m=>m.id),['a/only-safety','a/mixed','a/good','deepseek/deepseek-v4-pro','a/two-prices']);
assert.deepEqual((await listAiModels()).filter(m=>m.safetyRetention).map(m=>m.id),['a/only-safety'],'only where every usable provider may keep parts for safety review');
// The public list for desktops that talk to OpenRouter directly: the same check, no sign-in, no wording.
const {GET}=await import('@/app/api/ai/offered-models/route');
const offered=(ip='192.0.2.1')=>GET(new Request('http://localhost/api/ai/offered-models',{headers:{'x-real-ip':ip}}));
assert.deepEqual(await (await offered()).json(),{models:[{id:'a/only-safety',note:'safety_retention'},{id:'a/mixed'},{id:'a/good'},{id:'deepseek/deepseek-v4-pro'},{id:'a/two-prices'}]});
assert.equal((await defaultAiModel()).id,'deepseek/deepseek-v4-pro','a configured model without such a provider falls back to the platform default');
for(const id of ['a/none','a/only-excluded','x-ai/grok-4.3'])assert.equal((await resolveAiModel(id)).id,'deepseek/deepseek-v4-pro',id);
assert.deepEqual(await zeroRetentionRouting('a/good'),{provider:{zdr:true,data_collection:'deny',ignore:IGNORE,max_price:{prompt:1,completion:3}},service_tier:'default'},'always the standard tier by name');
assert.deepEqual(await zeroRetentionRouting('deepseek/deepseek-v4-pro'),{provider:{zdr:true,data_collection:'deny',only:['DeepInfra','Azure'],ignore:IGNORE,max_price:{prompt:1.3,completion:3}},service_tier:'default'});
// One provider, two prices: the priority tier costs twice as much and must not be used, not even when the standard one is down.
assert.deepEqual((await zeroRetentionRouting('a/two-prices')).provider.max_price,{prompt:2,completion:3});
assert.ok(!(await listAiModels()).some(m=>['a/priority-only','a/flex-only'].includes(m.id)),'a model without a standard tier is not offered: the request asks for that tier');
assert.deepEqual(await zeroRetentionMaxPrice('a/mixed'),{prompt:5,completion:3},'the dearest provider that may be used');
assert.equal(listCalls,2,'the list is kept for a few minutes');
// Provider list down: the last one is still served; never read at all: 503, so that the desktop keeps its own last list.
listUp=false;{const now=Date.now;Date.now=()=>now()+600_000;assert.equal((await (await offered()).json()).models.length,5);Date.now=now;}
reset();assert.equal((await offered()).status,503);
// After a failure the list is left alone for 45 s: the last one goes out if there is one, else 503. Then it is asked again.
{const now=Date.now;let ahead=0;Date.now=()=>now()+ahead;
listUp=true;reset();const good=await offered();assert.equal(good.headers.get('cache-control'),'public, max-age=60');
listUp=false;ahead=600_000;listCalls=0;
for(let i=0;i<10;i++)assert.equal((await (await offered()).json()).models.length,5);
assert.equal(listCalls,1,'old list: one attempt for ten requests');
reset();listCalls=0;
for(let i=0;i<10;i++){const r=await offered();assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'no-store');}
assert.equal(listCalls,1,'no list: one attempt for ten requests');
listUp=true;ahead+=44_000;assert.equal((await offered()).status,503);assert.equal(listCalls,1);
ahead+=2_000;assert.equal((await offered()).status,200);assert.equal(listCalls,2,'asked again after the pause');
// 60 a minute for one address; others are not affected, and the next minute starts over
ahead+=61_000;const from=(ip:string,n:number)=>Promise.all(Array.from({length:n},()=>offered(ip)));
assert.ok((await from('192.0.2.7',60)).every(r=>r.status===200));
const over=await offered('192.0.2.7');assert.equal(over.status,429);assert.equal((await over.json()).error,'rate_limited');assert.equal(over.headers.get('cache-control'),'no-store');
assert.equal((await offered('192.0.2.8')).status,200);
ahead+=61_000;assert.equal((await offered('192.0.2.7')).status,200);
Date.now=now;}
listUp=true;reset();

// The AI relay carries the same limits, which the caller cannot set. It charges what OpenRouter reports, not the menu price.
fs.mkdirSync('data',{recursive:true});fs.writeFileSync('data/users.json',JSON.stringify([{id:'relay',username:'relay',email:'relay@example.test',displayName:'R',passwordHash:'',createdAt:'2026-01-01'}]));
fs.writeFileSync('data/ai-config.json',JSON.stringify({marginMultiplier:1.2}));
const {chatCompletion}=await import('@/lib/platform-ai/proxy');
const {withTransaction,getDb}=await import('@/lib/db');
const {grantCredits,getBalance}=await import('@/lib/credits');
process.env.OPENROUTER_API_KEY='synthetic';
withTransaction(d=>grantCredits(d,{userId:'relay',pool:'topup',amountCents:10000,ledgerKind:'recharge'}));
const {recoverPending,reserveCostCny,saveReceipt,submitted}=await import('@/lib/platform-ai/billing');
/** The size the relay assumes for one message of n characters. */
const assumedInput=(n:number)=>Buffer.byteLength(JSON.stringify({messages:[{role:'user',content:'x'.repeat(n)}]}))+32+1024;
let relayed:Record<string,unknown>={},usage:Record<string,unknown>={};
const upstream=(async(url:string|URL|Request,init?:RequestInit)=>{assert.equal(String(url),'https://openrouter.ai/api/v1/chat/completions');relayed=JSON.parse(String(init?.body));
  return relayed.stream?new Response([{choices:[{delta:{content:'ok'}}]},{choices:[{delta:{},finish_reason:'stop'}],usage}].map(f=>`data: ${JSON.stringify(f)}\n\n`).join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
    :Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],usage});}) as typeof fetch;
const relay=(model:string,extra:object={},id='relay-refused')=>chatCompletion('relay',new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json','x-request-id':id},body:JSON.stringify({model,messages:[{role:'user',content:'hi'}],max_tokens:1000,stream:false,...extra})}),upstream);
const settled=(id:string)=>getDb().prepare('SELECT state,errorCode,reserveCents,chargedCents,chargeExact,costCny,costUsd FROM platform_ai_request WHERE requestId=?').get(id) as {state:string;errorCode:string|null;reserveCents:number;chargedCents:number;chargeExact:string;costCny:number;costUsd:number};
await platformModels();
for(const extra of [{provider:{zdr:false}},{service_tier:'priority'},{usage:{include:false}}])await assert.rejects(relay('a/two-prices',extra),/invalid_request/);
let balance=10000,carry=0,n=0;
for(const stream of [false,true])for(const details of [undefined,{cache_write_tokens:900}]){
  // The dearest provider allowed: 1,000 tokens at $2 and 8,000 at $3 a million, $0.026 x 1.2 = 3.12 cents. The menu says $1 and $2, 2.04 cents.
  // The second round costs $0.0205, 2.46 cents: the fractions are carried.
  for(const [cost,exact] of [[0.026,3.12],[0.0205,2.46]]){
    const id=`relay-${++n}-charged`;usage={prompt_tokens:1000,completion_tokens:8000,total_tokens:9000,cost,...(details?{prompt_tokens_details:details}:{})};
    const answered=await relay('a/two-prices',{stream,max_tokens:8000},id),body=await answered.text(),row=settled(id);
    assert.equal(answered.status,200,body);assert.doesNotMatch(body,/"error"/);
    assert.deepEqual([relayed.model,relayed.provider,relayed.service_tier,relayed.usage],['a/two-prices',{zdr:true,data_collection:'deny',ignore:IGNORE,max_price:{prompt:2,completion:3}},'default',{include:true}]);
    assert.deepEqual([row.state,row.errorCode,row.chargeExact,row.costUsd],['settled',null,String(exact),cost],id);
    assert.ok(row.reserveCents>=4,`the hold (${row.reserveCents}) covers the dearest provider`);
    const total=Number((carry+exact).toFixed(6)),due=Math.floor(total);carry=total-due;balance-=due;
    assert.equal(row.chargedCents,due,id);assert.equal(getBalance('relay'),balance);
  }
}
// A receipt without a cost cannot be priced: not charged at the menu price, left open for recovery.
usage={prompt_tokens:1000,completion_tokens:1000,total_tokens:2000};
await assert.rejects(relay('a/two-prices',{},'relay-no-cost'),/usage_pending/);assert.equal(settled('relay-no-cost').state,'usage_pending');
// Its own model list offers only what it can serve.
const {GET:relayModels}=await import('@/app/api/account/ai/v1/models/route');
const {generateApiKey}=await import('@/lib/api-keys');
const key=generateApiKey('relay').key!.plaintextKey;
const listed=async()=>{const res=await relayModels(new Request('https://www.workdeck.ai/api/account/ai/v1/models',{headers:{authorization:`Bearer ${key}`}}));return await res.json() as {defaultModel:string;models:{id:string;note?:string}[]};};
assert.deepEqual((await listed()).models.map(m=>m.id),['a/only-safety','a/mixed','a/good','deepseek/deepseek-v4-pro','a/two-prices']);
assert.deepEqual((await listed()).models.filter(m=>m.note).map(m=>[m.id,m.note]),[['a/only-safety','safety_retention']]);
assert.equal((await listed()).defaultModel,'deepseek/deepseek-v4-pro');

// The hold covers a long-prompt price and, for models that search by themselves, one search.
const [long,search]=[host('b/long','Parasail'),host('perplexity/search','Perplexity')] as {pricing:object}[];
Object.assign(long.pricing,{overrides:[{min_prompt_tokens:2000,prompt:'0.00001',completion:'0.00003'}]});Object.assign(search.pricing,{web_search:'0.018'});
const plain=host('b/plain','Parasail');Object.assign(plain.pricing,{web_search:'0.018'});
const earlier=menu;menu=['b/long','b/plain','perplexity/search'].map(id=>model(id));hosts=[long,search,plain] as typeof hosts;reset();await platformModels();
const cost=(usd:number)=>{usage={prompt_tokens:1000,completion_tokens:1000,total_tokens:2000,cost:usd};};
const account=(id:string,cents:number)=>{const users=JSON.parse(fs.readFileSync('data/users.json','utf8'));users.push({...users[0],id,username:id,email:`${id}@example.test`});fs.writeFileSync('data/users.json',JSON.stringify(users));
  withTransaction(d=>grantCredits(d,{userId:id,pool:'topup',amountCents:cents,ledgerKind:'recharge'}));};
const ask=(userId:string,model:string,id:string,stream=false,content='hi')=>chatCompletion(userId,new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json','x-request-id':id},body:JSON.stringify({model,messages:[{role:'user',content}],max_tokens:1000,stream})}),upstream);
const shortfalls=()=>(getDb().prepare("SELECT detail FROM admin_audit WHERE action='ai_usage_shortfall'").all() as {detail:string}[]).map(r=>JSON.parse(r.detail));
account('holds',10000);cost(0.001);
await ask('holds','b/plain','hold-plain-1');await ask('holds','b/long','hold-short-1');await ask('holds','b/long','hold-long-01',false,'x'.repeat(2000));await ask('holds','perplexity/search','hold-search1');
assert.deepEqual(['hold-plain-1','hold-short-1','hold-search1'].map(id=>settled(id).reserveCents),[1,1,3],'a search is only counted for models that search by themselves');
assert.equal(settled('hold-long-01').reserveCents,Math.ceil((assumedInput(2000)*10+1000*30)/1e6*120));
assert.deepEqual((await zeroRetentionRouting('b/long')).provider.max_price,{prompt:1,completion:3},'the routing limit stays the standard price');
// Above the hold: the rest comes from the balance, the answer is delivered, nothing is refunded.
for(const stream of [false,true]){
  const u=`over-${stream}`,id=`${u}-request`;account(u,1000);cost(0.093);
  const res=await ask(u,'perplexity/search',id,stream),body=await res.text(),row=settled(id);
  assert.equal(res.status,200,body);assert.match(body,/ok/);assert.doesNotMatch(body,/"error"/);
  assert.deepEqual([row.state,row.errorCode,row.reserveCents,row.chargedCents,row.chargeExact,getBalance(u)],['settled',null,3,11,'11.16',989]);
  getDb().prepare("UPDATE platform_ai_request SET createdAt='2026-01-01T00:00:00.000Z' WHERE requestId=?").run(id);recoverPending();assert.equal(getBalance(u),989);
}
assert.equal(shortfalls().length,0);
// The balance is not enough: down to zero, never below, the rest is recorded once and not carried to later calls.
for(const stream of [false,true]){
  const u=`poor-${stream}`,id=`${u}-request`;account(u,5);cost(0.093);
  const res=await ask(u,'perplexity/search',id,stream),body=await res.text(),row=settled(id);
  assert.equal(res.status,200,body);assert.match(body,/ok/);assert.doesNotMatch(body,/"error"/);
  assert.deepEqual([row.state,row.chargedCents,row.chargeExact,getBalance(u)],['settled',5,'5.16',0]);
  assert.deepEqual(shortfalls().filter(s=>s.userId===u),[{userId:u,requestId:id,owedCents:11,takenCents:5,shortfallCents:6,phase:'platform_ai'}]);
  assert.equal((getDb().prepare('SELECT carryCents c FROM ai_charge_carry WHERE userId=?').get(u) as {c:string}).c,'0.16');
  await assert.rejects(ask(u,'perplexity/search',`${u}-again`),/Credits/);
}
// The server stopped after the receipt: recovery charges the same way.
account('stopped',1000);reserveCostCny('stopped','stopped-request',{},'perplexity/search',0.02,{international:true});submitted('stopped','stopped-request');
saveReceipt('stopped','stopped-request',{cost:0.093},0.093,true);getDb().prepare("UPDATE platform_ai_request SET createdAt=? WHERE requestId='stopped-request'").run(new Date(Date.now()-16*60_000).toISOString());
recoverPending();recoverPending();assert.deepEqual([settled('stopped-request').state,getBalance('stopped')],['settled',989]);

// Ten at once wait for their turn. The supplier is not asked again after a 429: what it charges then is not documented.
const {QUEUE_LIMITS}=await import('@/lib/platform-ai/queue');QUEUE_LIMITS.pollMs=10;
account('waiting',1000);let running=0,most=0,asked=0,refuse=false;
const slow=(async()=>{asked++;if(refuse)return Response.json({error:{code:'limit_requests',message:'Rate limit exceeded'}},{status:429});most=Math.max(most,++running);await new Promise(r=>setTimeout(r,100));running--;
  return Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],usage:{prompt_tokens:1000,completion_tokens:1000,total_tokens:2000,cost:0.004,prompt_tokens_details:{cache_write_tokens:900}}});}) as typeof fetch;
const text=()=>chatCompletion('waiting',new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'b/plain',messages:[{role:'user',content:'hi'}],max_tokens:1000})}),slow);
assert.ok((await Promise.all(Array.from({length:10},text))).every(r=>r.status===200));assert.deepEqual([asked,most],[10,4]);
asked=0;refuse=true;await assert.rejects(text(),/busy/);assert.equal(asked,1);
assert.deepEqual(getDb().prepare("SELECT state,COUNT(*) n FROM platform_ai_request WHERE userId='waiting' GROUP BY state ORDER BY state").all(),[{state:'released',n:1},{state:'settled',n:10}]);
// Each by its reported cost, cache write included: 10 x $0.004 x 1.2 = 4.8 cents. The menu price would make 3.6.
assert.equal(getBalance('waiting'),996);assert.equal((getDb().prepare("SELECT carryCents c FROM ai_charge_carry WHERE userId='waiting'").get() as {c:string}).c,'0.8');

// Kimi K3: two approved hosts also list a dearer US endpoint that is not marked as another tier. The cap stays at 3.3 / 16.5.
const K3='moonshotai/kimi-k3',V4='deepseek/deepseek-v4-pro',GLM='z-ai/glm-5.2',K31='moonshotai/kimi-k3.1-pro';
const at=(id:string,name:string,prompt:number,completion:number,tier:string|null=null)=>({...host(id,name,false,String(prompt/1e6),undefined,tier),pricing:{prompt:String(prompt/1e6),completion:String(completion/1e6)}});
const k3=[at(K3,'Together',3,15),at(K3,'Together',3.75,18.75),at(K3,'Fireworks',3,15),at(K3,'Fireworks',4.5,22.5),at(K3,'Fireworks',4.5,22.5,'priority'),at(K3,'Fireworks',1.5,7.5),
  at(K3,'Amazon Bedrock',3,15),at(K3,'Amazon Bedrock',3.3,16.5),at(K3,'DeepInfra',2.85,14.25),at(K3,'Parasail',3,15),at(K3,'BaseTen',3,15),at(K3,'Wafer',0.192,15.9)];
hosts=[...k3,host('a/good','Parasail'),
  at(V4,'Relace',0.89,1.5069),at(V4,'DeepInfra',1.3,2.6),at(V4,'DeepInfra',1.04,2.08,'flex'),at(V4,'DeepInfra',1.95,3.9,'priority'),at(V4,'Azure',1.91,3.83),
  at(GLM,'Wafer',0.19,7.6),at(GLM,'CoreWeave',0.62,2.42),at(GLM,'Baidu',0.6,2),at(GLM,'Baidu',0.6,2),at(GLM,'Baidu',0.6,2),at(GLM,'Together',1.4,4.4),at(GLM,'Parasail',1.4,4.4),
  at(K31,'KT',0.3,8),at(K31,'DeepInfra',1.9,9.5),at(K31,'Together',2,10),at(K31,'Fireworks',2,10),at(K31,'Amazon Bedrock',4.4,22)];
menu=[...earlier,...[K3,GLM,K31].map(id=>model(id))];
const cap=async()=>(await zeroRetentionRouting(K3)).provider.max_price;
reset();
assert.deepEqual(await cap(),{prompt:3.3,completion:16.5});assert.deepEqual(await zeroRetentionMaxPrice(K3),{prompt:3.3,completion:16.5});
// Reading the list again never raises it, also when every host is dearer; a lower list still lowers it.
hosts=hosts.map(h=>h.model_id===K3?at(K3,h.provider_name,6,30):h);reset();assert.deepEqual(await cap(),{prompt:3.3,completion:16.5});
hosts=hosts.map(h=>h.model_id===K3?at(K3,h.provider_name,2,10):h);reset();assert.deepEqual(await cap(),{prompt:2,completion:10});
hosts=[...k3,...hosts.filter(h=>h.model_id!==K3)];reset();

// A refused request is not sent again, and what is sent always carries the cap: relay, free Skill help, paid Skill help.
const sent:{provider?:{max_price?:unknown}}[]=[];let dropFirst=false;
const refusing=(async(url:string|URL|Request,init?:RequestInit)=>{
  if(!String(url).endsWith('/chat/completions'))return listing(url);
  sent.push(JSON.parse(String(init?.body)));if(dropFirst&&sent.length===1)throw new TypeError('fetch failed');
  return Response.json({error:{code:404,message:'No endpoints found',metadata:{failed_routing_step:'Filter by Max Price'}}},{status:404});}) as typeof fetch;
const listing=globalThis.fetch;
const onlyCapped=(n:number,what:string)=>{assert.deepEqual(sent.map(b=>b.provider?.max_price),Array(n).fill({prompt:3.3,completion:16.5}),what);sent.length=0;};
const k3Request=(id:string)=>new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json','x-request-id':id},body:JSON.stringify({model:K3,messages:[{role:'user',content:'hi'}],max_tokens:1000})});
await assert.rejects(chatCompletion('relay',k3Request('refused-k3'),refusing),/model_unavailable/);onlyCapped(1,'relay');
const {connectOpenRouter}=await import('@/lib/ai-stream');const {connectPostpaidSkill}=await import('@/lib/platform-ai/postpaid-skill');
const skill={apiKey:'synthetic',userId:'relay',model:K3,messages:[{role:'user',content:'hi'}],maxTokens:1000,temperature:0,timeoutMs:10_000,origin:'https://www.workdeck.ai'};
const error=console.error;console.error=()=>{};globalThis.fetch=refusing;
try{
  assert.equal((await connectOpenRouter({...skill,userId:undefined},'test')).ok,false);onlyCapped(1,'free Skill help');
  dropFirst=true;assert.equal((await connectOpenRouter({...skill,userId:undefined},'test')).ok,false);dropFirst=false;onlyCapped(2,'the one retry after a network failure');
  assert.equal((await connectPostpaidSkill(skill,true)).ok,false);onlyCapped(1,'paid Skill help');
}finally{globalThis.fetch=listing;console.error=error;}

// The price list sent to the app follows the standard tier of the hosts we use. Other models keep their price.
const prices=async()=>Object.fromEntries(((await listed()).models as {id:string;inputPricePerMillion:number;outputPricePerMillion:number;priceTiers:{input:number;output:number}[]}[])
  .filter(m=>[K3,V4,GLM,K31,'a/good'].includes(m.id)).map(m=>[m.id,[m.inputPricePerMillion,m.outputPricePerMillion,m.priceTiers[0].input,m.priceTiers[0].output]]));
const STANDARD={[K3]:[3,15,3,15],[V4]:[1.3,2.6,1.3,2.6],[GLM]:[1.4,4.4,1.4,4.4],[K31]:[2,10,2,10],'a/good':[1,2,1,2]};
assert.deepEqual(await prices(),STANDARD);
// The hold uses the cap, not the menu ($1 and $2): it covers a full-length answer at the standard price and at the dearest price let through, also
// when the whole question is written to a cache at 1.25 x the input price. The charge is the reported cost x 1.2.
const covered=async(when:string)=>{account(`k3-${when}`,10000);
  for(const [name,prompt,completion] of [['standard',3,15],['dearest',3.3,16.5],['written',4.125,16.5]] as [string,number,number][]){
    const id=`k3-${when}-${name}`,content='x'.repeat(8000),reported=(2000*prompt+8000*completion)/1e6;usage={prompt_tokens:2000,completion_tokens:8000,total_tokens:10000,cost:reported};
    const res=await chatCompletion(`k3-${when}`,new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json','x-request-id':id},body:JSON.stringify({model:K3,messages:[{role:'user',content}],max_tokens:8000})}),upstream);
    assert.equal(res.status,200);const row=settled(id);
    assert.equal(row.reserveCents,Math.ceil((assumedInput(8000)*3.3+8000*16.5)/1e6*120),id);
    assert.equal(Number(row.chargeExact),Number((reported*120).toFixed(6)),id);assert.ok(row.reserveCents>=Number(row.chargeExact),id);
  }};
await covered('listed');

// Claude Opus through the relay: markers only on the copy that goes out, only its two hosts, capped, and the charge is the reported cost x 1.2.
{
  const OPUS='anthropic/claude-opus-5.5';menu=[...menu,model(OPUS)];hosts=[...hosts,at(OPUS,'Google',4,20),at(OPUS,'Amazon Bedrock',4,20),at(OPUS,'Azure',4,20)];reset();await platformModels();
  const {withCacheMarkers}=await import('@/lib/platform-ai/proxy');
  const mark={cache_control:{type:'ephemeral'}},tool={role:'assistant',content:null,tool_calls:[{id:'c1',type:'function',function:{name:'f',arguments:'{}'}}]};
  const messages=[{role:'system',content:'rules'},{role:'user',content:'one'},{role:'assistant',content:'two'},{role:'user',content:[{type:'text',text:'three'},{type:'text',text:'four'}]},tool,{role:'tool',tool_call_id:'c1',content:'five'}];
  const before=JSON.stringify(messages),marked=withCacheMarkers(messages);
  assert.equal(JSON.stringify(messages),before,'the request itself is not changed');
  assert.deepEqual(marked,[{role:'system',content:[{type:'text',text:'rules',...mark}]},messages[1],{role:'assistant',content:[{type:'text',text:'two',...mark}]},
    {role:'user',content:[{type:'text',text:'three'},{type:'text',text:'four',...mark}]},tool,{role:'tool',tool_call_id:'c1',content:[{type:'text',text:'five',...mark}]}]);
  const saved={...process.env};fs.mkdirSync('data/geoip',{recursive:true});
  const {countryMmdb,FIXTURE_NETWORKS,fixtureIp}=await import('./fixtures/mmdb-country-fixture');
  fs.writeFileSync('data/geoip/dbip-country-lite.mmdb',countryMmdb(FIXTURE_NETWORKS,new Date(Date.now()-86_400_000)));
  Object.assign(process.env,{AI_REGION_COUNTRY_SOURCE:'geoip',AI_CLOSED_WEIGHT_FAMILIES:'anthropic'});
  account('opus',10000);
  const send=(id:string,name:string,headers:Record<string,string>,extra:object={})=>chatCompletion('opus',new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json','x-request-id':id,...headers},
    body:JSON.stringify({model:name,messages:[{role:'system',content:'rules'},{role:'user',content:'hi'}],max_tokens:1000,...extra})}),upstream);
  usage={prompt_tokens:5000,completion_tokens:500,total_tokens:5500,cost:0.0123,prompt_tokens_details:{cached_tokens:4000}};
  assert.equal((await send('opus-allowed',OPUS,{'x-real-ip':fixtureIp('US')})).status,200);
  assert.deepEqual(relayed.messages,[{role:'system',content:[{type:'text',text:'rules',...mark}]},{role:'user',content:[{type:'text',text:'hi',...mark}]}]);
  assert.deepEqual(relayed.provider,{zdr:true,data_collection:'deny',only:['Amazon Bedrock','Google'],ignore:IGNORE,max_price:{prompt:4,completion:20}});
  assert.equal(Number(settled('opus-allowed').chargeExact),1.476,'0.0123 USD x 1.2');
  await assert.rejects(send('opus-blocked',OPUS,{'x-real-ip':fixtureIp('CN')}),/model_unavailable/);
  await assert.rejects(send('opus-unknown',OPUS,{}),/model_unavailable/);
  // the region answer is lost while the request waits for its turn: nothing is sent, nothing is charged
  const untouched=relayed={};
  await assert.rejects(chatCompletion('opus',new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json','x-request-id':'opus-waited','x-real-ip':fixtureIp('US')},
    body:JSON.stringify({model:OPUS,messages:[{role:'user',content:'hi'}],max_tokens:1000})}),upstream,()=>{process.env.AI_CLOSED_WEIGHT_FAMILIES='';return true;}),/model_unavailable/);
  assert.equal(relayed,untouched);process.env.AI_CLOSED_WEIGHT_FAMILIES='anthropic';
  await send('no-markers-1',V4,{'x-real-ip':fixtureIp('US')});assert.deepEqual(relayed.messages,[{role:'system',content:'rules'},{role:'user',content:'hi'}],'other models are sent as they came');
  for(const k of ['AI_REGION_COUNTRY_SOURCE','AI_CLOSED_WEIGHT_FAMILIES'])if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];
  menu=menu.filter(m=>m.id!==OPUS);hosts=hosts.filter(h=>h.model_id!==OPUS);reset();await platformModels();
}

// The list cannot be read: nothing is loosened. Only models whose providers are fixed in the code are offered.
listUp=false;reset();
const warn=console.warn;console.warn=()=>{};
assert.deepEqual((await listAiModels()).map(m=>m.id),['deepseek/deepseek-v4-pro','x-ai/grok-4.3',K3]);
assert.deepEqual((await zeroRetentionRouting('anthropic/claude-opus-5.5')).provider.max_price,{prompt:4,completion:20},'Claude Opus is capped without the list too');
assert.deepEqual(await cap(),{prompt:3.3,completion:16.5},'Kimi K3 is capped without the list too');
assert.deepEqual(await prices(),{[K3]:STANDARD[K3],[V4]:STANDARD[V4]});await covered('unlisted');
assert.deepEqual(await zeroRetentionRouting('a/good'),{provider:{zdr:true,data_collection:'deny',ignore:IGNORE},service_tier:'default'},'no known price: still only the standard tier');
console.warn=warn;
console.log('PASS: international Skill catalog follows supplier text capabilities and actual prices; configured/fallback defaults are catalog-bound; only models with a zero-retention provider are offered');
