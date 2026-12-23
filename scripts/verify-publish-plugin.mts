// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The maintainers' script publishes a plugin at the price it was given, in both spellings. Without a price an update keeps
 * the old one, 0 makes it free, and an argument it does not understand stops it before anything is stored.
 * Run it in an empty folder. The script itself runs as one bundled file, as on the server.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
assert.equal(fs.readdirSync(process.cwd()).length, 0, 'Run in a new empty temporary directory');
const built = spawnSync(path.join(REPO, 'node_modules/.bin/esbuild'), [path.join(REPO, 'scripts/publish-plugin.mts'), '--bundle', '--platform=node', '--format=cjs', `--tsconfig=${path.join(REPO, 'tsconfig.json')}`, `--outfile=${path.resolve('publish.cjs')}`, '--log-level=error'], { encoding: 'utf8' });
assert.equal(built.status, 0, built.stderr);
const env = { ...process.env, AWD_PLUGIN_SIGNING_KEY: String(crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })) };

let n = 0;
/** Runs the script on a new version of the plugin. */
function run(id: string, ...args: string[]) {
    const zip = new AdmZip();
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ id, name: id, version: `1.${++n}.0`, permissions: [], frontendEntry: 'web/index.html' })));
    zip.addFile('web/index.html', Buffer.from('<!doctype html><title>x</title>'));
    zip.writeZip('plugin.zip');
    const r = spawnSync(process.execPath, ['publish.cjs', ...args], { encoding: 'utf8', env });
    return { ok: r.status === 0, text: r.stdout + r.stderr };
}
type Stored = { id: string; version: string; status: string; priceCents?: number };
const stored = (): Stored[] => (fs.existsSync('data/plugins.json') ? JSON.parse(fs.readFileSync('data/plugins.json', 'utf8')) : []);
function publishes(id: string, price: number, ...args: string[]) {
    const r = run(id, ...args);
    assert.ok(r.ok, r.text);
    const last = stored().at(-1)!;
    assert.deepEqual([last.id, last.version, last.status, last.priceCents ?? 0], [id, `1.${n}.0`, 'approved', price], args.join(' '));
}

publishes('new', 0, 'plugin.zip');
publishes('sold', 456, 'plugin.zip', '--price-cents=456');
publishes('sold', 456, 'plugin.zip');
publishes('sold', 100, 'plugin.zip', '--price-cents', '100');
publishes('sold', 789, '--price-cents', '789', 'plugin.zip');
publishes('sold', 0, 'plugin.zip', '--price-cents', '0');
publishes('sold', 199900, 'plugin.zip', '--price-cents=199900');
publishes('sold', 0, 'plugin.zip', '--price-cents=0');
console.log('  OK   both spellings of the price, no price keeps the old one, 0 makes it free');

const before = JSON.stringify(stored());
for (const args of [['--price-cents'], ['--price-cents='], ['--price-cents', '--dry-run'], ['--price-cents=-5'], ['--price-cents', '-5'], ['--price-cents=1.5'], ['--price-cents=abc'], ['--price-cents=1e3'], ['--price-cents=199901'],
    ['--price-cents=5', '--price-cents=6'], ['--price', '100'], ['--price-cent=100'], ['-price-cents=100'], ['--dryrun'], ['100'], ['other.zip']]) {
    const r = run('sold', 'plugin.zip', ...args);
    assert.ok(!r.ok, `${args.join(' ')} is refused: ${r.text}`);
    assert.equal(JSON.stringify(stored()), before, `${args.join(' ')}: nothing is stored`);
}
assert.ok(!run('sold').ok, 'no file');
assert.equal(JSON.stringify(stored()), before);
console.log('  OK   unknown, incomplete and repeated arguments stop it before anything is stored');

assert.ok(run('trial', 'plugin.zip', '--dry-run', '--price-cents', '300').ok);
assert.deepEqual([stored().at(-1)!.status, stored().at(-1)!.priceCents], ['pending', 300]);
console.log('  OK   --dry-run stores it without publishing');
