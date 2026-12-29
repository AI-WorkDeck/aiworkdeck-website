// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';import assert from 'node:assert/strict';import {fetchFontBytes} from '../src/font-transport.js';
test('correct Brotli response delivers decoded bytes without duplicate raw fetch',async t=>{const calls=[];t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('decoded-font',{headers:{'content-encoding':'br'}})});assert.equal(new TextDecoder().decode(await fetchFontBytes('./compressed/cjk.ttc')),'decoded-font');assert.deepEqual(calls,['./compressed/cjk.ttc'])});
for(const mode of ['missing-header','404','network-error','decode-error'])test(mode+' falls back to the complete original font during deployment overlap',async t=>{const calls=[],logs=[];let canceled=false;t.mock.method(globalThis,'fetch',async url=>{calls.push(url);if(calls.length===2)return new Response('full-original-font');if(mode==='network-error')throw Error('offline');return {ok:mode!=='404',headers:new Headers(mode==='missing-header'?{}:{'content-encoding':'br'}),body:{cancel:async()=>{canceled=true}},arrayBuffer:async()=>{throw Error('bad Brotli body')}}});assert.equal(new TextDecoder().decode(await fetchFontBytes('./compressed/cjk-kai.ttf',v=>logs.push(v))),'full-original-font');assert.deepEqual(calls,['./compressed/cjk-kai.ttf','./cjk-kai.ttf']);assert.equal(logs.length,1);if(mode==='missing-header'||mode==='404')assert.equal(canceled,true)});
test('original/system font URL uses one ordinary fetch; failed fallback remains a failure',async t=>{const calls=[];t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('x',{status:404})});await assert.rejects(fetchFontBytes('./cjk.ttc'),/UNAVAILABLE/);assert.deepEqual(calls,['./cjk.ttc']);calls.length=0;await assert.rejects(fetchFontBytes('./compressed/cjk.ttc'),e=>e.code==='REQUIRED_FONT_UNAVAILABLE');assert.deepEqual(calls,['./compressed/cjk.ttc','./cjk.ttc'])});
test('cross-origin CDN compressed font succeeds with exposed br header and falls back to same-origin compressed then raw on failure',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('cdn-font',{headers:{'content-encoding':'br'}})});
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/cjk.ttc')),'cdn-font');
 assert.deepEqual(calls,['https://cdn.example.test/web/editor/compressed/cjk.ttc']);

 calls.length=0;
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(url.startsWith('https://'))return new Response('missing-exposed-header',{status:200});
  return new Response('same-origin-br',{headers:{'content-encoding':'br'}});
 });
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/cjk-serif.otf')),'same-origin-br');
 assert.deepEqual(calls,['https://cdn.example.test/web/editor/compressed/cjk-serif.otf','/web/editor/compressed/cjk-serif.otf']);

 calls.length=0;
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(url==='/web/editor/cjk-kai.ttf')return new Response('same-origin-raw',{status:200});
  return new Response('err',{status:502});
 });
 assert.equal(new TextDecoder().decode(await fetchFontBytes('https://cdn.example.test/web/editor/compressed/cjk-kai.ttf')),'same-origin-raw');
 assert.deepEqual(calls,['https://cdn.example.test/web/editor/compressed/cjk-kai.ttf','/web/editor/compressed/cjk-kai.ttf','/web/editor/cjk-kai.ttf']);
});
