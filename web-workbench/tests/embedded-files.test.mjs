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
test('a file that cannot be judged counts as having one',async()=>{
 assert.equal(await hasEmbeddedFiles(new Uint8Array([1,2,3])),true);
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.remove('word/document.xml'))),true);
 assert.equal(await hasEmbeddedFiles(await change('contract',zip=>zip.file('word/_rels/document.xml.rels',new Uint8Array([255,254,60,0])))),true);
});

test('a document with an embedded file is never changed, exported by the engine or written back',async()=>{
 const s=Object.create(EditorSession.prototype),commands=[],states=[];
 Object.assign(s,{file:null,readOnly:false,dirty:false,generation:0,queue:Promise.resolve(),ready:Promise.resolve(),disposed:false,loading:false,
  frame:{hidden:true,inert:false,contentWindow:{blur(){}}},onBusy(){},onState:v=>states.push(v),store:{saveFile:()=>assert.fail('written back')}});
 s.agent=new AgentEditor(s);
 s.exec=async(action,p)=>{commands.push({action,p});return {success:true,revision:commands.length,paragraphs:[]}};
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
