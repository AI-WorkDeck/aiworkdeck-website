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
  return `import {startRuntimeTransport} from ${JSON.stringify(transportModule)};\n` + bundleImport + code;
}
