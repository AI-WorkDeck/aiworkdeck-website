// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import JSZip from 'jszip';
// What a new export of an untouched document may differ in: when and by whom it was made, how often it was exported,
// how long it was open, the zoom on screen (dev-board#2794). Every other part and property counts as a change.
const VIEW={
 'docProps/core.xml':/<dcterms:modified\b[^>]*>[^<]*<\/dcterms:modified>|<cp:revision\b[^>]*>[^<]*<\/cp:revision>|<cp:lastModifiedBy\b[^>]*>[^<]*<\/cp:lastModifiedBy>/g,
 'docProps/app.xml':/<TotalTime>[^<]*<\/TotalTime>/g,
 'word/settings.xml':/(?<=<w:zoom\b[^>]*) w:percent="[^"]*"/g,
};
/** Whether two exports by the engine hold the same document. Anything unknown counts as different. */
export async function sameDocument(a,b){
 const [x,y]=await Promise.all([JSZip.loadAsync(a),JSZip.loadAsync(b)]),names=Object.keys(x.files);
 if(names.length!==Object.keys(y.files).length)return false;
 for(const name of names){
  if(!y.files[name])return false;
  if(VIEW[name]){const [p,q]=await Promise.all([x,y].map(async z=>(await z.files[name].async('string')).replace(VIEW[name],'')));if(p!==q)return false;continue}
  const [p,q]=await Promise.all([x,y].map(z=>z.files[name].async('uint8array')));
  if(p.length!==q.length||p.some((v,i)=>v!==q[i]))return false;
 }
 return true;
}
