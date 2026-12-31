// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes src/engine.js after a change to asset-manifest.json. npm run sync:core does this too.
import fs from 'node:fs/promises';
import {addressModule} from './published-names.mjs';
const root=new URL('../',import.meta.url);
await fs.writeFile(new URL('src/engine.js',root),addressModule(JSON.parse(await fs.readFile(new URL('asset-manifest.json',root),'utf8'))));
console.log('Wrote src/engine.js');
