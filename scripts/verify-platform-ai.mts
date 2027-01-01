// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
assert.ok(!fs.existsSync('data')&&!fs.existsSync('package.json'),'Use a fresh temporary cwd');
fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:['qwen3.8-max']}));
process.env.BAILIAN_AUTHORIZED_MODELS_FILE=process.cwd()+'/authorized.json';
fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:['qwen3.8-max']}));
process.env.BAILIAN_AVAILABLE_MODELS_FILE=process.cwd()+'/available.json';
fs.mkdirSync('data');fs.writeFileSync('data/users.json','[]');
fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1}));
Object.assign(process.env,{NEXT_PUBLIC_AWD_SITE:'cn',NODE_ENV:'production',DASHSCOPE_API_KEY:'synthetic-bailian-key',BAILIAN_BASE_URL:'https://ws-test.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',AWD_KEY_ENCRYPTION_SECRET:'synthetic-platform-encryption',OPENROUTER_PROVISIONING_KEY:'synthetic-or-management'});
const {getDb,withTransaction,closeDb}=await import('@/lib/db');
const {grantCredits,getBalance}=await import('@/lib/credits');
const {generateApiKey,issueLoginKey,revokeApiKey}=await import('@/lib/api-keys');
const {issueRuntimeToken,resolveRuntimeUser}=await import('@/lib/platform-ai/auth');
const {parseBailianModel,usageCostCny,clearCatalogCache,platformModels}=await import('@/lib/platform-ai/catalog');
const {validateChat,classifyUpstreamError}=await import('@/lib/platform-ai/proxy');
const {reserve,submitted,settle,requestRow,pending,recoverPending,retireOpenRouter}=await import('@/lib/platform-ai/billing');
const {settleUsage}=await import('@/lib/ai-quota');
const {POST:chat}=await import('@/app/api/account/ai/v1/chat/completions/route');
const {POST:keyRoute}=await import('@/app/api/account/ai-key/route');
const {NextRequest}=await import('next/server');
const {__setFetchForTests:setMgmtFetch}=await import('@/lib/openrouter-mgmt');
const originalFetch=globalThis.fetch;
const price=(type:string,amount:number)=>({type,price:String(amount),price_unit:'每百万tokens',time_band:'standard'});
const rawModel={model:'qwen3.8-max',name:'Synthetic model',capabilities:['TG','VU','Reasoning'],features:['function-calling'],inference_metadata:{request_modality:['Text','Image'],response_modality:['Text']},model_info:{context_window:1000000,max_input_tokens:991808,max_output_tokens:131072},prices:[{range_name:'输入<=32k',prices:[price('input_token',1),price('output_token',2),price('input_token_cache',0.1)]},{range_name:'32k<输入<=1m',prices:[price('input_token',3),price('output_token',6),price('input_token_cache',0.3)]}]};
const model=parseBailianModel(rawModel)!;assert.ok(model);
let counted=0;const check=async(name:string,fn:()=>unknown|Promise<unknown>)=>{await fn();console.log('OK',name);counted++;};
function user(cents=10000){const id=randomUUID(),users=JSON.parse(fs.readFileSync('data/users.json','utf8'));users.push({id,username:`test-${id}`,displayName:'Synthetic',passwordHash:'unused',createdAt:new Date().toISOString()});fs.writeFileSync('data/users.json',JSON.stringify(users));if(cents)withTransaction(db=>grantCredits(db,{userId:id,pool:'topup',amountCents:cents,ledgerKind:'recharge'}));const k=generateApiKey(id).key!;return {id,key:k.plaintextKey,keyId:k.info.id};}
function accountRequest(u:ReturnType<typeof user>,protocol=true){return new NextRequest('https://www.aiworkdeck.com/api/account/ai-key',{method:'POST',headers:{Authorization:`Bearer ${u.key}`,...(protocol?{'X-AWD-AI-Protocol':'2'}:{})}});}
function callRequest(token:string,body:unknown,id=randomUUID()){return new Request('https://www.aiworkdeck.com/api/account/ai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','X-Request-Id':id},body:JSON.stringify(body)});}
let providerCalls=0,catalogCalls=0,lastBody:any;
let providerReply:()=>Promise<Response>=async()=>Response.json({id:'synthetic',choices:[{message:{role:'assistant',content:'OK'}}],usage:{prompt_tokens:100,completion_tokens:10}});
globalThis.fetch=async(resource,init)=>{const url=String(resource);assert.ok(url.startsWith('https://ws-test.cn-beijing.maas.aliyuncs.com/'),'Unexpected network blocked');assert.equal(new Headers(init?.headers).get('authorization'),'Bearer synthetic-bailian-key');if(url.includes('/api/v1/models')){catalogCalls++;return Response.json({success:true,output:{total:1,models:[rawModel]}});}assert.ok(url.endsWith('/chat/completions'));providerCalls++;lastBody=JSON.parse(String(init?.body));return providerReply();};
await check('supplier errors are safely classified',async()=>{
  for(const [status,message,code] of [[400,'product is not activated','model_not_activated'],[403,'Forbidden','upstream_permission_denied'],[429,'rate limit','busy'],[400,'InvalidParameter','invalid_request'],[503,'failure','upstream_failed']] as const){
    assert.equal((await classifyUpstreamError(Response.json({error:{message}},{status}))).code,code);
  }
  assert.equal((await classifyUpstreamError(new Response('not json',{status:400}))).code,'upstream_failed');
});
await check('availability snapshot fails closed and filters authorized models',async()=>{
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:['unavailable-other']}));
  await assert.rejects(platformModels(),/catalog_unavailable/);
  fs.unlinkSync('available.json');await assert.rejects(platformModels(),/catalog_unavailable/);
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'wrong-workspace',models:[model.id]}));await assert.rejects(platformModels(),/catalog_unavailable/);
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));clearCatalogCache();
});
await check('verified thinking-only constraints apply before billing reservation',()=>{
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id],constraints:{[model.id]:{thinking:true,temperature:1}}}));
  const result=validateChat({model:model.id,messages:[{role:'user',content:'Hi'}],max_tokens:100,temperature:0.7,enable_thinking:false},model);
  assert.equal(result.body.enable_thinking,true);assert.equal(result.body.temperature,1);
  assert.equal(result.thinking,true);assert.equal(result.outputTokens,200);
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));
});
await check('curated catalog excludes usable historical models and never substitutes unavailable selections',async()=>{
  const savedFetch=globalThis.fetch;
  const ids=['qwen3.8-max','qwen4-max','deepseek-v4-pro-0813','deepseek-v4.1-flash-1017','kimi/kimi-k3.1-pro','glm-5.3','MiniMax/MiniMax-M3.1-Flash','qwen3.8-flash','kimi-k3','MiniMax-M2.5'];
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:ids}));
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:ids}));
  globalThis.fetch=async()=>Response.json({success:true,output:{total:ids.length,models:ids.map(id=>({...rawModel,model:id}))}});
  clearCatalogCache();
  const [internal,menu]=await Promise.all([platformModels(globalThis.fetch,true),platformModels()]);
  assert.deepEqual(internal.map(m=>m.id),ids.slice(0,8));assert.deepEqual(menu.map(m=>m.id),ids.slice(0,7));
  assert.deepEqual((await platformModels()).map(m=>m.id),ids.slice(0,7));
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:ids.filter(id=>id!=='glm-5.3')}));
  assert.deepEqual((await platformModels()).map(m=>m.id),ids.slice(0,7).filter(id=>id!=='glm-5.3'));
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));
  fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));
  globalThis.fetch=savedFetch;clearCatalogCache();
});
await check('DeepSeek peak/offpeak pricing observes Beijing boundaries and refuses incomplete bands',()=>{
 const prices=[{range_name:'Default',prices:['peak','offpeak'].flatMap(time_band=>[price('input_token',time_band==='peak'?2:1),price('output_token',time_band==='peak'?8:4)].map(p=>({...p,time_band})))}];
 const peakModel=parseBailianModel({...rawModel,prices})!;assert.ok(peakModel);
 for(const [at,cost] of [['2026-11-03T23:59:59Z',1],['2026-11-04T00:00:00Z',2],['2026-11-04T13:59:59Z',2],['2026-11-04T14:00:00Z',1]] as const)assert.equal(usageCostCny(peakModel,{prompt_tokens:1000000,completion_tokens:0},false,at),cost);
 assert.equal(parseBailianModel({...rawModel,prices:[{...prices[0],prices:prices[0].prices.filter(p=>p.time_band==='peak')}]}),null);
});
await check('MiniMax missing supplier output limit uses verified application cap',()=>{assert.equal(parseBailianModel({...rawModel,model:'MiniMax/MiniMax-M3.1-Flash',model_info:{...rawModel.model_info,max_output_tokens:null}})?.maxOutputTokens,8192);assert.equal(parseBailianModel({...rawModel,model_info:{...rawModel.model_info,max_output_tokens:null}}),null);});
await check('decimal price tier boundaries and cache discount',()=>{assert.equal(usageCostCny(model,{prompt_tokens:32000,completion_tokens:0},false),0.032);assert.equal(usageCostCny(model,{prompt_tokens:32001,completion_tokens:0},false),0.096003);assert.equal(usageCostCny(model,{prompt_tokens:100,completion_tokens:10,prompt_tokens_details:{cached_tokens:50}},false),0.000075);assert.throws(()=>usageCostCny(model,{prompt_tokens:100,completion_tokens:10,prompt_tokens_details:{cached_tokens:101}},false));});
// Prices as the live Bailian catalogue returned them on 2026-12-23, including the rows that must not price a normal call.
const qwen4Raw={...rawModel,model:'qwen4-max',name:'Qwen4-Max',prices:[{range_name:'Default',prices:[price('input_token',10),price('output_token',30),price('input_token_cache',0.5),price('input_token_batch',5),price('output_token_batch',15),price('input_token_cache_creation_5m',12.5),price('input_token_cache_creation_1h',20),price('input_token_cache_read',0.5)]}]};
const q4Snapshot=(ids:string[])=>{for(const f of ['authorized.json','available.json'])fs.writeFileSync(f,JSON.stringify({workspaceId:'ws-test',models:ids}));};
/** The supplier lists qwen4-max first, so a default that follows catalogue order would pick it. */
async function withQwen4(ids:string[],fn:()=>Promise<void>,reply?:(body:any)=>Response) {
  const savedFetch=globalThis.fetch,all=[qwen4Raw,{...rawModel,name:'Qwen3.8-Max'},{...rawModel,model:'glm-5.3',name:'GLM-5.3'}];
  q4Snapshot(ids);clearCatalogCache();
  globalThis.fetch=async(resource,init)=>String(resource).includes('/api/v1/models')?Response.json({success:true,output:{total:all.length,models:all}}):reply!(JSON.parse(String(init?.body)));
  try{await fn();}finally{q4Snapshot([model.id]);globalThis.fetch=savedFetch;clearCatalogCache();}
}
const modelsFor=async(u:ReturnType<typeof user>)=>{const {GET}=await import('@/app/api/account/ai/v1/models/route');return GET(callRequest(issueRuntimeToken(u.id,accountRequest(u)),{}));};
await check('qwen4-max is listed with its price and hint, thinking off unless asked',()=>withQwen4(['qwen4-max','qwen3.8-max'],async()=>{
  const body=await (await modelsFor(user())).json();
  assert.deepEqual(body.models.map((m:any)=>[m.id,m.name,m.note]),[['qwen4-max','Qwen4-Max','long_files'],['qwen3.8-max','Qwen3.8-Max',undefined]]);
  const q4=parseBailianModel(qwen4Raw)!,ask=(m:typeof q4,extra={})=>validateChat({model:m.id,messages:[{role:'user',content:'x'}],...extra},m).body;
  assert.equal(ask(q4).enable_thinking,false);assert.equal(ask(model).enable_thinking,false);assert.equal(ask(q4,{enable_thinking:true}).enable_thinking,true);
}));
await check('no mainland default is ever qwen4-max: normal, qwen3.8-max gone, qwen4-max alone',async()=>{
  const menu=await import('@/lib/ai-models'),{aiRegion}=await import('@/lib/platform-ai/ai-region');
  const defaultAiModel=()=>menu.defaultAiModel(aiRegion(new Headers()));
  const defaults=async(u=user())=>[(await (await modelsFor(u)).json()).defaultModel,(await (await keyRoute(accountRequest(u))).json()).defaultModel,(await defaultAiModel()).id];
  await withQwen4(['qwen4-max','qwen3.8-max','glm-5.3'],async()=>{
    assert.deepEqual(await defaults(),['qwen3.8-max','qwen3.8-max','qwen3.8-max']);
  });
  await withQwen4(['qwen4-max','glm-5.3'],async()=>assert.deepEqual(await defaults(),['glm-5.3','glm-5.3','glm-5.3']));
  await withQwen4(['qwen4-max'],async()=>{
    const u=user();assert.equal((await modelsFor(u)).status,503);assert.equal((await keyRoute(accountRequest(u))).status,503);await assert.rejects(defaultAiModel(),/catalog_unavailable/);
  });
});
await check('a qwen4-max chat is charged cost x 1.2 through the route, cache hits at their own price, fraction carried',async()=>{
  fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1.2}));
  const usage={prompt_tokens:100000,completion_tokens:1000,prompt_tokens_details:{cached_tokens:60000}};
  try{await withQwen4(['qwen4-max','qwen3.8-max'],async()=>{
    const u=user(),tok=issueRuntimeToken(u.id,accountRequest(u)),before=getBalance(u.id);
    for(const [stream,charged,carry] of [[false,55,'0.2'],[true,55,'0.4']] as const){
      const id=randomUUID(),response=await chat(callRequest(tok,{model:'qwen4-max',messages:[{role:'user',content:'x'.repeat(100000)}],max_tokens:1000,stream},id));
      assert.equal(response.status,200);assert.ok((await response.text()).includes('OK'));
      const row=requestRow(u.id,id)!;assert.equal(row.state,'settled');assert.equal(row.model,'qwen4-max');assert.deepEqual(JSON.parse(row.usageJson!),usage);
      assert.equal(row.costCny,0.46);assert.equal(row.chargeExact,'55.2');assert.equal(row.chargedCents,charged);
      assert.equal((getDb().prepare("SELECT carryCents c FROM ai_charge_carry WHERE userId=? AND payer='wallet'").get(u.id) as any).c,carry);
    }
    assert.equal(getBalance(u.id),before-110);
  },body=>body.stream?new Response(`data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: ${JSON.stringify({choices:[],usage})}\n\ndata: [DONE]\n\n`):Response.json({choices:[{message:{role:'assistant',content:'OK'}}],usage}));}
  finally{fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1}));}
});
await check('taking qwen4-max out of the available snapshot hides it and refuses new calls at once, cached catalogue included',async()=>{
  let calls=0;
  await withQwen4(['qwen4-max','qwen3.8-max'],async()=>{
    const u=user(),tok=issueRuntimeToken(u.id,accountRequest(u)),ask=(id=randomUUID())=>chat(callRequest(tok,{model:'qwen4-max',messages:[{role:'user',content:'Hi'}],max_tokens:10},id));
    assert.equal((await ask()).status,200);assert.equal(calls,1);
    fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:['qwen3.8-max']}));
    assert.deepEqual((await (await modelsFor(u)).json()).models.map((m:any)=>m.id),['qwen3.8-max']);
    const before=getBalance(u.id),id=randomUUID(),refused=await ask(id);
    assert.equal(refused.status,404);assert.equal((await refused.json()).error.code,'model_unavailable');
    assert.equal(calls,1);assert.equal(requestRow(u.id,id),undefined);assert.equal(getBalance(u.id),before);
  },()=>{calls++;return Response.json({choices:[{message:{role:'assistant',content:'OK'}}],usage:{prompt_tokens:10,completion_tokens:1}});});
});
await check('explicit cache cannot enter through either marker and a cache write is never billed as plain input',()=>{
  for(const mark of [{cache_control:{type:'ephemeral'}},{prompt_cache_breakpoint:{mode:'explicit'}}]){
    const text={type:'text',text:'x'},tool={type:'function',function:{name:'f'}};
    for(const raw of [{messages:[{role:'user',content:[{...text,...mark}]}]},{messages:[{role:'user',content:'x',...mark}]},{messages:[{role:'user',content:'x'}],tools:[{...tool,...mark}]},{messages:[{role:'user',content:'x'}],tools:[{...tool,function:{name:'f',...mark}}]}])
      assert.throws(()=>validateChat({model:model.id,...raw},model),/invalid_request/,JSON.stringify(raw));
  }
  assert.throws(()=>validateChat({model:model.id,messages:[{role:'user',content:'x'}],prompt_cache_options:{mode:'implicit'}},model),/invalid_request/);
  for(const field of ['cache_creation_tokens','cache_write_tokens','cache_creation_input_tokens']){
    assert.throws(()=>usageCostCny(model,{prompt_tokens:100,completion_tokens:1,prompt_tokens_details:{[field]:50}},false),/usage_pending/,field);
    assert.ok(usageCostCny(model,{prompt_tokens:100,completion_tokens:1,prompt_tokens_details:{[field]:0}},false)>0);
  }
});
await check('unpriced, unsupported units and batch-only models fail closed',()=>{assert.equal(parseBailianModel({...rawModel,prices:[]}),null);assert.equal(parseBailianModel({...rawModel,prices:[{range_name:'Default',prices:[{...price('input_token',1),time_band:'batch'},price('output_token',2)]}]}),null);assert.equal(parseBailianModel({...rawModel,prices:[{range_name:'unknown',prices:[price('input_token',1),price('output_token',2)]}]}),null);});
const a=user(),token=issueRuntimeToken(a.id,accountRequest(a));
await check('AI runtime token is stable, signed, account-key-bound and scoped',()=>{assert.equal(issueRuntimeToken(a.id,accountRequest(a)),token);assert.equal(resolveRuntimeUser(callRequest(token,{}))?.id,a.id);assert.equal(resolveRuntimeUser(callRequest(token+'x',{})),null);assert.equal(resolveRuntimeUser(callRequest(a.key,{})),null);});
await check('legacy cn client never receives OR key',async()=>{const response=await keyRoute(accountRequest(a,false));assert.equal(response.status,409);assert.equal((await response.json()).error,'client_upgrade_required');});
await check('cn descriptor contains only scoped runtime token and same-site route',async()=>{const response=await keyRoute(accountRequest(a));assert.equal(response.status,200);const d=await response.json();assert.equal(d.apiKey,token);assert.equal(d.provider,'bailian');assert.equal(d.baseUrl,'https://www.aiworkdeck.com/api/account/ai/v1');assert.equal(d.defaultModel,'qwen3.8-max');assert.equal(d.openrouterKey,undefined);assert.ok(!JSON.stringify(d).includes('synthetic-bailian-key'));});
await check('a phone / add-in bridge key gets a working AI descriptor, until it expires (dev-board#430)',async()=>{const b=user(),key=issueLoginKey(b.id,'Office 插件',true).plaintextKey,ask=()=>keyRoute(accountRequest({...b,key}));const response=await ask();assert.equal(response.status,200);const d=await response.json();assert.equal(resolveRuntimeUser(callRequest(d.apiKey,{}))?.id,b.id);getDb().prepare("UPDATE api_keys SET createdAt='2026-01-01T00:00:00.000Z' WHERE userId=? AND bridge=1").run(b.id);assert.ok(resolveRuntimeUser(callRequest(d.apiKey,{})));const late=await ask().catch((e:Error)=>e);assert.ok(late instanceof Error||late.status===401);});
await check('catalog cached without extra supplier calls',async()=>{const n=catalogCalls;await platformModels();await platformModels();assert.equal(catalogCalls,n);});
await check('untrusted cost/provider controls and builtin tools rejected',()=>{assert.throws(()=>validateChat({messages:[{role:'user',content:'x'}],model:model.id,usage:{cost:0}},model));assert.throws(()=>validateChat({messages:[{role:'user',content:'x'}],model:model.id,tools:[{type:'web_search'}]},model));});
await check('non-stream request charges once from trusted usage',async()=>{const id=randomUUID(),before=getBalance(a.id),body={model:model.id,messages:[{role:'user',content:'Hello'}],max_tokens:100,stream:false};const response=await chat(callRequest(token,body,id));assert.equal(response.status,200);assert.equal((await response.json()).choices[0].message.content,'OK');assert.equal(requestRow(a.id,id)?.state,'settled');assert.equal(getBalance(a.id),before);assert.equal(requestRow(a.id,id)?.chargedCents,0);assert.ok(Number(requestRow(a.id,id)?.chargeExact)>0,'below one fen: carried, not rounded up');const n=providerCalls;const repeat=await chat(callRequest(token,body,id));assert.equal(repeat.status,409);assert.equal(providerCalls,n);});
await check('stream DONE is held until settlement, including no-space frames',async()=>{providerReply=async()=>new Response('data:{"id":"s","choices":[{"delta":{"content":"OK"}}]}\n\ndata:{"id":"s","choices":[],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata:[DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});const id=randomUUID();const response=await chat(callRequest(token,{model:model.id,messages:[{role:'user',content:'Hi'}],stream:true,max_tokens:100},id));const text=await response.text();assert.ok(text.includes('OK'));assert.equal((text.match(/\[DONE\]/g)||[]).length,1);assert.equal(requestRow(a.id,id)?.state,'settled');});
await check('definitive rejection refunds exactly, network uncertainty stays pending',async()=>{const before=getBalance(a.id);providerReply=async()=>new Response('{}',{status:429});const id=randomUUID();assert.equal((await chat(callRequest(token,{model:model.id,messages:[{role:'user',content:'Hi'}],max_tokens:100},id))).status,429);assert.equal(requestRow(a.id,id)?.state,'released');assert.equal(getBalance(a.id),before);providerReply=async()=>{throw new Error('connection_lost');};const id2=randomUUID();assert.equal((await chat(callRequest(token,{model:model.id,messages:[{role:'user',content:'Hi'}],max_tokens:100},id2))).status,502);assert.equal(requestRow(a.id,id2)?.state,'usage_pending');assert.ok(getBalance(a.id)<before);});
await check('helper models: served and charged by the gateway, described apart, never in the menu or the default; without a grant they are refused',async()=>{
  const flash={...rawModel,model:'qwen3.8-flash',name:'Flash',prices:[{range_name:'Default',prices:[price('input_token',0.8),price('output_token',2.7),price('input_token_cache',0.1)]}]};
  const omni={...rawModel,model:'qwen3.8-omni-flash',name:'Omni',capabilities:['Multimodal-Omni'],inference_metadata:{request_modality:['Text','Image','Audio'],response_modality:['Text']},prices:[{range_name:'Default',prices:[price('omni_input_token',0.8),price('omni_output_token',2.7),price('omni_input_token_cache',0.1)]}]};
  const grant=(models:string[])=>{for(const f of ['authorized.json','available.json'])fs.writeFileSync(f,JSON.stringify({workspaceId:'ws-test',models}));};
  const saved=globalThis.fetch,sent:any[]=[];
  globalThis.fetch=async(resource,init)=>{if(String(resource).includes('/api/v1/models'))return Response.json({success:true,output:{total:3,models:[flash,omni,rawModel]}});sent.push(JSON.parse(String(init!.body)));return Response.json({id:'x',choices:[{message:{role:'assistant',content:'OK'}}],usage:{prompt_tokens:1000,completion_tokens:100}});};clearCatalogCache();
  fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1.2}));
  try{
    grant([model.id,'qwen3.8-flash','qwen3.8-omni-flash']);const u=user(),tok=issueRuntimeToken(u.id,accountRequest(u));
    const audio=[{role:'user',content:[{type:'input_audio',input_audio:{format:'wav',data:'UklGRg=='}},{type:'text',text:'x'}]}],image=[{role:'user',content:[{type:'image_url',image_url:{url:'data:image/png;base64,AAAA'}}]}];
    for(const [id,messages] of [['qwen3.8-flash',image],['qwen3.8-omni-flash',audio]] as const){
      const rid=randomUUID(),r=await chat(callRequest(tok,{model:id,messages,max_tokens:100,enable_thinking:false},rid));assert.equal(r.status,200,id);assert.equal(sent.at(-1).model,id);
      const row=requestRow(u.id,rid)!;assert.equal(row.state,'settled');assert.equal(Number(row.costCny).toFixed(6),'0.001070');assert.equal(row.margin,1.2);
    }
    const list=await (await modelsFor(u)).json();
    assert.deepEqual(list.models.map((m:any)=>m.id),[model.id]);assert.equal(list.defaultModel,model.id);
    assert.deepEqual(list.helperModels.map((m:any)=>[m.id,m.supportsVision,m.supportsAudio]),[['qwen3.8-flash',true,false],['qwen3.8-omni-flash',true,true]]);
    grant([model.id]);for(const id of ['qwen3.8-flash','qwen3.8-omni-flash'])assert.equal((await chat(callRequest(tok,{model:id,messages:[{role:'user',content:'x'}]}))).status,404,id);
    grant(['qwen3.8-flash']);assert.equal((await modelsFor(u)).status,503,'helpers alone are no menu');
    assert.equal(sent.length,2);
  }finally{globalThis.fetch=saved;grant([model.id]);fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1}));clearCatalogCache();}
});
await check('activation rejection is localized and releases the reservation',async()=>{
  const b=user(),tok=issueRuntimeToken(b.id,accountRequest(b)),id=randomUUID(),before=getBalance(b.id);
  providerReply=async()=>Response.json({error:{code:'InvalidParameter',message:'product is not activated private-provider-detail'}},{status:400});
  const response=await chat(callRequest(tok,{model:model.id,messages:[{role:'user',content:'Hi'}],max_tokens:100},id));
  assert.equal(response.status,503);const result=await response.json();assert.equal(result.error.code,'model_not_activated');assert.ok(!JSON.stringify(result).includes('private-provider-detail'));assert.equal(requestRow(b.id,id)?.state,'released');assert.equal(getBalance(b.id),before);
});
await check('audio validation normalizes base64 and reserves full input bound',()=>{const omni=parseBailianModel({...rawModel,model:'qwen3.8-omni-flash',capabilities:['Multimodal-Omni'],inference_metadata:{request_modality:['Text','Audio'],response_modality:['Text']},prices:[{range_name:'Default',prices:[price('omni_input_token',0.8),price('omni_output_token',2.7),price('omni_input_token_cache',0.1)]}]})!;assert.ok(omni.supportsAudio);const v=validateChat({model:omni.id,messages:[{role:'user',content:[{type:'input_audio',input_audio:{format:'wav',data:'UklGRg=='}}]}],max_tokens:10},omni);assert.equal(v.inputTokens,omni.maxInputTokens);assert.equal(v.body.messages[0].content[0].input_audio.data,'data:audio/wav;base64,UklGRg==');});
await check('pre-reservation prevents overspend and preserves zero balance',()=>{const b=user(1),id=randomUUID();reserve(b.id,id,{message:'x'},model,100,10,false);assert.equal(getBalance(b.id),0);assert.throws(()=>reserve(b.id,randomUUID(),{message:'x'},model,100,10,false));submitted(b.id,id);settle(b.id,id,{prompt_tokens:100,completion_tokens:10});assert.equal(getBalance(b.id),1,'the hold comes back; a call below one fen takes nothing yet');});
await check('retirement disables first, settles once, then ordinary calls stop depending on OR',async()=>{const b=user(),db=getDb(),calls:string[]=[];db.prepare('INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,?,?,?)').run(b.id,'old-hash',10,new Date().toISOString(),0);setMgmtFetch(async(url,init)=>{calls.push(init?.method||'GET');return Response.json({data:{hash:'old-hash',usage:0.01,limit:10,disabled:true}});});await retireOpenRouter(b.id);assert.deepEqual(calls,['PATCH','GET']);const balance=getBalance(b.id);await retireOpenRouter(b.id);assert.equal(calls.length,2);await retireOpenRouter(b.id,true);assert.equal(getBalance(b.id),balance);assert.equal(calls.length,3);const stale=db.prepare('SELECT * FROM openrouter_keys WHERE userId=?').get(b.id) as any;settleUsage(stale,0.02,10,1);const after=getBalance(b.id);settleUsage(stale,0.02,10,1);assert.equal(getBalance(b.id),after);});
await check('authorization withdrawal invalidates cached catalog and thinking inputs are bounded',async()=>{
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:['other-model']}));
  await assert.rejects(platformModels(),/catalog_unavailable/);
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));
  for(const extra of [{thinking_budget:-1},{thinking_budget:'10'},{reasoning_effort:{}},{enable_thinking:'true'}])assert.throws(()=>validateChat({model:model.id,messages:[{role:'user',content:'x'}],...extra},model));
  assert.equal(validateChat({model:model.id,messages:[{role:'user',content:'x'}],enable_thinking:true,max_tokens:10,thinking_budget:20},model).outputTokens,30);
});
await check('authorization withdrawal while catalog is in flight never returns revoked models',async()=>{
  clearCatalogCache();let finish!:()=>void;const wait=new Promise<void>(r=>finish=r);
  const slow:typeof fetch=async()=>{await wait;return Response.json({success:true,output:{total:1,models:[rawModel]}});};
  const first=platformModels(slow);fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:['other-model']}));const second=platformModels(slow);
  const results=Promise.allSettled([first,second]);finish();assert.ok((await results).every(r=>r.status==='rejected'));
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));clearCatalogCache();
});
await check('cost above reservation persists receipt and pending state without overdraft',()=>{
  const b=user(),id=randomUUID();reserve(b.id,id,{x:1},model,100,10,false);submitted(b.id,id);const before=getBalance(b.id);
  assert.equal(settle(b.id,id,{prompt_tokens:900000,completion_tokens:10000}).state,'usage_pending');assert.equal(getBalance(b.id),before);assert.ok(requestRow(b.id,id)?.costCny!>0);
});
await check('stream supplier activation error stays explicit with uncertain usage pending',async()=>{
  providerReply=async()=>new Response('data: {"error":{"message":"product is not activated"}}\n\ndata: [DONE]\n\n');
  const b=user(),tok=issueRuntimeToken(b.id,accountRequest(b)),id=randomUUID();
  const response=await chat(callRequest(tok,{model:model.id,messages:[{role:'user',content:'Hi'}],stream:true,max_tokens:100},id));
  assert.match(await response.text(),/model_not_activated/);
  assert.equal(requestRow(b.id,id)?.state,'usage_pending');
});
await check('paid cancellation detaches delivery but still settles receipt',async()=>{
  let finish!:()=>void;const ready=new Promise<void>(r=>finish=r);providerReply=async()=>new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'));await ready;c.enqueue(new TextEncoder().encode('data: {"choices":[],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n'));c.close();}}));
  const id=randomUUID(),b=user(),tok=issueRuntimeToken(b.id,accountRequest(b));const response=await chat(callRequest(tok,{model:model.id,messages:[{role:'user',content:'Hi'}],stream:true,max_tokens:100},id));await response.body!.cancel();finish();
  for(let i=0;i<100&&requestRow(b.id,id)?.state!=='settled';i++)await new Promise(r=>setTimeout(r,5));assert.equal(requestRow(b.id,id)?.state,'settled');
});
await check('paid settlement freezes FX, margin, original subscription period and week',()=>{
  const b=user(),db=getDb(),id=randomUUID(),now=Date.now();const start=new Date(now-1000).toISOString(),end=new Date(now+86400000).toISOString();
  db.prepare("INSERT INTO entitlements(userId,feature,orderId,createdAt,expiresAt) VALUES (?,'pro','test-sub',?,?)").run(b.id,start,end);
  const period=Number(db.prepare('INSERT INTO subscription_period(userId,outTradeNo,cycle,startsAt,endsAt,monthlyCents,weeklyCents) VALUES (?,?,0,?,?,1000,100)').run(b.id,randomUUID(),start,end).lastInsertRowid);
  reserve(b.id,id,{x:1},model,100,10,false);const row=requestRow(b.id,id)!;assert.equal(JSON.parse(row.fundingJson).periodId,period);
  db.prepare('UPDATE subscription_period SET endsAt=? WHERE id=?').run(start,period);db.prepare("UPDATE entitlements SET expiresAt=? WHERE userId=?").run(start,b.id);
  fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:20,marginMultiplier:2}));submitted(b.id,id);const result=settle(b.id,id,{prompt_tokens:9980,completion_tokens:10});assert.equal(result.exchangeRate,10);assert.equal(result.margin,1);assert.equal(result.chargedCents,1);assert.equal(result.chargeExact,'1');
  const used=db.prepare('SELECT SUM(amountCents) n FROM subscription_usage WHERE periodId=? AND weekStart=?').get(period,JSON.parse(row.fundingJson).weekStart) as any;assert.equal(used.n,1);
  fs.writeFileSync('data/ai-config.json',JSON.stringify({exchangeRateMode:'manual',exchangeRate:10,marginMultiplier:1}));
});
const {giveConsent,withdrawConsent,consentState,NOTICE_VERSION}=await import('@/lib/web-ai/consent');
await check('processing place: only models listed in the server file count as mainland; the web client asks for no consent while its model is listed (dev-board#2650)',async()=>{
  const {bailianMainlandModels}=await import('@/lib/platform-ai/config');const u=user();
  const file=(extra:object)=>fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id],...extra}));
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id]}));
  const saved=globalThis.fetch;globalThis.fetch=async()=>Response.json({success:true,output:{total:1,models:[rawModel]}});clearCatalogCache();
  const listed=async()=>(await (await modelsFor(u)).json()).mainlandModels;
  try{
    file({});assert.deepEqual(await listed(),[]);assert.equal(consentState(u.id)?.required,true);
    for(const broken of ['qwen3.8-flash',null,{a:1}]){file({mainlandModels:broken});assert.deepEqual(await listed(),[]);}
    file({mainlandModels:[model.id,'qwen3.8-flash',7]});assert.deepEqual(await listed(),[model.id,'qwen3.8-flash']);
    assert.equal(consentState(u.id),null);
    file({mainlandModels:[model.id]});assert.equal(consentState(u.id)?.required,true,'corrected without a restart');
    fs.writeFileSync('available.json','{');assert.equal(bailianMainlandModels().size,0);
  }finally{file({});globalThis.fetch=saved;clearCatalogCache();}
});
await check('China web client: nothing is sent, reserved or charged before the separate consent; withdrawing works at once (dev-board#2650)',async()=>{
  const {createSession,SESSION_COOKIE}=await import('@/lib/sessions');const {POST:webChat}=await import('@/app/api/web/chat/route');const {POST:give,DELETE:withdraw}=await import('@/app/api/web/consent/route');const {GET:capabilities}=await import('@/app/api/web/capabilities/route');const {getDb}=await import('@/lib/db');const {responseStream}=await import('@/lib/web-ai/service');const {reserveRequest,getRequest,releaseRequest}=await import('@/lib/web-ai/store');const db=getDb();
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id,'qwen3.8-flash']}));fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id,'qwen3.8-flash']}));
  const originalFetch=globalThis.fetch;let sent=0;globalThis.fetch=async(resource,init)=>{if(String(resource).includes('/api/v1/models'))return Response.json({success:true,output:{total:2,models:[rawModel,{...rawModel,model:'qwen3.8-flash'}]}});sent++;return originalFetch(resource,init);};clearCatalogCache();
  process.env.WEB_AI_ENABLED='1';const b=user(),other=user();
  const call=(who:{id:string},path:string,method:string,body?:unknown,origin='https://www.aiworkdeck.com')=>new NextRequest(`https://www.aiworkdeck.com/api/web/${path}?lang=zh`,{method,headers:{'Content-Type':'application/json',Origin:origin,Cookie:`${SESSION_COOKIE}=${createSession(who.id).token}`},...(body?{body:JSON.stringify(body)}:{})});
  const chat=(who:{id:string})=>webChat(call(who,'chat','POST',{requestId:randomUUID(),language:'zh',mode:'chat',message:'Hi',history:[],document:{id:randomUUID(),version:1,name:'test.docx',text:'test'}}));
  const reserved=(who:{id:string})=>(db.prepare('SELECT COUNT(*) n FROM web_ai_request WHERE userId=?').get(who.id) as any).n;
  const refused=async(who:{id:string})=>{const before=reserved(who),r=await chat(who);assert.equal(r.status,403);const e=(await r.json()).error;assert.equal(e.code,'consent_required');assert.match(e.message,/单独同意/);assert.equal(reserved(who),before);};
  try{
    await refused(b);assert.equal(sent,0);
    const cap=await (await capabilities(call(b,'capabilities','GET'))).json();
    assert.equal(cap.consent.required,true);assert.equal(cap.aiEnabled,false);assert.equal(cap.agentEnabled,false);assert.equal(cap.reason,'consent_required');assert.equal(cap.agentReason,'consent_required');
    assert.equal((await give(call(b,'consent','POST',undefined,'https://evil.example'))).status,403);assert.equal(consentState(b.id)?.required,true);
    const given=await (await give(call(b,'consent','POST'))).json();assert.equal(given.consent.required,false);
    const history=()=>db.prepare('SELECT * FROM web_ai_consent WHERE userId=? ORDER BY rowid').all(b.id) as any[];const [row]=history();assert.equal(row.noticeVersion,NOTICE_VERSION);assert.ok(Date.parse(row.answeredAt));assert.equal(row.answer,'yes');assert.equal(row.source,'web');
    giveConsent(b.id,'2030-01-01T00:00:00.000Z');assert.equal(consentState(b.id)?.consentAt,row.answeredAt);assert.equal(history().length,1);
    providerReply=async()=>new Response('data: {"id":"web-consent","choices":[{"delta":{"content":"Hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n');
    const ok=await chat(b);assert.equal(ok.status,200);assert.ok((await ok.text()).includes('Hi'));assert.equal(sent,1);
    await refused(other);
    assert.equal((await (await withdraw(call(b,'consent','DELETE'))).json()).consent.required,true);await refused(b);assert.equal(sent,1);
    withdrawConsent(b.id);assert.deepEqual(history().map(r=>r.answer),['yes','no']);assert.deepEqual(history()[0],row);
    assert.throws(()=>db.prepare("UPDATE web_ai_consent SET answer='yes' WHERE userId=?").run(b.id),/never changed/);
    // Withdrawn while the price lookup of an already reserved request is on its way: nothing leaves, the money goes back, no limit is used up.
    const body=(requestId:string)=>({requestId,language:'zh' as const,mode:'chat' as const,message:'Hi',history:[],document:{id:randomUUID(),version:1,name:'test.docx',text:'test'}});
    const lateId=randomUUID(),lateBody=body(lateId);giveConsent(b.id);reserveRequest(b.id,lateBody,10,1);
    clearCatalogCache();const lookup=globalThis.fetch;let looked=0;
    globalThis.fetch=async(resource,init)=>{if(String(resource).includes('/api/v1/models')){looked++;withdrawConsent(b.id);}return lookup(resource,init);};
    const late=await new Response(responseStream(b.id,lateBody,'k')).text();globalThis.fetch=lookup;
    assert.equal(looked,1);assert.ok(late.includes('consent_required'),late);assert.equal(getRequest(b.id,lateId)?.state,'released');assert.equal(getRequest(b.id,lateId)?.chargedCents,0);assert.equal(sent,1);
    assert.throws(()=>reserveRequest(b.id,body(randomUUID()),1,1),/consent_required/);
    giveConsent(b.id);for(let i=0;i<4;i++){const id=randomUUID();reserveRequest(b.id,body(id),1,1);releaseRequest(b.id,id,'consent_required');}
    const after=randomUUID();reserveRequest(b.id,body(after),1,1);releaseRequest(b.id,after,'test');
    withdrawConsent(b.id);
    db.prepare("INSERT INTO web_ai_consent(id,userId,answer,answeredAt,receivedAt,noticeVersion,source,kind) VALUES (?,?,'yes',?,?,'2026-01-01','web','live')").run(randomUUID(),b.id,new Date().toISOString(),new Date().toISOString());await refused(b);
  }finally{globalThis.fetch=originalFetch;clearCatalogCache();}
});
await check('domestic Web chat uses Bailian and its original prepaid ledger',async()=>{
  const {createSession,SESSION_COOKIE}=await import('@/lib/sessions');const {POST:webChat}=await import('@/app/api/web/chat/route');const {getRequest}=await import('@/lib/web-ai/store');
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id,'qwen3.8-flash']}));fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id,'qwen3.8-flash']}));
  const originalCatalogFetch=globalThis.fetch;globalThis.fetch=async(resource,init)=>String(resource).includes('/api/v1/models')?Response.json({success:true,output:{total:2,models:[rawModel,{...rawModel,model:'qwen3.8-flash'}]}}):originalCatalogFetch(resource,init);clearCatalogCache();
  process.env.WEB_AI_ENABLED='1';const b=user(),id=randomUUID();giveConsent(b.id);providerReply=async()=>new Response('data: {"id":"web-native","choices":[{"delta":{"content":"Hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n');
  const request=new NextRequest('https://www.aiworkdeck.com/api/web/chat',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://www.aiworkdeck.com',Cookie:`${SESSION_COOKIE}=${createSession(b.id).token}`},body:JSON.stringify({requestId:id,language:'en',mode:'chat',message:'Hi',history:[],document:{id:randomUUID(),version:1,name:'test.docx',text:'test'}})});
  const response=await webChat(request);assert.equal(response.status,200);const text=await response.text();assert.ok(text.includes('Hi'));assert.equal(getRequest(b.id,id)?.state,'settled');assert.equal(lastBody.model,'qwen3.8-flash');assert.equal(lastBody.provider,undefined);globalThis.fetch=originalCatalogFetch;clearCatalogCache();
});
await check('recorded Qwen tool-call streams (empty id on continuation chunks) reach the workbench as one valid doc_apply_edits call',async()=>{
  const {createSession,SESSION_COOKIE}=await import('@/lib/sessions');const {POST:webChat}=await import('@/app/api/web/chat/route');const {getRequest,webReserveCents}=await import('@/lib/web-ai/store');const {validateToolCall}=await import('@/web-workbench/src/agent-contract.js');
  const recorded=JSON.parse(fs.readFileSync(new URL('./fixtures/web-agent-qwen-tool-calls.json',import.meta.url),'utf8'));
  fs.writeFileSync('authorized.json',JSON.stringify({workspaceId:'ws-test',models:[model.id,'qwen3.8-flash']}));fs.writeFileSync('available.json',JSON.stringify({workspaceId:'ws-test',models:[model.id,'qwen3.8-flash']}));
  const originalCatalogFetch=globalThis.fetch;globalThis.fetch=async(resource,init)=>String(resource).includes('/api/v1/models')?Response.json({success:true,output:{total:2,models:[rawModel,{...rawModel,model:'qwen3.8-flash'}]}}):originalCatalogFetch(resource,init);clearCatalogCache();
  process.env.WEB_AI_ENABLED='1';
  try{for(const [label,edits] of [['single-clause',1],['three-issues',3]] as const){
    const fixture=recorded.cases.find((c:any)=>c.label===label);assert.ok(fixture.sse.includes('"id":""'),'fixture keeps the supplier quirk');
    const b=user(),id=randomUUID(),body:any={requestId:id,language:'zh',mode:'agent',message:fixture.instruction,history:[],document:fixture.document,agentStep:0,agentHistory:[],agentContext:fixture.agentContext};
    giveConsent(b.id);
    // The hold is priced at the model's dearest catalog tier (3/6 CNY per million here), not the generic USD cap,
    // and still covers the largest request the route accepts together with the full max_tokens it sends.
    const {reservePrice}=await import('@/lib/web-ai/provider');const {LIMITS:webLimits}=await import('@/lib/web-ai/contract');const {AGENT_LIMITS}=await import('@/web-workbench/src/agent-contract.js');
    const price=await reservePrice(10),hold=webReserveCents(body,10,1,price),flash=parseBailianModel({...rawModel,model:'qwen3.8-flash'})!;
    assert.deepEqual(price,{prompt:0.3,completion:0.6});assert.equal(hold,33);assert.ok(hold<webReserveCents(body,10,1));
    assert.ok(usageCostCny(flash,{prompt_tokens:AGENT_LIMITS.contextBytes+4096,completion_tokens:webLimits.agentOutputTokens},false)*100<=hold,'hold is never below the true maximum');
    body.agentBudget={currency:'CNY',perGenerationMaxChargeCents:hold};
    providerReply=async()=>new Response(fixture.sse);
    const response=await webChat(new NextRequest('https://www.aiworkdeck.com/api/web/chat',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://www.aiworkdeck.com',Cookie:`${SESSION_COOKIE}=${createSession(b.id).token}`},body:JSON.stringify(body)}));
    assert.equal(response.status,200);const text=await response.text();
    assert.ok(!text.includes('event: error'),`${label}: ${text.slice(0,400)}`);
    const frame=text.split('\n\n').find(f=>f.startsWith('event: tool_calls'));assert.ok(frame,label);
    const data=JSON.parse(frame!.slice(frame!.indexOf('data: ')+6));assert.equal(data.calls.length,1);assert.equal(data.calls[0].function.name,'doc_apply_edits');
    const args=validateToolCall('doc_apply_edits',data.calls[0].function.arguments);assert.equal(args.edits.length,edits);
    const known=new Set(fixture.agentContext.targets.map((t:any)=>t.targetId));assert.ok(args.edits.every((e:any)=>known.has(e.targetId)));
    assert.equal(lastBody.model,'qwen3.8-flash');assert.equal(lastBody.max_tokens,webLimits.agentOutputTokens);assert.equal(getRequest(b.id,id)?.state,'settled');assert.equal(getRequest(b.id,id)?.reserveCents,hold);
  }}finally{globalThis.fetch=originalCatalogFetch;clearCatalogCache();}
});
await check('Skill stays free at zero balance, survives disconnect, and never double charges',async()=>{
  const {connectOpenRouter}=await import('@/lib/ai-stream');const b=user(0);
  providerReply=async()=>new Response('data: {"choices":[{"delta":{"content":"Hi"}}],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n');
  const reply=await connectOpenRouter({userId:b.id,apiKey:'unused',model:model.id,messages:[{role:'user',content:'Hi'}],maxTokens:100,temperature:0.3,timeoutMs:5000,origin:'https://www.aiworkdeck.com'},'skill-chat');assert.equal(reply.ok,true);if(!reply.ok)return;
  reply.abort();await reply.res.text();assert.equal(reply.billing!().charged,false);assert.equal(reply.billing!().costCents,1);assert.equal(getBalance(b.id),0);
  const c=user();const paid=await connectOpenRouter({userId:c.id,apiKey:'unused',model:model.id,messages:[{role:'user',content:'Hi'}],maxTokens:100,temperature:0.3,timeoutMs:5000,origin:'https://www.aiworkdeck.com'},'skill-draft');if(!paid.ok)throw new Error('Skill unavailable');await paid.res.text();assert.equal(getBalance(c.id),10000);paid.billing!();paid.billing!();assert.equal((getDb().prepare("SELECT carryCents FROM ai_charge_carry WHERE userId=?").get(c.id) as any).carryCents,"0.012");assert.equal(getBalance(c.id),10000);
});
await check('Skill HTTP locks a conversation before the upstream handshake and bills once',async()=>{
  const {POST:skillChat}=await import('@/app/api/ai/skill-chat/route');const {createChatSession}=await import('@/lib/skill-chat-store');const {createSession,SESSION_COOKIE}=await import('@/lib/sessions');
  const b=user(),session=createChatSession({userId:b.id,model:model.id,lang:'en',title:'test'}),cookie=`${SESSION_COOKIE}=${createSession(b.id).token}`;let finish!:()=>void,entered!:()=>void;
  const wait=new Promise<void>(r=>finish=r),started=new Promise<void>(r=>entered=r);
  providerReply=async()=>{entered();await wait;return new Response('data: {"choices":[{"delta":{"content":"Hi"}}],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n');};
  const req=()=>new NextRequest('https://www.aiworkdeck.com/api/ai/skill-chat',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({message:'Hi',conversationId:session.id,lang:'en',model:model.id,crossBorderConsent:true})});
  const first=skillChat(req());await started;const second=await skillChat(req());assert.equal(second.status,409);assert.equal((await second.json()).error,'chat_busy');finish();const response=await first;assert.equal(response.status,200);const text=await response.text();assert.match(text,/"type":"billing"/);assert.equal(getBalance(b.id),10000);
});
await check('Skill unknown receipt is explicitly pending, never displayed as free, and does not block the next call',async()=>{
  const {connectOpenRouter}=await import('@/lib/ai-stream');const b=user();providerReply=async()=>new Response('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n');
  const reply=await connectOpenRouter({userId:b.id,apiKey:'unused',model:model.id,messages:[{role:'user',content:'Hi'}],maxTokens:100,temperature:0.3,timeoutMs:5000,origin:'https://www.aiworkdeck.com'},'skill-chat');if(!reply.ok)throw new Error('Skill unavailable');assert.match(await reply.res.text(),/usage_pending/);assert.throws(()=>reply.billing!(),/usage_pending/);assert.equal((getDb().prepare('SELECT state FROM skill_ai_request WHERE userId=?').get(b.id) as any).state,'usage_pending');assert.equal(getBalance(b.id),10000);
  providerReply=async()=>new Response('data: {"choices":[{"delta":{"content":"Continuing"}}],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n');const continued=await connectOpenRouter({userId:b.id,apiKey:'unused',model:model.id,messages:[{role:'user',content:'Continue'}],maxTokens:100,temperature:0.3,timeoutMs:5000,origin:'https://www.aiworkdeck.com'},'skill-chat');assert.equal(continued.ok,true,'A receipt incident must not block the next user call');if(!continued.ok)return;assert.match(await continued.res.text(),/Continuing/);const continuedBill=continued.billing!();assert.equal(continuedBill.charged,true);assert.equal(getBalance(b.id),10000,"below one fen");
});
await check('revoked parent key invalidates derived runtime immediately',()=>{assert.equal(revokeApiKey(a.id,a.keyId),true);assert.equal(resolveRuntimeUser(callRequest(token,{})),null);});
await check('unknown receipts receive incident refunds without blocking new calls',async()=>{const b=user(),id=randomUUID();reserve(b.id,id,{x:1},model,100,10,false);submitted(b.id,id);pending(b.id,id);const before=getBalance(b.id);getDb().prepare('UPDATE platform_ai_request SET createdAt=? WHERE userId=? AND requestId=?').run(new Date(Date.now()-16*60_000).toISOString(),b.id,id);recoverPending();assert.equal(requestRow(b.id,id)?.state,'refunded_pending');assert.ok(getBalance(b.id)>before);const refundedBalance=getBalance(b.id),immediate=user(),immediateId=randomUUID();assert.equal(reserve(immediate.id,immediateId,{x:2},model,100,10,false).state,'reserved');assert.equal(requestRow(b.id,id)?.state,'refunded_pending');const resumed=user(),nextId=randomUUID();assert.equal(reserve(resumed.id,nextId,{x:3},model,100,10,false).state,'reserved');const streamId=randomUUID(),streamToken=issueRuntimeToken(resumed.id,accountRequest(resumed));providerReply=async()=>new Response('data: {"choices":[{"delta":{"content":"Recovered"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":100,"completion_tokens":10}}\n\ndata: [DONE]\n\n');const response=await chat(callRequest(streamToken,{model:model.id,messages:[{role:'user',content:'Hi'}],stream:true,max_tokens:100},streamId));assert.equal(response.status,200);assert.match(await response.text(),/Recovered/);assert.equal(requestRow(resumed.id,streamId)?.state,'settled');assert.equal(getBalance(b.id),refundedBalance);});
await check('Q24: turn tag is stored per call and turn-cost sums only the caller\'s settled calls',async()=>{
  const {GET:turnCostRoute}=await import('@/app/api/account/ai/turn-cost/route');
  const {bqtFundingJson}=await import('@/lib/bqt-ai');
  providerReply=async()=>Response.json({id:'synthetic',choices:[{message:{role:'assistant',content:'OK'}}],usage:{prompt_tokens:100,completion_tokens:10}});
  const tagged=(token:string,tag:string|null,id=randomUUID())=>new Request('https://www.aiworkdeck.com/api/account/ai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','X-Request-Id':id,...(tag?{'X-AWD-Turn':tag}:{})},body:JSON.stringify({model:model.id,messages:[{role:'user',content:'Hi'}],max_tokens:100})});
  const cost=async(token:string|null,tag:string)=>turnCostRoute(new Request(`https://www.aiworkdeck.com/api/account/ai/turn-cost?tag=${encodeURIComponent(tag)}`,{headers:token?{Authorization:`Bearer ${token}`}:{}}));
  const b=user(),tok=issueRuntimeToken(b.id,accountRequest(b)),tag='0123456789abcdef0123456789abcdef';
  const ids=[randomUUID(),randomUUID()];
  for(const id of ids){const r=await chat(tagged(tok,tag,id));assert.equal(r.status,200);assert.equal(requestRow(b.id,id)?.state,'settled');assert.equal(requestRow(b.id,id)?.turnTag,tag);assert.equal(requestRow(b.id,id)?.keyId,b.keyId,'the call records which account key it came from');}
  const charged=1;assert.ok(ids.every(id=>Number(requestRow(b.id,id)!.chargeExact)<1),'shown as the smallest amount, never as free');
  const ok=await (await cost(tok,tag)).json();
  assert.deepEqual(ok,{code:0,data:{cents:charged,currency:'CNY',calls:2,pending:0,subscriptionCents:0,walletCents:charged,bqtCents:0}});
  // malformed tags are ignored (the call still works), never rejected
  const badId=randomUUID();assert.equal((await chat(tagged(tok,'NOT-A-TAG',badId))).status,200);assert.equal(requestRow(b.id,badId)?.turnTag,null);
  // another account and an unknown tag both read as zeros; no existence leak
  const other=user(),otherTok=issueRuntimeToken(other.id,accountRequest(other));
  for(const [t,g] of [[otherTok,tag],[tok,'ffffffffffffffffffffffffffffffff']] as const)assert.deepEqual((await (await cost(t,g)).json()).data,{cents:0,currency:'CNY',calls:0,pending:0,subscriptionCents:0,walletCents:0,bqtCents:0});
  assert.equal((await cost(tok,'abc')).status,400);assert.equal((await cost(null,tag)).status,401);
  // a call that has started but is not settled is pending, and its reserve is not counted
  const pTag='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',pId=randomUUID();reserve(b.id,pId,{x:'q24'},model,100,10,false,pTag);submitted(b.id,pId);
  assert.deepEqual((await (await cost(tok,pTag)).json()).data,{cents:0,currency:'CNY',calls:1,pending:1,subscriptionCents:0,walletCents:0,bqtCents:0});
  settle(b.id,pId,{prompt_tokens:100,completion_tokens:10});const pc=1;assert.equal(requestRow(b.id,pId)!.chargedCents,0);
  assert.deepEqual((await (await cost(tok,pTag)).json()).data,{cents:pc,currency:'CNY',calls:1,pending:0,subscriptionCents:0,walletCents:pc,bqtCents:0});
  // BQT-points rows are reported as bqtCents
  const db=getDb(),now=new Date().toISOString(),bTag='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  db.prepare(`INSERT INTO platform_ai_request(userId,requestId,payloadHash,state,model,reserveCents,reserveLedgerId,fundingJson,priceJson,thinking,exchangeRate,margin,createdAt,updatedAt,chargedCents,turnTag)
    VALUES (?,?,?,'settled',?,7,?,?,'{}',0,10,1,?,?,7,?)`).run(b.id,randomUUID(),'h',model.id,requestRow(b.id,pId)!.reserveLedgerId,bqtFundingJson('synthetic-lawyer'),now,now,bTag);
  assert.deepEqual((await (await cost(tok,bTag)).json()).data,{cents:7,currency:'CNY',calls:1,pending:0,subscriptionCents:0,walletCents:0,bqtCents:7});
});
await check('Q24: subscription-funded settle is reported as subscriptionCents',async()=>{
  const {turnCost}=await import('@/lib/platform-ai/turn-cost');
  const b=user(),db=getDb(),id=randomUUID(),now=Date.now(),tag='cccccccccccccccccccccccccccccccc';const start=new Date(now-1000).toISOString(),end=new Date(now+86400000).toISOString();
  db.prepare("INSERT INTO entitlements(userId,feature,orderId,createdAt,expiresAt) VALUES (?,'pro','test-sub-q24',?,?)").run(b.id,start,end);
  db.prepare('INSERT INTO subscription_period(userId,outTradeNo,cycle,startsAt,endsAt,monthlyCents,weeklyCents) VALUES (?,?,0,?,?,1000,100)').run(b.id,randomUUID(),start,end);
  reserve(b.id,id,{x:'q24-sub'},model,100,10,false,tag);submitted(b.id,id);const row=settle(b.id,id,{prompt_tokens:100,completion_tokens:10});
  const t=turnCost(b.id,tag);assert.equal(row.chargedCents,0);assert.equal(t.cents,1);assert.equal(t.subscriptionCents,1);assert.equal(t.walletCents,0);
});
await check('the public model list exists on the international site only',async()=>{const {GET}=await import('@/app/api/ai/offered-models/route');assert.equal((await GET(new Request('http://localhost/api/ai/offered-models'))).status,404);});
globalThis.fetch=originalFetch;closeDb();console.log(`PASS ${counted} platform AI checks; isolated synthetic data only`);
