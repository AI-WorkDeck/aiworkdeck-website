// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import './style.css';
import brand from 'virtual:brand';
import {brandMark} from './brand-mark.js';
import {readLocalFile} from './import-file.js';
import {ConversationStore} from './conversations.js';
import {progressView} from './boot-progress-view.js';
import {openWorkspace,TEMPORARY_PROJECT_ID,GUEST_SCOPE,adoptLegacyDatabase,listScopes,deleteScope} from './storage.js';
import {resolveScope,exportScopeZip,countScopeFiles,mayLeaveScope,countGuestDocuments,guestNoticeDue} from './account-scope.js';
import {projectLocales,initialLocale} from './project-locales.js';
import {consentLocales} from './consent-locales.js';
import {deletedLocales} from './deleted-locales.js';
import {storageLow} from './storage-space.js';
import {EditorSession,fitZoom} from './editor.js';
import {bootWithAssetFallback,createCdnThroughputMonitor,readAssetOrigin} from './asset-origin.js';
import {isFirefox} from './firefox.js';
import {fontCategoriesForFile,ALL_FONT_CATEGORIES} from './font-needs.js';
import {downloadFont,registerFonts} from './late-fonts.js';
import {docxPreview} from './docx-preview.js';
import {createDocument,validateDocx,downloadFile} from './docx.js';
import {hasEmbeddedFiles} from './embedded-files.js';
import {streamChat} from './chat.js';
import {runDocumentAgent} from './agent-runner.js';
import {countLiteralMatches,validateProposal} from './proposal.js';

const requestedLocale=initialLocale({query:new URLSearchParams(location.search).get('lang'),cookie:document.cookie,languages:navigator.languages,offered:brand.locales});
const projectText=projectLocales[requestedLocale],deletedText=deletedLocales[requestedLocale],consentText=Object.fromEntries(Object.entries(consentLocales[requestedLocale]).map(([key,text])=>[key,text.replaceAll('[[brand]]',brand.names[requestedLocale]??brand.name)]));
const language=requestedLocale==='zh'||requestedLocale==='zh-hant'?'zh':'en';
const en=language==='en';
const t=(zh,english)=>en?english:zh;
document.documentElement.lang=requestedLocale;
document.documentElement.dir=requestedLocale==='ar'?'rtl':'ltr';
const icons={folder:'<path d="M3 7h6l2 2h10v11H3z"/><path d="M3 7V4h6l2 3"/>',file:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4M9 12h6M9 16h6"/>',plus:'<path d="M12 5v14M5 12h14"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/>',download:'<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',chevron:'<path d="m8 5 7 7-7 7"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>',send:'<path d="m4 12 16-8-5 16-3-6zM12 14l8-10"/>',save:'<path d="M5 3h12l3 3v15H4V3zM8 3v6h8V3M8 21v-8h8v8"/>',undo:'<path d="m8 5-5 5 5 5M3 10h10a6 6 0 0 1 0 12"/>',redo:'<path d="m16 5 5 5-5 5M21 10H11a6 6 0 0 0 0 12"/>',check:'<path d="m5 12 4 4L19 6"/>',panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16"/>',chat:'<path d="M4 4h16v12H9l-5 5z"/>',arrow:'<path d="m14 6-6 6 6 6"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>'};
const icon=(name)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.file}</svg>`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(action,name,label,cls='icon-button')=>`<button type="button" class="${cls}" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}">${icon(name)}${cls==='icon-button'?'':`<span>${esc(label)}</span>`}</button>`;
const state={scope:null,store:null,session:null,fonts:[],projects:[],projectId:null,files:[],tabs:[],activeId:null,busy:false,booting:true,messages:[],aiRunning:false,selection:null,controller:null,capabilities:null};
const product=brand.names[requestedLocale]??brand.name;
document.querySelector('#app').innerHTML=`
 <header class="topbar"><a class="brand" href="/${language}" aria-label="${esc(product)}">${brandMark(brand)}<strong>${esc(product)}</strong><span class="web-badge">WEB</span></a><div class="top-divider"></div><span class="workspace-name">${t('工作台','Workspace')}</span><div class="top-spacer"></div><span class="local-label"><i></i>${t('本浏览器保存','Saved in this browser')}</span><a class="language-link" href="?lang=${en?'zh':'en'}">${en?'中文':'EN'}</a><a class="desktop-link" href="/${language}/start" target="_blank" rel="noopener noreferrer" aria-label="${t('下载桌面端（在新标签页打开）','Download desktop (opens in a new tab)')}">${icon('download')}${t('下载桌面端','Download desktop')}</a><a class="account-link" id="account-link" href="/${language}/account?next=${encodeURIComponent('/web/?lang='+language)}" target="_blank" rel="noopener noreferrer">${t('账户与额度','Account & credits')}</a></header>
 <div class="layout"><nav class="activity-bar" aria-label="${t('面板','Panels')}">${button('toggle-files','folder',t('项目文件','Project files'),'activity-button active')}${button('toggle-ai','spark',t('AI 助手','AI assistant'),'activity-button')}<div class="activity-spacer"></div><a class="activity-button" href="/web/UPSTREAM.md" target="_blank" title="${t('开源与许可','Source & licenses')}" aria-label="${t('开源与许可','Source & licenses')}">ⓘ</a></nav>
 <aside class="files-panel"><div class="panel-heading"><span>${t('项目文件','EXPLORER')}</span>${button('new-project','plus',t('新建项目','New project'))}</div><div class="project-picker"><label class="sr-only" for="project-select">${t('当前项目','Current project')}</label><select id="project-select"></select>${button('project-menu','more',t('项目操作','Project actions'))}</div><button class="subtle-button copy-project" data-action="copy-project">${esc(projectText.copy)}</button><div id="guest-notice" class="guest-notice" role="status" hidden></div><div class="file-actions">${button('new-file','plus',t('新建文档','New document'),'subtle-button')}${button('import','upload',t('导入','Import'),'subtle-button')}</div><div id="file-tree" class="file-tree" role="tree" aria-label="${t('文件','Files')}"></div><button class="subtle-button recently-deleted" data-action="recently-deleted">${esc(deletedText.title)}</button><div id="storage-notice" class="guest-notice" role="status" hidden><p>${esc(deletedText.storageLow)}</p><div><button type="button" class="text-button" data-action="recently-deleted">${esc(deletedText.title)}</button><button type="button" class="text-button" data-action="dismiss-storage-notice">${esc(deletedText.dismiss)}</button></div></div><div class="storage-note"><span class="storage-symbol">${icon('save')}</span><strong>${t('你的浏览器，你的工作区','Your browser. Your workspace.')}</strong><p>${t('文档保存在此浏览器，不会自动同步到其他设备。重要文件请下载备份。','Documents stay in this browser and do not sync across devices. Download important files as a backup.')}</p><button class="text-button" data-action="persist">${t('保护本地存储','Protect local storage')}</button><span id="persist-status"></span><button class="text-button" data-action="clear-local">${t('清除本浏览器中我的本地数据','Clear my local data in this browser')}</button></div></aside>
 <div class="resize-handle left-resize" role="separator" aria-label="${t('调整文件面板宽度','Resize file panel')}" aria-orientation="vertical" tabindex="0"></div>
 <main class="document-pane"><div class="tabs" id="tabs" role="tablist" aria-label="${t('打开的文档','Open documents')}"></div><div class="document-toolbar"><div class="toolbar-group">${button('undo','undo',t('撤销','Undo'))}${button('redo','redo',t('重做','Redo'))}</div><div class="toolbar-group format-group"><button class="format-button" data-action="bold" title="${t('加粗','Bold')}" aria-label="${t('加粗','Bold')}"><b>B</b></button><button class="format-button" data-action="italic" title="${t('斜体','Italic')}" aria-label="${t('斜体','Italic')}"><i>I</i></button><button class="format-button" data-action="underline" title="${t('下划线','Underline')}" aria-label="${t('下划线','Underline')}"><u>U</u></button><label class="sr-only" for="font-size">${t('字号','Font size')}</label><select id="font-size" title="${t('字号','Font size')}"><option value="">${t('字号','Size')}</option><option>10</option><option>12</option><option>14</option><option>16</option><option>20</option><option>24</option></select></div><div class="toolbar-group review-group"><label class="sr-only" for="review-mode">${t('修订显示','Revision display')}</label><select id="review-mode"><option value="all">${t('显示修订','Show changes')}</option><option value="final">${t('最终正文','Final text')}</option></select></div><div class="toolbar-spacer"></div><div id="prep-bar" class="prep-bar" hidden><span id="prep-text" class="prep-text" title="${t('首次打开需要下载编辑组件，之后会快很多。现在可以先阅读文档。','First open downloads the editor; later opens are much faster. You can read the document now.')}"></span><span class="prep-line"><i id="prep-fill"></i></span></div><button id="save-button" class="save-button" data-action="save">${icon('check')}<span>${t('正在准备','Preparing')}</span></button>${button('download','download',t('下载 DOCX','Download DOCX'),'download-button')}</div>
 <div class="document-breadcrumb"><span id="breadcrumb">${t('工作区','Workspace')}</span><span id="preview-badge" class="preview-badge" hidden>${t('只读预览','Read-only preview')}</span><span id="doc-kind">DOCX</span></div><p id="format-note" class="format-note" role="status" hidden>${esc(projectText.embeddedReadOnly)}</p><div class="editor-stage"><div id="editor-container"></div><div id="doc-preview" class="doc-preview" hidden></div><div id="prep-error" class="prep-error" role="alert" hidden><span id="prep-error-text"></span><button data-action="reload">${t('重试','Retry')}</button><button data-action="preview-download">${t('下载 DOCX','Download DOCX')}</button><a id="prep-desktop" href="/${requestedLocale}/get-app" hidden>${t('下载桌面版','Get the desktop app')}</a></div><div id="empty-editor" class="empty-editor" hidden><div class="empty-icon">${icon('file')}</div><h1>${t('让工作从这里开始','Make room for your work')}</h1><p>${t('新建文档，或导入一份 DOCX。你可以直接编辑，也可以邀请 AI 一起审阅。','Create a document or import a DOCX. Edit it directly, then invite AI to help you review.')}</p><div>${button('new-file','plus',t('新建文档','New document'),'primary-button')}${button('import','upload',t('导入 DOCX','Import DOCX'),'secondary-button')}</div></div><div id="editor-cover" class="editor-cover"><span class="spinner"></span><strong id="cover-title">${t('正在准备文档编辑器','Preparing your document editor')}</strong><p id="cover-detail">${t('首次加载需要一点时间。文档在此浏览器中编辑。','The first load may take a moment. Your document is edited in this browser.')}</p><div id="boot-progress" class="boot-progress" role="progressbar" aria-labelledby="boot-progress-label" aria-valuemin="0" aria-valuemax="100"><span></span></div><span id="boot-progress-label" class="boot-progress-label"></span><span id="boot-progress-live" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></span><button id="cover-retry" class="secondary-button" data-action="reload" hidden>${t('重试','Retry')}</button></div></div><section id="import-status" class="import-status" hidden aria-labelledby="import-title"><strong id="import-title" role="status" aria-live="polite"></strong><p id="import-detail"></p><progress id="import-progress" max="100" aria-labelledby="import-title"></progress><p id="import-safety"></p><div><button class="secondary-button" data-action="cancel-import" hidden>${t('取消读取','Cancel reading')}</button><button class="secondary-button" data-action="retry-import" hidden>${t('重试','Retry')}</button><button class="secondary-button" data-action="dismiss-import" hidden>${t('关闭提示','Dismiss')}</button></div></section><div id="save-error" class="save-error" role="alert" hidden><span></span><button data-action="save">${t('重试保存','Retry save')}</button><button data-action="download">${t('下载当前稿','Download current draft')}</button></div></main>
 <div class="resize-handle right-resize" role="separator" aria-label="${t('调整 AI 面板宽度','Resize AI panel')}" aria-orientation="vertical" tabindex="0"></div>
 <aside class="ai-panel"><div class="panel-heading ai-heading"><span>${icon('spark')} AI ${t('助手','ASSISTANT')}</span><div class="ai-heading-actions">${button('history','chat',t('历史对话','History'),'subtle-button')}${button('clear-chat','plus',t('新对话','New conversation'))}</div></div><section id="conversation-history" class="conversation-history" hidden><strong>${t('本项目的历史对话','Conversations in this project')}</strong><p>${t('仅保存在此浏览器。新对话会保留旧记录。','Stored in this browser only. New conversations keep previous history.')}</p><div id="conversation-list"></div></section><div id="conversation-error" class="save-error" role="alert" hidden></div><div id="conversation-current" class="conversation-current" role="status"></div><div class="ai-context">${icon('file')}<span id="ai-document">${t('尚未打开文档','No document open')}</span><span class="context-dot"></span></div><div id="chat-messages" class="chat-messages"><div id="ai-welcome" class="ai-welcome"><span class="ai-orbit">${icon('spark')}</span><h2>${t('与你一起，把细节做好','A second pair of eyes')}</h2><p>${t('直接告诉 AI 要改什么，它会定位正文、修改内容和格式，并保存到当前文档。也可以切换为只解释和审阅。','Tell AI what to change. It can locate text, edit content and formatting, and save the current document. Switch modes for review only.')}</p><div class="prompt-cards"><button data-prompt="${t('请概括这份合同的主要义务，并指出需要我进一步确认的信息。','Summarize the main obligations and identify information I should confirm.')}"><strong>${t('梳理合同要点','Summarize key terms')}</strong><span>${t('主体、义务与重要期限','Parties, obligations and deadlines')} →</span></button><button data-prompt="${t('请审阅当前合同，说明关键风险、对应原文及修改方向。无法核实的法律依据请明确标注。','Review this contract. Explain key risks, quote the relevant text, and suggest improvements. Clearly identify unverified legal references.')}"><strong>${t('检查风险与遗漏','Review risks and omissions')}</strong><span>${t('结合原文，逐项解释','Explain each point with its source')} →</span></button></div></div></div>
 <div class="composer-wrap"><p id="ai-waiting" class="ai-waiting" role="status" hidden></p><div class="consent-card" id="consent-card" role="group" hidden></div><div class="ai-account-status" id="ai-account-status" role="status"></div><div id="selection-chip" class="selection-chip" hidden><span></span>${button('clear-selection','close',t('清除选区快照','Clear selection snapshot'))}</div><div class="composer-modes"><button class="mode-button active" data-action="mode-agent" id="mode-agent">${t('直接修改文档','Edit document')}</button><button class="mode-button" data-action="mode-chat" id="mode-chat">${t('解释 / 审阅','Explain / review')}</button><button class="mode-button" data-action="capture-selection" id="mode-rewrite">${t('修改选中文字','Revise selection')}</button></div><form id="chat-form"><label class="sr-only" for="chat-input">${t('给 AI 的要求','Instructions for AI')}</label><textarea id="chat-input" rows="3" placeholder="${t('例如：把付款期限改为45日，并加粗付款条款标题…','For example: change payment to 45 days and bold its heading…')}" maxlength="4000"></textarea><div class="composer-bottom"><span>${t('直接修改模式会保存文档改动','Edit mode saves document changes')}</span><button type="submit" id="send-button" class="send-button" aria-label="${t('发送','Send')}">${icon('send')}</button><button type="button" id="stop-button" class="stop-button" data-action="stop-ai" hidden>${t('停止','Stop')}</button></div></form><p class="ai-disclosure">${t('发送会提交正文；直接修改模式还可按需读取基础表格。不含页眉页脚和脚注。最多4轮 AI 调用，按实际用量使用 Credits / Pro。停止不会撤回已完成的修改或费用。','Sends body paragraphs; edit mode can also read basic tables as needed. Excludes headers, footers and footnotes. Up to 4 AI calls, billed to Credits / Pro. Stopping does not undo completed changes or charges.')}</p></div></aside></div>
 <footer class="statusbar"><span class="status-brand">${esc(product)}</span><span id="status-text">${t('正在准备工作区','Preparing workspace')}</span><span class="footer-spacer"></span><a href="/web/UPSTREAM.md" target="_blank">${t('开源与许可','Source & licenses')}</a><span>${t('浏览器本地 · 无云同步','Browser storage · No cloud sync')}</span></footer><input type="file" id="file-input" accept=".docx" multiple hidden><div id="toast" class="toast" role="status" hidden></div><dialog id="dialog"></dialog>`;
