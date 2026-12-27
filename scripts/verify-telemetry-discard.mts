/**
 * International site: both usage-report endpoints answer success and write nothing. Mainland: unchanged.
 * Run in an empty directory, once with NEXT_PUBLIC_AWD_SITE=cn and once with intl.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NextRequest } from 'next/server';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const { SITE_ID } = await import('../lib/site-config');
const { getDb } = await import('../lib/db');
const rollup = (await import('../app/api/telemetry/rollup/route')).POST;
const events = (await import('../app/api/telemetry/events/route')).POST;
const intl = SITE_ID === 'intl';
const installId = '00000000-0000-4000-8000-000000000001';
const post = async (handler: (r: NextRequest) => Promise<Response>, body: string) => {
  const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { 'x-real-ip': '192.0.2.83' }, body }));
  return { status: res.status, body: await res.json() };
};
const rows = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

const day = await post(rollup, JSON.stringify({ installId, date: '2026-12-22', appVersion: '0.97.2', platform: 'mac', counters: { 'app.start': 1 } }));
const batch = await post(events, JSON.stringify({ installId, events: [{ ts: '2026-12-22T00:00:00Z', eventName: 'app.start' }] }));
assert.deepEqual(day, { status: 200, body: { ok: true } });
assert.deepEqual(batch, { status: 200, body: { ok: true, accepted: intl ? 0 : 1 } });
assert.equal(rows('telemetry_rollup'), intl ? 0 : 1);
assert.equal(rows('telemetry_event'), intl ? 0 : 1);
// A malformed report must not turn into an error on the international site either: errors make the app resend.
assert.equal((await post(rollup, 'not json')).status, intl ? 200 : 400);
assert.equal((await post(events, 'not json')).status, intl ? 200 : 400);
// The public accounts page must not present install figures as current once the reports are discarded.
const page = fs.readFileSync(new URL('../app/[lang]/transparency/page.tsx', import.meta.url), 'utf8');
const gated = page.slice(page.indexOf('{!DISCARD_TELEMETRY && <>'), page.indexOf('</>}'));
assert.ok(gated.includes('live.installsTotal') && gated.includes('live.installsActive'));
assert.ok(page.includes('{DISCARD_TELEMETRY && <p') && page.includes('t.live.usageStatsStopped'));
console.log(`PASS telemetry (${SITE_ID}): ${intl ? 'accepted and discarded, nothing written' : 'stored as before'}`);
