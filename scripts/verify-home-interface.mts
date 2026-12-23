// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Small assets the pages expect by name, and the glass header's readability floor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { i18n } from '@/i18n-config';
import { EPISODES, posterThumbSrc } from '@/lib/videos';

for (const e of EPISODES) assert.ok(fs.existsSync(`public${posterThumbSrc(e.id)}`), `${e.id}: add an 800×450 cover at public${posterThumbSrc(e.id)}`);
for (const l of i18n.locales) assert.ok(fs.existsSync(`public/images/home/hero-phone-${l}.webp`), `${l}: phone close-up of the hero screenshot is missing`);

// Pine text over the darkest section needs at least 0.70 white in the glass to stay at 4.5:1.
const css = fs.readFileSync('app/glass-site.css', 'utf8');
const header = css.slice(css.indexOf('.site-shell [data-site-header] {')).split('}')[0];
const alphas = [...header.split('background:')[1].split(';')[0].matchAll(/,\s*(0?\.\d+)\)/g)].map(m => Number(m[1]));
assert.ok(alphas.length === 2 && alphas.every(a => a >= 0.7), `header glass too thin for dark sections: ${alphas}`);
assert.ok(!/\[data-site-header\] \{[^}]*background:/.test(fs.readFileSync('app/glass-home.css', 'utf8')), 'the home page must not set its own header background');
console.log('PASS home interface: video covers, phone hero crops, header glass floor');
