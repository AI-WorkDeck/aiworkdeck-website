// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {trackResourceResponse} from './load-progress.js';
import {
  CDN_CONNECT_TIMEOUT_MS,
  CDN_IDLE_TIMEOUT_MS,
  CDN_MIN_BYTES_PER_SEC,
  CDN_SLOW_WINDOW_MS,
  CDN_STREAM_STALL_TIMEOUT_MS,
  fetchWithCdnTimeouts,
  isCrossOriginUrl,
  isVersionedWebAssetPath,
  verifyAssetBytes,
} from './asset-origin.js';
// The release symlink can switch before the previous Next process restarts.
// During that window the new URL may be served without its Brotli header.
// Preserve full fonts via retained original URLs instead of passing encoded bytes to LO.
// Cross-origin CDN URLs MUST be strictly versioned (`/web/editor/compressed/<setId>/<file>`)
// and enforce connect + idle + slow-throughput timeouts, exact HTTP 200, and SHA-256 identity
// verification; during boot (`allowSameOriginFallback: false`) any CDN failure aborts
// boot so the whole asset set falls back atomically to same-origin without mixing generations.
// For late fonts (`allowSameOriginFallback: true`), CDN failures notify `onCdnFallback`
// (which clears session assetOrigin and aborts any sibling in-flight CDN font requests via
// `cdnSignal`) and fall back to the same versioned set on same-origin compressed first,
// then same-origin original.
const COMPRESSED_RE=/^(?:(https?:\/\/[^/?#]+))?(?:\.|\/web\/editor)\/compressed\/(?:([^/?#]+)\/)?(cjk[^/?#]*\.(?:ttc|otf|ttf))$/;
export async function fetchFontBytes(url,log=()=>{},options={}){
 const {
  expected=null,
  allowSameOriginFallback=true,
  connectTimeoutMs=CDN_CONNECT_TIMEOUT_MS,
  idleTimeoutMs=CDN_IDLE_TIMEOUT_MS,
  streamStallTimeoutMs=CDN_STREAM_STALL_TIMEOUT_MS,
  slowWindowMs=CDN_SLOW_WINDOW_MS,
  minBytesPerSec=CDN_MIN_BYTES_PER_SEC,
  throughputMonitor=null,
  cdnSignal=undefined,
  onCdnFallback=null,
  fetchImpl=undefined,
 }=options||{};
 const match=COMPRESSED_RE.exec(url);
 const compressed=!!match;
 const crossOrigin=Boolean(match?.[1])||isCrossOriginUrl(url);
 const setId=match?.[2]||'';
 const fontName=match?.[3]??url.split('?')[0].split('/').at(-1);
 const doFetch=fetchImpl||globalThis.fetch;
 const read=async(target,requireBrotli,useCdnTimeout)=>{
  if(useCdnTimeout){
   let pathname='';
   try{pathname=new URL(target).pathname}catch{pathname=''}
   if(!isVersionedWebAssetPath(pathname)){
    throw Error('UNVERSIONED_CDN_FONT_REFUSED');
   }
  }
  const response=useCdnTimeout
   ? await fetchWithCdnTimeouts(
      target,
      {credentials:'same-origin',...(cdnSignal?{signal:cdnSignal}:{})},
      {
       connectTimeoutMs,
       idleTimeoutMs,
       streamStallTimeoutMs,
       slowWindowMs,
       minBytesPerSec,
       expectedDecodedBytes:expected?.decodedBytes||0,
       throughputMonitor,
       fetchImpl:doFetch,
      },
     )
   : await doFetch(target);
  if(response.status!==200||(requireBrotli&&response.headers.get('content-encoding')?.trim().toLowerCase()!=='br')){
   await response.body?.cancel().catch(()=>{});throw Error('FONT_RESPONSE_UNAVAILABLE');
  }
  const bytes=new Uint8Array(await (compressed?trackResourceResponse(response,fontName):response).arrayBuffer());
  if(expected)await verifyAssetBytes(bytes,expected,fontName);
  return bytes;
 };
 if(!compressed)return read(url,false,crossOrigin);
 try{return await read(url,true,crossOrigin)}catch(err){
  if(crossOrigin){
   if(!allowSameOriginFallback){
    throw Object.assign(Error('CDN font unavailable or mismatched: '+fontName),{code:'REQUIRED_FONT_UNAVAILABLE',cause:err});
   }
   try{onCdnFallback?.(err)}catch{/* observer must not block fallback */}
   log('Font CDN fallback: using same-origin compressed font');
   const sameOriginCompressed=setId?`/web/editor/compressed/${setId}/${fontName}`:`/web/editor/compressed/${fontName}`;
   try{return await read(sameOriginCompressed,true,false)}catch{/* continue to original fallback */}
  }
  log('Font delivery fallback: using original font');
  const rawUrl=crossOrigin
   ? '/web/editor/'+fontName
   : (setId?url.replace(`/compressed/${setId}/`,'/'):url.replace('/compressed/','/'));
  try{return await read(rawUrl,false,false)}
  catch{throw Object.assign(Error('Required font could not load'),{code:'REQUIRED_FONT_UNAVAILABLE'})}
 }
}
