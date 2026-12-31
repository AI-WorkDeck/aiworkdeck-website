// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs/promises';
import path from 'node:path';
import {CACHE,ROOT,deriveAsset,fetchAsset,validAsset} from './editor-assets.mjs';
const manifest=JSON.parse(await fs.readFile(path.join(ROOT,'asset-manifest.json'),'utf8'));
for(const [name,entry] of Object.entries(manifest.files)){
 const target=path.join(CACHE,name);
 let bytes=await fs.readFile(target).catch(()=>null);
 if(bytes&&validAsset(bytes,entry)){console.log('Verified cached '+name);continue}
 // CI puts the published engine files here first (.github/actions/editor-assets); soffice.js is served slightly changed.
 if(bytes&&entry.derive)bytes=await deriveAsset(name,entry,bytes).catch(()=>null);
 if(bytes&&validAsset(bytes,entry)){} // made from the published file already here
 else if(process.env.AWD_EDITOR_ASSETS_DIR)bytes=await fs.readFile(path.join(process.env.AWD_EDITOR_ASSETS_DIR,name));
 else{console.log('Fetching pinned '+name);bytes=await fetchAsset(name,entry)}
 if(!validAsset(bytes,entry))throw Error('Asset hash/size mismatch: '+name+'; do not publish mismatched engine assets');
 await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes);console.log('Prepared '+name);
}
