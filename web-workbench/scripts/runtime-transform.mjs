// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export function mapRuntimeTransport(code, transportModule, bundleStateModule) {
  const replace = (before, after) => {
    if (code.split(before).length !== 2) throw Error('Expected pinned runtime boot block: ' + before);
    code = code.replace(before, after);
  };
  const bundleImport = bundleStateModule
    ? `import {getAssetBundle as __getRuntimeAssetBundle} from ${JSON.stringify(bundleStateModule)};\n`
    : '';
  const startCall = bundleStateModule
    ? 'startRuntimeTransport({ baseUrl: sofficeBaseUrl, onFatal: reportFatal, assetBundle: __getRuntimeAssetBundle() })'
    : 'startRuntimeTransport({ baseUrl: sofficeBaseUrl, onFatal: reportFatal })';

  replace('    let dispose = () => {}',
    '    let runtimeTransport\n    let dispose = () => { disposed = true; runtimeTransport?.dispose() }');
  replace('    const injections = []',
    `    runtimeTransport = ${startCall}\n    const injections = []`);
  replace('    const Module = {',
    '    await runtimeTransport.ready\n    if (disposed) return\n    const Module = {\n      ...runtimeTransport.hooks,');
  replace('      locateFile: function (path, prefix) { return (prefix || sofficeBaseUrl) + path },',
    '      locateFile: function (path, prefix) {\n        const verifiedMetadata = path === \'soffice.data.js.metadata\' ? runtimeTransport.getMetadataUrl?.() : null\n        return verifiedMetadata || ((prefix || sofficeBaseUrl) + path)\n      },');
  replace(
    '      Module.mainScriptUrlOrBlob = new Blob(\n        [langShim + "importScripts(\'" + absBase + "soffice.js\');"], { type: \'text/javascript\' })',
    '      const verifiedScriptBytes = runtimeTransport.getScriptBytes?.()\n      Module.mainScriptUrlOrBlob = verifiedScriptBytes\n        ? new Blob([langShim ? langShim + \'\\n\' : \'\', verifiedScriptBytes], { type: \'text/javascript\' })\n        : new Blob([langShim + "importScripts(\'" + absBase + "soffice.js\');"], { type: \'text/javascript\' })',
  );
  replace(
    "    s.src = sofficeBaseUrl + 'soffice.js'",
    "    const scriptSri = runtimeTransport.getScriptSri?.()\n    if (scriptSri) { s.crossOrigin = 'anonymous'; s.integrity = scriptSri }\n    s.src = sofficeBaseUrl + 'soffice.js'",
  );
  replace('dispose = () => { if (disposed) return; disposed = true; resizeObserver.disconnect() }',
    'dispose = () => { if (disposed) return; disposed = true; runtimeTransport.dispose(); resizeObserver.disconnect() }');
  replace("    const s = document.createElement('script')","    if (enginePrelude) (0, eval)(enginePrelude)\n    const s = document.createElement('script')");
  // Firefox takes long to set up the worker's first frame. A resize handled meanwhile makes the page and the worker
  // wait for each other for good. openInEditor sends one after the document is loaded, so this early one can go.
  replace("        resizeCanvas(true)\n","        if (isFirefox) { lastWidth = canvas.clientWidth; lastHeight = canvas.clientHeight } else resizeCanvas(true)\n");
  replace("        log('soffice.js loaded", "        guardEvents(globalThis)\n        log('soffice.js loaded");
  return `import {startRuntimeTransport, enginePrelude, isFirefox, guardEvents} from ${JSON.stringify(transportModule)};\n` + bundleImport + code;
}

/** The editor worker's copy of the rule in src/embedded-files.js: a document loaded with `readOnly` opens in the
 *  engine's own read-only mode, and the worker refuses every command that is not on the list below. */
