// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export function mapRuntimeTransport(code, transportModule) {
  const replace = (before, after) => {
    if (code.split(before).length !== 2) throw Error('Expected pinned runtime boot block: ' + before);
    code = code.replace(before, after);
  };
  replace('    let dispose = () => {}',
    '    let runtimeTransport\n    let dispose = () => { disposed = true; runtimeTransport?.dispose() }');
  replace('    const injections = []',
    '    runtimeTransport = startRuntimeTransport({ baseUrl: sofficeBaseUrl, onFatal: reportFatal })\n    const injections = []');
  replace('    const Module = {',
    '    await runtimeTransport.ready\n    if (disposed) return\n    const Module = {\n      ...runtimeTransport.hooks,');
  replace('dispose = () => { if (disposed) return; disposed = true; resizeObserver.disconnect() }',
    'dispose = () => { if (disposed) return; disposed = true; runtimeTransport.dispose(); resizeObserver.disconnect() }');
  replace("    const s = document.createElement('script')","    if (enginePrelude) (0, eval)(enginePrelude)\n    const s = document.createElement('script')");
  // Firefox takes long to set up the worker's first frame. A resize handled meanwhile makes the page and the worker
  // wait for each other for good. openInEditor sends one after the document is loaded, so this early one can go.
  replace("        resizeCanvas(true)\n","        if (isFirefox) { lastWidth = canvas.clientWidth; lastHeight = canvas.clientHeight } else resizeCanvas(true)\n");
  return `import {startRuntimeTransport, enginePrelude, isFirefox} from ${JSON.stringify(transportModule)};\n` + code;
}

/** Undoing an AI run loads the document again: with keepView the zoom, the cursor and the place on screen stay as they were. */
export function mapKeepView(code) {
  const replace = (before, after) => {
    if (code.split(before).length !== 2) throw Error('Expected pinned load block: ' + before);
    code = code.replace(before, () => after);
  };
  replace("    // Retarget the worker's model/controller onto a freshly-loaded component.\n",
    "    let view = null;\n    if (p && p.keepView) try { view = ctrl.getViewData(); } catch (e) { log('load_document: view not kept: ' + errStr(e)); }\n    // Retarget the worker's model/controller onto a freshly-loaded component.\n");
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
function execCommand(reqId, action, params) {`);
  return code;
}