const $=selector=>document.querySelector(selector);
const welcomeHTML=$('#chat-messages').innerHTML;
let mode='agent',toastTimer;
let activeAgentRun=null,restorableAgentRun=null;
let importing=null,importRetry=null,historyStore=null,historyBusy=false;
const siteAway=t('服务正在更新，请稍后重试','The service is updating, please try again in a moment');
const errorText=e=>{
 const code=e?.name==='QuotaExceededError'?e.name:e?.code||e?.message||'';
 const map={service_unavailable:siteAway,CLEARED_ELSEWHERE:deletedText.cleared,CONVERSATION_DELETED:deletedText.chatDeleted,FORMAT_READ_ONLY:projectText.embeddedReadOnly,SESSION_UNVERIFIED:t('无法确认登录状态，为保护本机文档暂不打开工作区。请检查网络后重试。','Could not verify who is signed in, so the workspace stays closed to protect local documents. Check your connection and retry.'),QuotaExceededError:t('浏览器存储空间不足。请先备份重要文档，再到“最近删除”中彻底删除不需要的文档，然后重试。','Browser storage is full. Back up important documents, permanently delete the ones you no longer need in Recently deleted, and retry.'),FILE_READ_TIMEOUT:t('读取超时。若文件在 iCloud 或其他云盘，请先下载到本机后重试。','Reading timed out. Download cloud-drive files to this device, then retry.'),FILE_READ_FAILED:t('无法读取文件，请确认文件已下载到本机且有读取权限。','Cannot read the file. Make sure it is downloaded and readable.'),DOCUMENT_TOO_LARGE:t('正文超过首版 AI 上下文限制；手动编辑和下载仍可用。','The body text exceeds this version’s AI context limit. Manual editing and download remain available.'),INCOMPLETE_DOCUMENT:t('正文未能完整读取，未发送给 AI。','The body text could not be read completely and was not sent to AI.'),VERSION_CONFLICT:t('此文档已在另一个窗口更新。当前稿仍在编辑器中，请先下载备份，再重新打开。','This document changed in another window. Download your current draft before reopening.'),STALE_PROPOSAL:t('文档或选区已变化。请重新选择文字并请求建议。','The document or selection has changed. Select the passage and request a new suggestion.'),AMBIGUOUS_SELECTION:t('无法唯一定位这段文字。请只选择同一段落中唯一的一处内容。','The passage could not be located uniquely. Select unique text within a single paragraph.'),REPLACEMENT_VERIFICATION_FAILED:t('修改回读未通过，已撤销本次修改。请核对文档后重试。','The change could not be verified and was undone. Check the document before retrying.'),DOCUMENT_CHANGED:t('读取期间文档发生变化，请稍后重试。','The document changed while reading. Please try again.'),NO_DOCUMENT:t('请先打开一份文档。','Open a document first.'),INVALID_DOCX:t('这不是可读取的 DOCX 文件。请检查文件格式或是否加密。','This is not a readable DOCX. Check its format or encryption.'),FILE_TOO_LARGE:t('首版支持 20 MB 以内的 DOCX。','This version supports DOCX files up to 20 MB.'),AI_STREAM_INTERRUPTED:t('连接中断，回复尚未完成。请核对文档改动记录和费用状态。','The connection ended before the reply completed. Check document changes and billing status before another request.'),EDITOR_BOOT_TIMEOUT:t('编辑器在十分钟内未能完成加载。请检查网络后重试。','The editor could not finish loading within ten minutes. Check your connection and retry.'),EDITOR_BOOT_FAILED:t('编辑器未能加载。请检查网络后重试。','The editor could not load. Check your connection and retry.'),EDITOR_ENGINE_FAILED:t('编辑器已停止响应。请重新加载工作区。','The editor stopped responding. Reload the workspace.'),INVALID_AI_RESPONSE:t('AI 响应格式不正确，请稍后重试。','The AI response could not be read. Please retry.')};
 return map[code]||e?.message||t('操作未完成，请重试。','The operation did not complete. Please retry.');
};
function toast(message,undoId,ms=undoId?15000:5000){clearTimeout(toastTimer);$('#toast').textContent=message;if(undoId)$('#toast').insertAdjacentHTML('beforeend',` <button type="button" data-restore-file="${esc(undoId)}">${esc(deletedText.undo)}</button>`);$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,ms)}
function fail(e){console.error('Workbench operation failed:',e?.code||e?.name||'Error');toast(errorText(e));if(e?.code==='CONVERSATION_DELETED')void loadMessages().catch(()=>{})}
function setBusy(value){
 state.busy=value;$('#editor-cover').hidden=!value;
 if(!state.booting){$('#boot-progress').hidden=true;$('#boot-progress-label').hidden=true;$('#boot-progress-live').textContent='';lastBootAnnouncement='';$('#editor-cover .spinner').hidden=false}
 if(value&&!state.booting){
  $('#cover-title').textContent=!state.session?.file?t('正在打开文档','Opening your document'):t('正在处理文档','Working on your document');
  $('#cover-detail').textContent=t('完成保存后继续，确保改动留在正确的文档中。','Finishing the document operation before continuing.');
 }
 $('#app').classList.toggle('is-busy',value);
}
let lastBootAnnouncement='';
function renderBootProgress(s){
 const view=progressView(s,en),bar=$('#boot-progress'),label=$('#boot-progress-label');
 bar.hidden=view.hidden;label.hidden=view.hidden;label.textContent=view.label;
 bar.classList.toggle('indeterminate',view.percent===null);bar.setAttribute('aria-valuetext',view.label);
 if(view.percent===null)bar.removeAttribute('aria-valuenow');else bar.setAttribute('aria-valuenow',String(view.percent));
 bar.firstElementChild.style.width=view.percent===null?'':view.percent+'%';
 const announcement=s.status==='slow'?t('加载比平时慢，可以继续等待或刷新重试。','Loading is taking longer than usual. You can keep waiting or refresh to retry.'):s.status==='error'?t('编辑器未能加载，请刷新重试。','The editor could not load. Refresh to retry.'):view.percent===null?view.label:t(`主要资源加载 ${Math.floor(view.percent/10)*10}%`,`Loading main resources ${Math.floor(view.percent/10)*10}%`);
 if(announcement!==lastBootAnnouncement){$('#boot-progress-live').textContent=announcement;lastBootAnnouncement=announcement}
}
function bootState(s){
 if(state.previewing){if(s.status==='error'){previewFailed(s.error);return}const v=progressView(s,en);prepLabel=v.percent===null&&(s.progress||s.status==='ready')?v.label:'';renderPrep(v.percent??undefined);return}
 const cover=$('#editor-cover');cover.dataset.bootStatus=s.status;
 renderBootProgress(s);
 $('#cover-retry').hidden=!['slow','error'].includes(s.status);
 if(s.status==='ready'){$('#cover-title').textContent=t('正在打开文档','Opening your document');$('#cover-detail').textContent=t('正在读取此浏览器中保存的文档。','Reading the document saved in this browser.');return}
 if(s.status==='disposed')return;
 cover.hidden=false;$('#editor-cover .spinner').hidden=true;
 const phases={resources:t('首次加载需要一点时间，资源会保存在浏览器缓存中。','The first load may take a moment. Resources are cached in your browser.'),fonts:t('正在准备字体和编辑资源。','Preparing fonts and editing resources.'),starting:t('主要资源已加载，正在初始化编辑功能。','Main resources loaded. Initializing editing features.'),opening:t('正在启动文档编辑器。','Starting the document editor.')};
 $('#cover-title').textContent=s.status==='error'?t('暂时无法打开工作区','Workspace could not open'):s.status==='slow'?t('加载比平时慢','Loading is taking longer than usual'):t('正在准备文档编辑器','Preparing your document editor');
 $('#cover-detail').textContent=s.status==='error'?errorText({code:s.error}):phases[s.phase]+(s.status==='slow'?t(' 仍在等待加载完成，可继续等待；十分钟内未完成会停止。也可刷新重试。',' Still waiting for loading to finish. You can keep waiting, up to ten minutes in total, or refresh to retry.'):'');
 $('#cover-retry').textContent=t('刷新重试','Refresh and retry');
}
// Opening can hang inside the engine. By then the file is saved in this browser, so retrying loses nothing.
const OPEN_SLOW_MS=45000;let openTimer=null,openSlow=false;
function watchOpening(opening){
 clearTimeout(openTimer);
 if(opening){openTimer=setTimeout(()=>showOpenSlow(true),OPEN_SLOW_MS);return}
 if(openSlow)showOpenSlow(false);
}
function showOpenSlow(on){
 openSlow=on;$('#cover-retry').hidden=!on;
 if(on)$('#cover-detail').textContent=t('打开的时间比平时长，可以继续等，也可以重试。文档已保存在此浏览器中。','This is taking longer than usual. You can keep waiting or retry. The document is saved in this browser.');
 if(!state.previewing||state.engineFailed)return;
 $('#prep-error').hidden=!on;$('#prep-desktop').hidden=true;if(on)$('#prep-error-text').textContent=$('#cover-detail').textContent;
}
// What is typed for the AI belongs to the document on screen: it waits there while another document is shown.
const drafts={};let draftOwner=null,openingId=null,retryAsked=false,retrying=false;
function showDraft(id){
 if(id===draftOwner)return;
 const box=$('#chat-input');
 if(draftOwner)drafts[draftOwner]=box.value;
 if(id&&(draftOwner||drafts[id]))box.value=drafts[id]||''; // typed before any document was shown: goes with the first one
 else if(!id)box.value='';
 draftOwner=id;
}
/** A sent message leaves the box it was written in, also when another document was opened meanwhile. */
function clearSent(id){if(id===draftOwner)$('#chat-input').value='';else delete drafts[id]}
/** Reloads into the document that is opening, keeping what was typed for the AI but not sent. */
const retryKey=()=>'awd-web-retry:'+state.scope;
function retryPage(){retryAsked=true;location.reload()}
window.addEventListener('beforeunload',()=>{retrying=retryAsked;retryAsked=false}); // a retry the user cancels must not count for a later refresh
window.addEventListener('pagehide',()=>{
 if(!retrying||!state.scope)return;
 if(draftOwner)drafts[draftOwner]=$('#chat-input').value;
 sessionStorage.setItem(retryKey(),JSON.stringify({projectId:state.projectId,fileId:openingId??state.activeId??preview?.file.id,drafts}));
});
async function resumeRetry(){
 const retry=JSON.parse(sessionStorage.getItem(retryKey())||'null');sessionStorage.removeItem(retryKey());if(!retry)return;
 Object.assign(drafts,retry.drafts);
 if(!retry.fileId||(await state.store.getFile(retry.fileId))?.projectId!==retry.projectId)return;
 const tabs=(await state.store.getSetting('tabs:'+retry.projectId))?.tabs||[];
 await state.store.setSetting('tabs:'+retry.projectId,{tabs:[...new Set([...tabs,retry.fileId])],activeId:retry.fileId});
 await state.store.setSetting('activeProject',retry.projectId);
}
function sessionState(s){
 watchOpening(s.status==='loading');
 if(s.status==='error'&&!s.file){state.activeId=null;clearSelection();render()}
 if(s.file){const i=state.files.findIndex(f=>f.id===s.file.id);if(i>=0)state.files[i]=s.file}
 if(s.status==='saved'&&!state.booting&&Date.now()-storageChecked>60000)void checkStorage();
 const labels={dirty:t('尚未保存','Unsaved'),saving:t('正在保存','Saving'),saved:t('已保存','Saved'),loading:t('正在打开','Opening'),error:t('保存未完成','Not saved'),empty:t('无打开文档','No document')};
 $('#save-button').innerHTML=icon(s.status==='saved'?'check':'save')+`<span>${labels[s.status]||''}</span>`;
 $('#save-button').dataset.status=s.status;$('#status-text').textContent=labels[s.status]||'';
 const err=$('#save-error');err.hidden=s.status!=='error';if(s.status==='error')err.querySelector('span').textContent=errorText({message:s.error});
 $('#format-note').hidden=!s.readOnly;
 const active=$('#tabs .tab.active');if(active)active.classList.toggle('dirty',s.dirty);
}
function currentFile(){return state.files.find(f=>f.id===state.activeId)}
const projectName=p=>p.id===TEMPORARY_PROJECT_ID?projectText.temporary:p.name;
function render(){
 $('[data-action="project-menu"]').disabled=state.projectId===TEMPORARY_PROJECT_ID;
 $('#project-select').innerHTML=state.projects.map(p=>`<option value="${esc(p.id)}" ${p.id===state.projectId?'selected':''}>${esc(projectName(p))}</option>`).join('');
 $('#file-tree').innerHTML=state.files.length?`<div class="tree-project">${icon('chevron')}<span>${t('文档','Documents')}</span><small>${state.files.length}</small></div>`+state.files.map(f=>`<div class="tree-row ${f.id===state.activeId?'selected':''}" role="treeitem" aria-selected="${f.id===state.activeId}"><button class="file-open" data-file="${esc(f.id)}" title="${esc(f.name)}"><span class="doc-icon">W</span><span>${esc(f.name)}</span></button><button class="file-menu icon-button" data-file-menu="${esc(f.id)}" aria-label="${esc(t('文档操作：','Document actions: ')+f.name)}">${icon('more')}</button></div>`).join(''):`<div class="tree-empty">${t('这个项目还没有文档。','No documents in this project yet.')}<button data-action="import">${t('导入第一份文档','Import your first document')}</button></div>`;
 const shownId=state.activeId??(state.previewing?preview?.file?.id:null);
 $('#tabs').innerHTML=state.tabs.map(id=>state.files.find(f=>f.id===id)).filter(Boolean).map(f=>`<div class="tab ${f.id===shownId?'active':''} ${f.id===state.activeId&&state.session?.dirty?'dirty':''}"><button role="tab" aria-selected="${f.id===state.activeId}" data-file="${esc(f.id)}"><span class="doc-icon">W</span><span>${esc(f.name)}</span><i class="dirty-dot"></i></button><button data-close="${esc(f.id)}" class="tab-close" aria-label="${esc(t('关闭 ','Close ')+f.name)}">${icon('close')}</button></div>`).join('')+button('new-file','plus',t('新建文档','New document'));
 showDraft(shownId);
 const f=currentFile(),project=state.projects.find(p=>p.id===state.projectId);
 const shown=f||(state.previewing?preview?.file:null);$('#breadcrumb').textContent=project?projectName(project)+(shown?' / '+shown.name:''):t('工作区','Workspace');$('#ai-document').textContent=(f||(state.previewing?preview?.file:null))?.name||t('尚未打开文档','No document open');$('#doc-kind').hidden=!f;$('#empty-editor').hidden=!!f||!!state.previewing;
 $('.document-toolbar').classList.toggle('disabled',!f&&!state.previewing);renderSelection();
}
async function rememberTabs(){await state.store.setSetting('tabs:'+state.projectId,{tabs:state.tabs,activeId:state.activeId});await state.store.setSetting('activeProject',state.projectId)}
// Read-only preview while the editor engine downloads (POLISH W6 step 5; spec readiness/w6/preview-spec.md).
let preview=null,prepStarted=0,prepPct=0,prepLabel='',blockedAt=0,previewPointerDown=false;
const prepText=pct=>Date.now()-prepStarted>30000?t(`网络较慢，还在下载编辑器… ${pct}%`,`Slow network; still downloading… ${pct}%`):t(`正在准备编辑器… ${pct}%`,`Preparing editor… ${pct}%`);
function renderPrep(pct){if(Number.isFinite(pct))prepPct=Math.max(prepPct,Math.min(98,Math.round(pct)));$('#prep-text').textContent=prepLabel||prepText(prepPct);$('#prep-fill').style.width=prepLabel?'':prepPct+'%';$('#prep-bar').classList.toggle('indeterminate',!!prepLabel)}
function blockedToast(){if(state.engineFailed){toast($('#prep-error-text').textContent);return}if(Date.now()-blockedAt<10000)return;blockedAt=Date.now();toast(t('编辑器准备好后就能编辑，请稍候。','You can edit as soon as the editor is ready.'))}
function setAsleep(on){for(const n of document.querySelectorAll('.document-toolbar button:not(.download-button),.document-toolbar select'))on?n.setAttribute('aria-disabled','true'):n.removeAttribute('aria-disabled');$('.document-toolbar').classList.toggle('asleep',on);renderWaiting()}
// A message sent while the editor loads goes out by itself once the editor is ready.
const aiEnabled=()=>!!(mode==='agent'?state.capabilities?.agentEnabled:state.capabilities?.aiEnabled);
function renderWaiting(){
 const box=$('#ai-waiting'),html=state.queued?`${t('编辑器准备好后自动发送。','This will be sent as soon as the editor is ready.')} <button type="button" data-action="unqueue">${t('取消发送','Cancel')}</button>`:t('现在就可以发送，编辑器准备好后 AI 会开始。','You can send now. AI starts as soon as the editor is ready.');
 box.hidden=!state.previewing||state.engineFailed||!(state.queued||aiEnabled()); // promise it only while Send works
 if(box.innerHTML!==html)box.innerHTML=html;$('#chat-input').readOnly=!!state.queued;
}
function queueMessage(message){if(!message.trim()||state.engineFailed)return;state.queued={message,fileId:state.activeId??preview?.file?.id};renderCapabilities()}
function unqueue(){state.queued=null;renderCapabilities()}
/** Goes out only to the document it was written for; otherwise it stays in the box. */
function sendQueued(){
 const queued=state.queued;unqueue();
 if(!queued)return;
 if(state.activeId!==queued.fileId){toast(t('现在打开的是另一份文档，消息没有发送。','Another document is open now. Your message was not sent.'));return}
 if($('#chat-input').value!==queued.message)return;
 sendChat(queued.message).catch(fail);
}
async function showPreview(file){
 const el=$('#doc-preview');state.previewing=true;state.queued=null; // a waiting message belongs to the document it was written for

 try{const p=await docxPreview(file.bytes);preview={file,paragraphs:p.paragraphs};el.innerHTML=p.html;$('#preview-badge').hidden=false}
 catch{preview={file,paragraphs:[]};el.innerHTML=`<article class="pv-sheet pv-message"><p>${esc(t('这份文档无法预览，编辑器准备好后会直接打开。',"This document can't be previewed; it will open as soon as the editor is ready."))}</p></article>`}
 const first=!prepStarted;el.scrollTop=0;el.hidden=false;$('#editor-cover').hidden=true;$('#prep-bar').hidden=!!state.engineFailed;
 if(first){prepStarted=Date.now();renderPrep(0);setTimeout(()=>{if(state.previewing&&!state.engineFailed)renderPrep()},30050)} // once, for the slow-connection wording
 setAsleep(true);render();renderCapabilities();
}
/** Imported while the engine loads: preview it now and make it the tab the editor opens when ready. */
async function previewImported(file){
 state.tabs=[...new Set([...state.tabs,file.id])];
 await state.store.setSetting('tabs:'+state.projectId,{tabs:state.tabs,activeId:file.id});
 await showPreview(file);
}
function previewFailed(code){
 state.engineFailed=true;unqueue(); // nothing will be sent any more: give the text back
 $('#prep-bar').hidden=true;$('#prep-error').hidden=false;const noWebGL=code==='EDITOR_NO_WEBGL',unsupported=noWebGL||code==='EDITOR_UNSUPPORTED';$('#prep-desktop').hidden=!unsupported;
 $('#prep-error-text').textContent=noWebGL?projectText.noWebGL:unsupported?t('当前浏览器无法运行在线编辑器。请用最新版 Chrome、Edge 或 Safari，或下载桌面版。',"This browser can't run the online editor. Use the latest Chrome, Edge or Safari, or get the desktop app."):t('编辑器没能启动，文档仍可阅读。可以重试，或下载文件用本机软件编辑。',"The editor couldn't start, but you can still read the document. Retry, or download the file to edit it on your computer.");
}
/** The editor canvas shows the page: a large white sheet on its gray surround (no paint event exists). Until then
    the canvas is transparent. Text is not a sign: a blank or one-line document has next to none. */
