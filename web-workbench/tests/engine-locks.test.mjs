// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {ENGINE_LOCKS} from './engine-locks.mjs';

test('the lock addresses belong to the pinned engine; a new engine must be read and checked again',async()=>{
 const {files}=JSON.parse(await fs.readFile(new URL('../asset-manifest.json',import.meta.url),'utf8'));
 const engines=Object.keys(files).filter(name=>name.endsWith('/soffice.wasm'));
 assert.equal(engines.length,1);
 assert.equal(files[engines[0]].sha256,ENGINE_LOCKS.wasm,'soffice.wasm changed: follow the steps in tests/engine-locks.mjs');
});
