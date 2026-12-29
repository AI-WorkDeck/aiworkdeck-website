// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {addressModule,contentId,publishedAssets,publishedNames,verifyPublishedNames} from '../scripts/published-names.mjs';
const hash=text=>createHash('sha256').update(text).digest('hex');
const ENGINE=['soffice.js','soffice.wasm','soffice.data','soffice.data.js.metadata'];
const pins=(engine='engine',font='font')=>({engineVersion:'v1',files:Object.fromEntries([...ENGINE.map(name=>['lowa/v1/'+name,engine+name]),['cjk-kai.ttf',font]].map(([name,text])=>[name,{bytes:text.length,sha256:hash(text)}]))});
/** A packaged release: {path: text}. */
function release(engine,font){
 const names=publishedNames(pins(engine,font)),text={};
 for(const name of ENGINE)text['editor/'+names['lowa/v1/'+name]]=engine+name;
 const kai=names['cjk-kai.ttf'];text['editor/'+kai]=font;text['editor/compressed/'+kai]='br '+font;
 const page={'editor.html':'<script src="./assets/e.js"></script>','office_thread.js':'worker','assets/e.js':addressModule(pins(engine,font))};
 const folder=`editor/v/${contentId(Object.fromEntries(Object.entries(page).map(([name,value])=>[name,hash(value)])))}/`;
 for(const [name,value] of Object.entries(page))text[folder+name]=value;
 text['assets/index.js']=addressModule(pins(engine,font))+`open("/web/${folder}editor.html?uilang=")`;
 return {text,folder,kai,assets:publishedAssets(pins(engine,font))};
}
const verify=({text,assets})=>verifyPublishedNames(Object.fromEntries(Object.entries(text).map(([name,value])=>[name,{sha256:hash(value)}])),assets,async name=>text[name]);

test('names follow the content: only what changed gets a new name',()=>{
 const a=publishedNames(pins()),font=publishedNames(pins('engine','other')),engine=publishedNames(pins('other'));
 assert.notEqual(font['cjk-kai.ttf'],a['cjk-kai.ttf']);assert.equal(font['lowa/v1/soffice.wasm'],a['lowa/v1/soffice.wasm']);
 assert.equal(engine['cjk-kai.ttf'],a['cjk-kai.ttf']);for(const name of ENGINE)assert.notEqual(engine['lowa/v1/'+name],a['lowa/v1/'+name]);
 // The engine folder does not follow the version someone typed.
 const renamed=pins();renamed.files=Object.fromEntries(Object.entries(renamed.files).map(([name,pin])=>[name.replace('/v1/','/v2/'),pin]));
 assert.equal(publishedNames(renamed)['lowa/v2/soffice.wasm'],a['lowa/v1/soffice.wasm']);
});
test('a complete release passes',async()=>{await verify(release('engine','font'))});
for(const [label,change,expected] of [
 ['the engine changed under the same address',r=>{const name=Object.keys(r.text).find(n=>n.endsWith('soffice.wasm'));r.text[name]+='x'},/engine changed/],
 ['a font changed under the same name',r=>{r.text['editor/'+r.kai]+='x'},/font changed/],
 ['a script changed under the same address',r=>{r.text[r.folder+'office_thread.js']+='x'},/script changed/],
 ['an engine file is missing',r=>{delete r.text[Object.keys(r.text).find(n=>n.endsWith('soffice.data.js.metadata'))]},/engine changed/],
 ['a font is missing',r=>{delete r.text['editor/'+r.kai]},/font changed/],
 ['a compressed font is missing',r=>{delete r.text['editor/compressed/'+r.kai]},/not in this release/],
 ['the workbench opens another page',r=>{r.text['assets/index.js']=r.text['assets/index.js'].replace(r.folder,'editor/v/0000000000000000/')},/not in this release/],
 ['a file has a fixed name',r=>{r.text['editor/office_thread.js']='worker'},/without a content name/],
])test('publishing stops when '+label,async()=>{const r=release('engine','font');change(r);await assert.rejects(verify(r),expected)});
test('publishing stops when the scripts were built for another engine or font',async()=>{
 const r=release('engine','font'),other=release('other','font2'),page={};
 for(const name of Object.keys(r.text).filter(n=>n.startsWith(r.folder))){page[name.slice(r.folder.length)]=name.endsWith('e.js')?addressModule(pins('other','font2')):r.text[name];delete r.text[name]}
 const folder=`editor/v/${contentId(Object.fromEntries(Object.entries(page).map(([name,value])=>[name,hash(value)])))}/`;
 for(const [name,value] of Object.entries(page))r.text[folder+name]=value;
 r.text['assets/index.js']=`open("/web/${folder}editor.html")`;
 await assert.rejects(verify(r),/not in this release/);await verify(other);
});
