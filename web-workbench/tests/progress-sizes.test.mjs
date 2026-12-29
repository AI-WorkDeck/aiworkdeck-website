// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {brotliCompressSync} from 'node:zlib';
import {PROGRESS_FONTS,resourceSizes} from '../scripts/progress-sizes.mjs';
test('build denominator derives from pinned decoded content and rejects changed cache bytes',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'awd-progress-pins-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));await fs.mkdir(path.join(dir,'lowa/v1'),{recursive:true});
 const manifest={engineVersion:'v1',files:{},encodings:{'soffice.wasm':'br','soffice.data':'br'}};
 for(const file of ['lowa/v1/soffice.wasm','lowa/v1/soffice.data',...PROGRESS_FONTS]){
  const bytes=file.startsWith('lowa/')?brotliCompressSync(Buffer.alloc(1024,1)):Buffer.alloc(10,1);
  await fs.writeFile(path.join(dir,file),bytes);manifest.files[file]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 }
 const sizes=await resourceSizes(dir,manifest);assert.equal(sizes['soffice.wasm'],1024);assert.equal(sizes['cjk-sans-faces.ttc'],10);assert.equal(Object.values(sizes).reduce((a,b)=>a+b),2088);
 await fs.writeFile(path.join(dir,'lowa/v1/soffice.wasm'),Buffer.alloc(manifest.files['lowa/v1/soffice.wasm'].bytes));
 await assert.rejects(resourceSizes(dir,manifest),/Resource pin mismatch/);
});
