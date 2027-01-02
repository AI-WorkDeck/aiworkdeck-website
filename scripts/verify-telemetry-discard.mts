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
// The desktop groups token use by billing source. This is its body as serialized, including how it writes a zero cost.
const desktop = (tokens: string) => `{"installId":"${installId}","date":"2026-12-23","appVersion":"0.97.2","platform":"darwin-aarch64","counters":{"app.start":1,"ai.turn":2,"ai.turn.finished":2,"editor.action.agent":3,"file.changed":4},"byProvider":{"OPENROUTER":2},"byModel":{"deepseek/deepseek-v4":2},"byTool":{"read_document":3},"bySkill":{},"byMatterCategory":{"资本市场证券":1},"tokens":${tokens},"activeMinutes":12}`;
const grouped = '{"platform":{"promptTokens":1200,"completionTokens":300,"cost":0.012345},"estimate":{"promptTokens":0,"completionTokens":0,"cost":0E-6}}';
const stored = () => (getDb().prepare("SELECT payload FROM telemetry_rollup WHERE date = '2026-12-23'").get() as { payload: string } | undefined)?.payload;
assert.deepEqual(await post(rollup, desktop(grouped)), { status: 200, body: { ok: true } }, 'the desktop daily report is accepted');
assert.equal(stored(), intl ? undefined : desktop(grouped));
if (!intl) {
  const { summarizeTelemetry } = await import('../lib/telemetry-store');
  assert.equal(summarizeTelemetry('2026-12-23', '2026-12-23').totals.tokens, 1500);
}
// Reports that were accepted before still are: no use that day, plain numbers, no tokens field.
for (const ok of ['{}', '{"input":10,"output":5}']) assert.equal((await post(rollup, desktop(ok))).status, 200, ok);
await post(rollup, desktop(grouped));
const names = (n: number, value: string) => `{${Array.from({ length: n }, (_, i) => `"s${i}":${value}`).join(',')}}`;
for (const bad of [
  'null', '[]', '"1"', '{"platform":null}', '{"platform":[]}', '{"platform":"1"}',
  '{"platform":{"promptTokens":"1"}}', '{"platform":{"promptTokens":null}}', '{"platform":{"promptTokens":{"n":1}}}',
  '{"platform":{"promptTokens":-1}}', '{"platform":{"cost":1e999}}', '{"platform":{"promptTokens":1},"input":1}',
  names(17, '{"promptTokens":1}'), `{"platform":${names(17, '1')}}`,
  `{"${'s'.repeat(65)}":{"promptTokens":1}}`, `{"platform":{"${'s'.repeat(65)}":1}}`,
]) assert.equal((await post(rollup, desktop(bad))).status, intl ? 200 : 400, bad.slice(0, 80));
assert.equal(stored(), intl ? undefined : desktop(grouped), 'a refused report leaves the stored one alone');
// The public accounts page must not present install figures as current once the reports are discarded.
const page = fs.readFileSync(new URL('../app/[lang]/transparency/page.tsx', import.meta.url), 'utf8');
const gated = page.slice(page.indexOf('{!DISCARD_TELEMETRY && <>'), page.indexOf('</>}'));
assert.ok(gated.includes('live.installsTotal') && gated.includes('live.installsActive'));
assert.ok(page.includes('{DISCARD_TELEMETRY && <p') && page.includes('t.live.usageStatsStopped'));
console.log(`PASS telemetry (${SITE_ID}): ${intl ? 'accepted and discarded, nothing written' : 'stored as before'}`);
