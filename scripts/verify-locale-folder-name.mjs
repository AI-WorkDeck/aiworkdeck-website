// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// check-locales lets one folder name, 「_交付件」, stand in the 0.99.0 list of known issues of every language.
// The same name anywhere else, or any other Han text there, must still fail.
// In Arabic the name sits in a left-to-right isolate, or its underscore is drawn on the wrong side.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'locale-folder-name-'));
for (const dir of ['app', 'components', 'brand-assets', 'lib']) fs.symlinkSync(path.join(ROOT, dir), path.join(work, dir));

const dictionaries = path.join(ROOT, 'dictionaries');

/** Runs the check with `edit` applied to one language; the other dictionaries are links to the real ones. */
function check(locale, edit) {
    const dir = path.join(work, 'dictionaries');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    for (const name of fs.readdirSync(dictionaries)) {
        if (name !== `${locale}.json`) fs.symlinkSync(path.join(dictionaries, name), path.join(dir, name));
    }
    const file = path.join(dir, `${locale}.json`);
    const dict = JSON.parse(fs.readFileSync(path.join(dictionaries, `${locale}.json`), 'utf8'));
    edit(dict);
    fs.writeFileSync(file, JSON.stringify(dict));
    const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-locales.mjs')], { cwd: work, encoding: 'utf8' });
    return { ok: run.status === 0, errors: run.stderr.split('\n').filter((line) => line.startsWith('  - ')) };
}

try {
    // en and the other languages go through different code, so each case runs on both
    for (const locale of ['en', 'de', 'ar']) {
        const name = locale === 'ar' ? '\u2066_交付件\u2069' : '_交付件';
        const issue = (dict) => dict.updatesPage.release0990.knownIssues.items[0];

        const allowed = check(locale, (dict) => { issue(dict).what += ` ${name}`; });
        assert.ok(allowed.ok, `${locale}: the folder name is allowed in the known issues\n${allowed.errors.join('\n')}`);

        const elsewhere = check(locale, (dict) => { dict.updatesPage.release0990.items[0] += ` ${name}`; });
        assert.equal(elsewhere.errors.length, 1, `${locale}: the folder name elsewhere must fail`);
        assert.ok(elsewhere.errors[0].includes(`[${locale}-dict-cjk] updatesPage.release0990.items[0]`));

        const title = check(locale, (dict) => { dict.updatesPage.release0990.knownIssues.title += ` ${name}`; });
        assert.equal(title.errors.length, 1, `${locale}: the folder name in the known issues title must fail`);
        assert.ok(title.errors[0].includes(`[${locale}-dict-cjk] updatesPage.release0990.knownIssues.title`));

        const otherHan = check(locale, (dict) => { issue(dict).what += ` ${name} 底稿目录`; });
        assert.equal(otherHan.errors.length, 1, `${locale}: other Han text in the known issues must fail`);
        assert.ok(otherHan.errors[0].includes(`[${locale}-dict-cjk] updatesPage.release0990.knownIssues.items[0].what`));
    }

    const arabic = fs.readFileSync(path.join(dictionaries, 'ar.json'), 'utf8');
    assert.ok(arabic.includes('_交付件'), 'ar: the known issues name the folder');
    assert.ok(!arabic.replaceAll('\u2066_交付件\u2069', '').includes('_交付件'), 'ar: the folder name must be in a left-to-right isolate');

    console.log('PASS check-locales: only 「_交付件」, and only in the 0.99.0 list of known issues');
} finally {
    fs.rmSync(work, { recursive: true, force: true });
}
