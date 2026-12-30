// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The brand in the workbench: product name, name on tracked changes made by the AI, and colours.
import fs from 'node:fs/promises';
import path from 'node:path';

/** Written by `npm run brand` in the repo root; the published source archive has its own copy as brand.json. */
export async function readBrand(root){
 for(const file of ['../lib/brand-workbench.generated.json','brand.json'])try{return JSON.parse(await fs.readFile(path.resolve(root,file),'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
 throw Error('Brand values missing. Run "npm run brand" in the root folder of the website first.');
}
// The vendored editor files are hash-checked and stay as they are; their built copies get the brand's AI author.
const UPSTREAM_AUTHOR='AI WorkDeck'; // brand-ok: the text to replace
export const brandEditor=(code,brand)=>brand.aiAuthor===UPSTREAM_AUTHOR?code:code.split('\n').map(line=>/SPDX-|Copyright/.test(line)?line:line.replaceAll(UPSTREAM_AUTHOR,brand.aiAuthor.replace(/[\\'"`$]/g,'\\$&'))).join('\n');

/** Vite: gives src/main.js its values and puts another brand's colours after its own. */
export const brandPlugin=(brand)=>({name:'web-brand',enforce:'pre',
 resolveId:id=>id==='virtual:brand'?'\0brand':undefined,
 load:id=>id==='\0brand'?`export default ${JSON.stringify({name:brand.name,names:brand.names,locales:brand.locales,mark:brand.mark})}`:undefined,
 transform(code,id){if(/web-workbench\/src\/(?:style|remote\/remote)\.css$/.test(id)&&brand.colours)return code+`\n:root{${Object.entries(brand.colours).map(([k,v])=>`${k}:${v}`).join(';')}}\n`;if(/vendor\/core\/.*\.js$/.test(id))return brandEditor(code,brand);
  // Names of the browser database and of the account folders in it.
  if(!brand.isDefault&&/web-workbench\/src\/(storage|account-scope)\.js$/.test(id))return code.replaceAll(/ai-?workdeck/g,brand.id)},
 transformIndexHtml:html=>html.replace('%BRAND%',brand.name.replace(/[&<>]/g,c=>`&#${c.charCodeAt(0)};`)).replace('%THEME%',brand.colours?.['--accent-strong']??'#203f38')});
