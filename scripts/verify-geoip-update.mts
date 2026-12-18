// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Item 302: the monthly GeoIP update script (scripts/update-geoip-db.mjs) and the stale-database alarm.
 * Local synthetic mmdb files only (--from-file); nothing is downloaded and no mail is sent.
 * Run in an empty directory: npm run test:geoip-update
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { countryMmdb, FIXTURE_NETWORKS } from './fixtures/mmdb-country-fixture';
assert.ok(!fs.existsSync('data') && !fs.existsSync('package.json'), 'Use a fresh temporary cwd');
for (const k of ['AI_REGION_COUNTRY_SOURCE', 'AI_REGION_GEOIP_DB', 'AWD_COST_ALERT_EMAIL', 'AWD_MAIL_RESEND_KEY', 'AWD_MAIL_FROM']) delete process.env[k];
Object.assign(process.env, { NEXT_PUBLIC_AWD_SITE: 'intl' });
fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/users.json', '[]');

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repo, 'scripts', 'update-geoip-db.mjs');
const DAY = 86_400_000;
const NOW = new Date('2026-12-17T12:00:00Z');
const db = path.resolve('data/geoip/dbip-country-lite.mmdb');
const built = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY);
// the reader is the same package the app and the script use
const { Reader } = createRequire(path.join(repo, 'package.json'))('mmdb-lib') as typeof import('mmdb-lib');
const buildEpochOf = (file: string) => new Reader(fs.readFileSync(file)).metadata.buildEpoch.toISOString().slice(0, 10);

/** Runs the script from the repo dir (as cron does from the site dir) against this temp database path. */
function run(...args: string[]) {
    const r = spawnSync(process.execPath, [script, ...args], {
        cwd: repo, encoding: 'utf8',
        env: { ...process.env, AI_REGION_GEOIP_DB: db, GEOIP_UPDATE_NOW: NOW.toISOString() },
    });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const write = (name: string, buf: Buffer) => { const f = path.resolve(name); fs.writeFileSync(f, buf); return f; };

let passed = 0;
const check = async (name: string, fn: () => unknown) => { await fn(); passed++; console.log('  PASS', name); };

await check('--check: missing database is an alarm (exit 2)', () => {
    const r = run('--check');
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /missing or unreadable/);
});
await check('installs a fresh gzipped file, then a newer one keeps the previous as .prev', () => {
    let r = run('--from-file', write('nov.mmdb.gz', zlib.gzipSync(countryMmdb(FIXTURE_NETWORKS, built(20)))));
    assert.equal(r.code, 0, r.out);
    assert.equal(buildEpochOf(db), built(20).toISOString().slice(0, 10));
    assert.ok(!fs.existsSync(`${db}.prev`));
    r = run('--from-file', write('dec.mmdb', countryMmdb(FIXTURE_NETWORKS, built(2))));
    assert.equal(r.code, 0, r.out);
    assert.equal(buildEpochOf(db), built(2).toISOString().slice(0, 10));
    assert.equal(buildEpochOf(`${db}.prev`), built(20).toISOString().slice(0, 10));
    assert.ok(!fs.existsSync(`${db}.new`));
    assert.equal(run('--check').code, 0);
});
await check('rejects a stale, older, garbage or non-country file and leaves the current one in place', () => {
    const before = fs.readFileSync(db);
    for (const [name, buf, why] of [
        ['stale.mmdb', countryMmdb(FIXTURE_NETWORKS, built(40)), /days old/],
        ['older.mmdb', countryMmdb(FIXTURE_NETWORKS, built(5)), /older database/],
        ['garbage.mmdb', Buffer.from('not a database'), /update failed/],
        ['empty-tree.mmdb', countryMmdb([['10.0.0.0/8', 'JP']], built(1)), /no country/],
    ] as [string, Buffer, RegExp][]) {
        const r = run('--from-file', write(name, buf));
        assert.equal(r.code, 1, `${name}: ${r.out}`);
        assert.match(r.out, why, name);
        assert.ok(fs.readFileSync(db).equals(before), `${name} must not replace the database`);
        assert.ok(!fs.existsSync(`${db}.new`));
    }
});
await check('--check flags a database older than 35 days (exit 2)', () => {
    fs.writeFileSync(db, countryMmdb(FIXTURE_NETWORKS, built(36)));
    const r = run('--check');
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /36 days old/);
    assert.doesNotMatch(r.out, /\d+\.\d+\.\d+\.\d+/, 'no address in the output');
});
await check('without --force, an installed file built this month is left alone (no download attempted)', () => {
    fs.writeFileSync(db, countryMmdb(FIXTURE_NETWORKS, new Date('2026-12-03T00:00:00Z')));
    const r = run();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /up to date/);
});

// ---------------- alarm (daily cost-ledger cron) ----------------
const { checkGeoipAlarm } = await import('@/lib/platform-ai/geoip-alert');
const { getDb } = await import('@/lib/db');
const sent: { subject: string; text: string }[] = [];
const fakeSend = (async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response('{}', { status: 200 });
}) as typeof fetch;
const env = (o: Record<string, string>) => ({ AI_REGION_GEOIP_DB: db, ...o });
const MAIL = { AWD_COST_ALERT_EMAIL: 'ops@test.local', AWD_MAIL_RESEND_KEY: 'synthetic-resend', AWD_MAIL_FROM: 'noreply@test.local' };

await check('alarm: off unless AI_REGION_COUNTRY_SOURCE=geoip; fresh database raises nothing', async () => {
    fs.writeFileSync(db, countryMmdb(FIXTURE_NETWORKS, built(36)));
    assert.equal((await checkGeoipAlarm(env(MAIL), NOW.getTime(), fakeSend)).alarm, false);
    fs.writeFileSync(db, countryMmdb(FIXTURE_NETWORKS, built(10)));
    const ok = await checkGeoipAlarm(env({ ...MAIL, AI_REGION_COUNTRY_SOURCE: 'geoip' }), NOW.getTime(), fakeSend);
    assert.equal(ok.alarm, false);
    assert.equal(sent.length, 0);
});
await check('alarm: >35 days mails the maintainer once per 72 h; missing file also alarms', async () => {
    fs.writeFileSync(db, countryMmdb(FIXTURE_NETWORKS, built(38)));
    const on = env({ ...MAIL, AI_REGION_COUNTRY_SOURCE: 'geoip' });
    const a = await checkGeoipAlarm(on, NOW.getTime(), fakeSend);
    assert.equal(a.alarm, true);
    assert.equal(a.status?.state, 'stale');
    assert.equal(a.mail.sent, true);
    assert.match(sent[0].text, /38 天/);
    const b = await checkGeoipAlarm(on, NOW.getTime() + 3_600_000, fakeSend);
    assert.equal(b.mail.reason, 'throttled');
    assert.equal(sent.length, 1);
    fs.rmSync(db);
    const c = await checkGeoipAlarm({ ...on }, NOW.getTime() + 73 * 3_600_000, fakeSend);
    assert.equal(c.status?.state, 'missing');
    assert.equal(c.mail.sent, true);
    assert.equal((getDb().prepare("SELECT COUNT(*) n FROM admin_audit WHERE action='geoip_alert_emailed'").get() as { n: number }).n, 2);
    const noMail = await checkGeoipAlarm(env({ AI_REGION_COUNTRY_SOURCE: 'geoip' }), NOW.getTime(), fakeSend);
    assert.equal(noMail.alarm, true);
    assert.equal(noMail.mail.reason, 'not_configured');
});

console.log(`PASS ${passed} geoip-update checks; synthetic data only`);
