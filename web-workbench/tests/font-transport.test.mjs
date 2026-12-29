// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';import assert from 'node:assert/strict';import {fetchFontBytes} from '../src/font-transport.js';
test('correct Brotli response delivers decoded bytes without duplicate raw fetch',async t=>{const calls=[];t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('decoded-font',{headers:{'content-encoding':'br'}})});assert.equal(new TextDecoder().decode(await fetchFontBytes('./compressed/cjk.ttc')),'decoded-font');assert.deepEqual(calls,['./compressed/cjk.ttc'])});
for(const mode of ['missing-header','404','network-error','decode-error'])test(mode+' falls back to the complete original font during deployment overlap',async t=>{const calls=[],logs=[];let canceled=false;t.mock.method(globalThis,'fetch',async url=>{calls.push(url);if(calls.length===2)return new Response('full-original-font');if(mode==='network-error')throw Error('offline');return {ok:mode!=='404',headers:new Headers(mode==='missing-header'?{}:{'content-encoding':'br'}),body:{cancel:async()=>{canceled=true}},arrayBuffer:async()=>{throw Error('bad Brotli body')}}});assert.equal(new TextDecoder().decode(await fetchFontBytes('./compressed/cjk-kai.ttf',v=>logs.push(v))),'full-original-font');assert.deepEqual(calls,['./compressed/cjk-kai.ttf','./cjk-kai.ttf']);assert.equal(logs.length,1);if(mode==='missing-header'||mode==='404')assert.equal(canceled,true)});
test('original/system font URL uses one ordinary fetch; failed fallback remains a failure',async t=>{const calls=[];t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('x',{status:404})});await assert.rejects(fetchFontBytes('./cjk.ttc'),/UNAVAILABLE/);assert.deepEqual(calls,['./cjk.ttc']);calls.length=0;await assert.rejects(fetchFontBytes('./compressed/cjk.ttc'),e=>e.code==='REQUIRED_FONT_UNAVAILABLE');assert.deepEqual(calls,['./compressed/cjk.ttc','./cjk.ttc'])});
test('cross-origin CDN compressed font requires versioned path, succeeds with exposed br header, and falls back on non-200/missing header/unversioned URL',async t=>{
 // Unversioned CDN font URL MUST NOT be fetched from CDN at all: falls straight back to same-origin (or rejects when allowSameOriginFallback=false).
 const unversionedCalls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  unversionedCalls.push(url);
  return new Response('same-origin-br',{headers:{'content-encoding':'br'}});
 });
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/cjk.ttc')),'same-origin-br');
 assert.deepEqual(unversionedCalls,['/web/editor/compressed/cjk.ttc'],'unversioned CDN path must never hit CDN');
 await assert.rejects(
  fetchFontBytes('https://cdn.example.test/web/editor/compressed/cjk.ttc',()=>{},{allowSameOriginFallback:false}),
  e=>e.code==='REQUIRED_FONT_UNAVAILABLE'
 );

 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('cdn-font',{headers:{'content-encoding':'br'}})});
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk.ttc')),'cdn-font');
 assert.deepEqual(calls,['https://cdn.example.test/web/editor/compressed/set-v1/cjk.ttc']);

 calls.length=0;
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(url.startsWith('https://'))return new Response('missing-exposed-header',{status:200});
  return new Response('same-origin-br',{headers:{'content-encoding':'br'}});
 });
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-serif.otf')),'same-origin-br');
 assert.deepEqual(calls,['https://cdn.example.test/web/editor/compressed/set-v1/cjk-serif.otf','/web/editor/compressed/set-v1/cjk-serif.otf']);

 calls.length=0;
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(url==='/web/editor/cjk-kai.ttf')return new Response('same-origin-raw',{status:200});
  return new Response('err',{status:502});
 });
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf')),'same-origin-raw');
 assert.deepEqual(calls,['https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf','/web/editor/compressed/set-v1/cjk-kai.ttf','/web/editor/cjk-kai.ttf']);
});

