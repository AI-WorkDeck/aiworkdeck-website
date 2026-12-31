// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {streamChat} from '../src/chat.js';
function response(parts){return new Response(new ReadableStream({start(c){for(const p of parts)c.enqueue(new TextEncoder().encode(p));c.close()}}),{headers:{'content-type':'text/event-stream'}})}
test('fragmented UTF-8 stream preserves events and waits for done',async()=>{const events=[];await streamChat({},{fetcher:async()=>response(['event: delta\ndata: {"text":"中','文"}\n\nevent: done\ndata: {"requestId":"r"}\n\n']),onEvent:(n,d)=>events.push([n,d])});assert.deepEqual(events,[['delta',{text:'中文'}],['done',{requestId:'r'}]])});
test('partial reply without terminal event is not a success',async()=>{await assert.rejects(streamChat({},{fetcher:async()=>response(['event: delta\ndata: {"text":"partial"}\n\n'])}),/AI_STREAM_INTERRUPTED/)});
test('HTTP auth errors preserve code and status',async()=>{await assert.rejects(streamChat({},{fetcher:async()=>new Response(JSON.stringify({error:{code:'unauthenticated',message:'Login'}}),{status:401})}),e=>e.status===401&&e.code==='unauthenticated')});
test('malformed proposal data is never silently accepted',async()=>{await assert.rejects(streamChat({},{fetcher:async()=>response(['event: proposal\ndata: {"broken"\n\n'])}),/INVALID_AI_RESPONSE/)});
test('the website being away has its own code, in every shape it arrives in',async()=>{
 const site=JSON.stringify({error:'service_unavailable',message:'The service is updating, please try again in a moment.'});
 for(const [body,status] of [[site,503],['<html>502</html>',502],['',504]])await assert.rejects(streamChat({},{fetcher:async()=>new Response(body,{status})}),e=>e.code==='service_unavailable'&&e.status===status&&!/HTTP/.test(e.message));
 await assert.rejects(streamChat({},{fetcher:async()=>new Response(JSON.stringify({error:{code:'ai_unavailable',message:'AI is off'}}),{status:503})}),e=>e.code==='ai_unavailable'&&e.message==='AI is off');
 await assert.rejects(streamChat({},{fetcher:async()=>new Response('',{status:500})}),e=>e.code==='HTTP_500');
});
test('both chat modes tell the person to try again later',async()=>{
 const main=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 assert.match(main,/const siteAway=t\('服务正在更新，请稍后重试','The service is updating, please try again in a moment'\)/);
 assert.match(main,/const map=\{service_unavailable:siteAway,/);
 assert.match(main,/const known=\{\s*service_unavailable:/);
});
test('a receipt check that gets no JSON shows our own words, not the parser error',async()=>{
 const main=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 const source=main.match(/async function checkReceipt\(id\)\{[\s\S]*?\n\}/)[0];
 const check=async(body,status)=>{
  const m={role:'assistant',requestId:'r1'},state={projectId:'p',messages:[m]};
  const historyStore={data:()=>({activeId:'c'}),updateReceipt:async()=>{}};
  await new Function('state','historyStore','fetch','language','t','document','receiptHTML','renderMessages',source+';return checkReceipt')(state,historyStore,async()=>new Response(body,{status}),'zh',zh=>zh,{querySelector:()=>null},()=>'',()=>{})('r1');
  return m;
 };
 const site=JSON.stringify({error:'service_unavailable',message:'The service is updating, please try again in a moment.'});
 for(const [body,status] of [['<html>502</html>',502],['',504],['<html></html>',200],[site,503]])assert.equal((await check(body,status)).receiptError,'费用状态待核对');
 assert.equal((await check(JSON.stringify({error:{code:'not_found',message:'没有这条记录'}}),404)).receiptError,'没有这条记录');
 const good=await check(JSON.stringify({requestId:'r1',status:'settled'}),200);
 assert.equal(good.receipt.status,'settled');assert.equal(good.receiptError,undefined);
});
