// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {guardEvents,QUEUE_FLAG} from '../src/event-guard.js';

const at=QUEUE_FLAG.address/4;
test('the queue flag is set only while an event is being sent',()=>{
 const seen=[],engine={HEAP32:new Int32Array(at+1),__emscripten_run_callback_on_thread:(...a)=>{seen.push([engine.HEAP32[at],...a]);if(a[0]==='bad')throw Error('sender failed')}};
 guardEvents(engine);
 engine.__emscripten_run_callback_on_thread(1,2,3,4,5);
 assert.deepEqual(seen,[[1,1,2,3,4,5]]);assert.equal(engine.HEAP32[at],0);
 assert.throws(()=>engine.__emscripten_run_callback_on_thread('bad'),/sender failed/);assert.equal(engine.HEAP32[at],0);
 engine.HEAP32[at]=1;engine.__emscripten_run_callback_on_thread(1);assert.equal(engine.HEAP32[at],1,'a flag the engine set stays set');
});
test('the flag address belongs to the pinned engine; a new engine needs a new address',async()=>{
 const {files}=JSON.parse(await fs.readFile(new URL('../asset-manifest.json',import.meta.url),'utf8'));
 assert.equal(files['lowa/soffice.wasm'].sha256,QUEUE_FLAG.wasm);
});
test('an engine without the expected sender is refused',()=>assert.throws(()=>guardEvents({}),/pinned engine event sender/));
