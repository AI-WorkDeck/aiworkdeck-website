// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {trackResourceResponse} from './load-progress.js';
// The release symlink can switch before the previous Next process restarts.
// During that window the new URL may be served without its Brotli header.
// Preserve full fonts via retained original URLs instead of passing encoded bytes to LO.
// Cross-origin CDN URLs fall back to same-origin compressed first, then same-origin original.
const COMPRESSED_RE=/^(?:(https?:\/\/[^/?#]+))?(?:\.|\/web\/editor)\/compressed\/(cjk\.ttc|cjk-serif\.otf|cjk-kai\.ttf|cjk-fangsong\.ttf)$/;
export async function fetchFontBytes(url,log=()=>{}){
 const match=COMPRESSED_RE.exec(url);
 const compressed=!!match;
 const crossOrigin=Boolean(match?.[1]);
 const fontName=match?.[2]??url.split('/').at(-1);
 const read=async(target,requireBrotli)=>{
  const response=await fetch(target);
  if(!response.ok||(requireBrotli&&response.headers.get('content-encoding')?.trim().toLowerCase()!=='br')){
   await response.body?.cancel().catch(()=>{});throw Error('FONT_RESPONSE_UNAVAILABLE');
  }
  return new Uint8Array(await (compressed?trackResourceResponse(response,fontName):response).arrayBuffer());
 };
 if(!compressed)return read(url,false);
 try{return await read(url,true)}catch{
  if(crossOrigin){
   log('Font CDN fallback: using same-origin compressed font');
   try{return await read('/web/editor/compressed/'+fontName,true)}catch{/* continue to original fallback */}
  }
  log('Font delivery fallback: using original font');
  const rawUrl=crossOrigin?'/web/editor/'+fontName:url.replace('/compressed/','/');
  try{return await read(rawUrl,false)}
  catch{throw Object.assign(Error('Required font could not load'),{code:'REQUIRED_FONT_UNAVAILABLE'})}
 }
}
