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
