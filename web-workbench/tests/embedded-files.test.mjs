// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import JSZip from 'jszip';
import {hasEmbeddedFiles} from '../src/embedded-files.js';
import {EditorSession} from '../src/editor.js';
import {AgentEditor} from '../src/agent-editor.js';
import {mapReadOnlyLoad} from '../scripts/runtime-transform.mjs';

const fixture=name=>fs.readFile(new URL('fixtures/'+name+'.docx',import.meta.url));
const embedded=['xlsx-body','pdf-body','docx-header','xlsx-footer','xlsx-footnote','xlsx-endnote','xlsx-grouped-textbox','chart-workbook'];
const change=async(name,edit)=>{const zip=await JSZip.loadAsync(await fixture(name));await edit(zip);return zip.generateAsync({type:'uint8array'})};

test('a file embedded anywhere in the document is found',async()=>{for(const name of embedded)assert.equal(await hasEmbeddedFiles(await fixture(name)),true,name)});
test('documents without one stay editable',async()=>{for(const name of ['contract','equation'])assert.equal(await hasEmbeddedFiles(await fixture(name)),false,name)});
test('the folder of an embedded file does not matter, nor does a missing relationship',async()=>{
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.file('word/_rels/header9.xml.rels','<Relationships><Relationship Id="r" Type="http://purl.oclc.org/ooxml/officeDocument/relationships/package" Target="../other/a.bin"/></Relationships>'))),true);
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.file('word/embeddings/a.bin','x'))),true);
});
// A chart whose workbook is kept elsewhere; the relationship is the only thing that names it.
const movedWorkbook=(type,{payload,encode=xml=>xml,head=''}={})=>change('chart-workbook',async zip=>{
 const [name]=Object.keys(zip.files).filter(n=>/^word\/embeddings\/.+/.test(n)),bytes=payload||await zip.file(name).async('uint8array');zip.remove('word/embeddings');
 zip.file('word/attached-parts/data.bin',bytes);
 zip.file('word/charts/_rels/chart1.xml.rels',encode(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="${type}" Target="../attached-parts/data.bin"/></Relationships>`));
});
const PACKAGE='http://schemas.openxmlformats.org/officeDocument/2006/relationships/package',unknown={payload:'no known file type'};
test('a relationship is read as XML: character references, encodings and entities do not hide it',async()=>{
 assert.equal(await hasEmbeddedFiles(await movedWorkbook(PACKAGE,unknown)),true,'plain');
 for(const type of [PACKAGE.replace('package','p&#97;ckage'),PACKAGE.replace('package','p&#x61;ckage'),PACKAGE.replace(/\//g,'&#47;')])assert.equal(await hasEmbeddedFiles(await movedWorkbook(type,unknown)),true,type);
 const utf16=xml=>new Uint8Array(Buffer.from('\ufeff'+xml,'utf16le'));
 assert.equal(await hasEmbeddedFiles(await movedWorkbook(PACKAGE,{...unknown,encode:utf16})),true,'UTF-16');
 assert.equal(await hasEmbeddedFiles(await movedWorkbook(PACKAGE.replace('package','&p;'),{...unknown,head:'<!DOCTYPE Relationships [<!ENTITY p "package">]>'})),true,'entity');
 assert.equal(await hasEmbeddedFiles(await movedWorkbook('http://example.test/other',unknown)),false,'the test file has nothing else that is found');
});
test('an Office file or PDF is found by its own first bytes, whatever points to it',async()=>{
 assert.equal(await hasEmbeddedFiles(await movedWorkbook('http://example.test/other')),true,'xlsx');
 for(const payload of [new Uint8Array([0xd0,0xcf,0x11,0xe0,0xa1]),'%PDF-1.7'])assert.equal(await hasEmbeddedFiles(await movedWorkbook('http://example.test/other',{payload})),true);
});
test('an embedded object is found under any namespace prefix',async()=>{
 for(const tag of ['<文:OLEObject/>','<x:object/>','<x:control/>','<altChunk/>'])assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.file('word/header9.xml','<a>'+tag+'</a>'))),true,tag);
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.file('word/header9.xml','<a><a:objectDefaults/><w:t>package &#38; control</w:t></a>'))),false);
});
test('a file that cannot be judged counts as having one',async()=>{
 assert.equal(await hasEmbeddedFiles(new Uint8Array([1,2,3])),true);
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.remove('word/document.xml'))),true);
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.file('word/_rels/document.xml.rels',new Uint8Array([255,254,60,0])))),true);
});

function openSession(){
 const s=Object.create(EditorSession.prototype),commands=[],states=[];
 Object.assign(s,{file:null,readOnly:false,dirty:false,unverified:false,changes:0,viewChangedAt:0,exported:null,generation:0,queue:Promise.resolve(),ready:Promise.resolve(),disposed:false,loading:false,
  frame:{hidden:true,inert:false,contentWindow:{blur(){}}},onBusy(){},onState:v=>states.push(v),store:{saveFile:()=>assert.fail('written back')}});
 s.agent=new AgentEditor(s);
 s.exec=async(action,p)=>{commands.push({action,p});return {success:true,revision:1,paragraphs:[],bytes:[1]}};
 return {s,commands,states};
}

test('a document with an embedded file is never changed, exported by the engine or written back',async()=>{
 const {s,commands,states}=openSession();
 const bytes=new Uint8Array(await fixture('xlsx-footnote'));
 await s.show({id:'a',version:1,name:'a.docx',bytes});
 assert.equal(commands.find(c=>c.action==='load_document').p.readOnly,true);assert.equal(states.at(-1).readOnly,true);
 commands.length=0;
 s.scheduleSave();assert.equal(s.dirty,false);assert.equal(s.timer,undefined);
 await s.save();
 await assert.rejects(s.command('bold'),/FORMAT_READ_ONLY/);
 await assert.rejects(s.apply({fileId:'a',version:1,original:'a',replacement:'b'}),/FORMAT_READ_ONLY/);
 await assert.rejects(s.beginAgent(),e=>e.code==='FORMAT_READ_ONLY');
 assert.deepEqual((await s.exportBytes()).bytes,bytes);
 assert.deepEqual(commands,[]);
 await s.show({id:'b',version:1,name:'b.docx',bytes:new Uint8Array(await fixture('contract'))});
 assert.equal(commands.find(c=>c.action==='load_document').p.readOnly,false);assert.equal(states.at(-1).readOnly,false);
});

// The engine reports a new width or zoom as an edit. Nothing in a read-only document is ever saved, so nothing may wait for that.
const readOnlySession=async()=>{const o=openSession();await o.s.show({id:'a',version:1,name:'a.docx',bytes:new Uint8Array(await fixture('xlsx-body'))});await o.s.queue;return o};
test('read-only: neither typing nor a change reported by the engine marks the document or starts a save',async()=>{
 const {s,commands}=await readOnlySession();commands.length=0;
 s.scheduleSave();assert.equal(s.dirty,false,'typing');assert.equal(s.timer,undefined);
 for(const viewChangedAt of [0,Date.now()]){s.viewChangedAt=viewChangedAt;s.engineChanged();assert.equal(s.atRisk,false,'engine');assert.equal(s.timer,undefined)}
 assert.deepEqual(commands,[]);
});
test('read-only: after a new width or zoom the next document opens',async()=>{
 const {s}=await readOnlySession();
 await s.zoom(80);s.engineChanged();
 let turns=0;const flush=s.flush;s.flush=function(){if(++turns>5)throw Error('waits for ever');return flush.call(this)};
 await s.show({id:'b',version:1,name:'b.docx',bytes:new Uint8Array(await fixture('contract'))});
 assert.equal(s.file.id,'b');assert.equal(s.readOnly,false);
});
test('read-only: the engine is not asked for a copy to compare with; for other documents it is',async()=>{
 const {s,commands}=await readOnlySession();
 assert.equal(commands.some(c=>c.action==='export_document'),false);assert.equal(s.exported,null);
 s.exec=async action=>{commands.push({action});return {success:true,revision:1,bytes:[1]}};
 await s.show({id:'b',version:1,name:'b.docx',bytes:new Uint8Array(await fixture('contract'))});await s.queue;
 assert.equal(commands.some(c=>c.action==='export_document'),true);
});
test('read-only: a gesture that could edit is not checked and leaving does not ask',async()=>{
 const {s,commands}=await readOnlySession();commands.length=0;const timer=s.suspectTimer;
 s.suspectEdit();
 assert.equal(s.atRisk,false);assert.equal(s.suspectTimer,timer);await s.checkSuspected();
 assert.equal(s.dirty,false);assert.equal(s.timer,undefined);assert.equal(commands.some(c=>c.action==='export_document'),false);
});
test('text still being composed is stored before a read-only document opens, and is there again afterwards',async()=>{
 const {s}=openSession(),words=[],saves=[];let revision=1,open;
 const plain=new Uint8Array(await fixture('contract'));
 s.exec=async(action,p)=>{
  if(action==='load_document'){open=p;words.length=0}
  return {success:true,revision,paragraphs:[],bytes:Array.from(new TextEncoder().encode('x'.repeat(100)+words.join('')))};
 };
 s.store={saveFile:async(id,bytes,version)=>{saves.push({id,bytes});return {id,version:version+1,name:id+'.docx',bytes}}};
 s.commitComposition=()=>{if(s.composing){s.composing=false;words.push('候选');revision++}};
 await s.show({id:'b',version:1,name:'b.docx',bytes:plain});await s.queue;
 s.composing=true;s.suspected=true;assert.equal(s.atRisk,true);
 await s.show({id:'a',version:1,name:'a.docx',bytes:new Uint8Array(await fixture('xlsx-body'))});await s.queue;
 assert.equal(s.readOnly,true);assert.equal(s.atRisk,false);
 assert.deepEqual(saves.map(f=>f.id),['b']);assert.match(new TextDecoder().decode(saves[0].bytes),/候选$/);
 await s.show({id:'b',version:2,name:'b.docx',bytes:saves[0].bytes});await s.queue;
 assert.match(new TextDecoder().decode(Uint8Array.from(open.bytes)),/候选$/);assert.equal(saves.length,1);
});

test('the editor worker loads read-only and refuses every command that changes or exports the document',async()=>{
 const code=mapReadOnlyLoad(await fs.readFile(new URL('../vendor/core/frontend/src/zetaoffice/public/office_thread.js',import.meta.url),'utf8'));
 assert.equal(code.split("mkProp('ReadOnly', !!p.readOnly)").length,3);
 const start=code.indexOf('function readOnlyAllows'),allows=vm.runInNewContext('('+code.slice(start,code.indexOf('\n}\n',start)+2)+')');
 for(const action of ['load_document','get_document_text','find_text_locations','set_zoom','goto'])assert.equal(allows(action,{}),true,action);
 for(const action of ['insert_at_cursor','delete_backward','replace_selection','undo','redo','table_set_cell','set_track_changes','accept_change','export_document','anything_new'])assert.equal(allows(action,{}),false,action);
 assert.equal(allows('ui_command',{name:'page_down'}),true);
 for(const name of ['paste','cut','bold','escape',undefined])assert.equal(allows('ui_command',{name}),false,name);
 assert.throws(()=>mapReadOnlyLoad(code),/Expected pinned worker block/);
});