function editorPainted(){
 const c=$('#editor-container iframe')?.contentDocument?.querySelector('#qtcanvas');if(!c?.width)return false;
 const off=document.createElement('canvas');off.width=160;off.height=120;const g=off.getContext('2d',{willReadFrequently:true});
 try{g.drawImage(c,0,0,160,120)}catch{return false}
 const d=g.getImageData(0,0,160,120).data;let white=0,surround=0;
 for(let k=0;k<d.length;k+=4){const v=d[k]+d[k+1]+d[k+2];if(v>735)white++;else if(d[k+3]===255)surround++}
 const n=d.length/4;return white/n>0.2&&surround/n>0.02;
}
/** The strip the engine leaves unpainted above its menu until the first resize (see layOut). */
function darkStrip(){
 const c=$('#editor-container iframe')?.contentDocument?.querySelector('#qtcanvas');if(!c?.width)return false;
 const g=new OffscreenCanvas(1,1).getContext('2d');
 try{g.drawImage(c,c.width>>1,4,1,1,0,0,1,1)}catch{return false}
 const [red,green,blue]=g.getImageData(0,0,1,1).data;return red+green+blue<300;
}
function endPreview(){
 const el=$('#doc-preview');state.previewing=false;preview=null;setAsleep(false);$('#preview-badge').hidden=true;
 el.hidden=true;el.innerHTML=''; // at once: a fade would show both pages on top of each other
}
async function swapPreview(){
 if(!state.previewing)return;
 const el=$('#doc-preview'),top=el.getBoundingClientRect().top;
 const anchor=[...el.querySelectorAll('[data-p]')].find(p=>p.getBoundingClientRect().bottom>top+1),index=anchor?Number(anchor.dataset.p):0;
 // Spec §3.1: swap only once the engine has painted the page; never onto an empty canvas.
 if(isFirefox){
  // Reading the editor canvas freezes Firefox for ten seconds each time. The engine draws and answers in turn, so
  // two answers after the last resize, and a moment to show the frame, stand in for looking at the page.
  for(let i=0;i<2;i++)await state.session.exec('get_ui_state').catch(()=>{});
  await new Promise(r=>setTimeout(r,1000));el.dataset.swapReason='answered';
 }else{
  const waitStart=Date.now();while(!editorPainted()&&Date.now()-waitStart<30000)await new Promise(r=>setTimeout(r,100));
  el.dataset.swapReason=editorPainted()?'painted':'timeout';
  for(let i=0;i<10&&darkStrip();i++)await new Promise(r=>setTimeout(r,100));
 }
 // Keep the reader's place: bring the paragraph that was at the top into view, caret only (no highlight), while still covered.
 const text=(preview?.paragraphs[index]||'').trim(),session=state.session;
 // The editor already has the keyboard here. Once the reader has typed, the cursor stays where the text is going.
 if(index>0&&text.length>=4&&!session.typing)try{const found=await state.session.exec('find_text_locations',{keyword:text.slice(0,40),matchCase:true});const hit=found.matches?.find(m=>m.anchorId);if(hit&&!session.typing){await session.exec('set_selection',{anchor:hit.anchorId});await session.exec('collapse_selection',{to:'start'})}}catch{}
 for(let i=0;i<20&&previewPointerDown;i++)await new Promise(r=>setTimeout(r,100));
 endPreview();
 if(Date.now()-blockedAt<10000){clearTimeout(toastTimer);$('#toast').hidden=true}
 render();renderCapabilities();
 $('#prep-bar').classList.remove('indeterminate');$('#prep-text').textContent=t('编辑器已就绪','Editor ready');$('#prep-fill').style.width='100%';setTimeout(()=>{if(!state.previewing)$('#prep-bar').hidden=true},1500);
 sendQueued();
}
function newSession(assetOrigin=state.assetOrigin||''){const session=new EditorSession({container:$('#editor-container'),store:state.store,onState:sessionState,onBusy:setBusy,onBoot:s=>{if(s.status==='error'&&assetOrigin)return;bootState(s)},language,fonts:state.fonts,assetOrigin});session.frame.addEventListener('load',()=>session.frame.contentWindow?.addEventListener('blur',noteLeave));return session}
async function bootSession(){
 const result=await bootWithAssetFallback({
  assetOrigin:state.assetOrigin||'',
  startSession:origin=>{state.session=newSession(origin);return state.session},
  onFallback:()=>{state.assetOrigin='';prepPct=0;prepLabel='';renderPrep(0)},
 });
 state.session=result.session;state.assetOrigin=result.assetOrigin;
}
let shownZoom=0;
/** After every load, nudges the engine to lay out its window again: it opens with a dark strip above the menu. */
function layOut(){state.session.frame.contentWindow?.dispatchEvent(new Event('resize'))}
async function openInEditor(file){
 await state.session.show(file);
 if(file){shownZoom=fitZoom(state.session.frame.clientWidth);layOut()}
}
// The page was fitted to the width it opened at: fit it again when the pane or the phone turns.
// Zooming counts as a revision, which would stop a running AI edit, so it waits for that to end.
let zoomTimer;
function refit(){clearTimeout(zoomTimer);zoomTimer=setTimeout(()=>{
 if(activeAgentRun)return refit();
 const session=state.session,value=fitZoom(session?.frame.clientWidth);
 if(!session?.file||!session.frame.clientWidth||value===shownZoom)return;
 shownZoom=value;session.zoom(value).catch(()=>{});
},300)}
new ResizeObserver(refit).observe($('#editor-container'));
/** Gets the fonts this file needs into the editor. The open document is saved first; the new one can be read meanwhile. */
async function ensureFonts(file){
 const missing=(await fontCategoriesForFile(file)).filter(c=>!state.fonts.includes(c));
 if(!missing.length)return;
 if(!state.previewing){
  await openInEditor(null);state.activeId=null; // saves, or throws and leaves the document open
  prepStarted=0;prepPct=0;await showPreview(file);
 }
 state.booting=true;prepLabel=t('正在加载这份文档的字体…','Loading fonts for this document…');renderPrep();
 try{
  let fonts;
  const cdnAbort=typeof AbortController==='function'?new AbortController():null;
  const fontMonitor=state.assetOrigin?createCdnThroughputMonitor({onSlow:()=>{state.assetOrigin='';cdnAbort?.abort()}}):null;
  const onFontCdnFallback=()=>{state.assetOrigin='';fontMonitor?.dispose();cdnAbort?.abort()};
  try{fonts=await Promise.all(missing.map(c=>downloadFont(c,state.assetOrigin||'',{cdnSignal:cdnAbort?.signal,throughputMonitor:fontMonitor,onCdnFallback:onFontCdnFallback})))}
  catch{toast(t('字体没有下载成功，先用其他字体显示，文档内容不变。重新打开文档可再试。','The fonts did not download, so other fonts are shown; the document itself is unchanged. Open it again to retry.'));return}
  finally{fontMonitor?.dispose()}
  const added=await registerFonts(state.session,fonts);
  state.fonts=ALL_FONT_CATEGORIES.filter(c=>missing.includes(c)||state.fonts.includes(c));
  // Last resort: restart the editor with every font needed so far (the engine itself is cached).
  if(!added){state.session.releaseFrame();await bootSession()}
 }finally{state.booting=false;prepLabel=t('正在打开文档','Opening your document');renderPrep()}
}
/** Fonts of the other open tabs, fetched into the browser cache while nothing else is going on. */
function prefetchFonts(){
 if(navigator.connection?.saveData)return;
 (window.requestIdleCallback??(f=>setTimeout(f,2000)))(async()=>{try{
  const wanted=new Set();
  for(const id of state.tabs)if(id!==state.activeId)for(const c of await fontCategoriesForFile(await state.store.getFile(id)))if(!state.fonts.includes(c))wanted.add(c);
  for(const c of wanted)await downloadFont(c,state.assetOrigin||'',{onCdnFallback:()=>{state.assetOrigin=''}});
 }catch{/* fetched again when the document is opened */}});
}
async function openFile(id){if(activeAgentRun)return;if(state.busy||id===state.activeId)return;let f=await state.store.getFile(id);if(!f)return;if(state.engineFailed)return previewImported(f);
 const covered=state.previewing;let seen=covered?preview.file.id:id;openingId=id;
 try{
  await ensureFonts(f);
  // Another file imported while the fonts were loading is the one now on screen.
  while(state.previewing&&preview.file.id!==seen){f=preview.file;openingId=id=seen=f.id;await ensureFonts(f)}
  try{await openInEditor(f)}catch(e){if(!covered&&state.previewing){endPreview();$('#prep-bar').hidden=true;render();renderCapabilities()}throw e}
  state.activeId=id;if(!state.tabs.includes(id))state.tabs.push(id);clearSelection();render();await rememberTabs();
 }finally{openingId=null}
 if(!covered)await swapPreview()}
