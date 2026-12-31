// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {createIframeEditorExecutor,iframeTransport} from '../vendor/core/frontend/src/composables/useZetaOfficeWebview.js';
import {validateProposal} from './proposal.js';
import {AgentEditor} from './agent-editor.js';
import {getAssetBundle} from './asset-bundle-state.js';
import {CDN_BOOT_STALL_TIMEOUT_MS,isVersionedWebAssetPath,webEditorAssetUrl} from './asset-origin.js';
import {hasEmbeddedFiles} from './embedded-files.js';
import {sameDocument} from './same-document.js';

export function documentText(result){
 if(Array.isArray(result.paragraphs))return result.paragraphs.map(p=>p.text||'').join('\n');
 return typeof result.text==='string'?result.text:'';
}
/** W29: 90 % on desktop; on narrow screens zoom so an A4 page (about 820 px wide at 100 %, with margins) fits the frame. */
export function fitZoom(width){if(!(width>0)||width>=760)return 90;return Math.max(30,Math.min(90,Math.floor((width-24)/8.2)))}
export class EditorSession{
 constructor({container,store,onState,onBusy,onBoot=()=>{},language='zh',fonts=null,assetOrigin='',cdnStallTimeoutMs=CDN_BOOT_STALL_TIMEOUT_MS}){
  this.fonts=fonts;
  this.assetOrigin=assetOrigin;
  this.cdnStallTimeoutMs=cdnStallTimeoutMs;
  this.agent=new AgentEditor(this);
  this.store=store;this.onState=onState;this.onBusy=onBusy;this.file=null;this.dirty=false;this.generation=0;this.loading=false;this.queue=Promise.resolve();this.recoveryBytes=null;this.savedRevision=null;this.exported=null;this.edited=false;this.viewChangedAt=0;this.unverified=false;this.changes=0;
  /** The open document has embedded files, which this engine loses on saving: nothing in it may change or be written back. */
  this.readOnly=false;
  this.frame=document.createElement('iframe');this.frame.title=language==='en'?'Document editor':'文档编辑器';this.frame.allow='clipboard-read; clipboard-write';
  this.onBoot=onBoot;this.bootPhase='resources';this.bootSlow=false;this.bootSettled=false;this.disposed=false;
  this.ready=new Promise((resolve,reject)=>{this.resolveBoot=resolve;this.rejectBoot=reject});
  // Disposal may precede the caller's first await; preserve rejection for callers
  // without creating an unhandled promise rejection during teardown.
  void this.ready.catch(()=>{});
  this.slowBootTimer=setTimeout(()=>{if(!this.bootSettled){this.bootSlow=true;this.reportBoot()}},180000);
  this.finalBootTimer=setTimeout(()=>this.finishBoot('EDITOR_BOOT_TIMEOUT'),600000);
  this.cdnWatchdogTimer=null;
  this.armCdnWatchdog=()=>{
   if(!this.assetOrigin||this.bootSettled||!(this.cdnStallTimeoutMs>0))return;
   clearTimeout(this.cdnWatchdogTimer);
   this.cdnWatchdogTimer=setTimeout(()=>this.finishBoot('EDITOR_CDN_TIMEOUT'),this.cdnStallTimeoutMs);
  };
  this.armCdnWatchdog();
  this.executor=createIframeEditorExecutor(this.frame,{onReady:()=>this.finishBoot()});
  this.unsubscribe=iframeTransport(this.frame).subscribe(m=>{
   if(m?.__lo!=='lo-relay'||this.disposed)return;
   if(m.type==='boot-progress'&&!this.bootSettled){
    const previous=this.bootProgress;
    if(m.version!==1||typeof m.reliable!=='boolean'||!Number.isSafeInteger(m.total)||m.total<=0||!Number.isSafeInteger(m.loaded)||m.loaded<0||m.loaded>m.total||!Number.isInteger(m.completed)||m.completed<0||m.completed>6)return;
    if(previous&&(m.total!==previous.total||m.loaded<previous.loaded||m.completed<previous.completed||!previous.reliable&&m.reliable))return;
    const advanced=!previous||m.loaded>previous.loaded||m.completed>previous.completed;
    this.bootProgress={loaded:m.loaded,total:m.total,reliable:m.reliable,completed:m.completed};
    this.bootPhase=m.completed===6?'starting':'resources';
    if(m.completed===6){clearTimeout(this.cdnWatchdogTimer);this.cdnWatchdogTimer=null}else if(advanced)this.armCdnWatchdog();
    this.reportBoot();
   }
   if(m.type==='boot-log'&&!this.bootSettled){
    // Only known milestones become product copy; raw engine logs/URLs stay out
    // of the UI. These are stages, never a fabricated download percentage.
    const msg=String(m.msg||'');
    if(/^soffice\.js loaded/.test(msg)){clearTimeout(this.cdnWatchdogTimer);this.cdnWatchdogTimer=null}else{this.armCdnWatchdog()}
    const phase=/^CJK font fetched:/.test(msg)?'fonts':/^soffice\.js loaded/.test(msg)?'starting':/^(thread port ready|UI ready|MEMFS injected )/.test(msg)?'opening':null;
    const phases=['resources','fonts','starting','opening'];
    if(!this.bootProgress&&phase&&phases.indexOf(phase)>phases.indexOf(this.bootPhase)){this.bootPhase=phase;this.reportBoot()}
   }
   if(m?.__lo==='lo-relay'&&m.type==='modified')this.engineChanged();
   if(m.type==='boot-failed'||m.type==='engine-failed'){
    const code=m.type==='engine-failed'?'EDITOR_ENGINE_FAILED':'EDITOR_BOOT_FAILED';
    if(!this.bootSettled)this.finishBoot(code);else this.emit('error',code);
   }
  });
  // The pinned relay drops modified events inside a 500ms leading throttle,
  // including input immediately after load. Capture same-origin user input as
  // an independent autosave signal; revision checks below remain authoritative.
  this.inputChanged=()=>{this.typed=true;this.agent.invalidate();this.scheduleSave()};
  this.inputKey=e=>{
   // A read-only page has no context menu for Escape to close: the engine would leave full screen and show a window with a close button.
   if(this.readOnly&&e.key==='Escape'&&e.target.id==='qtcanvas'){e.stopImmediatePropagation();return}
   const plain=!e.metaKey&&!e.ctrlKey&&!e.altKey;const editShortcut=(e.metaKey||e.ctrlKey)&&['x','v','z','y','b','i','u'].includes(e.key.toLowerCase());if(plain&&(e.key.length===1||['Backspace','Delete','Enter','Tab'].includes(e.key))||editShortcut){this.typed=true;this.agent.invalidate();this.scheduleSave()}};
  // Edits the lists above do not cover (menu commands, other shortcuts, dragging on the ruler) are only known once the
  // engine says so, up to half a second later. Until a revision check settles it, leaving must ask (dev-board#2812).
  this.gestureKey=e=>{
   const key=e.key.toLowerCase(),still=['shift','control','alt','meta','capslock','escape'].includes(key)||!e.altKey&&/^(arrow|home$|end$|page)/.test(key)||(e.metaKey||e.ctrlKey)&&!e.altKey&&['a','c'].includes(key);
   // Keys the engine does not take, such as the browser's own reload shortcut, are not cancelled.
   if(!still)setTimeout(()=>{if(e.defaultPrevented)this.suspectEdit()});
  };
  let pressed=null,menuClicks=0;
  this.gesturePointer=e=>{
   if(e.type==='pointerdown'){if(e.button===2)menuClicks=3;else if(e.button===0)menuClicks-=1;pressed={x:e.clientX,y:e.clientY,menu:e.button===0&&menuClicks>=0};return}
   // Paste from the menu waits for the clipboard: measured 0.5 to 0.8 s before it reaches the document.
   if(pressed?.menu)this.suspectEdit(1200);
   else if(pressed&&Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)>3)this.suspectEdit();
   pressed=null;
  };
  // Text an input method has not put in the document yet is missing from every export, so it is never "saved".
  this.compositionChanged=e=>{this.composing=!this.readOnly&&e.type==='compositionstart'};
  // Safari drops it when a press elsewhere on the page takes the focus: put it in first.
  this.pressedOutside=()=>this.commitComposition();
  const gestures=[['compositionstart',this.compositionChanged],['compositionend',this.compositionChanged],['keydown',this.gestureKey],['pointerdown',this.gesturePointer],['pointerup',this.gesturePointer],['pointercancel',this.gesturePointer]];
  this.attachInput=()=>{
   this.detachInput?.();const doc=this.frame.contentDocument;if(!doc)return;
   // Gestures first: `composing` must be settled before the same event schedules a save.
   for(const [type,listener] of gestures)doc.addEventListener(type,listener,true);
   for(const type of ['input','compositionend','paste','cut','drop'])doc.addEventListener(type,this.inputChanged,true);
   doc.addEventListener('keydown',this.inputKey,true);
   document.addEventListener('pointerdown',this.pressedOutside,true);
   this.detachInput=()=>{document.removeEventListener('pointerdown',this.pressedOutside,true);for(const type of ['input','compositionend','paste','cut','drop'])doc.removeEventListener(type,this.inputChanged,true);doc.removeEventListener('keydown',this.inputKey,true);for(const [type,listener] of gestures)doc.removeEventListener(type,listener,true)};
  };
  this.frame.addEventListener('load',this.attachInput);
  const bundle=getAssetBundle();
  const lowaDir=bundle.lowaDir||'/web/editor/lowa/';
  const effectiveOrigin=assetOrigin&&isVersionedWebAssetPath(lowaDir)?assetOrigin:'';
  const lowaBase=webEditorAssetUrl(lowaDir,effectiveOrigin);
  this.frame.src=`/web/editor/editor.html?lowa=${encodeURIComponent(lowaBase)}&uilang=${language==='en'?'en-US':'zh-CN'}${fonts?`&fonts=${encodeURIComponent(fonts.join(','))}`:''}${bundle.setId?`&set=${encodeURIComponent(bundle.setId)}`:''}${effectiveOrigin?`&assets=${encodeURIComponent(effectiveOrigin)}`:''}`;container.append(this.frame);
  this.widthObserver=globalThis.ResizeObserver&&new ResizeObserver(()=>{this.viewChangedAt=Date.now()});this.widthObserver?.observe(this.frame);
  this.reportBoot();
 }
 reportBoot(){this.onBoot({status:this.bootSlow?'slow':'loading',phase:this.bootPhase,...(this.bootProgress?{progress:this.bootProgress}:{})})}
 finishBoot(error){
  if(this.bootSettled)return;
  this.bootSettled=true;clearTimeout(this.slowBootTimer);clearTimeout(this.finalBootTimer);clearTimeout(this.cdnWatchdogTimer);
  if(error){this.rejectBoot(Error(error));this.onBoot({status:error==='EDITOR_DISPOSED'?'disposed':'error',phase:this.bootPhase,error});this.releaseFrame()}
  else{this.onBoot({status:'ready',phase:this.bootPhase});this.resolveBoot()}
 }
 releaseFrame(){if(this.disposed)return;this.disposed=true;this.composing=false;clearTimeout(this.timer);clearTimeout(this.suspectTimer);clearTimeout(this.cdnWatchdogTimer);this.widthObserver?.disconnect();this.detachInput?.();this.frame.removeEventListener('load',this.attachInput);this.unsubscribe?.();this.executor.dispose();this.frame.remove()}
 emit(status,error=null){this.status=status;this.error=error;this.onState({status,error,file:this.file,dirty:!!(this.dirty||this.composing),readOnly:!!this.file&&this.readOnly})}
 scheduleSave(edited=true){if(this.loading||!this.file||this.readOnly)return;this.markDirty(edited);this.saveSoon()}
 /** Does not cut short a word still being composed, unlike save(). */
 saveSoon(){clearTimeout(this.timer);if(this.agent?.current?.unknown)return;this.timer=setTimeout(()=>this.run(()=>this.flush()).catch(()=>{}),900)}
 /** The engine reports a new width or zoom as an edit too. Right after one, compare before calling the document unsaved.
  *  A real edit may hide behind it, so until a comparison has settled that, leaving must ask. */
 engineChanged(){
  if(this.loading||!this.file||this.readOnly)return;
  this.unverified=true;this.changes++;
  if(this.dirty||Date.now()-this.viewChangedAt>1500)return this.scheduleSave(false);
  this.saveSoon();
 }
 /** Everything up to `changes` is stored; anything the engine reported since then still has to be looked at. */
 verified(changes){if(this.changes===changes)this.unverified=false}
 zoom(value){return this.run(async()=>{if(!this.file)return;this.viewChangedAt=Date.now();await this.exec('set_zoom',{value});this.viewChangedAt=Date.now()})}
 /** `edited`: known to be an edit, so it is saved without comparing. */
 markDirty(edited=true){this.dirty=true;this.edited||=edited;this.generation++;this.emit('dirty')}
 /** True while leaving could lose something: unsaved, still being composed, or a reported change or a gesture that may have edited is being checked. */
 get atRisk(){return !!(this.dirty||this.unverified||this.composing||this.suspected)}
 /** The user has typed since this file was opened: the text cursor is theirs. */
 get typing(){return !!(this.typed||this.composing)}
 /** Puts text that is still being composed into the document. Only its own input field losing focus does that, the window's does not. */
 commitComposition({refocus=false}={}){
  if(!this.composing)return;
  let field=this.frame.contentDocument?.activeElement;while(field?.shadowRoot?.activeElement)field=field.shadowRoot.activeElement;
  field?.blur();if(refocus)field?.focus();
 }
 // Changes nothing the user or an AI run can see: only the check below may mark the document unsaved.
 suspectEdit(settle=150){
  if(this.loading||!this.file||this.disposed||this.readOnly)return;
  const now=Date.now();this.suspectUntil=Math.max(this.suspected?this.suspectUntil:0,now+settle);this.suspected=true;
  clearTimeout(this.suspectTimer);const timer=this.suspectTimer=setTimeout(()=>void this.checkSuspected(timer).catch(()=>{}),this.suspectUntil-now);
 }
 checkSuspected(timer=this.suspectTimer){return this.run(async()=>{
  if(timer!==this.suspectTimer||this.disposed||!this.file)return;
  const moved=await this.readRevision().then(revision=>revision!==this.savedRevision,()=>true);
  if(moved&&!this.dirty&&!this.disposed)this.scheduleSave(false); // the save compares first, in case only the width moved
  if(timer===this.suspectTimer)this.suspected=false;
 })}
 run(fn,{busy=false}={}){
  const job=this.queue.then(async()=>{if(busy){this.commitComposition();this.onBusy(true);this.frame.inert=true;this.frame.contentWindow?.blur()}try{await this.ready;return await fn()}finally{if(busy){this.frame.inert=false;this.onBusy(false)}}});
  this.queue=job.catch(()=>{});return job;
 }
 async exec(action,params={}){const r=await this.executor.executeCommand(action,params);if(!r?.success){const error=Error(r?.message||r?.error||action+' failed');error.code=r?.code||r?.error;error.outcomeUnknown=!!r?.outcomeUnknown;error.retryable=!!r?.retryable;throw error}return r}
 async readText(){
  const paragraphs=[];let start=0,revision;
  while(true){
   const result=await this.exec('get_document_text',{__agent:true,startParagraph:start,maxParagraphs:500});
   if(revision!==undefined&&revision!==result.revision)throw Error('DOCUMENT_CHANGED');revision=result.revision;
   paragraphs.push(...(result.paragraphs||[]));
   if(new TextEncoder().encode(documentText({paragraphs})).length>48000)throw Error('DOCUMENT_TOO_LARGE');
   if(!result.truncated)return documentText({paragraphs});
   if(!Number.isInteger(result.nextStartParagraph)||result.nextStartParagraph<=start)throw Error('INCOMPLETE_DOCUMENT');
   start=result.nextStartParagraph;
  }
 }
 async readRevision(){
  const {revision}=await this.exec('get_document_text',{__agent:true,maxParagraphs:1});
  if(!Number.isSafeInteger(revision))throw Error('INCOMPLETE_DOCUMENT');return revision;
 }
 async flush(){
  if(!this.file||this.readOnly)return this.file;
  if(this.agent?.current?.unknown)throw Error('UNKNOWN_NATIVE_OUTCOME');
  const file=this.file,changes=this.changes;
  try{
   // A read barrier catches native changes even if the asynchronous modified
   // relay was delayed/dropped. Never trust the old "saved" label alone.
   const revision=await this.readRevision();
   if((this.dirty||revision!==this.savedRevision)&&await this.unchanged()){
    // Only the width or the zoom moved. The document is the stored one under a newer revision number.
    if(await this.readRevision()!==revision)return this.flush();
    if(!this.edited){
     this.agent?.sameContent(this.savedRevision,revision);this.savedRevision=revision;
     this.verified(changes);if(this.dirty){this.dirty=false;this.emit(this.composing?'dirty':'saved')}
     return this.file;
    }
   }
   if(revision!==this.savedRevision&&!this.dirty)this.markDirty();
   if(!this.dirty){this.verified(changes);return this.file}
   // Changes reported up to here are in the export below: the revision is checked again after it.
   const generation=this.generation,exported=this.changes;this.edited=false;this.emit('saving');
   const output=await this.exec('export_document',{name:file.name});
   const bytes=new Uint8Array(output.bytes);if(bytes.length<100)throw Error('EMPTY_EXPORT');
   this.recoveryBytes=bytes;
   const saved=await this.store.saveFile(file.id,bytes,file.version);
   this.file=saved;this.savedRevision=revision;this.exported=bytes;
   this.dirty=this.generation!==generation||(await this.readRevision())!==revision;
   if(!this.dirty){this.recoveryBytes=null;this.verified(exported)}
   this.emit(this.dirty||this.composing?'dirty':'saved');if(!this.dirty)this.agent?.saved(saved,revision);return saved;
  }catch(e){this.dirty=true;this.edited=true;this.emit('error',e.code||e.message);throw e}
 }
 /** Whether the document still is what was last stored, by its content; false when that cannot be told. */
 async unchanged(){
  if(this.edited||!this.exported)return false;
  const output=await this.exec('export_document',{name:this.file.name});
  return sameDocument(this.exported,new Uint8Array(output.bytes)).catch(()=>false);
 }
 /** The engine writes a file its own way, so an opened file can only be compared with a first export of it. */
 rememberOpened(){const file=this.file;return this.run(async()=>{
  if(this.file!==file||this.dirty||this.exported||await this.readRevision()!==this.savedRevision)return;
  const output=await this.exec('export_document',{name:file.name});
  if(!this.dirty&&await this.readRevision()===this.savedRevision)this.exported=new Uint8Array(output.bytes);
 }).catch(()=>{})}
 save(){return this.run(()=>{this.commitComposition({refocus:true});return this.flush()})}
 async show(file){if(this.file?.id!==file?.id)this.agent?.switched();return this.run(async()=>{
  clearTimeout(this.timer);
  await this.flush();
  while(this.dirty||this.unverified)await this.flush();
  if(this.file?.id===file?.id){if(!file){this.frame.hidden=true;this.emit('empty')}return;}
  this.loading=true;
  try{
   if(!file){this.file=null;this.savedRevision=null;this.frame.hidden=true;this.emit('empty');return}
   this.frame.hidden=false;this.emit('loading');
   const readOnly=await hasEmbeddedFiles(file.bytes);
   await this.exec('load_document',{name:file.name,bytes:Array.from(file.bytes),authorName:'Web user',readOnly});
   this.file=file;this.readOnly=readOnly;this.dirty=this.unverified=false;this.edited=false;this.exported=null;this.generation=0;this.recoveryBytes=null;
   await this.exec('set_chrome',{all:false});
   await this.exec('set_zoom',{value:fitZoom(this.frame.clientWidth)});
   await this.exec('set_revision_view',{mode:'all'});
   this.savedRevision=await this.readRevision();
   clearTimeout(this.suspectTimer);this.suspected=this.composing=this.typed=false;
   this.emit('saved');if(!readOnly)void this.rememberOpened();
  }catch(e){this.file=null;this.savedRevision=null;this.dirty=this.unverified=false;this.recoveryBytes=null;this.frame.hidden=true;this.emit('error',e.message);throw e}finally{this.loading=false}
 },{busy:true})}
 /** After a reload: lays the window out again and paints it until the bars that went have given their place to the page. */
 async repaint(){this.frame.contentWindow?.dispatchEvent(new Event('resize'));for(let i=0;i<6;i++){await this.exec('set_chrome',{repaint:true});await new Promise(r=>setTimeout(r,100))}}
 assertWritable(){if(this.readOnly)throw Error('FORMAT_READ_ONLY')}
 command(action,params={}){this.agent?.invalidate();return this.run(async()=>{if(!this.file)throw Error('NO_DOCUMENT');this.assertWritable();const r=await this.exec(action,params);this.markDirty();await this.flush();return r},{busy:true})}
 snapshot(){return this.run(async()=>{
  if(!this.file)throw Error('NO_DOCUMENT');
  await this.flush();
  const generation=this.generation;
  const text=await this.readText();
  const selection=await this.exec('get_selection');
  if(this.dirty||generation!==this.generation)throw Error('DOCUMENT_CHANGED');
  return {document:{id:this.file.id,version:this.file.version,name:this.file.name,text},selection:{text:selection.text||''}};
 },{busy:true})}
 apply(proposal,selectionText){this.agent?.invalidate();return this.run(async()=>{
  await this.flush();
  if(!this.file)throw Error('STALE_PROPOSAL');
  this.assertWritable();
  const before=await this.readText();
  const validation=validateProposal(proposal,{fileId:this.file.id,version:this.file.version,text:before,selectionText});
  if(!validation.ok)throw Error('STALE_PROPOSAL');
  const matches=await this.exec('find_text_locations',{keyword:proposal.original,matchCase:true,__agent:true});
  if(matches.count!==1||!matches.matches?.[0]?.anchorId)throw Error('AMBIGUOUS_SELECTION');
  await this.exec('replace_at_position',{anchor:matches.matches[0].anchorId,newText:proposal.replacement,__agent:true});
  this.markDirty();
  try{const after=await this.readText();const expected=before.replace(proposal.original,()=>proposal.replacement);if(after!==expected)throw Error('REPLACEMENT_VERIFICATION_FAILED')}catch(e){await this.exec('undo',{steps:1});this.markDirty();await this.flush();throw e}
  await this.flush();return this.file;
 },{busy:true})}
 exportBytes(){return this.run(async()=>{if(!this.file)throw Error('NO_DOCUMENT');if(this.readOnly)return {name:this.file.name,bytes:this.file.bytes};this.commitComposition({refocus:true});const r=await this.exec('export_document',{name:this.file.name});return {name:this.file.name,bytes:new Uint8Array(r.bytes)}})}
 beginAgent(){return this.agent.begin()}
 agentContext(runId,options){return this.agent.context(runId,options)}
 executeAgentTool(runId,callId,name,args){return this.agent.execute(runId,callId,name,args)}
 endAgent(runId){this.agent.stop(runId)}
 restoreAgent(runId){return this.agent.restore(runId)}
 dispose(){this.agent?.switched();this.finishBoot('EDITOR_DISPOSED');this.releaseFrame()}
}
