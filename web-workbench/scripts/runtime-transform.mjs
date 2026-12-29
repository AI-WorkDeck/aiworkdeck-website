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
  replace("        log('soffice.js loaded", "        guardEvents(globalThis)\n        log('soffice.js loaded");
  return `import {startRuntimeTransport, guardEvents} from ${JSON.stringify(transportModule)};\n` + bundleImport + code;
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
  replace('function execCommand(reqId, action, params) {', `let readOnlyModel = null;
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
