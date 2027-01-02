// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {remoteLocales} from '../src/remote/locales.js';
import {projectLocales} from '../src/project-locales.js';
import {markdown} from '../src/remote/markdown.js';
import {mergeLatest} from '../src/remote/history.js';
import {createApi} from '../src/remote/api.js';

const folder=new URL('../src/remote/',import.meta.url);
test('every text of the page exists in every site locale, with the same values to fill in, and is used',async()=>{
 assert.deepEqual(Object.keys(remoteLocales).sort(),Object.keys(projectLocales).sort());
 const holes=text=>[...text.matchAll(/\{\w+\}|\[\[\w+\]\]/g)].map(m=>m[0]).sort();
 for(const [locale,texts] of Object.entries(remoteLocales)){
  assert.deepEqual(Object.keys(texts),Object.keys(remoteLocales.en),locale);
  for(const [key,text] of Object.entries(texts)){assert.ok(text.trim(),`${locale}.${key}`);assert.deepEqual(holes(text),holes(remoteLocales.en[key]),`${locale}.${key}`)}
 }
 const page=await readFile(new URL('main.js',folder),'utf8');
 for(const key of Object.keys(remoteLocales.en))assert.ok(page.includes(`'${key}'`),`${key} is not used`);
 for(const [,key] of page.matchAll(/\bt\('(\w+)'/g))assert.ok(key in remoteLocales.en,`${key} has no text`);
});
test('the page keeps nothing in the browser but the key, never parses HTML from the computer and loads no editor',async()=>{
 for(const name of await readdir(folder)){
  const code=await readFile(new URL(name,folder),'utf8');
  assert.doesNotMatch(code,/localStorage|sessionStorage|document\.cookie\s*=|caches\.|insertAdjacentHTML|outerHTML|DOMParser|\beval\(|new Function/,name);
  if(name!=='remote-device.mjs')assert.doesNotMatch(code,/indexedDB\./,name);
  assert.ok((code.match(/innerHTML/g)??[]).length<=(name==='main.js'?1:0),name);
  for(const [,from] of code.matchAll(/from '([^']+)'/g))assert.ok(/^\.\/|^virtual:brand$|^\.\.\/(brand-mark|project-locales)\.js$/.test(from),`${name}: ${from}`);
 }
});
test('answers of the AI become text and plain elements only',()=>{
 const flat=node=>typeof node==='string'?[]:[node,...node.slice(2).flatMap(flat)];
 const of=source=>markdown(source).flatMap(flat);
 const hostile=of('<script>alert(1)</script> <img src=x onerror=alert(1)>\n\n[a](javascript:alert(1)) [b](data:text/html,x) ![pic](https://example.com/p.png) [ok](https://example.com/a) [m](mailto:a@example.com)');
 assert.ok(hostile.every(([tag])=>['p','a'].includes(tag)));
 assert.deepEqual(hostile.filter(([tag])=>tag==='a').map(([,{href}])=>href),['https://example.com/a','mailto:a@example.com']);
 assert.ok(hostile.filter(([tag])=>tag==='a').every(([,{rel}])=>rel.includes('noopener')&&rel.includes('noreferrer')));
 const allowed=new Set(['href','target','rel','class','start']);
 for(const [,attributes] of [...hostile,...of('# T\n\n1. a\n   - b\n2. c\n\n> q\n\n| a | b |\n|---|---|\n| 1 | **2** |\n\n```js\n<b>\n```\n\n---\n`x` *i* ~~s~~')])for(const name of Object.keys(attributes))assert.ok(allowed.has(name),name);
 assert.deepEqual(markdown('1. a\n   - b\n2. c'),[['ol',{},['li',{},'a',['ul',{},['li',{},'b']]],['li',{},'c']]]);
 assert.deepEqual(markdown('- a\n\n- b\n\ntext'),[['ul',{},['li',{},'a'],['li',{},'b']],['p',{},'text']]);
 assert.deepEqual(markdown('| a | b |\n|:--|--:|\n| 1 |')[0][2][3][2],['tr',{},['td',{},'1'],['td',{}]]);
 assert.deepEqual(markdown('```\n# not a title\n'),[['pre',{},['code',{},'# not a title\n']]]);
 assert.equal(JSON.stringify(markdown('a snake_case 2*3*4 word')),'[["p",{},"a snake_case 2*3*4 word"]]');
});
test('odd or very long answers do not stall or loop',()=>{
 const before=performance.now();
 for(const text of ['*'.repeat(50_000),'['.repeat(50_000),'`'.repeat(50_001),'>'.repeat(20_000)+' a','- '.repeat(20_000),'**a '.repeat(20_000),'|'.repeat(20_000)+'\n|-|',' '.repeat(50_000)+'x','~~a'.repeat(20_000),'1. a\n'.repeat(5_000),'   indented\n- \n\n  \n-'])markdown(text);
 assert.ok(performance.now()-before<5000,`${performance.now()-before} ms`);
});
test('the newest page joins the older ones only where they meet',()=>{
 const m=(...ids)=>ids.map(id=>({id}));
 assert.deepEqual(mergeLatest({},{items:m(3,4),next:'2'}),{items:m(3,4),next:'2'});
 assert.deepEqual(mergeLatest({items:m(1,2,3),next:null},{items:m(3,4),next:'x'}),{items:m(1,2,3,4),next:null});
 assert.deepEqual(mergeLatest({items:m(1,2),next:null},{items:m(8,9),next:'8'}),{items:m(8,9),next:'8'},'a gap is not hidden');
 assert.deepEqual(mergeLatest({items:m(1,2),next:null},{items:[],next:null}),{items:[],next:null});
 assert.deepEqual(mergeLatest({items:m(1,2),next:null},{items:[],next:'5'}),{items:m(1,2),next:null});
});
function site(answers){
 const seen=[];
 return {seen,request:async(url,init)=>{seen.push([url,init]);const given=answers(url,init,seen);if(given instanceof Error)throw given;const [status,body]=given;return new Response(typeof body==='string'?body:JSON.stringify(body),{status})}};
}
const session=url=>url==='/api/auth/me'?[200,{user:{id:7}}]:url==='/api/web/agent-session'?[200,{token:'T',backend:'https://cloud.example'}]:null;
const kind=want=>error=>error.kind===want;
test('sign-in: each refusal is told apart',async()=>{
 for(const [me,given,want] of [[{user:null},null,'SIGN_IN'],[{user:{id:1}},[401,{error:'unauthorized'}],'SIGN_IN_AGAIN'],[{user:{id:1}},[403,{error:'phone_binding_required'}],'PHONE'],[{user:{id:1}},[404,{error:'not_found'}],'REMOTE_DISABLED'],[{user:{id:1}},[503,{error:'backend_unavailable'}],'UNAVAILABLE'],[{user:{id:1}},[502,'<html>'],'UNAVAILABLE']]){
  const api=createApi({base:'https://site.example/web/remote',...site(url=>url==='/api/auth/me'?[200,me]:given)});
  await assert.rejects(api.devices(),kind(want),want);
 }
});
test('a rejected token is replaced once; another account ends the page',async()=>{
 let refused=1;
 const one=site(url=>session(url)??(refused-->0?[200,{code:4010}]:[200,[{deviceId:'d',deviceName:null,online:1,projects:['x']}]]));
 const api=createApi({base:'https://site.example/',...one});
 assert.deepEqual(await api.devices(),[{deviceId:'d',name:'',online:false}],'project names are not kept');
 assert.equal(one.seen.filter(([url])=>url==='/api/web/agent-session').length,2);
 assert.ok(one.seen.filter(([url])=>url.startsWith('https://cloud')).every(([,init])=>init.credentials==='omit'&&init.cache==='no-store'&&init.headers['X-Session-Id']==='T'));
 refused=9;await assert.rejects(api.devices(),kind('SIGN_IN_AGAIN'));
 let id=1,first=true;
 const other=createApi({base:'https://site.example/',...site(url=>url==='/api/auth/me'?[200,{user:{id:id++}}]:session(url)??(first?(first=false,[200,[]]):[200,{code:4010}]))});
 await other.devices();await assert.rejects(other.devices(),kind('ACCOUNT_CHANGED'));
});
test('answers of the relay and of the network become one kind each',async()=>{
 const run=(given,online=true)=>createApi({base:'https://site.example/',online:()=>online,...site(url=>session(url)??given)}).call('d','WB_HELLO',{});
 assert.equal((await run([200,{code:0,data:{desktopStatus:'ONLINE',allowed:true}}])).allowed,true);
 await assert.rejects(run([200,{code:1,kind:'REMOTE_OFF'}]),kind('REMOTE_OFF'));
 await assert.rejects(run([200,{code:0,data:{desktopStatus:'OFFLINE',deviceName:'Mac',lastSeenAt:'2026-12-30T06:32:00Z'}}]),e=>e.kind==='OFFLINE'&&e.info.name==='Mac'&&e.info.lastSeenAt==='2026-12-30T06:32:00Z');
 await assert.rejects(run([200,{code:0,data:{desktopStatus:'UPDATE_REQUIRED'}}]),kind('UPDATE_REQUIRED'));
 await assert.rejects(run([502,'<html>']),kind('UNAVAILABLE'));
 await assert.rejects(run(new TypeError('x')),e=>e.kind==='BLOCKED'&&e.info.host==='cloud.example');
 await assert.rejects(run(new TypeError('x'),false),kind('NO_NETWORK'));
});