test('versioned CDN font handles HTTP 614, slow trickle, and shared cdnSignal sibling abort without re-waiting on CDN',async t=>{
 const {sha256Hex}=await import('../src/asset-origin.js');
 const expectedBytes=new TextEncoder().encode('real-kai-font-v1');
 const expected={decodedBytes:expectedBytes.length,decodedSha256:await sha256Hex(expectedBytes)};

 // HTTP 614 (Aliyun CDN usage-cap offline) triggers fallback immediately
 const calls614=[];let fell614=0;
 t.mock.method(globalThis,'fetch',async url=>{
  calls614.push(url);
  if(url.startsWith('https://'))return {ok:false,status:614,headers:new Headers(),body:{cancel:async()=>{}}};
  return new Response(expectedBytes,{headers:{'content-encoding':'br'}});
 });
 const got614=await fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf',()=>{},{expected,allowSameOriginFallback:true,onCdnFallback:()=>{fell614+=1}});
 assert.deepEqual(got614,expectedBytes);
 assert.equal(fell614,1);
 assert.deepEqual(calls614,['https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf','/web/editor/compressed/set-v1/cjk-kai.ttf']);

 // Parallel late fonts with shared cdnSignal: when kai hits 614 fast, hanging fangsong aborts immediately and switches to same-origin
 const cdnAbort=new AbortController();
 let fangsongCdnAborted=false;
 const parallelCalls=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  parallelCalls.push(url);
  if(url==='https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf'){
   return {ok:false,status:614,headers:new Headers(),body:{cancel:async()=>{}}};
  }
  if(url==='https://cdn.example.test/web/editor/compressed/set-v1/cjk-fangsong.ttf'){
   return new Promise((_resolve,reject)=>{
    init.signal.addEventListener('abort',()=>{fangsongCdnAborted=true;reject(new Error('aborted'))});
   });
  }
  return new Response(expectedBytes,{headers:{'content-encoding':'br'}});
 });
 const start=Date.now();
 const onCdnFallback=()=>{cdnAbort.abort()};
 const [a,b]=await Promise.all([
  fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf',()=>{},{expected,allowSameOriginFallback:true,cdnSignal:cdnAbort.signal,onCdnFallback,connectTimeoutMs:5000}),
  fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-fangsong.ttf',()=>{},{expected,allowSameOriginFallback:true,cdnSignal:cdnAbort.signal,onCdnFallback,connectTimeoutMs:5000}),
 ]);
 assert.deepEqual(a,expectedBytes);
 assert.deepEqual(b,expectedBytes);
 assert.equal(fangsongCdnAborted,true,'hanging sibling font CDN request must be aborted immediately');
 assert.ok(Date.now()-start<1000,'sibling must switch immediately rather than waiting 5s connect timeout');
 assert.ok(parallelCalls.includes('/web/editor/compressed/set-v1/cjk-fangsong.ttf'));
});

test('versioned CDN font enforces SHA-256 integrity, aborts whole boot when allowSameOriginFallback=false, and falls back to same versioned set for late fonts',async t=>{
 const {sha256Hex}=await import('../src/asset-origin.js');
 const expectedBytes=new TextEncoder().encode('real-kai-font-v1');
 const staleBytes=new TextEncoder().encode('old-font-v0-xxxx');
 const expected={decodedBytes:expectedBytes.length,decodedSha256:await sha256Hex(expectedBytes)};

 // Boot mode (allowSameOriginFallback: false): stale CDN font aborts without mixing same-origin font
 const bootCalls=[];
 t.mock.method(globalThis,'fetch',async url=>{bootCalls.push(url);return new Response(staleBytes,{headers:{'content-encoding':'br'}})});
 await assert.rejects(
  fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk.ttc',()=>{},{expected,allowSameOriginFallback:false}),
  e=>e.code==='REQUIRED_FONT_UNAVAILABLE'
 );
 assert.deepEqual(bootCalls,['https://cdn.example.test/web/editor/compressed/set-v1/cjk.ttc']);

 // Late font mode (allowSameOriginFallback: true): stale CDN font triggers onCdnFallback and loads same set-v1 from same-origin
 const lateCalls=[];let fellBack=0;
 t.mock.method(globalThis,'fetch',async url=>{
  lateCalls.push(url);
  if(url.startsWith('https://'))return new Response(staleBytes,{headers:{'content-encoding':'br'}});
  return new Response(expectedBytes,{headers:{'content-encoding':'br'}});
 });
 const got=await fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf',()=>{},{expected,allowSameOriginFallback:true,onCdnFallback:()=>{fellBack+=1}});
 assert.deepEqual(got,expectedBytes);
 assert.equal(fellBack,1);
 assert.deepEqual(lateCalls,['https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf','/web/editor/compressed/set-v1/cjk-kai.ttf']);

 // Late font CDN body stall times out and falls back to same-origin
 const stallCalls=[];let stallFellBack=0;
 t.mock.method(globalThis,'fetch',async url=>{
  stallCalls.push(url);
  if(url.startsWith('https://')){
   const body=new ReadableStream({start(c){c.enqueue(new Uint8Array([1,2,3]))}});
   return new Response(body,{headers:{'content-encoding':'br'}});
  }
  return new Response(expectedBytes,{headers:{'content-encoding':'br'}});
 });
 const gotAfterStall=await fetchFontBytes('https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf',()=>{},{expected,allowSameOriginFallback:true,connectTimeoutMs:200,idleTimeoutMs:50,onCdnFallback:()=>{stallFellBack+=1}});
 assert.deepEqual(gotAfterStall,expectedBytes);
 assert.equal(stallFellBack,1);
 assert.deepEqual(stallCalls,['https://cdn.example.test/web/editor/compressed/set-v1/cjk-kai.ttf','/web/editor/compressed/set-v1/cjk-kai.ttf']);
});