async function closeFile(id){if(activeAgentRun)return;if(state.busy)return;if(id===state.activeId){const next=state.tabs.filter(x=>x!==id).at(-1);if(next)await openFile(next);if(id===state.activeId){await openInEditor(null);state.activeId=null;clearSelection()}}state.tabs=state.tabs.filter(x=>x!==id);render();await rememberTabs()}
async function selectProject(id){if(state.busy||importing||historyBusy)return;if(state.aiRunning)throw Error(t('请先停止当前 AI 请求，再切换项目。','Stop the current AI request before switching projects.'));await state.session?.show(null);importRetry=null;rememberUnread([]);$('#import-status').hidden=true;state.projectId=id;state.files=await state.store.listFiles(id);await loadMessages();const remembered=await state.store.getSetting('tabs:'+id);state.tabs=(remembered?.tabs||[]).filter(id=>state.files.some(f=>f.id===id));state.activeId=null;render();const target=state.tabs.includes(remembered?.activeId)?remembered.activeId:state.tabs.at(-1);if(target)await openFile(target);await rememberTabs()}
// Every question gets its own <dialog>: the result and the late close event of an earlier one stay on the element it leaves behind.
function openDialog(html){
 const old=$('#dialog'),dialog=document.createElement('dialog');dialog.id='dialog';dialog.innerHTML=html;
 dialog.querySelector('h2').id='dialog-title';dialog.setAttribute('aria-labelledby','dialog-title');
 // The rest of a double click that opened this question is not an answer to it, whichever button it lands on
 let clicked=false;
 dialog.addEventListener('click',e=>{if(e.detail>1&&!clicked){e.preventDefault();e.stopPropagation()}else clicked=true},true);
 // Enter that picks an input method candidate does not submit the form (Safari reports it after compositionend, as 229)
 dialog.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.preventDefault()});
 if(old.open)old.close('cancel');old.replaceWith(dialog);dialog.showModal();return dialog;
}
function modal({title,description='',value=null,confirm=t('确定','Confirm'),danger=false}){
 const dialog=openDialog(`<form method="dialog"><h2>${esc(title)}</h2>${description?`<p>${esc(description)}</p>`:''}${value!==null?`<label for="dialog-input">${t('名称','Name')}</label><input id="dialog-input" name="name" maxlength="150" value="${esc(value)}" required>`:''}<div class="dialog-actions"><button ${value!==null?'type="button" ':''}value="cancel" class="secondary-button">${t('取消','Cancel')}</button><button value="ok" class="${danger?'danger-button':'primary-button'}">${esc(confirm)}</button></div></form>`),input=dialog.querySelector('#dialog-input');
 // Enter presses the first submit button: in a name field that must be "OK"; without a field it stays "Cancel"
 dialog.querySelector('[value=cancel]').addEventListener('click',()=>dialog.close('cancel'));if(input){input.focus();input.select()}
 return new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='ok'?(input?input.value:true):null),{once:true})});
}
async function newProject(){const name=await modal({title:t('新建项目','New project'),value:t('未命名项目','Untitled project')});if(!name)return;const p=await state.store.createProject(name);state.projects.push(p);await selectProject(p.id)}
async function newFile(){const name=await modal({title:t('新建文档','New document'),value:t('未命名文档.docx','Untitled document.docx')});if(!name)return;const f=await state.store.createFile({projectId:state.projectId,name:docxName(name),bytes:await createDocument([''])});state.files.push(f);await openFile(f.id)}
function docxName(name){return /\.docx$/i.test(name.trim())?name.trim():name.trim()+'.docx'}
function importStatus(phase,input,index,total,percent){
 const names={reading:t('正在读取本机文件','Reading local file'),validating:t('正在检查 DOCX','Checking DOCX'),saving:t('正在保存到此浏览器','Saving in this browser'),opening:t('正在打开文档','Opening document')};
 const box=$('#import-status');box.hidden=false;box.dataset.phase=phase;box.setAttribute('aria-busy','true');
 $('#import-title').textContent=`${names[phase]} · ${index+1}/${total}`;
 $('#import-detail').textContent=input.name+(percent===undefined?'':` · ${percent}%`);
 const bar=$('#import-progress');bar.hidden=false;if(percent===undefined)bar.removeAttribute('value');else bar.value=percent;
 $('#import-safety').textContent=t('在此浏览器本地导入，不会上传原文件。原文件保持不变。','Imported locally in this browser; the original file is not uploaded or changed.');
 for(const action of ['retry-import','dismiss-import'])$(`[data-action="${action}"]`).hidden=true;
 $('[data-action="cancel-import"]').hidden=!['reading','validating'].includes(phase);
}
const IMPORT_DONE_VISIBLE_MS=4000;
// A page cannot keep a chosen file it has not read yet. Their names outlive a refresh, so the next page can say which to choose again.
const unreadKey=()=>'awd-web-unread:'+state.scope;
function rememberUnread(files){if(files.length)sessionStorage.setItem(unreadKey(),JSON.stringify(files.map(f=>f.name)));else sessionStorage.removeItem(unreadKey())}
function reportUnread(){
 const names=JSON.parse(sessionStorage.getItem(unreadKey())||'[]');rememberUnread([]);if(!names.length)return;
 $('#import-status').hidden=false;$('#import-status').dataset.phase='error';$('#import-progress').hidden=true;$('[data-action="dismiss-import"]').hidden=false;
 $('#import-title').textContent=t(`有 ${names.length} 份文件没有导入`,`${names.length} file(s) were not imported`);$('#import-detail').textContent=names.join(' · ');
 $('#import-safety').textContent=t('页面刷新时还没读完这些文件，请重新选择它们。原文件没有改变。','The page was refreshed before these files were read. Please choose them again. The originals are unchanged.');
}
async function importFiles(files,retrySaved=null){
 if(!files.length)return;
 if(importing||state.busy||activeAgentRun){toast(t('当前操作完成后，请重新选择文件。','Please select files again after the current operation finishes.'));return}
 const job={controller:new AbortController()};importing=job;importRetry=null;
 $('#file-input').value='';$('#project-select').disabled=true;$('#editor-container').inert=true;
 let index=0,saved=retrySaved,failure=null,readOnly=false;const started=Date.now(),added=[];
 const slow=setInterval(()=>{if(Date.now()-started>10000)$('#import-safety').textContent=t('仍在处理，请保持此页面打开。云盘文件可能需要先下载到本机；原文件不会被更改。','Still working. Keep this page open. Cloud-drive files may need downloading first; the original stays unchanged.')},1000);
 try{
  // Save every file before opening one: opening can take long or hang, and what is saved survives a refresh.
  try{for(;index<files.length;index++){
   const input=files[index];
   if(!(index===0&&retrySaved)){
    rememberUnread(files.slice(index));
    importStatus('reading',input,index,files.length,0);
    if(!/\.docx$/i.test(input.name))throw Error('INVALID_DOCX');
    if(input.size>20*1024*1024)throw Error('FILE_TOO_LARGE');
    const bytes=await readLocalFile(input,{signal:job.controller.signal,onProgress:p=>importStatus('reading',input,index,files.length,p)});
    importStatus('validating',input,index,files.length);
    await validateDocx(bytes);job.controller.signal.throwIfAborted();
    importStatus('saving',input,index,files.length);
    saved=await state.store.createFile({projectId:state.projectId,name:input.name,bytes});
    rememberUnread(files.slice(index+1));state.files.push(saved);render();
   }
   added.push(saved.id);
  }}catch(e){failure=e}
  if(saved){
   importStatus('opening',saved,added.length-1,files.length);readOnly=await hasEmbeddedFiles(saved.bytes);
   state.tabs=[...new Set([...state.tabs,...added])];
   try{if(state.booting||state.previewing)await previewImported(saved);else{await rememberTabs();await openFile(saved.id)}saved=null}catch(e){if(!failure){index--;throw e}saved=null}
  }
  if(failure)throw failure;
  $('#import-status').dataset.phase='complete';$('#import-title').textContent=t(`已导入 ${files.length} 份文档`,`Imported ${files.length} document(s)`);
  $('#import-detail').textContent=state.engineFailed?$('#prep-error-text').textContent:readOnly?projectText.embeddedReadOnly:state.previewing?t('已保存到此浏览器。现在可以阅读，编辑器准备好后即可编辑。','Saved in this browser. You can read it now and edit it once the editor is ready.'):t('已保存到此浏览器，文档已打开，可以开始编辑。','Saved in this browser. The document is open and ready to edit.');
  // Replace the 'still working' note; the success box then gets out of the way of the page.
  $('#import-safety').textContent=t('在此浏览器本地导入，原文件未上传、未改变。','Imported locally in this browser; the original file was not uploaded or changed.');
  setTimeout(()=>{if($('#import-status').dataset.phase==='complete')$('#import-status').hidden=true},IMPORT_DONE_VISIBLE_MS);
 }catch(e){
  if(!state.session?.file){state.activeId=null;render()}
  $('#import-status').dataset.phase='error';$('#import-title').textContent=e.name==='AbortError'?t('已取消导入','Import cancelled'):t('导入未完成','Import did not finish');
  $('#import-detail').textContent=files[index].name+' · '+(e.name==='AbortError'?t('尚未保存当前文件，可以重新选择。','The current file was not saved. You can select it again.'):errorText(e));
  if(e.name!=='AbortError'){importRetry={files:files.slice(index),saved};$('[data-action="retry-import"]').hidden=false}else rememberUnread([]);
  $('#import-safety').textContent=saved?t('文件已保存在左侧列表。重试只会重新打开，不会重复导入。','The file is saved in the file list. Retry opens it without importing a duplicate.'):t(`原文件未改变。此前已导入 ${index} 份文档保留在列表中。`,`Your original is unchanged. ${index} earlier imported document(s) remain in the file list.`);
 }finally{
  clearInterval(slow);importing=null;$('#import-status').setAttribute('aria-busy','false');$('#import-progress').hidden=true;
  $('[data-action="cancel-import"]').hidden=true;$('[data-action="dismiss-import"]').hidden=false;
  $('#project-select').disabled=state.aiRunning;$('#editor-container').inert=false;render();
 }
}
async function fileMenu(id){const f=state.files.find(f=>f.id===id);if(!f)return;const dialog=openDialog(`<h2>${esc(f.name)}</h2><div class="action-menu"><button data-menu-choice="rename">${t('重命名','Rename')}</button><button data-menu-choice="download">${t('下载 DOCX','Download DOCX')}</button><button data-menu-choice="delete" class="danger-text">${t('删除文档','Delete document')}</button></div><form method="dialog"><button class="secondary-button">${t('取消','Cancel')}</button></form>`);const choice=await new Promise(resolve=>{dialog.addEventListener('click',function listener(e){const b=e.target.closest('[data-menu-choice]');if(b){dialog.removeEventListener('click',listener);dialog.close();resolve(b.dataset.menuChoice)}},{once:false});dialog.addEventListener('close',()=>resolve(null),{once:true})});
 if(choice==='rename'){const name=await modal({title:t('重命名文档','Rename document'),value:f.name});if(name){const updated=await state.store.renameFile(id,docxName(name));state.files[state.files.findIndex(f=>f.id===id)]=updated;if(state.session.file?.id===id)state.session.file.name=updated.name;render()}}
 if(choice==='download'){if(id===state.activeId)await download();else downloadFile(f.name,(await state.store.getFile(id)).bytes)}
 if(choice==='delete'&&await modal({title:t('删除文档？','Delete this document?'),description:deletedText.deleteHint,confirm:t('删除','Delete'),danger:true}))await deleteDocument(id,f.name);
}
const fill=(text,values)=>text.replace(/\{(\w+)\}/g,(_,key)=>values[key]);
async function deleteDocument(id,name){
 await closeFile(id);let kept=true;const asked=await state.store.getFile(id);
 try{await state.store.deleteFile(id)}catch(e){
  // Moving it needs room of its own. Without any, deleting for good is the only way to free some: that needs its own answer.
  if(e?.name!=='QuotaExceededError')throw e;
  if(!await modal({title:deletedText.erase,description:fill(deletedText.noRoom,{name}),confirm:deletedText.erase,danger:true}))return;
  if(!asked||!await state.store.eraseInPlace(id,asked.version)){state.files=await state.store.listFiles(state.projectId);render();toast(deletedText.changed);return}
  kept=false;
 }
 state.files=state.files.filter(f=>f.id!==id);render();if(kept)toast(fill(deletedText.moved,{name}),id);void checkStorage();
}
async function restoreDocument(id){
 const inList=$('#dialog').open,file=await state.store.restoreFile(id);
 if(file){
  if(file.projectId===state.projectId){state.files.push(file);render()}
  toast(fill(deletedText.restored,{name:file.name,project:projectName(state.projects.find(p=>p.id===file.projectId))}));
 }
 if(inList)await showDeleted($('#toast').textContent);else if(file&&file.projectId===state.projectId)await openFile(id);
}
async function eraseDocument(id){
 const file=(await state.store.listDeletedFiles()).find(f=>f.id===id);
 await eraseEntries(file?[file]:[],{title:deletedText.erase,description:file&&fill(deletedText.eraseHint,{name:file.name})});
}
async function clearExpired(){
 const files=(await state.store.listDeletedFiles()).filter(f=>f.expired),count=files.length;
 await eraseEntries(files,{title:fill(deletedText.clearExpired,{count}),description:fill(deletedText.clearExpiredHint,{count})});
}
/** Another tab can restore a document while the question is open: only what was asked about, and still is as listed, goes. */
async function eraseEntries(files,question){
 let status=files.length?'':deletedText.changed;
 if(files.length&&await modal({...question,confirm:deletedText.erase,danger:true})){
  if((await state.store.eraseDeleted(files)).length<files.length)status=deletedText.changed;
  void checkStorage();
 }
 await showDeleted(status);
}
async function showDeleted(status=''){
 const files=await state.store.listDeletedFiles(),expired=files.filter(f=>f.expired).length;
 openDialog(`<form method="dialog"><h2>${esc(deletedText.title)}</h2><p>${esc(deletedText.description)}</p><p role="status">${esc(status)}</p><div class="deleted-list">${files.map(f=>`<div class="deleted-item"><span><bdi>${esc(f.name)}</bdi><small>${esc(f.expired?deletedText.expired:fill(deletedText.daysLeft,{count:f.daysLeft}))}</small></span><button type="button" class="text-button" data-restore-file="${esc(f.id)}">${esc(deletedText.restore)}</button><button type="button" class="text-button danger-text" data-erase-file="${esc(f.id)}">${esc(deletedText.erase)}</button></div>`).join('')||`<p>${esc(deletedText.empty)}</p>`}</div><div class="dialog-actions">${expired?`<button type="button" class="secondary-button" data-action="clear-expired">${esc(fill(deletedText.clearExpired,{count:expired}))}</button>`:''}<button value="close" class="secondary-button">${esc(deletedText.close)}</button></div></form>`).querySelector('[value=close]').focus();
}
// Warns while there is still room to act; what to delete is always the user's choice.
let storageChecked=0,storageNoticeDismissed=false;
async function checkStorage(){
 storageChecked=Date.now();const box=$('#storage-notice'),low=await storageLow();
 if(!low){box.hidden=true;return}
 if(storageNoticeDismissed||!box.hidden)return;
 box.hidden=false;if(!box.checkVisibility())toast(deletedText.storageLow);
}
async function copyProject(){
 if(state.aiRunning||historyBusy||importing)return;
 const sourceId=state.projectId;
 const projects=(await state.store.listProjects()).filter(p=>p.id!==sourceId&&p.id!==TEMPORARY_PROJECT_ID);
 if(!projects.length){toast(projectText.noProjects);return}
 const conversations=historyStore.data(sourceId).items.filter(c=>c.messages.length);
 const options=(items,kind,title)=>`<fieldset><legend>${esc(title)}</legend>${items.map(item=>`<label class="copy-item"><input type="checkbox" name="${kind}" value="${esc(item.id)}"><span>${esc(item.name||item.title||item.messages?.find(m=>m.role==='user')?.content?.slice(0,60)||projectText.untitled)}</span></label>`).join('')}</fieldset>`;
 const dialog=openDialog(`<form method="dialog" class="copy-form" dir="${requestedLocale==='ar'?'rtl':'ltr'}"><h2>${esc(projectText.copy)}</h2><p>${esc(projectText.description)}</p><label for="copy-target">${esc(projectText.target)}</label><select id="copy-target">${projects.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><div class="copy-items">${options(state.files,'file',projectText.files)}${options(conversations,'conversation',projectText.conversations)}</div><p id="copy-status" role="status" aria-live="polite"></p><div class="dialog-actions"><button value="cancel" class="secondary-button">${esc(projectText.cancel)}</button><button value="ok" class="primary-button">${esc(projectText.copy)}</button></div></form>`),status=dialog.querySelector('#copy-status');
 let copying=false;
 const preventCancel=e=>{if(copying)e.preventDefault()};dialog.addEventListener('cancel',preventCancel);
 dialog.addEventListener('close',()=>dialog.removeEventListener('cancel',preventCancel),{once:true});
 dialog.querySelector('form').addEventListener('submit',async e=>{
  if(e.submitter?.value!=='ok')return;
  e.preventDefault();if(copying)return;
  const fileIds=[...dialog.querySelectorAll('[name="file"]:checked')].map(e=>e.value);
  const conversationIds=[...dialog.querySelectorAll('[name="conversation"]:checked')].map(e=>e.value);
  if(!fileIds.length&&!conversationIds.length){status.textContent=projectText.choose;return}
  const targetId=dialog.querySelector('#copy-target').value;
  copying=true;historyBusy=true;$('#editor-container').inert=true;
  dialog.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);status.textContent=projectText.busy;
  try{
   await state.session?.save();await saveMessages();
   await state.store.copyToProject({sourceId,targetId,fileIds,conversationIds});
   dialog.close();toast(projectText.done);
  }catch{ status.textContent=projectText.failed }
  finally{copying=false;historyBusy=false;$('#editor-container').inert=false;dialog.querySelectorAll('button,input,select').forEach(e=>e.disabled=false)}
 });
}
async function projectMenu(){if(state.projectId===TEMPORARY_PROJECT_ID)return;const p=state.projects.find(p=>p.id===state.projectId);const name=await modal({title:t('重命名项目','Rename project'),value:p.name});if(name){const updated=await state.store.renameProject(p.id,name);state.projects[state.projects.findIndex(x=>x.id===p.id)]=updated;render()}}
async function download(){const output=await state.session.exportBytes();downloadFile(output.name,output.bytes);toast(t('已导出当前文档','Current document exported'))}
function clearSelection(){setMode('agent')}
function setMode(next){if(state.aiRunning)return;state.selection=null;mode=next;renderSelection();renderCapabilities()}
function renderSelection(){const selected=mode==='rewrite'&&state.selection;$('#selection-chip').hidden=!selected;if(selected)$('#selection-chip span').textContent=state.selection.text.slice(0,100);$('#mode-agent').classList.toggle('active',mode==='agent');$('#mode-chat').classList.toggle('active',mode==='chat');$('#mode-rewrite').classList.toggle('active',!!selected)}
async function captureSelection(){const snapshot=await state.session.snapshot();if(!snapshot.selection.text.trim()){toast(t('请先在文档中选中要修改的一段文字。','Select a passage in the document first.'));return}if(countLiteralMatches(snapshot.document.text,snapshot.selection.text)!==1){toast(t('这段文字在文档中不是唯一匹配。请扩大或调整选区。','The text is not unique in this document. Adjust the selection.'));return}state.selection={...snapshot.selection,fileId:snapshot.document.id,version:snapshot.document.version};mode='rewrite';renderSelection();renderCapabilities();$('#chat-input').focus()}
function renderMessages(){
 const list=$('#chat-messages');let body=state.messages.map((m,i)=>`<article class="chat-message ${m.role}" data-message-index="${i}"><div class="message-meta"><span>${m.role==='user'?t('你','You'):esc(product)}</span><small>${esc(m.fileName||'')}</small></div><div class="message-body">${esc(m.content||'')}${m.pending?'<span class="streaming-dot"></span>':''}</div>${m.error?`<div class="message-error">${esc(m.error)}${m.auth?` <a href="${esc($('#account-link').getAttribute('href'))}">${t('登录后重试','Sign in and retry')} →</a>`:''}</div>`:''}${m.proposal?`<div class="proposal-card"><div class="proposal-label">${icon('spark')} ${m.copiedHistory?esc(projectText.readOnly):t('修改建议 · 待你确认','Suggested revision · Your approval')}</div><div class="proposal-before">${esc(m.proposal.original)}</div><div class="proposal-after">${esc(m.proposal.replacement)}</div>${m.proposal.explanation?`<p>${esc(m.proposal.explanation)}</p>`:''}<button class="primary-button" data-apply="${i}" ${m.applied||m.pending||m.copiedHistory?'disabled':''}>${icon(m.applied?'check':'spark')}${m.copiedHistory?esc(projectText.readOnly):m.applied?t('已应用并保存','Applied and saved'):t('应用为修订','Apply as tracked change')}</button></div>`:''}${m.agent?agentHTML(m):''}${m.role==='assistant'&&!m.agent?receiptHTML(m):''}</article>`).join('');
 if(state.messages.length){list.innerHTML=body;list.scrollTop=list.scrollHeight}else{list.innerHTML=welcomeHTML}
 $('#send-button').hidden=state.aiRunning;$('#stop-button').hidden=!state.aiRunning;$('#chat-input').disabled=state.aiRunning;
 for(const node of document.querySelectorAll('.composer-modes button,#project-select'))node.disabled=state.aiRunning||historyBusy||!!importing;
 for(const node of document.querySelectorAll('.document-toolbar button,.document-toolbar select'))node.disabled=!!activeAgentRun;
}
const money=(cents,currency)=>Number.isFinite(cents)&&typeof currency==='string'?`${currency} ${(cents/100).toFixed(2)}`:t('金额待核对','Amount unverified');
// chargeExact: this call's own charge in cents, with fractions; chargedCents is what was deducted with it (whole cents, may be 0)
const chargeCents=r=>Number.isFinite(r.chargeExact)?r.chargeExact:r.chargedCents;
const chargeMoney=(cents,currency)=>cents>0&&cents<0.5&&typeof currency==='string'?`${currency} <0.01`:money(cents,currency);
const reasonText=code=>({unauthorized:t('登录后使用 AI；编辑和下载无需登录。','Sign in for AI. Editing and download work without sign-in.'),consent_required:consentText.title,no_credits:t('可用额度不足。请在账户页查看 Credits / Pro。','Insufficient funds. Check Credits / Pro in your account.'),busy:t('已有请求处理中或待结算，请先查看状态。','A request is processing or awaiting settlement. Check its status.'),ai_unavailable:t('AI 暂未启用。编辑和下载可继续。','AI is unavailable. Editing and download remain available.')})[code]||t('AI 状态暂不可用，请刷新状态后重试。','AI status unavailable. Refresh its status to try again.');
function renderConsent(){
 const consent=state.capabilities?.consent,box=$('#consent-card'),shown=consent?.required?'open':'';box.hidden=!shown;
 if(box.dataset.shown===shown)return; // Redrawing would take the focus away from the buttons.
 box.dataset.shown=shown;
 box.innerHTML=!shown?'':`<strong>${esc(consentText.title)}</strong><p>${esc(consentText.label)}</p><p class="consent-notice" hidden>${esc(consentText.notice)}</p><div class="consent-actions"><button type="button" class="consent-accept" data-action="consent-accept">${esc(consentText.accept)}</button><button type="button" class="consent-link" data-action="consent-notice" aria-expanded="false">${esc(consentText.view)}</button></div><p class="consent-error" role="alert"></p>`;
}
function toggleConsentNotice(){
 const box=$('#consent-card'),notice=box.querySelector('.consent-notice'),link=box.querySelector('.consent-link');
 notice.hidden=!notice.hidden;link.textContent=notice.hidden?consentText.view:consentText.hide;link.setAttribute('aria-expanded',String(!notice.hidden));
}
async function changeConsent(method){
 const error=$('#consent-card .consent-error');if(error)error.textContent='';
 try{const r=await fetch('/api/web/consent?lang='+language,{method,credentials:'same-origin'});if(!r.ok)throw Error('CONSENT_NOT_SAVED')}
 catch(e){if(method==='DELETE')throw Error(consentText.failed);if(error)error.textContent=consentText.failed;return}
 await refreshCapabilities();(method==='POST'?$('#chat-input'):$('#consent-card .consent-link'))?.focus();
}
function renderCapabilities(){
 renderConsent();
 const c=state.capabilities,box=$('#ai-account-status'),enabled=mode==='agent'?c?.agentEnabled:c?.aiEnabled;
 const reason=mode==='agent'?c?.agentReason:c?.reason;
 const price=mode==='agent'?t('直接修改最多4轮；本次合计最高预留 ','Edit mode uses up to 4 calls; maximum total reservation: ')+money(c?.agent?.maxRunChargeCents,c?.currency):t('单次最高预留 ','Maximum reservation per request: ')+money(c?.maxChargeCents,c?.currency);
 const upgradeLink=!enabled&&reason==='no_credits'?`<a href="/${language}/pricing?checkout=pro" target="_blank" rel="noopener noreferrer">${t('开通 Pro','Get Pro')}</a>`:'';
 box.hidden=reason==='consent_required';
 box.innerHTML=`<span>${esc(enabled?t('发送即同意按实际用量计费；','Sending authorizes usage billing; ')+price:reasonText(reason))}</span> ${upgradeLink}${!c?.authenticated?`<a href="${esc($('#account-link').getAttribute('href'))}" target="_blank" rel="noopener noreferrer">${t('登录','Sign in')}</a>`:''}<button type="button" data-action="refresh-ai">${t('刷新状态','Refresh status')}</button>${c?.activeRequest?`<button type="button" data-action="check-active">${t('查看未决请求','Check pending request')}</button>`:''}${c?.consent?.consentAt?`<button type="button" data-action="consent-withdraw" title="${esc(consentText.noticeTitle+' · '+new Date(c.consent.consentAt).toLocaleString(en?'en-US':'zh-CN'))}">${esc(consentText.withdraw)}</button>`:''}`;
 $('#send-button').disabled=!enabled||!!state.queued||!!state.engineFailed;renderWaiting();
}
async function refreshCapabilities(){
 try{const r=await fetch('/api/web/capabilities?lang='+language,{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('CAPABILITIES_UNAVAILABLE');const c=await r.json();state.capabilities=c;
  if(typeof c.loginUrl==='string'){const url=new URL(c.loginUrl,location.origin);if(url.origin===location.origin)$('#account-link').href=url.pathname+url.search}
 }catch{state.capabilities=null}renderCapabilities();
}
function receiptHTML(m){
 if(!m.requestId)return '';const r=m.receipt;
 const names={reserved:t('已预留，等待处理','Reserved; waiting'),submitted:t('处理中，费用待核对','Processing; charge unverified'),usage_pending:t('用量待核对；15 分钟后可刷新结算状态','Usage pending; refresh status after 15 minutes'),settled:t('已结算','Settled'),released:t('预留已释放','Reservation released'),refunded_pending:t('预留已退回，可继续发起新请求','Reservation refunded; new requests remain available')};
 const status=r?names[r.state]||t('状态待核对','Status unverified'):t('费用状态待核对','Billing status unverified');
 const amount=r&&Number.isFinite(r.chargedCents)?chargeMoney(chargeCents(r),r.currency):t('金额待核对','Amount unverified');
 return `<div class="request-receipt" data-receipt="${esc(m.requestId)}"><span>${esc(status)} · ${esc(amount)}</span>${r&&Number.isFinite(r.reservedCents)?`<small>${t('预留','Reserved')}: ${esc(money(r.reservedCents,r.currency))}</small>`:''}<small>${t('请求','Request')}: ${esc(m.requestId)}</small><button type="button" data-check-request="${esc(m.requestId)}">${t('刷新费用状态','Refresh billing status')}</button>${m.receiptError?`<small>${esc(m.receiptError)}</small>`:''}</div>`;
}
async function checkReceipt(id){
 const projectId=state.projectId,conversationId=historyStore.data(projectId).activeId,messages=state.messages;const owner=messages.find(m=>m.role==='assistant'&&(m.requestId===id||m.agent?.requests.some(r=>r.requestId===id)));const m=owner?.agent?owner.agent.requests.find(r=>r.requestId===id):owner;if(!m)return;
 try{const r=await fetch('/api/web/requests/'+encodeURIComponent(id)+'?lang='+language,{credentials:'same-origin',cache:'no-store'});const data=await r.json().catch(()=>null);if(!r.ok||data?.requestId!==id)throw Error(data?.error?.message||t('费用状态待核对','Billing status unverified'));m.receipt=data;delete m.receiptError}catch(e){m.receiptError=e.message}
 const box=document.querySelector(`[data-receipt="${id}"]`);if(box)box.outerHTML=receiptHTML(m);if(owner?.agent&&state.messages===messages)renderMessages();await historyStore.updateReceipt(projectId,conversationId,id,m);
}
async function checkActiveRequest(){const id=state.capabilities?.activeRequest?.requestId;if(!id)return;let m=state.messages.find(m=>(m.requestId===id||m.agent?.requests.some(r=>r.requestId===id))&&m.role==='assistant');if(!m){m={role:'assistant',content:t('账户中有未决 AI 请求。','Your account has a pending AI request.'),requestId:id};state.messages.push(m);renderMessages();await saveMessages()}await checkReceipt(id);await refreshCapabilities()}
async function saveMessages(){await historyStore.save(state.projectId,state.messages);renderHistory()}
async function loadMessages(){state.messages=await historyStore.load(state.projectId);restorableAgentRun=null;renderMessages();renderHistory()}
function renderHistory(){
 if(!historyStore)return;
 const data=historyStore.data(state.projectId);if(!data)return;
 const title=c=>c.title||c.messages.find(m=>m.role==='user')?.content?.slice(0,60)||t('新对话','New conversation');
 $('#conversation-current').textContent=title(data.items.find(c=>c.id===data.activeId)||{messages:[]});
 $('#conversation-list').innerHTML=[...data.items].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(c=>`<div class="conversation-row ${c.id===data.activeId?'selected':''}"><button data-conversation="${esc(c.id)}" aria-current="${c.id===data.activeId?'true':'false'}"><strong>${esc(title(c))}</strong><small>${esc(new Date(c.updatedAt).toLocaleString(en?'en-US':'zh-CN'))} · ${c.messages.length} ${t('条消息','messages')}</small><small>${esc([...new Set(c.messages.map(m=>m.fileName).filter(Boolean))].join(' · '))}</small></button><button class="icon-button" data-rename-conversation="${esc(c.id)}" aria-label="${t('重命名对话','Rename conversation')}">${icon('more')}</button><button class="icon-button" data-delete-conversation="${esc(c.id)}" aria-label="${t('删除对话','Delete conversation')}">${icon('trash')}</button></div>`).join('');
}
async function conversationAction(kind,id){
 if(state.aiRunning){toast(t('请先停止当前 AI 请求，再管理对话。','Stop the current AI request before managing conversations.'));return}if(historyBusy)return;
 const projectId=state.projectId;
 if(kind==='delete'&&!await modal({title:t('删除这段对话？','Delete this conversation?'),description:t('只删除此浏览器中的对话记录，不会删除文档或撤销已完成的修改、费用。','Deletes this browser’s conversation only. Documents, completed edits and charges remain.'),confirm:t('删除对话','Delete conversation'),danger:true}))return;
 let title;
 if(kind==='rename'){title=await modal({title:t('重命名对话','Rename conversation'),value:historyStore.data(projectId).items.find(c=>c.id===id)?.title||''});if(!title)return}
 if(state.aiRunning||historyBusy||state.projectId!==projectId)return;
 historyBusy=true;$('#project-select').disabled=true;$('#conversation-error').hidden=true;$('#conversation-current').textContent=t('正在保存对话…','Saving conversation…');
 try{await saveMessages();state.messages=await historyStore.change(projectId,kind,id,title);restorableAgentRun=null;renderMessages();renderHistory()}
 catch(e){if(e.code==='CONVERSATION_DELETED'){fail(e);return}$('#conversation-error').hidden=false;$('#conversation-error').textContent=t('对话未能保存，旧记录已保留。请重试刚才的操作。','Conversation could not be saved. Previous history is retained. Please retry the action.')+' '+errorText(e)}
 finally{historyBusy=false;$('#project-select').disabled=state.aiRunning||!!importing;renderHistory()}
}

function agentHTML(m){
 const run=m.agent;
 const labels={running:t('正在处理','Working'),completed:t('已完成本轮','Run finished'),failed:t('本轮已中止，请核对下方结果','Run halted; check results below'),stopped:t('已停止；已完成的改动仍保留','Stopped; completed changes remain'),interrupted:t('连接已结束；不会自动继续修改','Connection ended; changes will not resume automatically')};
 const tools={doc_find_text:t('定位文字','Find text'),doc_read_tables:t('读取表格','Read tables'),doc_apply_edits:t('修改文档','Edit document')};
 const statuses={executing:t('执行中','Working'),verified:t('回读通过','Readback verified'),failed:t('未完成','Incomplete'),unknown:t('结果待核对，请检查文档','Outcome unknown; check document'),not_started:t('未执行','Not started')};
 const settled=run.requests.filter(r=>r.receipt?.state==='settled'&&Number.isSafeInteger(r.receipt.chargedCents));
 const currencies=new Set(settled.map(r=>r.receipt.currency));
 const known=currencies.size===1?chargeMoney(settled.reduce((sum,r)=>sum+chargeCents(r.receipt),0),settled[0].receipt.currency):t('金额待核对','Amount unverified');
 const unknown=run.requests.some(r=>!['settled','released'].includes(r.receipt?.state));
 return `<section class="agent-record" aria-label="${t('文档操作记录','Document operation log')}"><strong>${esc(labels[run.status]||labels.interrupted)}</strong>${run.steps.length?`<ol>${run.steps.map(step=>`<li><span>${esc(tools[step.tool]||step.tool)}${step.editCount?` · ${step.editCount} ${t('项','edits')}`:''}</span><small>${esc(statuses[step.status]||statuses.unknown)}${step.result?.saved?` · ${t('已保存','Saved')}`:''}${step.result?.partial?` · ${t('仅部分完成','Partially completed')}`:''}</small></li>`).join('')}</ol>`:`<p>${m.pending?t('正在读取文档并生成操作…','Reading the document and planning changes…'):t('未执行文档操作。','No document tool was executed.')}</p>`}${restorableAgentRun===run.runId&&!m.pending&&!m.restored&&!m.copiedHistory?`<button type="button" class="secondary-button" data-restore-agent="${esc(run.runId)}">${t('撤销本轮文档改动','Undo this run’s document changes')}</button><small>${t('仅当文档此后未被修改时可恢复；不退回已使用额度。','Available only while the document has not changed since this run; does not refund AI usage.')}</small>`:''}${m.restored?`<p>${t('已恢复本轮开始前的文档并保存。','Document restored to its state before this run and saved.')}</p>`:''}${run.requests.length?`<details class="agent-billing"><summary>${t('费用','Billing')} · ${settled.length?t('已核实合计 ','Verified total ')+esc(known):t('尚无已结算费用','No settled charges yet')}${unknown?' · '+t('部分费用待核对','Some charges unverified'):''}</summary>${run.requests.map(receiptHTML).join('')}</details>`:''}</section>`;
}
function agentFailure(record){
 if(record.status==='stopped')return t('已停止继续调用；请核对已经完成或待核实的文档操作。','Further calls stopped. Check completed or unverified document operations.');
 if(record.status==='completed')return null;
 const code=record.error?.code;
 const unfinished=t('本轮未完成。请先检查操作记录、文档和费用；不会自动重试。','This run did not finish. Check the operation log, document and billing first; it will not retry automatically.');
 const known={
  service_unavailable:siteAway+t('。','. ')+unfinished,
  STALE_AGENT_RUN:t('文档已变化，本轮停止。请核对当前内容后重新发起。','The document changed. This run stopped; check its contents before starting again.'),
  AGENT_TIMEOUT:t('本轮处理超时。请先核对文档与费用，可继续发起下一轮修改。','This run timed out. Check the document and billing before continuing.'),
  AGENT_OPERATION_FAILED:t('部分操作未能确认完成，本轮停止。请检查文档。','An operation could not be verified. This run stopped; check the document.'),
  AGENT_EDIT_LIMIT:t('单轮自动修改已达上限（24 处）。已完成部分已保存，可继续发送指令完成剩余部分。','Reached the per-run edit limit (24 edits). Completed changes are saved; send another prompt to continue.'),
  AGENT_RUN_CHARGE_LIMIT:t('已达到单轮费用安全上限。已完成部分已保存，可继续发送指令完成剩余部分。','Reached the per-run billing safety limit. Completed changes are saved; send another prompt to continue.'),
  DOCUMENT_TOO_LARGE:t('当前文档内容超出单次 AI 处理上限，请精简或分节处理。','The document exceeds the single-run size limit; shorten or split it.'),
  rate_limited:t('请求过于频繁，自动重试未完成。请稍候几秒再试。','Too many requests in a short window; wait a few seconds and try again.'),
  invalid_tool_call:t('AI 返回的修改指令格式异常且自动重试未成功。已完成的改动已保存，可直接再试一次。','The AI returned a malformed edit instruction after automatic retries. Completed changes are saved; please try again.'),
  upstream_failed:t('AI 服务响应中断且自动重试未成功。已完成的改动已保存，请稍后再试。','The AI service interrupted after automatic retries. Completed changes are saved; please try again.'),
  price_changed:t('报价已变化，后续调用未发送。请刷新额度状态。','The quote changed; no further call was sent. Refresh billing status.')
 };
 return known[code]||(['no_credits','busy','unauthorized','ai_unavailable','consent_required'].includes(code)?reasonText(code):unfinished);
}
// Refused for a missing consent before anything ran: the typed text goes back to the box, no message stays behind.
function keepDraft(message,reply){
 const at=state.messages.indexOf(reply);if(at>0)state.messages.splice(at-1,2);
 if(reply.fileId!==draftOwner)drafts[reply.fileId]||=message;
 else if(!$('#chat-input').value.trim())$('#chat-input').value=message;
}
async function sendAgent(message){
 if(state.aiRunning||state.busy||importing||historyBusy||!message.trim())return;
 if(!state.capabilities?.agentEnabled){await refreshCapabilities();if(!state.capabilities?.agentEnabled){toast(reasonText(state.capabilities?.agentReason));return}}
 const capabilities=structuredClone(state.capabilities),controller=new AbortController();
 state.aiRunning=true;state.controller=controller;activeAgentRun='preparing';restorableAgentRun=null;renderMessages();
 let initial,reply;
 try{
  initial=await state.session.beginAgent();activeAgentRun=initial.runId;
  if(controller.signal.aborted)return;
  const history=state.messages.filter(m=>m.fileId===initial.document.id&&!m.error&&!m.proposal&&!m.pending).slice(-8).filter(m=>m.content?.length<=4000).map(m=>({role:m.role,content:m.content}));
  reply={role:'assistant',content:'',pending:true,fileId:initial.document.id,fileName:initial.document.name};
  state.messages.push({role:'user',content:message.trim(),fileId:initial.document.id,fileName:initial.document.name},reply);
  await saveMessages();clearSent(reply.fileId);renderMessages();
  const record=await runDocumentAgent({initial,instruction:message.trim(),language,history,capabilities,signal:controller.signal,
   execute:(...args)=>state.session.executeAgentTool(...args),refreshContext:(id,opts)=>state.session.agentContext(id,opts),
   onUpdate:async record=>{reply.agent=structuredClone(record);reply.content=record.text;await saveMessages();renderMessages()}
  });
  if(record.error?.code==='consent_required'&&record.requests.length<=1&&!record.requests.some(r=>r.receipt?.state==='settled')&&!record.steps.length){keepDraft(message,reply);reply=null;return}
  reply.agent=record;reply.error=agentFailure(record);reply.auth=record.error?.status===401;
  if(record.steps.some(s=>s.editCount>0&&s.result?.saved)&&!record.steps.some(s=>s.status==='unknown'||s.result?.verification==='unknown'))restorableAgentRun=record.runId;
 }catch(e){if(reply)reply.error=errorText(e);else if(!controller.signal.aborted)fail(e)}
 finally{
  if(initial)state.session.endAgent(initial.runId);
  activeAgentRun=null;state.aiRunning=false;state.controller=null;
  if(reply)reply.pending=false;renderMessages();await saveMessages().catch(fail);
  for(const request of reply?.agent?.requests||[])if(!request.receipt)await checkReceipt(request.requestId).catch(fail);
  await refreshCapabilities();
 }
}
async function restoreAgent(id){
 if(state.aiRunning||state.busy||restorableAgentRun!==id)return;
 const m=state.messages.find(m=>m.agent?.runId===id);if(!m||m.copiedHistory)return;
 if(!await modal({title:t('撤销本轮文档改动？','Undo this run’s changes?'),description:t('恢复到本轮 AI 开始前的文档。若此后已修改文档，恢复会被拒绝，避免覆盖你的改动。','Restore the document from before this AI run. If it has changed since, restoration is refused to protect your edits.'),confirm:t('恢复文档','Restore document')}))return;
 if(state.aiRunning||state.busy||restorableAgentRun!==id)return;
 await state.session.restoreAgent(id);m.restored=true;restorableAgentRun=null;renderMessages();await saveMessages();
}

async function sendChat(message){
 if(mode==='agent')return sendAgent(message);
 if(state.aiRunning||state.busy||importing||historyBusy||!message.trim())return;
 if(!state.capabilities?.aiEnabled){await refreshCapabilities();if(!state.capabilities?.aiEnabled){toast(reasonText(state.capabilities?.reason));return}}
 state.aiRunning=true;const controller=new AbortController();state.controller=controller;renderMessages();let snapshot;
 try{snapshot=await state.session.snapshot()}catch(e){state.aiRunning=false;state.controller=null;renderMessages();throw e}
 if(controller.signal.aborted){state.aiRunning=false;state.controller=null;renderMessages();toast(t('已停止，尚未发送给 AI。','Stopped before sending to AI.'));return}
 const requestId=crypto.randomUUID();const selection=mode==='rewrite'?state.selection:null;
 if(mode==='rewrite'&&(!selection||selection.fileId!==snapshot.document.id||selection.version!==snapshot.document.version)){state.aiRunning=false;clearSelection();renderMessages();throw Error('STALE_PROPOSAL')}
 const payload={requestId,language,mode,message:message.trim(),document:snapshot.document,history:state.messages.filter(m=>m.fileId===snapshot.document.id&&!m.error&&!m.proposal).slice(-8).filter(m=>m.content?.length<=4000).map(m=>({role:m.role,content:m.content})),...(selection?{selection:{text:selection.text}}:{}),...(state.capabilities?.sendQuote?{quotedMaxCents:state.capabilities.maxChargeCents}:{})};
 if(new TextEncoder().encode(JSON.stringify(payload)).length>48000){state.aiRunning=false;renderMessages();throw Error('DOCUMENT_TOO_LARGE')}
 const user={role:'user',content:message.trim(),fileId:snapshot.document.id,fileName:snapshot.document.name};const reply={role:'assistant',content:'',pending:true,fileId:snapshot.document.id,fileName:snapshot.document.name,requestId,selectionText:selection?.text};state.messages.push(user,reply);try{await saveMessages()}catch(e){state.messages.splice(-2);state.aiRunning=false;renderMessages();throw e}state.aiRunning=true;clearSent(user.fileId);renderMessages();
 try{
  await streamChat(payload,{signal:controller.signal,onEvent:(event,data)=>{
   if(event==='delta'&&typeof data.text==='string'){reply.content+=data.text;const node=document.querySelector(`[data-message-index="${state.messages.indexOf(reply)}"] .message-body`);if(node){const atEnd=$('#chat-messages').scrollHeight-$('#chat-messages').scrollTop-$('#chat-messages').clientHeight<80;if(!node.firstChild||node.firstChild.nodeType!==Node.TEXT_NODE)node.prepend(document.createTextNode(''));node.firstChild.textContent=reply.content;if(atEnd)$('#chat-messages').scrollTop=$('#chat-messages').scrollHeight}return}
   if(event==='proposal'){
    if(payload.mode!=='rewrite')throw Error('INVALID_AI_RESPONSE');
    if(data.requestId!==requestId||!validateProposal(data,{fileId:snapshot.document.id,version:snapshot.document.version,text:snapshot.document.text,selectionText:selection?.text}).ok)throw Error('INVALID_AI_RESPONSE');
    reply.proposal=data;
   }
   if(event==='usage'){if(data.requestId!==requestId)throw Error('INVALID_AI_RESPONSE');reply.receipt=data;const box=document.querySelector(`[data-receipt="${requestId}"]`);if(box)box.outerHTML=receiptHTML(reply);return}
   if(event==='done'&&data.requestId!==requestId)throw Error('INVALID_AI_RESPONSE');
   renderMessages();
  }});
 }catch(e){
  if(e.code==='consent_required'){keepDraft(message,reply);state.aiRunning=false;state.controller=null;renderMessages();await saveMessages().catch(fail);await refreshCapabilities();return}
  delete reply.proposal;reply.error=e.name==='AbortError'?t('已停止，未应用修改。','Stopped. No changes were applied.'):errorText(e);reply.auth=e.status===401||/auth|unauth|login/i.test(e.code||'')}
 finally{if(!state.messages.includes(reply))return;reply.pending=false;state.aiRunning=false;state.controller=null;renderMessages();await saveMessages().catch(fail);if(!reply.receipt)await checkReceipt(requestId).catch(fail);await refreshCapabilities()}
}
async function applySuggestion(index){const m=state.messages[index];if(!m?.proposal||m.copiedHistory||m.applied||m.pending||state.busy)return;await state.session.apply(m.proposal,m.selectionText);m.applied=true;clearSelection();renderMessages();await saveMessages();toast(t('修订已应用并保存，可在文档中核对。','Tracked change applied and saved. Review it in the document.'))}
const actions={
 'consent-accept':()=>changeConsent('POST'),'consent-withdraw':()=>changeConsent('DELETE'),'consent-notice':toggleConsentNotice,'refresh-ai':refreshCapabilities,'unqueue':()=>{unqueue();$('#chat-input').focus()},'check-active':checkActiveRequest,
 'copy-project':copyProject,'new-project':newProject,'new-file':newFile,import:()=>$('#file-input').click(),'project-menu':projectMenu,download,save:()=>state.session.save(),undo:()=>state.session.command('undo',{steps:1}),redo:()=>state.session.command('redo',{steps:1}),bold:()=>state.session.command('ui_command',{name:'bold'}),italic:()=>state.session.command('ui_command',{name:'italic'}),underline:()=>state.session.command('ui_command',{name:'underline'}),'capture-selection':captureSelection,'clear-selection':clearSelection,'mode-chat':()=>setMode('chat'),'mode-agent':()=>setMode('agent'),'stop-ai':()=>{state.controller?.abort();if(activeAgentRun)state.session.endAgent(activeAgentRun)},reload:retryPage,
 'toggle-files':()=>document.body.classList.toggle('files-hidden'),'toggle-ai':()=>document.body.classList.toggle('ai-hidden'),
 'clear-chat':()=>conversationAction('new'),history:()=>{$('#conversation-history').hidden=!$('#conversation-history').hidden;renderHistory()},
 'cancel-import':()=>importing?.controller.abort(),'retry-import':()=>{if(importRetry)return importFiles(importRetry.files,importRetry.saved)},'dismiss-import':()=>{$('#import-status').hidden=true;importRetry=null;rememberUnread([])},
 'clear-local':()=>clearLocalData(),'recently-deleted':()=>showDeleted(),'clear-expired':clearExpired,'dismiss-storage-notice':()=>{storageNoticeDismissed=true;$('#storage-notice').hidden=true},'dismiss-guest-notice':()=>{const box=$('#guest-notice');try{localStorage.setItem(guestNoticeKey(),box.dataset.count||'0')}catch{}box.hidden=true},'preview-download':()=>{if(preview)downloadFile(preview.file.name,preview.file.bytes)},
 persist:async()=>{const granted=await navigator.storage?.persist?.();$('#persist-status').textContent=granted?t('已获得持久存储权限','Persistent storage granted'):t('浏览器未授予权限，请继续下载备份。','Not granted by this browser. Keep downloaded backups.')},
};
document.addEventListener('click',e=>{
 const target=e.target.closest('button');if(!target)return;
 const task=target.dataset.conversation?()=>conversationAction('switch',target.dataset.conversation):target.dataset.renameConversation?()=>conversationAction('rename',target.dataset.renameConversation):target.dataset.deleteConversation?()=>conversationAction('delete',target.dataset.deleteConversation):target.dataset.restoreAgent?()=>restoreAgent(target.dataset.restoreAgent):target.dataset.checkRequest?()=>checkReceipt(target.dataset.checkRequest):target.dataset.file?()=>openFile(target.dataset.file):target.dataset.close?()=>closeFile(target.dataset.close):target.dataset.fileMenu?()=>fileMenu(target.dataset.fileMenu):target.dataset.restoreFile?()=>restoreDocument(target.dataset.restoreFile):target.dataset.eraseFile?()=>eraseDocument(target.dataset.eraseFile):target.dataset.apply!==undefined?()=>applySuggestion(Number(target.dataset.apply)):target.dataset.prompt?()=>{if(state.queued)return;$('#chat-input').value=target.dataset.prompt;$('#chat-input').focus()}:actions[target.dataset.action];
 if((state.previewing||state.booting)&&target.dataset.action==='import'&&!importing){$('#file-input').click();return}
 if(state.previewing){if(['download','preview-download'].includes(target.dataset.action)){downloadFile(preview.file.name,preview.file.bytes);return}if(target.getAttribute('aria-disabled')==='true'||state.engineFailed&&target.dataset.action==='capture-selection'){blockedToast();return}}
 if(task){if(historyBusy){toast(t('正在保存对话，请稍候。','Saving conversation. Please wait.'));return}if(importing&&!(openSlow&&target.dataset.action==='reload')&&!['cancel-import','toggle-files','toggle-ai'].includes(target.dataset.action)){toast(t('正在导入文件，请稍候。','Importing files. Please wait.'));return}if(activeAgentRun&&!target.dataset.checkRequest&&!['stop-ai','toggle-files','toggle-ai','refresh-ai','check-active','consent-withdraw','consent-accept','consent-notice'].includes(target.dataset.action)){toast(t('AI 正在操作当前文档，请先停止。','AI is working on this document. Stop it before another operation.'));return}if(state.booting&&!target.dataset.prompt&&!['reload','unqueue','toggle-files','toggle-ai','mode-agent','mode-chat','refresh-ai','consent-withdraw','consent-accept','consent-notice'].includes(target.dataset.action))return;if(state.busy&&!['unqueue','stop-ai','toggle-files','toggle-ai','reload','consent-withdraw','consent-accept','consent-notice'].includes(target.dataset.action))return;Promise.resolve().then(task).catch(fail)}
});
$('#tabs').addEventListener('mousedown',e=>{if(e.button===1&&e.target.closest('.tab'))e.preventDefault()});
$('#tabs').addEventListener('auxclick',e=>{
 if(e.button!==1)return;
 const tab=e.target.closest('.tab');if(!tab)return;e.preventDefault();
 if(state.busy||state.booting||importing||historyBusy||activeAgentRun){toast(t('当前操作完成后再关闭标签页。','Wait for the current operation before closing the tab.'));return}
 const id=tab.querySelector('[data-file]')?.dataset.file;if(id)closeFile(id).catch(fail);
});
const submitChat=message=>state.previewing?queueMessage(message):sendChat(message).catch(fail);
$('#chat-form').addEventListener('submit',e=>{e.preventDefault();submitChat($('#chat-input').value)});
$('#chat-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();if(!$('#send-button').disabled)submitChat(e.currentTarget.value)}});
$('#file-input').addEventListener('change',e=>importFiles([...e.target.files]).catch(fail));
$('#project-select').addEventListener('change',e=>selectProject(e.target.value).catch(e=>{render();fail(e)}));
$('#font-size').addEventListener('change',e=>{if(!activeAgentRun&&!importing&&e.target.value)state.session.command('format_selection',{fontSize:Number(e.target.value),atCursor:true}).catch(fail)});
// The menu does not follow the caret: left on 16, choosing 16 for the next passage would do nothing.
$('#font-size').addEventListener('blur',e=>{e.target.value=''});
$('#review-mode').addEventListener('change',e=>!activeAgentRun&&!importing&&state.session.run(()=>state.session.exec('set_revision_view',{mode:e.target.value})).catch(fail));
window.addEventListener('beforeunload',e=>{if(!leavingScope&&(state.session?.atRisk||activeAgentRun||importing)){e.preventDefault();e.returnValue=''}});
window.addEventListener('pagehide',()=>state.session?.save().catch(()=>{}));
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(!activeAgentRun&&!importing)state.session?.save().catch(fail)}});
for(const [selector,variable,min,max,inverse] of [['.left-resize','--files-width',180,360,false],['.right-resize','--ai-width',280,540,true]]){
 const handle=$(selector);let startX,startWidth;
 handle.addEventListener('pointerdown',e=>{startX=e.clientX;startWidth=parseFloat(getComputedStyle(document.documentElement).getPropertyValue(variable));handle.setPointerCapture(e.pointerId);document.body.classList.add('resizing')});
 handle.addEventListener('pointermove',e=>{if(!handle.hasPointerCapture(e.pointerId))return;const width=Math.min(max,Math.max(min,startWidth+(e.clientX-startX)*(inverse?-1:1)));document.documentElement.style.setProperty(variable,width+'px')});
 handle.addEventListener('pointerup',()=>document.body.classList.remove('resizing'));
 handle.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const n=parseFloat(getComputedStyle(document.documentElement).getPropertyValue(variable));document.documentElement.style.setProperty(variable,Math.min(max,Math.max(min,n+(e.key==='ArrowRight'?20:-20)*(inverse?-1:1)))+'px')});
}
let leavingScope=false,scopeChecking=false;
// Local data belongs to one account. If the signed-in account changed (e.g. logout in the account page),
// save what is open, then reload so the page opens the new account's store and never shows the old one.
async function checkScope(){
 if(!state.scope||state.booting||state.aiRunning||activeAgentRun||importing||scopeChecking)return;
 scopeChecking=true;
 try{
  let scope;try{scope=await resolveScope()}catch{return}
  if(scope===state.scope)return;
  if(!await mayLeaveScope({save:()=>state.session?.save(),isDirty:()=>!!state.session?.atRisk,confirmDiscard:()=>modal({title:t('账户已变化，最近的修改未能保存','Account changed; latest edits could not be saved'),description:t('继续将关闭此账户的工作区并丢弃未保存的修改。如需保留，请先取消并下载文档。','Continuing closes this account\'s workspace and discards the unsaved edits. Cancel first to download the document if you want to keep them.'),confirm:t('继续并丢弃','Continue and discard'),danger:true})}))return;
  leavingScope=true;location.reload();
 }finally{scopeChecking=false}
}
// Other accounts' stores are never shown or offered: only empty ones are tidied away silently.
async function removeEmptyForeignStores(){
 for(const scope of (await listScopes()).filter(s=>s.startsWith('u-')&&s!==state.scope))if(!await countScopeFiles(scope))await deleteScope(scope);
}
// dev-board#2607: documents edited before signing in stay in the guest store and are not merged into the
// account. Say how many there are and how to get back to them (sign out, then return); never open them here.
const SAMPLE_NAMES=['服务合同（示例）.docx','Service agreement (example).docx'];
const guestNoticeKey=()=>'awd-web-guest-notice:'+state.scope;
async function showGuestNotice(){
 const count=await countGuestDocuments({sampleNames:SAMPLE_NAMES});
 const dismissed=Number(localStorage.getItem(guestNoticeKey()));
 const box=$('#guest-notice');
 if(!guestNoticeDue({scope:state.scope,count,dismissed})){box.hidden=true;return}
 box.dataset.count=String(count);
 box.innerHTML=`<p>${esc(projectText.guestDocs.replace('{count}',String(count)))}</p><div><a class="text-button" href="${esc($('#account-link').getAttribute('href'))}" target="_blank" rel="noopener noreferrer">${esc(projectText.guestOpenAccount)}</a><button type="button" class="text-button" data-action="dismiss-guest-notice">${esc(projectText.guestDismiss)}</button></div>`;
 box.hidden=false;
}
// Self-service wipe of the CURRENT account's (or guest's) local data, with a backup offer first.
async function clearLocalData(note=''){
 if(state.booting||state.aiRunning||activeAgentRun||importing)return;
 try{await state.session?.save()}catch{}
 const seen=await state.store.fileStates(); // what the answer is about; another tab may change it meanwhile
 const dialog=openDialog(`<form method="dialog"><h2>${t('清除本浏览器中我的本地数据','Clear my local data in this browser')}</h2><p>${t('将永久删除此浏览器中当前账户的全部项目、文档和对话，且无法恢复；其他设备和其他账户不受影响。建议先下载备份。','This permanently deletes all projects, documents and chats of the current account in this browser and cannot be undone. Other devices and accounts are not affected. Download a backup first.')}</p><p>${esc(deletedText.clearHint)}</p><p id="cleanup-note" role="status">${esc(note)}</p><div class="dialog-actions"><button type="button" value="backup" class="secondary-button">${t('先下载备份（ZIP）','Download backup first (ZIP)')}</button><button value="cancel" class="secondary-button">${t('取消','Cancel')}</button><button value="delete" class="danger-button">${t('清除','Clear')}</button></div></form>`);
 dialog.querySelector('[value=backup]').addEventListener('click',async()=>{
  try{const {bytes}=await exportScopeZip(state.scope);if(bytes){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));a.download='workbench-backup.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);$('#cleanup-note').textContent=t('备份已下载。','Backup downloaded.')}else $('#cleanup-note').textContent=t('没有可备份的文档。','No documents to back up.')}
  catch(e){$('#cleanup-note').textContent=errorText(e)}
 });
 await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
 if(dialog.returnValue!=='delete')return;
 if(!await state.store.clearAll(seen))return clearLocalData(deletedText.changed);
 // The emptied database stays: deleting it would wait for every other tab to close, and so would opening it again.
 leavingScope=true;state.store.close();location.reload();
}
// Another tab emptied this browser's data: nothing held here may be stored again, so start over from what is there now.
// Only what was never stored is kept: the message being written comes back, and a changed document is offered as a download.
const CLEARED_KEY='awd-web-cleared';
let clearedSeen=false;
async function clearedElsewhere(){
 if(clearedSeen||leavingScope)return;clearedSeen=true;
 if(!state.booting){
  while(state.aiRunning||importing||historyBusy)await new Promise(r=>setTimeout(r,100));
  if(state.session?.file)await state.session.save().catch(()=>{}); // takes in the last keystrokes; storing them is refused
  if(state.session?.atRisk&&!await discardAfterCleared()){clearedSeen=false;return}
 }
 try{sessionStorage.setItem(CLEARED_KEY,JSON.stringify({draft:$('#chat-input').value}))}catch{}
 leavingScope=true;state.store.close();location.reload();
}
async function discardAfterCleared(){
 const dialog=openDialog(`<form method="dialog"><h2>${esc(deletedText.cleared)}</h2><p>${esc(fill(deletedText.clearedUnsaved,{name:state.session.file.name}))}</p><p role="status"></p><div class="dialog-actions"><button value="cancel" class="secondary-button">${esc(deletedText.close)}</button><button value="proceed" class="danger-button">${esc(deletedText.proceed)}</button><button type="button" value="copy" class="primary-button">${esc(deletedText.downloadCopy)}</button></div></form>`);
 const copy=dialog.querySelector('[value=copy]');copy.focus();
 copy.addEventListener('click',()=>download().catch(e=>{dialog.querySelector('[role=status]').textContent=errorText(e)}));
 await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
 return dialog.returnValue==='proceed';
}
function afterCleared(){
 let kept;try{kept=JSON.parse(sessionStorage.getItem(CLEARED_KEY));sessionStorage.removeItem(CLEARED_KEY)}catch{}
 if(!kept)return;
 toast(deletedText.cleared,null,15000);if(kept.draft)$('#chat-input').value=kept.draft;
}
// Moving between the page and the editor frame also fires focus: ask the server again only after the user really left (to sign in, for example).
let away=document.hidden;
const noteLeave=()=>setTimeout(()=>{if(!document.hasFocus())away=true});
window.addEventListener('blur',noteLeave);document.addEventListener('visibilitychange',()=>{if(document.hidden)away=true});
window.addEventListener('focus',()=>{void state.store?.getSetting('activeProject').catch(()=>{}); // finds out whether another tab cleared everything
 if(!state.aiRunning){if(away){away=false;refreshCapabilities()}void checkScope()}});
