// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';import assert from 'node:assert/strict';import JSZip from 'jszip';
import {sameDocument} from '../src/same-document.js';import {EditorSession} from '../src/editor.js';
const base={
 'word/document.xml':'<w:p><w:r><w:t>30日</w:t></w:r></w:p>','word/styles.xml':'<w:styles/>',
 'word/settings.xml':'<w:settings><w:zoom w:percent="90"/><w:trackRevisions/></w:settings>',
 'docProps/core.xml':'<p><dc:title>A</dc:title><dcterms:modified xsi:type="dcterms:W3CDTF">2026-12-28T21:55:02Z</dcterms:modified></p>',
 'docProps/app.xml':'<Properties><TotalTime>0</TotalTime><Words>2</Words></Properties>',
};
const docx=async(changes={})=>{const z=new JSZip();for(const [name,text]of Object.entries({...base,...changes}))if(text!==null)z.file(name,text);return z.generateAsync({type:'uint8array',compression:'DEFLATE'})};
const same=async changes=>sameDocument(await docx(),await docx(changes));
test('zoom, export time and time open are not a change to the document',async()=>{
 assert.equal(await same(),true);
 assert.equal(await same({'word/settings.xml':base['word/settings.xml'].replace('90','54'),'docProps/core.xml':base['docProps/core.xml'].replace('21:55:02','22:01:00'),'docProps/app.xml':base['docProps/app.xml'].replace('>0<','>7<')}),true);
});
test('one letter, one format, one setting, one title or one more part is a change',async()=>{
 for(const changes of [
  {'word/document.xml':base['word/document.xml'].replace('30','31')},
  {'word/document.xml':base['word/document.xml'].replace('<w:t>','<w:rPr><w:b/></w:rPr><w:t>')},
  {'word/settings.xml':base['word/settings.xml'].replace('<w:trackRevisions/>','')},
  {'word/settings.xml':base['word/settings.xml'].replace('w:percent="90"','w:val="fullPage" w:percent="90"')},
  {'docProps/core.xml':base['docProps/core.xml'].replace('>A<','>B<')},
  {'word/comments.xml':'<w:comments/>'},{'word/styles.xml':null},{'word/styles.xml':null,'word/other.xml':'<w:styles/>'},
 ])assert.equal(await same(changes),false,JSON.stringify(changes));
});
async function session(){
 const s=Object.create(EditorSession.prototype),stored=await docx(),now={revision:11,bytes:await docx({'word/settings.xml':base['word/settings.xml'].replace('90','54')}),exports:0,writes:0,states:[]};
 const run={fileId:'a',revision:10};
 Object.assign(s,{file:{id:'a',version:3,name:'a.docx',bytes:stored},exported:stored,savedRevision:10,dirty:false,edited:false,generation:0,emit:state=>now.states.push(state),
  agent:{current:run,saved(){},sameContent(from,to){if(run.revision===from)run.revision=to}},
  store:{saveFile:async(id,bytes,version)=>{now.writes++;return {...s.file,bytes,version:version+1}}},
  exec:async action=>{if(action==='export_document'){now.exports++;return {bytes:now.bytes}}return {revision:now.revision,paragraphs:[]}}});
 return {s,now,run};
}
test('a revision without a change is not stored, not shown and moves the AI run along',async()=>{
 const {s,now,run}=await session();await s.flush();
 assert.deepEqual([now.writes,now.states,s.dirty,s.savedRevision,run.revision,s.file.version],[0,[],false,11,11,3]);
 now.revision=12;s.markDirty(false);await s.flush();assert.deepEqual([now.writes,s.dirty,now.states.at(-1),run.revision],[0,false,'saved',12]);
});
test('a revision with a change is stored and leaves the AI run behind',async()=>{
 const {s,now,run}=await session();now.bytes=await docx({'word/document.xml':base['word/document.xml'].replace('30','31')});await s.flush();
 assert.deepEqual([now.writes,s.dirty,run.revision,s.file.version],[1,false,10,4]);
});
test('a known edit is stored without comparing, also when it comes during the comparison',async()=>{
 const first=await session();first.s.markDirty();await first.s.flush();assert.deepEqual([first.now.writes,first.now.exports,first.run.revision],[1,1,10]);
 const {s,now,run}=await session(),exec=s.exec;s.exec=async action=>{if(action==='export_document'&&!now.exports)s.markDirty();return exec(action)};await s.flush();
 assert.deepEqual([now.writes,run.revision],[1,10]);
});
test('without a first export, or with one that cannot be read, the document is stored as before',async()=>{
 for(const exported of [null,new Uint8Array(200)]){const {s,now}=await session();s.exported=exported;await s.flush();assert.equal(now.writes,1)}
});
test('a failed save keeps the edit for the next one',async()=>{
 const {s,now}=await session(),save=s.store.saveFile;s.store.saveFile=async()=>{throw Error('quota')};s.markDirty();await assert.rejects(s.flush());
 now.bytes=s.exported;s.store.saveFile=save;await s.flush();assert.equal(now.writes,1);
});
