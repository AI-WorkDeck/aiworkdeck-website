// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Text written by the AI, as a tree of [tag, attributes, ...children]; strings stay text. The page turns it into elements
// and text nodes, never into HTML source, so tags and scripts inside an answer are only ever shown.
const MAX_DEPTH=6,ITEM=/^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/,RULE=/^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const INLINE=/`([^`\n]{1,2000})`|!\[([^\]\n]{0,500})\]\([^()\s]{1,2000}\)|\[([^\]\n]{1,500})\]\(([^()\s]{1,2000})\)|\*\*([^\n]{1,2000}?)\*\*|(?<![\w*])\*([^*\s][^*\n]{0,1000})\*(?![\w*])|~~([^~\n]{1,1000})~~|(https?:\/\/[^\s<>"'`)\]，。；、）】》]{1,2000})/g;

const link=(href,...kids)=>['a',{href,target:'_blank',rel:'noopener noreferrer nofollow'},...kids];
function inline(text,depth=0){
 if(depth>MAX_DEPTH)return [text];
 const out=[];let at=0;
 for(const m of text.matchAll(INLINE)){
  if(m.index>at)out.push(text.slice(at,m.index));
  at=m.index+m[0].length;
  const [,code,alt,label,href,bold,italic,struck,url]=m;
  if(code!==undefined)out.push(['code',{},code]);
  else if(alt!==undefined)out.push(alt); // pictures are never fetched
  else if(label!==undefined)out.push(...(/^(?:https?:\/\/|mailto:)/i.test(href)?[link(href,...inline(label,MAX_DEPTH))]:inline(label,depth+1)));
  else if(bold!==undefined)out.push(['strong',{},...inline(bold,depth+1)]);
  else if(italic!==undefined)out.push(['em',{},...inline(italic,depth+1)]);
  else if(struck!==undefined)out.push(['s',{},...inline(struck,depth+1)]);
  else out.push(link(url,url));
 }
 if(at<text.length)out.push(text.slice(at));
 return out;
}
const lines=rows=>rows.flatMap((row,i)=>i?[['br',{}],...inline(row)]:inline(row));
const cells=row=>row.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(c=>c.trim().replaceAll('\\|','|'));
const isTable=(rows,i)=>rows[i].includes('|')&&/^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(rows[i+1]??'')&&rows[i+1].includes('-')&&rows[i+1].includes('|');
const startsBlock=(rows,i)=>/^\s*(?:```|~~~|#{1,6}\s|>)/.test(rows[i])||ITEM.test(rows[i])||RULE.test(rows[i])||isTable(rows,i);

export function markdown(source,depth=0){
 const rows=String(source??'').replaceAll('\r\n','\n').split('\n'),out=[];
 if(depth>MAX_DEPTH)return [['p',{},rows.join('\n')]];
 for(let i=0;i<rows.length;){
  const row=rows[i];
  if(!row.trim()){i++;continue}
  const fence=/^\s*(```+|~~~+)/.exec(row)?.[1];
  if(fence){
   const code=[];
   for(i++;i<rows.length&&!(rows[i].trim().startsWith(fence)&&!rows[i].trim().slice(fence.length).trim());i++)code.push(rows[i]);
   i++;out.push(['pre',{},['code',{},code.join('\n')]]);continue;
  }
  const heading=/^\s*(#{1,6})\s+(.*)$/.exec(row);
  if(heading){out.push([`h${Math.min(6,heading[1].length+2)}`,{},...inline(heading[2])]);i++;continue}
  if(RULE.test(row)){out.push(['hr',{}]);i++;continue}
  if(/^\s*>/.test(row)){
   const quoted=[];
   for(;i<rows.length&&/^\s*>/.test(rows[i]);i++)quoted.push(rows[i].replace(/^\s*> ?/,''));
   out.push(['blockquote',{},...markdown(quoted.join('\n'),depth+1)]);continue;
  }
  if(isTable(rows,i)){
   const head=cells(row),body=[];
   for(i+=2;i<rows.length&&rows[i].includes('|')&&rows[i].trim();i++)body.push(cells(rows[i]));
   out.push(['div',{class:'table'},['table',{},['thead',{},['tr',{},...head.map(c=>['th',{},...inline(c)])]],
    ['tbody',{},...body.map(r=>['tr',{},...head.map((_,k)=>['td',{},...inline(r[k]??'')])])]]]);continue;
  }
  const first=ITEM.exec(row);
  if(first){
   const ordered=first[2]!==undefined,indent=first[1].length,items=[];
   for(;i<rows.length;i++){
    const item=ITEM.exec(rows[i]);
    if(item&&item[1].length<=indent+1){if((item[2]!==undefined)!==ordered||item[1].length<indent)break;items.push([item[3]]);continue}
    const deeper=/^\s+/.exec(rows[i])?.[0].length>indent+1;
    if(!rows[i].trim()){const next=rows[i+1];if(next&&(/^\s+/.exec(next)?.[0].length>indent+1||ITEM.test(next))){items.at(-1).push('');continue}break}
    if(!deeper&&startsBlock(rows,i))break;
    items.at(-1).push(deeper?rows[i].slice(indent+2):rows[i]);
   }
   const list=items.map(item=>{const kids=markdown(item.join('\n'),depth+1);return ['li',{},...(kids[0]?.[0]==='p'?[...kids[0].slice(2),...kids.slice(1)]:kids)]});
   out.push([ordered?'ol':'ul',ordered&&first[2]!=='1'?{start:String(Number(first[2]))}:{},...list]);continue;
  }
  const text=[row.trim()];
  for(i++;i<rows.length&&rows[i].trim()&&!startsBlock(rows,i);i++)text.push(rows[i].trim());
  out.push(['p',{},...lines(text)]);
 }
 return out;
}