export function mapReadOnlyLoad(code) {
  const replace = (before, after) => {
    if (code.split(before).length !== 2) throw Error('Expected pinned worker block: ' + before);
    code = code.replace(before, () => after);
  };
  replace("      try { stream.closeInput(); } catch (e) {}\n      const loaded = desktop.loadComponentFromURL(url, '_default', 0, []);",
    "      try { stream.closeInput(); } catch (e) {}\n      const loaded = desktop.loadComponentFromURL(url, '_default', 0, [mkProp('ReadOnly', !!p.readOnly)]);");
  replace("      const args = [mkProp('InputStream', stream2)];",
    "      const args = [mkProp('InputStream', stream2), mkProp('ReadOnly', !!p.readOnly)];");
  replace('      const previous = xModel;\n      xModel = loaded;',
    '      const previous = xModel;\n      xModel = loaded;\n      readOnlyModel = p.readOnly ? loaded : null;');
  // Undoing an AI run loads the document again: with keepView the zoom, the cursor and the place on screen stay as they were.
  replace("    const bytes = Array.from(new Int8Array(u8.buffer, u8.byteOffset, u8.byteLength));\n\n    // Retarget",
    "    const bytes = Array.from(new Int8Array(u8.buffer, u8.byteOffset, u8.byteLength));\n    let view = null;\n    if (p.keepView) try { view = ctrl.getViewData(); } catch (e) { log('load_document: view not kept: ' + errStr(e)); }\n\n    // Retarget");
  replace("        catch (e) { log('load_document: previous model close failed: ' + errStr(e)); }\n      }",
    "        catch (e) { log('load_document: previous model close failed: ' + errStr(e)); }\n      }\n      if (view) try { returnToPlace(view); } catch (e) {\n        log('load_document: view not restored: ' + errStr(e));\n        try { ctrl.getViewCursor().gotoStart(false); } catch (e2) {}\n      }");
  // Paints the whole window now. Without it a reload can leave the status bar or the previous page on screen: the engine
  // queues the paint behind other idle work, and got to it up to seven seconds later.
  replace("    const anyField = ['all',",
    "    if (req.repaint) try { ctrl.getFrame().getContainerWindow().invalidate(1 | 8); css.awt.Toolkit.create(context).processEventsToIdle(); } catch (e) { log('repaint failed: ' + errStr(e)); } // CHILDREN | UPDATE\n    const anyField = ['all',");
  replace('function execCommand(reqId, action, params) {', `// Puts a reloaded document back where the one it replaces stood: "caret x;caret y;zoom;left;top;right;bottom" in twips.
function returnToPlace(data) {
  const v = String(data).split(';').map(Number), cursor = ctrl.getViewCursor();
  ctrl.getPropertyValue('PageCount'); // lays out every page: a place on a page that is not there yet is ignored
  const now = String(ctrl.getViewData()).split(';').map(Number);
  const scale = readNativeCaretRect(ctrl.getFrame(), ctrl.getViewData(), 12).viewport.width / (now[5] - now[3]);
  const pixels = (at, from) => Math.round((at - from) * scale);
  cursor.gotoRange(ctrl.createTextRangeByPixelPosition(new css.awt.Point({ X: pixels(v[0], now[3]), Y: pixels(v[1], now[4]) + 4 })), false);
  // Writer scrolls to a stored place only while a frame is being attached, and only in the user's own documents unless told otherwise.
  const long = (name, twips) => mkProp(name, new zetajs.Any(zetajs.type.long, Math.round(twips * 127 / 72)));
  const short = (name, value) => mkProp(name, new zetajs.Any(zetajs.type.short, value));
  const manager = context.getServiceManager();
  const stored = manager.createInstanceWithContext('com.sun.star.document.IndexedPropertyValues', context);
  stored.insertByIndex(0, new zetajs.Any(zetajs.type.sequence(zetajs.type.struct(css.beans.PropertyValue)), [mkProp('ViewId', 'view2'),
    long('ViewLeft', v[0]), long('ViewTop', v[1]), long('VisibleLeft', v[3]), long('VisibleTop', v[4]), long('VisibleRight', v[5]), long('VisibleBottom', v[6]),
    short('ZoomType', 0), short('ZoomFactor', v[2])]));
  const config = manager.createInstanceWithContext('com.sun.star.configuration.ConfigurationProvider', context)
    .createInstanceWithArguments('com.sun.star.configuration.ConfigurationUpdateAccess', [mkProp('nodepath', '/org.openoffice.Office.Common/Load')]);
  const anyUser = on => { config.replaceByName('ViewPositionForAnyUser', on); config.commitChanges(); };
  anyUser(true);
  try { xModel.setViewData(stored); ctrl.attachFrame(ctrl.getFrame()); } finally { anyUser(false); }
}
let readOnlyModel = null;
function readOnlyAllows(action, params) {
  if (action === 'ui_command') return ['select_all', 'page_up', 'page_down', 'line_start', 'line_end', 'line_start_sel',
    'line_end_sel', 'word_left', 'word_right', 'word_left_sel', 'word_right_sel'].includes(params && params.name);
  // find_text_locations leaves bookmarks in the open copy only: the page never writes this document back.
  return /^(get_|list_|goto)/.test(action) || ['load_document', 'find_text_locations', 'set_selection', 'collapse_selection',
    'select_paragraph', 'move_cursor', 'set_zoom', 'set_chrome', 'set_app_theme', 'set_revision_view', 'set_review_balloons',
    'set_host_context_menu', 'cancel'].includes(action);
}

function execCommand(reqId, action, params) {
  if (readOnlyModel && readOnlyModel === xModel && !readOnlyAllows(action, params)) {
    post('result', { reqId: reqId, result: { success: false, code: 'FORMAT_READ_ONLY', message: 'FORMAT_READ_ONLY' } });
    return;
  }`);
  return code;
}
