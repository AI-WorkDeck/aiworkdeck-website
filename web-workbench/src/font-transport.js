// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {trackResourceResponse} from './load-progress.js';
// The release symlink can switch before the previous Next process restarts.
// During that window the new URL may be served without its Brotli header.
// Preserve full fonts via retained original URLs instead of passing encoded bytes to LO.
/** Thai, Khmer, Lao, Burmese, Arabic and Hindi: 353 KB together, so every boot loads them. Few documents need
    them, so a missing one is skipped instead of stopping the editor. */
export const SCRIPT_FONT_CATEGORIES=Object.freeze(['thai','thai-serif','khmer','lao','myanmar','arabic','devanagari']);
/** cjk-kai-<content id>.ttf (scripts/published-names.mjs) → cjk-kai.ttf */
const fontName=url=>url.split('/').at(-1).replace(/-[0-9a-f]{12}(?=\.\w+$)/,'');
const isScriptFont=url=>SCRIPT_FONT_CATEGORIES.some(c=>fontName(url)===`cjk-${c}.ttf`);
export async function fetchFontBytes(url,log=()=>{}){
 const compressed=/^(?:\.|\/web\/editor)\/compressed\/[\w.-]+$/.test(url);
 const read=async(target,requireBrotli)=>{
  const response=await fetch(target);
  if(!response.ok||(requireBrotli&&response.headers.get('content-encoding')?.trim().toLowerCase()!=='br')){
   await response.body?.cancel().catch(()=>{});throw Error('FONT_RESPONSE_UNAVAILABLE');
  }
  return new Uint8Array(await (compressed?trackResourceResponse(response,fontName(url)):response).arrayBuffer());
 };
 if(!compressed)return read(url,false);
 try{return await read(url,true)}catch{
  log('Font delivery fallback: using original font');
  try{return await read(url.replace('/compressed/','/'),false)}
  catch{if(isScriptFont(url))throw Error('FONT_RESPONSE_UNAVAILABLE');throw Object.assign(Error('Required font could not load'),{code:'REQUIRED_FONT_UNAVAILABLE'})}
 }
}
