// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {LATE_FONT_FAMILIES} from '../src/late-font-families.js';
import {brotliCompressSync,brotliDecompressSync,constants} from 'node:zlib';
export const FONT_NAMES=['cjk.ttc','cjk-serif.otf','cjk-kai.ttf','cjk-fangsong.ttf'];
const hash=b=>createHash('sha256').update(b).digest('hex');
const mime=name=>name.endsWith('.ttf')?'font/ttf':'font/otf'; // cjk.ttc is pinned Noto Sans OTF bytes.
export function mapFontRequests(code, setId = ''){
 const prefix = setId ? `./compressed/${setId}/` : './compressed/';
 for(const name of FONT_NAMES){const old=`'./${name}'`;if(code.split(old).length!==2)throw Error('Expected exactly one pinned font URL: '+name);code=code.replace(old,`'${prefix}${name}'`)}
 return code;
}
// ?fonts=sans,serif boots with only those bundled font categories (website adapter; same contract as
// aiworkdeck#1686 bundled-fonts.js). Absent = all fonts. Fonts register only at boot, so the host picks
// them per document before creating the editor (POLISH W6 step 2).
export function mapFontSelection(code){
 const query="const q = new URLSearchParams(location.search)\n";
 const open="  fontUrls: [\n";
 const close="    // 本机字体排在随包字体之后";
 for(const [label,needle] of [['query',query],['fontUrls',open],['system fonts',close]])if(code.split(needle).length!==2)throw Error('Expected exactly one '+label+' anchor for font selection');
 return code.replace(query,query+"const __fontCategories = q.get('fonts') == null ? null : q.get('fonts').split(',').map(s => s.trim()).filter(Boolean)\n")
  .replace(open,open+"    ...[\n")
  .replace(close,"    ].filter(f => __fontCategories == null || __fontCategories.includes(f.category)),\n"+close);
}
// Optional ?assets=<origin> prefixes compressed font URLs with a validated CDN origin.
// When bundleStateModule is provided, font URLs derive from the active synchronized
// asset bundle so cross-release boots (old shell + new editor.html, or rollback)
// stay bound to a single setId instead of mixing two generations.
export function mapAssetOrigin(code,assetOriginModule,bundleStateModule=''){
 const query="const q = new URLSearchParams(location.search)\n";
 const filter="    ].filter(f => __fontCategories == null || __fontCategories.includes(f.category)),\n";
 for(const [label,needle] of [['query',query],['font filter',filter]])if(code.split(needle).length!==2)throw Error('Expected exactly one '+label+' anchor for asset origin');
 const originImports=bundleStateModule
  ? `import {normalizeAssetOrigin, isVersionedWebAssetPath as __isVersionedWebAssetPath} from ${JSON.stringify(assetOriginModule)};\n`
  : `import {normalizeAssetOrigin} from ${JSON.stringify(assetOriginModule)};\n`;
 const bundleImport=bundleStateModule
  ? `import {getAssetBundle as __getEditorAssetBundle, syncRequestedAssetBundle as __syncRequestedAssetBundle} from ${JSON.stringify(bundleStateModule)};\n`
  : '';
 const mappedFilter=bundleStateModule
  ? "    ].filter(f => __fontCategories == null || __fontCategories.includes(f.category)).map(f => { const __name = f.url.split('/').pop(); const __dir = __getEditorAssetBundle().compressedDir || '/web/editor/compressed/'; const __rel = __dir.startsWith('/web/editor/') ? './' + __dir.slice('/web/editor/'.length) : __dir; const __target = __dir + __name; return { ...f, url: __assetOrigin && __isVersionedWebAssetPath(__target) ? __assetOrigin + __target : __rel + __name }; }),\n"
  : "    ].filter(f => __fontCategories == null || __fontCategories.includes(f.category)).map(f => __assetOrigin && f.url.startsWith('./compressed/') ? { ...f, url: __assetOrigin + '/web/editor/' + f.url.slice(2) } : f),\n";
 return originImports
  +bundleImport
  +code.replace(query,query+"const __assetOrigin = normalizeAssetOrigin(q.get('assets'))\n")
   .replace(filter,mappedFilter);
}
// The shared editor asks the desktop app for local system fonts before it boots. The web has none: skip the request.
// When syncBundle is enabled, first synchronize the active asset bundle with ?set= / ?lowa= before booting.
export function mapSystemFonts(code,{syncBundle=false,onBundleReady=''}={}){
 const start='loadSystemFonts().then((systemFonts) => startEditorEndpoint({';
 if(code.split(start).length!==2)throw Error('Expected exactly one system font query');
 if(!syncBundle)return code.replace(start,'Promise.resolve([]).then((systemFonts) => startEditorEndpoint({');
 const hook=onBundleReady?`${onBundleReady}; `:'';
 return code.replace(
  start,
  `__syncRequestedAssetBundle(q.get('set'), q.get('lowa')).then((__activeBundle) => { ${hook}return []; }).then((systemFonts) => startEditorEndpoint({`,
 );
}
// A font added after boot (src/late-fonts.js) must win over the stand-in chosen at boot, so each alias lists the
// wanted families first and ends at the first one this boot really has. With every font booted nothing changes.
export function mapLateFontAliases(code){
 const group=/\{ target: pickFamily\(([^)]*)\), families: \[/g;
 if([...code.matchAll(group)].length!==4)throw Error('Expected four pinned font alias groups');
 const target="<string>' + esc(g.target) + '</string>";
 if(code.split(target).length!==2)throw Error('Expected exactly one pinned font alias target');
 return code.replace(group,'{ target: pickFamily($1), chain: lateFontChain([$1], avail), families: [')
  .replace(target,"' + g.chain.map((f) => '<string>' + esc(f) + '</string>').join('') + '")
  +`\nconst LATE_FAMILIES = ${JSON.stringify(LATE_FONT_FAMILIES)}\nfunction lateFontChain(cats, avail) { const chain = []; for (const c of cats) { chain.push(avail[c] || LATE_FAMILIES[c]); if (avail[c]) break } return chain }\n`;
}
export function mapFontFetching(code,transportModule,bundleStateModule){
 const original=`        const r = await fetch(f.url)
        if (!r.ok) { log('CJK font not found at ' + f.url + ' (skipping)'); return null }
        const bytes = new Uint8Array(await r.arrayBuffer())`;
 if(code.split(original).length!==2)throw Error('Expected pinned font fetch block');
 const failure="        log('CJK font fetch failed: ' + f.url + ' — ' + e + ' (skipping)')";
 if(code.split(failure).length!==2)throw Error('Expected pinned font failure block');
 const bundleImport = bundleStateModule
  ? `import {getAssetBundle as __getFontAssetBundle} from ${JSON.stringify(bundleStateModule)};\n`
  : '';
 const fetchCall = bundleStateModule
  ? `        const __fontName = String(f.url).split('?')[0].split('/').pop()\n        const bytes = await fetchFontBytes(f.url, log, { expected: __getFontAssetBundle().files?.[__fontName] || null, allowSameOriginFallback: false, throughputMonitor: runtimeTransport?.throughputMonitor || null })`
  : `        const bytes = await fetchFontBytes(f.url, log)`;
 return `import {fetchFontBytes} from ${JSON.stringify(transportModule)};\n`+bundleImport+code.replace(original,fetchCall).replace(failure,"        if(e?.code==='REQUIRED_FONT_UNAVAILABLE')throw e\n"+failure);
}
export async function encodeFontRepresentations(root,assets,{setId=''}={}){
 const relDir = setId ? `editor/compressed/${setId}` : 'editor/compressed';
 const files={};await fs.mkdir(path.join(root,relDir),{recursive:true});
 for(const name of FONT_NAMES){
  const decoded=await fs.readFile(path.join(root,'editor',name)),pinned=assets.files[name];
  if(!pinned||decoded.length!==pinned.bytes||hash(decoded)!==pinned.sha256)throw Error('Original font hash mismatch: '+name);
  const encoded=brotliCompressSync(decoded,{params:{[constants.BROTLI_PARAM_QUALITY]:6}});
  const target=`${relDir}/${name}`;
  files[target]={originalPath:'editor/'+name,contentEncoding:'br',contentType:mime(name),encoded:{bytes:encoded.length,sha256:hash(encoded)},decoded:{bytes:decoded.length,sha256:hash(decoded)}};
  await fs.writeFile(path.join(root,target),encoded);
 }
 await fs.writeFile(path.join(root,'representation-manifest.json'),JSON.stringify({version:1,...(setId?{setId}:{}),files},null,2)+'\n');
 return verifyFontRepresentations(root,assets,{setId});
}
export async function verifyFontRepresentations(root,assets,{setId}={}){
 const manifest=JSON.parse(await fs.readFile(path.join(root,'representation-manifest.json'),'utf8'));
 const resolvedSetId = setId !== undefined ? setId : (manifest.setId || '');
 if(setId !== undefined && (manifest.setId || '') !== setId)throw Error(`Unexpected font representation setId: ${manifest.setId || '(empty)'} != ${setId}`);
 const relDir = resolvedSetId ? `editor/compressed/${resolvedSetId}` : 'editor/compressed';
 const expected=FONT_NAMES.map(name=>`${relDir}/${name}`).sort();
 if(manifest.version!==1||JSON.stringify(Object.keys(manifest.files||{}).sort())!==JSON.stringify(expected))throw Error('Unexpected font representation set');
 for(const name of FONT_NAMES){
  const key=`${relDir}/${name}`,r=manifest.files[key],pinned=assets.files[name];
  if(r.originalPath!=='editor/'+name||r.contentEncoding!=='br'||r.contentType!==mime(name)||!pinned||r.decoded.bytes!==pinned.bytes||r.decoded.sha256!==pinned.sha256)throw Error('Invalid font representation contract: '+name);
  const encoded=await fs.readFile(path.join(root,key));
  if(encoded.length!==r.encoded.bytes||hash(encoded)!==r.encoded.sha256)throw Error('Encoded font mismatch: '+name);
  const decoded=brotliDecompressSync(encoded);
  if(decoded.length!==pinned.bytes||hash(decoded)!==pinned.sha256)throw Error('Decoded font mismatch: '+name);
 }
 return manifest;
}
