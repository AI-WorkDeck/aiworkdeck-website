// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('data')&&!fs.existsSync('package.json'),'Use a fresh temporary cwd');
process.env.NEXT_PUBLIC_AWD_SITE='intl';process.env.OPENROUTER_MODEL='new-provider/new-model';
const model=(id:string,price:unknown='0.000001',output=['text'])=>({id,name:id,context_length:32000,pricing:{prompt:price,completion:'0.000002'},architecture:{input_modalities:['text'],output_modalities:output},supported_parameters:['tools']});
const host=(model_id:string,provider_name:string,safety_retention:unknown=false,prompt='0.000001',tag=provider_name.toLowerCase().replace(/ /g,'-'))=>({model_id,provider_name,tag:`${tag}/fp8`,safety_retention,pricing:{prompt,completion:'0.000003'}});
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
const {clearCatalogCache}=await import('@/lib/platform-ai/catalog');
const {clearZeroRetentionCache,zeroRetentionRouting,zeroRetentionMaxPrice}=await import('@/lib/platform-ai/zero-retention');
const reset=()=>{clearCatalogCache();clearZeroRetentionCache();};
const IGNORE=['DeepSeek','Moonshot AI','Alibaba','Baidu','SiliconFlow','StreamLake'];
menu=['a/none','a/only-excluded','a/only-safety','a/unclear','a/mixed','a/good','deepseek/deepseek-v4-pro','x-ai/grok-4.3'].map(id=>model(id));
hosts=[host('a/only-excluded','Alibaba'),host('a/only-excluded','SiliconFlow'),host('a/only-safety','Google',true,'0.000001','google-vertex'),host('a/unclear','Somewhere',null),
  host('a/mixed','Google',true,'0.000001','google-vertex'),host('a/mixed','Parasail',false,'0.000002'),host('a/mixed','Together',false,'0.000005'),host('a/good','Parasail'),
  host('deepseek/deepseek-v4-pro','Relace'),host('deepseek/deepseek-v4-pro','DeepInfra',false,'0.0000013'),host('x-ai/grok-4.3','Elsewhere')];
reset();
assert.deepEqual((await listAiModels()).map(m=>m.id),['a/mixed','a/good','deepseek/deepseek-v4-pro']);
assert.equal((await defaultAiModel()).id,'deepseek/deepseek-v4-pro','a configured model without such a provider falls back to the platform default');
for(const id of ['a/none','a/only-excluded','a/only-safety','a/unclear','x-ai/grok-4.3'])assert.equal((await resolveAiModel(id)).id,'deepseek/deepseek-v4-pro',id);
assert.deepEqual(await zeroRetentionRouting('a/good'),{zdr:true,data_collection:'deny',ignore:IGNORE});
assert.deepEqual(await zeroRetentionRouting('a/mixed'),{zdr:true,data_collection:'deny',ignore:[...IGNORE,'google-vertex']},'a provider that may keep content for safety is left out');
assert.deepEqual(await zeroRetentionRouting('deepseek/deepseek-v4-pro'),{zdr:true,data_collection:'deny',only:['DeepInfra','Azure'],ignore:IGNORE});
assert.deepEqual(await zeroRetentionMaxPrice('a/mixed'),{prompt:5,completion:3},'the dearest provider that may be used');
assert.equal(listCalls,2,'the list is kept for a few minutes');

// The list cannot be read: nothing is loosened. Only models whose providers are fixed in the code are offered.
listUp=false;reset();
const warn=console.warn;console.warn=()=>{};
assert.deepEqual((await listAiModels()).map(m=>m.id),['deepseek/deepseek-v4-pro','x-ai/grok-4.3']);
assert.deepEqual(await zeroRetentionRouting('a/good'),{zdr:true,data_collection:'deny',ignore:IGNORE});
console.warn=warn;
console.log('PASS: international Skill catalog follows supplier text capabilities and actual prices; configured/fallback defaults are catalog-bound; only models with a zero-retention provider are offered');
