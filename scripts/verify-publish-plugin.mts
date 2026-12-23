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
const built = spawnSync(path.join(REPO, 'node_modules/.bin/esbuild'), [path.join(REPO, 'scripts/publish-plugin.mts'), '--bundle', '--external:better-sqlite3', '--platform=node', '--format=cjs', `--tsconfig=${path.join(REPO, 'tsconfig.json')}`, `--outfile=${path.resolve('publish.cjs')}`, '--log-level=error'], { encoding: 'utf8' });
assert.equal(built.status, 0, built.stderr);
const env: NodeJS.ProcessEnv = { ...process.env, NODE_PATH: path.join(REPO, 'node_modules'), AWD_PLUGIN_SIGNING_KEY: String(crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })) };

let n = 0;
/** Runs the script on a new version of the plugin. */
function run(id: string, ...args: string[]) { return runWith(env, id, ...args); }
function runWith(settings: NodeJS.ProcessEnv, id: string, ...args: string[]) {
    const zip = new AdmZip();
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ id, name: id, version: `1.${++n}.0`, permissions: [], frontendEntry: 'web/index.html' })));
    zip.addFile('web/index.html', Buffer.from('<!doctype html><title>x</title>'));
    zip.writeZip('plugin.zip');
    const r = spawnSync(process.execPath, ['publish.cjs', ...args], { encoding: 'utf8', env: settings });
    return { ok: r.status === 0, status: r.status, text: r.stdout + r.stderr };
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

// A version that nobody could buy does not decide the price of the next one.
const { NextRequest } = await import('next/server');
const { GET } = await import('@/app/api/registry/plugins/route');
const listed = async (id: string) => ((await (await GET(new NextRequest('https://www.example.org/api/registry/plugins'))).json()) as Stored[]).find(p => p.id === id)?.priceCents;
const noKey = { ...env, AWD_PLUGIN_SIGNING_KEY: '' };
publishes('kept', 456, 'plugin.zip', '--price-cents', '456');
for (const price of ['0', '789']) {
    assert.ok(run('kept', 'plugin.zip', '--dry-run', '--price-cents', price).ok);
    assert.equal(await listed('kept'), 456);
    publishes('kept', 456, 'plugin.zip'); assert.equal(await listed('kept'), 456, `after a dry run at ${price}`);
    assert.equal(runWith(noKey, 'kept', 'plugin.zip', '--price-cents', price).status, 3, 'the approval fails');
    assert.equal(stored().at(-1)!.status, 'pending');
    publishes('kept', 456, 'plugin.zip'); assert.equal(await listed('kept'), 456, `after a failed approval at ${price}`);
}
assert.ok(run('first', 'plugin.zip', '--dry-run', '--price-cents', '300').ok);
publishes('first', 0, 'plugin.zip');
publishes('kept', 0, 'plugin.zip', '--price-cents', '0'); publishes('kept', 0, 'plugin.zip');
console.log('  OK   dry runs and failed approvals do not change the price; never approved before -> free');

// Updates that users send in follow the same rule. Without an approved version the price of the last submission stays, as the form says.
const { submitPlugin } = await import('@/lib/plugins-store');
/** Stored versions as [status, price, was published once]; the price that the next version without a price gets. */
const next = (id: string, ...versions: [string, number, boolean?][]) => {
    const zip = new AdmZip('plugin.zip');
    const manifest = JSON.parse(zip.readAsText('manifest.json'));
    const list = stored();
    versions.forEach(([status, priceCents, published], i) => list.push({ ...list[0], id, version: `1.${i}.0`, authorId: 'user', status, priceCents, publishedAt: published || status === 'approved' ? '2026-01-01T00:00:00.000Z' : undefined } as Stored));
    fs.writeFileSync('data/plugins.json', JSON.stringify(list));
    zip.updateFile('manifest.json', Buffer.from(JSON.stringify({ ...manifest, id, version: '2.0.0' })));
    const { plugin, error } = submitPlugin(zip.toBuffer(), { id: 'user', username: 'user' });
    assert.ok(plugin, error);
    return plugin.priceCents ?? 0;
};
assert.equal(next('u-rejected', ['approved', 456], ['rejected', 0]), 456);
assert.equal(next('u-pending', ['approved', 456], ['pending', 789]), 456);
assert.equal(next('u-new', ['rejected', 100], ['pending', 200]), 200, 'nothing approved yet');
assert.equal(next('u-revoked', ['revoked', 456, true], ['pending', 0]), 456, 'withdrawn, but it was sold at this price');
assert.equal(next('u-older', ['approved', 100], ['revoked', 200, true]), 100, 'what the shop shows today');
console.log('  OK   updates of users: the approved price, else the last submission');
