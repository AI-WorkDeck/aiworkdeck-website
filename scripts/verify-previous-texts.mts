/**
 * The texts that still apply to earlier international accounts are fixed copies and must not be edited.
 * Run with NEXT_PUBLIC_AWD_SITE=intl; no database or network IO.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { i18n } from '@/i18n-config';
import { PREVIOUS_COMPANY, PREVIOUS_VERSIONS, correctionsBlocks, previousNote, previousVersionOf } from '@/content/legal/previous-intl';
import { INTL_GONGFU_MOVE, SITE_ID } from '@/lib/site-config';
import { blanksIn, WAITING_INTL } from '@/content/legal/open-values';
import { versionLinks } from '@/content/legal/version-links';

const EXPECTED = {
    hk: { hash: 'fa2abce8c789144fb0ce124f638a572465043c01a58f4daacb5a9e0ee9ddc26b', operator: 'Zhen Shan Mei Grace Legacy Limited' },
    gongfu: { hash: 'd769557dd4d3064ca1ebd9c143cc76f64752630bec2e45b60a16b561a3ad3740', operator: 'BEIJING GONG FU INFORMATION TECHNOLOGY LIMITED' },
};
const US = 'Zhen Shan Mei Grace Legacy US Limited';
/** Names of the other operators; none may appear in a version. */
const OTHERS = { hk: /公富|Gong ?fu|US Limited/i, gongfu: /承澤|Legacy (US )?Limited/i };

for (const version of PREVIOUS_VERSIONS) {
    const dir = new URL(`../content/legal/previous-intl/${version}/`, import.meta.url);
    const files = fs.readdirSync(dir).sort();
    assert.deepEqual(files, i18n.locales.map(l => `${l}.json`).sort());
    const hash = crypto.createHash('sha256');
    for (const file of files) {
        const text = fs.readFileSync(new URL(file, dir), 'utf8');
        hash.update(text);
        assert.ok(text.includes(EXPECTED[version].operator) && !OTHERS[version].test(text), `${version} ${file}: names its own operator only`);
    }
    assert.equal(hash.digest('hex'), EXPECTED[version].hash, `${version}: the texts are unchanged`);
}
const PREVIOUS_LANGS = ['zh', 'en'] as const;
for (const lang of i18n.locales) {
    const shown = JSON.stringify([PREVIOUS_VERSIONS.map(v => correctionsBlocks(v, lang)), ...PREVIOUS_VERSIONS.map(v => previousNote(lang, v))]);
    assert.ok(!/undefined|\{\w+\}|内部|Internal/.test(shown) && shown.includes(US), `${lang}: every date is filled in and nothing internal is shown`);
    assert.ok(shown.includes(lang === 'zh' ? '自 2027 年 1 月 25 日 21:00（北京时间）起' : 'from 21:00 on 25 January 2027 (Beijing time)'), `${lang}: access logs from 30 days after the notice`);
    if (SITE_ID === 'intl') assert.equal(versionLinks('privacy', lang).length, 1, `${lang}: links on the privacy policy`);
}
// While Beijing Gongfu accounts cannot move, their corrections do not speak of a choice they do not have.
{
    const text = (v: 'hk' | 'gongfu') => JSON.stringify(PREVIOUS_LANGS.map(l => correctionsBlocks(v, l)));
    assert.ok(!/「同意换约」|"Agree to move/.test(text('gongfu')) && /「同意换约」/.test(text('hk')));
    INTL_GONGFU_MOVE.allowed = true;
    assert.equal(text('gongfu'), text('hk'));
    INTL_GONGFU_MOVE.allowed = false;
}
// Which version an earlier account is under: before midnight on 17 November 2026 in Beijing, or from then on.
assert.equal(previousVersionOf('2026-11-16T15:59:59.999Z'), 'hk');
assert.equal(previousVersionOf('2026-11-16T16:00:00.000Z'), 'gongfu');
for (const v of PREVIOUS_VERSIONS) assert.equal(PREVIOUS_COMPANY[v].en, EXPECTED[v].operator);
// What is still open shows in drafts only; a production build stops while anything is.
const open = [...WAITING_INTL, ...blanksIn(PREVIOUS_LANGS.map(l => correctionsBlocks('hk', l)))];
if (open.length) console.log(`still open: ${open.join(', ')}`);
console.log(`PASS previous texts (${SITE_ID}): ${PREVIOUS_VERSIONS.length} versions, ${i18n.locales.length} languages`);
