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
const {listAiModels,defaultAiModel,resolveAiModel}=await import('@/lib/ai-models');
assert.deepEqual((await listAiModels()).map(m=>m.id),['new-provider/new-model','qwen/test-free']);
assert.equal((await defaultAiModel()).id,'new-provider/new-model');assert.equal((await resolveAiModel('qwen/test-free')).id,'qwen/test-free');assert.equal((await resolveAiModel('unknown')).id,'new-provider/new-model');
process.env.OPENROUTER_MODEL='removed-model';assert.equal((await defaultAiModel()).id,'new-provider/new-model');

// Only models with a provider that keeps nothing are offered, by the provider rules of the main repository.
const {clearCatalogCache,platformModels}=await import('@/lib/platform-ai/catalog');
const {clearZeroRetentionCache,zeroRetentionRouting,zeroRetentionMaxPrice}=await import('@/lib/platform-ai/zero-retention');
const reset=()=>{clearCatalogCache();clearZeroRetentionCache();};
const IGNORE=['DeepSeek','Moonshot AI','Alibaba','Baidu','SiliconFlow','StreamLake'];
menu=['a/none','a/only-excluded','a/only-safety','a/mixed','a/good','deepseek/deepseek-v4-pro','x-ai/grok-4.3','a/two-prices','a/priority-only'].map(id=>model(id));
hosts=[host('a/only-excluded','Alibaba'),host('a/only-excluded','SiliconFlow'),host('a/only-safety','Google',true,'0.000001','google-vertex'),
  host('a/mixed','Google',true,'0.000001','google-vertex'),host('a/mixed','Parasail',false,'0.000002'),host('a/mixed','Together',false,'0.000005'),host('a/good','Parasail'),
  host('deepseek/deepseek-v4-pro','Relace'),host('deepseek/deepseek-v4-pro','DeepInfra',false,'0.0000013'),host('x-ai/grok-4.3','Elsewhere'),
  host('a/two-prices','xAI',false,'0.000002','xai'),host('a/two-prices','xAI',false,'0.000004','xai','priority'),host('a/priority-only','Parasail',false,'0.000001','parasail','ultrafast')];
reset();
assert.deepEqual((await listAiModels()).map(m=>m.id),['a/only-safety','a/mixed','a/good','deepseek/deepseek-v4-pro','a/two-prices']);
assert.equal((await defaultAiModel()).id,'deepseek/deepseek-v4-pro','a configured model without such a provider falls back to the platform default');
for(const id of ['a/none','a/only-excluded','x-ai/grok-4.3'])assert.equal((await resolveAiModel(id)).id,'deepseek/deepseek-v4-pro',id);
assert.deepEqual(await zeroRetentionRouting('a/good'),{provider:{zdr:true,data_collection:'deny',ignore:IGNORE,max_price:{prompt:1,completion:3}}});
assert.deepEqual(await zeroRetentionRouting('deepseek/deepseek-v4-pro'),{provider:{zdr:true,data_collection:'deny',only:['DeepInfra','Azure'],ignore:IGNORE,max_price:{prompt:1.3,completion:3}}});
// One provider, two prices: the priority tier costs twice as much and must not be used, not even when the standard one is down.
assert.deepEqual((await zeroRetentionRouting('a/two-prices')).provider.max_price,{prompt:2,completion:3});
assert.ok(!(await listAiModels()).some(m=>m.id==='a/priority-only'),'a model that only the priority tier serves is not offered');
assert.deepEqual(await zeroRetentionMaxPrice('a/mixed'),{prompt:5,completion:3},'the dearest provider that may be used');
assert.equal(listCalls,2,'the list is kept for a few minutes');

// The AI relay carries the same limits, which the caller cannot set, and settles as before.
const {chatCompletion}=await import('@/lib/platform-ai/proxy');
const {withTransaction,getDb}=await import('@/lib/db');
const {grantCredits}=await import('@/lib/credits');
fs.mkdirSync('data',{recursive:true});fs.writeFileSync('data/users.json',JSON.stringify([{id:'relay',username:'relay',email:'relay@example.test',displayName:'R',passwordHash:'',createdAt:'2026-01-01'}]));
process.env.OPENROUTER_API_KEY='synthetic';
withTransaction(d=>grantCredits(d,{userId:'relay',pool:'topup',amountCents:10000,ledgerKind:'recharge'}));
let relayed:Record<string,unknown>={};
const upstream=(async(url:string|URL|Request,init?:RequestInit)=>{assert.equal(String(url),'https://openrouter.ai/api/v1/chat/completions');relayed=JSON.parse(String(init?.body));
  return Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],usage:{prompt_tokens:1000,completion_tokens:1000,total_tokens:2000,cost:0.004}});}) as typeof fetch;
const relay=(model:string,extra:object={})=>chatCompletion('relay',new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:'hi'}],max_tokens:1000,stream:false,...extra})}),upstream);
await platformModels();
for(const extra of [{provider:{zdr:false}},{service_tier:'priority'}])await assert.rejects(relay('a/two-prices',extra),/invalid_request/);
const answered=await relay('a/two-prices');
assert.equal(answered.status,200,await answered.clone().text());
assert.deepEqual([relayed.model,relayed.provider,relayed.service_tier],['a/two-prices',{zdr:true,data_collection:'deny',ignore:IGNORE,max_price:{prompt:2,completion:3}},undefined]);
assert.equal((getDb().prepare("SELECT state FROM platform_ai_request WHERE userId='relay'").get() as {state:string}).state,'settled');

// Ten at once wait for their turn. The supplier is not asked again after a 429: what it charges then is not documented.
const {QUEUE_LIMITS}=await import('@/lib/platform-ai/queue');QUEUE_LIMITS.pollMs=10;
let running=0,most=0,asked=0,refuse=false;
const slow=(async()=>{asked++;if(refuse)return Response.json({error:{code:'limit_requests',message:'Rate limit exceeded'}},{status:429});most=Math.max(most,++running);await new Promise(r=>setTimeout(r,100));running--;
  return Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],usage:{prompt_tokens:1000,completion_tokens:1000,total_tokens:2000,cost:0.004}});}) as typeof fetch;
const text=()=>chatCompletion('relay',new Request('https://www.workdeck.ai/api/account/ai/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'a/good',messages:[{role:'user',content:'hi'}],max_tokens:1000})}),slow);
assert.ok((await Promise.all(Array.from({length:10},text))).every(r=>r.status===200));assert.deepEqual([asked,most],[10,4]);
asked=0;refuse=true;await assert.rejects(text(),/busy/);assert.equal(asked,1);
assert.deepEqual(getDb().prepare("SELECT state,COUNT(*) n FROM platform_ai_request GROUP BY state ORDER BY state").all(),[{state:'released',n:1},{state:'settled',n:11}]);

// The list cannot be read: nothing is loosened. Only models whose providers are fixed in the code are offered.
listUp=false;reset();
const warn=console.warn;console.warn=()=>{};
assert.deepEqual((await listAiModels()).map(m=>m.id),['deepseek/deepseek-v4-pro','x-ai/grok-4.3']);
assert.deepEqual(await zeroRetentionRouting('a/good'),{provider:{zdr:true,data_collection:'deny',ignore:IGNORE},service_tier:'default'},'no known price: the standard tier is asked for by name');
console.warn=warn;
console.log('PASS: international Skill catalog follows supplier text capabilities and actual prices; configured/fallback defaults are catalog-bound; only models with a zero-retention provider are offered');