// The editor engine draws through WebGL. Without any WebGL (graphics acceleration off or blocklisted) it shows a
// blank page and crashes on the next document load (e.g. undoing an AI run), so say so up front (dev-board#2794).
function hasWebGL(){
 for(const make of [()=>document.createElement('canvas'),()=>new OffscreenCanvas(1,1)])try{const c=make();if(c.getContext('webgl2')||c.getContext('webgl'))return true}catch{}
 return false;
}
async function start(){
 state.assetOrigin=readAssetOrigin();
 afterCleared();
 void refreshCapabilities();
 const noWebGL=!hasWebGL(),unsupported=!window.isSecureContext||!window.crossOriginIsolated||typeof SharedArrayBuffer==='undefined'||noWebGL;
 state.scope=await resolveScope();
 if(state.scope!==GUEST_SCOPE)await adoptLegacyDatabase(state.scope);
 state.store=await openWorkspace({scope:state.scope,onCleared:()=>void clearedElsewhere()});historyStore=new ConversationStore(state.store);state.projects=await state.store.listProjects();
 const firstVisit=!state.projects.length;
 const temporary=await state.store.ensureTemporaryProject();
 state.projects=[temporary,...state.projects.filter(p=>p.id!==temporary.id)];
 if(firstVisit){
  const project=temporary;
  const lines=en?['Service Agreement · Example','This fictional document is provided for editing and review practice.','Client: Northstar Design Studio','Provider: Cedar Consulting','1. Scope of services','The Provider shall deliver a project proposal and two rounds of revisions.','2. Payment','The Client shall pay the full fee within 30 days after delivery.','3. Acceptance','The Client shall confirm acceptance after receiving the deliverables.','4. Confidentiality','Both parties shall keep confidential information received during this engagement.','Try it: edit a clause, or select a sentence and ask AI for a clearer version.']:['服务合同 · 示例','本文件为虚构示例，用于体验文档编辑与审阅。','甲方：星河设计工作室','乙方：云杉咨询服务有限公司','第一条  服务内容','乙方向甲方提供项目方案及两轮修改服务。','第二条  付款安排','甲方应在交付后30日内支付全部服务费用。','第三条  交付与验收','甲方收到服务成果后进行验收并确认。','第四条  保密义务','双方对合作过程中获知的保密信息承担保密义务。','试一试：直接修改条款，或选中一句话，请 AI 提出更清晰的写法。'];
  const sample=await state.store.createFile({projectId:project.id,name:t(...SAMPLE_NAMES),bytes:await createDocument(lines,{title:true})});
  await state.store.setSetting('tabs:'+project.id,{tabs:[sample.id],activeId:sample.id});
 }
 await resumeRetry();
 const last=await state.store.getSetting('activeProject');state.projectId=state.projects.some(p=>p.id===last)?last:state.projects[0].id;state.files=await state.store.listFiles(state.projectId);state.messages=await historyStore.load(state.projectId);renderHistory();reportUnread();
 // Start with what the first document needs (POLISH W6), not all ~33 MB.
 const firstTabs=await state.store.getSetting('tabs:'+state.projectId);const firstId=firstTabs?.activeId??firstTabs?.tabs?.at(-1);
 const firstFile=firstId?await state.store.getFile(firstId):null;
 state.tabs=(firstTabs?.tabs||[]).filter(id=>state.files.some(f=>f.id===id));if(firstFile&&!state.tabs.includes(firstFile.id))state.tabs.push(firstFile.id);
 state.fonts=await fontCategoriesForFile(firstFile);
 if(firstFile)await showPreview(firstFile);
 if(unsupported){if(state.previewing){state.booting=false;previewFailed(noWebGL?'EDITOR_NO_WEBGL':'EDITOR_UNSUPPORTED');return}if(noWebGL)throw Error(projectText.noWebGL);throw Error(t('浏览器无法启用文档编辑器。请使用最新版 Edge 或 Chrome，并确认站点的跨源隔离配置。','The editor needs a current Edge or Chrome browser and correctly configured cross-origin isolation.'))}
 render();await bootSession();state.booting=false;
 const tabs=await state.store.getSetting('tabs:'+state.projectId);state.tabs=(tabs?.tabs||[]).filter(id=>state.files.some(f=>f.id===id));const active=state.tabs.includes(tabs?.activeId)?tabs.activeId:state.tabs.at(-1);
 if(active)await openFile(active);else{await state.session.show(null);setBusy(false);render()}
 await swapPreview();
 for(const m of state.messages){if(m.pending){m.pending=false;if(m.agent){m.agent.status='interrupted';for(const step of m.agent.steps)if(step.status==='executing')step.status='unknown';}m.error=t('连接已结束，请核对费用状态；不会自动重发。','Connection ended. Check billing status; the request is not resent.');delete m.proposal}}
 if(state.messages.length)renderMessages();
 for(const m of state.messages.filter(m=>m.role==='assistant')){if(m.requestId&&!m.receipt)void checkReceipt(m.requestId);for(const r of m.agent?.requests||[])if(!r.receipt)void checkReceipt(r.requestId)}
 void removeEmptyForeignStores().catch(()=>{});void checkStorage();
 if(state.scope!==GUEST_SCOPE)void showGuestNotice().catch(()=>{});
 prefetchFonts();
}
$('#doc-preview').addEventListener('pointerdown',()=>{previewPointerDown=true});addEventListener('pointerup',()=>{previewPointerDown=false});
start().catch(e=>{if(state.previewing){state.booting=false;previewFailed(e?.code);return}renderBootProgress({status:'error'});state.booting=false;$('#editor-cover').dataset.bootStatus='error';$('#cover-title').textContent=t('暂时无法打开工作区','Workspace could not open');$('#cover-detail').textContent=errorText(e);$('#editor-cover').hidden=false;$('#editor-cover .spinner').hidden=true;$('#cover-retry').hidden=false;fail(e)});
