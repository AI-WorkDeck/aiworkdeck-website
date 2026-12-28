/**
 * Fast desktop quota reads (intl, 2026-12-08): /api/account/ai-usage answers within the read budget instead of
 * waiting for OpenRouter (~1 s per key read in production). /api/account/ai-key deliberately still waits for the
 * limit sync (desktop contract: never an older limit; 502 / 409), and only gains syncedAt.
 * - last sync fresh (<= maxAge): answer at once from it, background sync still runs
 * - otherwise: wait up to waitMs for a sync, then answer from the last known state (or local values)
 * - creditsCents is always the current local balance (a top-up shows at once); `syncedAt` added
 * - ai-key (new or existing key) waits for the sync as before; upstream errors keep their responses
 * - usage is still charged exactly once
 * Must run in an empty directory (data/awd.db is created in cwd):
 *   cd <empty dir> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-quota-fast-reads.mts
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import assert from 'assert';

const cwd = process.cwd();
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), 'run in an isolated directory');
process.env.NEXT_PUBLIC_AWD_SITE = 'intl';
delete process.env.OPENROUTER_PROVISIONING_KEY_RETIRED;
delete process.env.OPENROUTER_API_KEY;
process.env.AWD_KEY_ENCRYPTION_SECRET = 'fast-reads-secret';
fs.mkdirSync(path.join(cwd, 'data'), { recursive: true });
const [aId, bId, cId] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
fs.writeFileSync(path.join(cwd, 'data', 'users.json'), JSON.stringify(
  [aId, bId, cId].map((id, i) => ({ id, username: `fast-${i}`, email: `fast${i}@test.local`, passwordHash: 'x:y', displayName: `F${i}`, createdAt: new Date().toISOString() }))
));

const mgmt = await import('@/lib/openrouter-mgmt');
(await import('@/lib/fx-rate')).__setFxFetchForTests(async () => { throw new Error('fx offline'); });
const quota = await import('@/lib/ai-quota');
const { getAiSpendableBalance } = quota;
const { grantCredits } = await import('@/lib/credits');
const { getBalance } = await import('@/lib/wallet');
const { withTransaction } = await import('@/lib/db');
const { generateApiKey } = await import('@/lib/api-keys');
const { GET: aiUsageGET } = await import('@/app/api/account/ai-usage/route');
const { POST: aiKeyPOST } = await import('@/app/api/account/ai-key/route');
const { NextRequest } = await import('next/server');
const RATE = (await import('@/lib/ai-config')).getExchangeRateInfo().rate;
const MARGIN = (await import('@/lib/circle-firms')).getUserMarginMultiplier(aId);

// Fake OpenRouter: per-call delay, optional failure, per-hash remote state read when the request is sent.
let delayMs = 0;
let failGets = false;
const remote = new Map<string, { limit: number; usage: number }>();
let seq = 0;
mgmt.__setFetchForTests((async (input: any, init?: any) => {
  const method = (init?.method || 'GET').toUpperCase();
  const p = String(input).replace('https://openrouter.ai/api/v1', '');
  const hash = decodeURIComponent(p.slice(6));
  const seen = remote.get(hash) ? { ...remote.get(hash)! } : undefined;
  const fail = failGets && method === 'GET';
  await new Promise(r => setTimeout(r, delayMs));
  const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (fail) return json({ error: 'upstream down' }, 500);
  if (p === '/keys' && method === 'POST') {
    const h = `h${++seq}`;
    remote.set(h, { limit: JSON.parse(init.body).limit, usage: 0 });
    return json({ data: { hash: h, limit: remote.get(h)!.limit }, key: `sk-or-v1-${h}` });
  }
  if (seen && method === 'GET') return json({ data: { hash, limit: seen.limit, usage: seen.usage, limit_remaining: seen.limit - seen.usage, disabled: false } });
  if (remote.has(hash) && method === 'PATCH') {
    const b = JSON.parse(init.body);
    if (b.limit !== undefined) remote.get(hash)!.limit = b.limit;
    return json({ data: { hash } });
  }
  return json({ error: `unexpected ${method} ${p}` }, 500);
}) as typeof fetch);
process.env.OPENROUTER_PROVISIONING_KEY = 'mgmt-test-key';

const topUp = (userId: string, cents: number) => withTransaction(db => grantCredits(db, { userId, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
const keyOf = (userId: string) => generateApiKey(userId).key!.plaintextKey;
const req = (url: string, key: string, method = 'GET') =>
  new NextRequest(url, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` } });
const timed = async <T,>(f: () => Promise<T>) => { const t = performance.now(); const r = await f(); return { r, ms: Math.round(performance.now() - t) }; }; // performance.now: case H patches Date.now
const usage = async (key: string) => timed(async () => (await aiUsageGET(req('http://localhost/api/account/ai-usage', key))).json());
const aiKey = async (key: string) => timed(async () => { const res = await aiKeyPOST(req('http://localhost/api/account/ai-key', key, 'POST')); return { status: res.status, body: await res.json() }; });
const settle = () => new Promise(r => setTimeout(r, 2 * delayMs + 300)); // a sync = key read + limit PATCH
(quota as any).__setQuotaReadDefaultsForTests?.({ maxAgeMs: 60_000, waitMs: 400 });

// --- A: key created synchronously (unchanged), then fresh-cache reads answer at once ---
for (const id of [aId, bId, cId]) topUp(id, 10_000);
const kA = keyOf(aId), kB = keyOf(bId), kC = keyOf(cId);
delayMs = 600;
const created = await aiKey(kA);
assert.strictEqual(created.r.status, 200);
assert.ok(created.r.body.openrouterKey, 'new key handed out');
assert.ok(created.ms >= 600, `key creation still waits for OpenRouter (${created.ms} ms)`);
assert.ok(typeof created.r.body.syncedAt === 'string', 'syncedAt on a new key');
console.log('  OK  ai-key without a key waits for creation');

const bal0A = getBalance(aId);
remote.get('h1')!.usage = 1;
topUp(aId, 500); // the desktop must see a top-up at once
const fresh = await usage(kA);
assert.ok(fresh.ms < 200, `fresh cache answers at once (${fresh.ms} ms)`);
assert.strictEqual(fresh.r.usageAvailable, true);
assert.strictEqual(fresh.r.creditsCents, getAiSpendableBalance(aId), 'creditsCents = current local balance');
assert.ok(Date.parse(fresh.r.syncedAt) <= Date.now(), 'syncedAt of the cached read');
assert.strictEqual(fresh.r.usageUsd, 0, 'cached numbers until the background sync lands');
const k1 = await aiKey(kA);
assert.strictEqual(k1.r.status, 200);
assert.ok(k1.ms >= 600, `ai-key with a key still waits for the limit sync (${k1.ms} ms)`);
assert.ok(typeof k1.r.body.syncedAt === 'string');
await settle();
const after = await usage(kA);
assert.strictEqual(after.r.usageUsd, 1, 'background sync brought the new usage');
assert.ok(Date.parse(after.r.syncedAt) > Date.parse(fresh.r.syncedAt), 'syncedAt advanced');
console.log('  OK  fresh cache: immediate answer, local credits, background sync lands');

// --- B: stale cache + slow upstream: answer from last known state within the budget ---
(quota as any).__setQuotaReadDefaultsForTests?.({ maxAgeMs: 0 });
delayMs = 1_500;
await settle(); // let A's kicked background syncs finish
remote.get('h1')!.usage = 2;
const stale = await usage(kA);
assert.ok(stale.ms < 400 + 250, `stale + slow upstream answers within the budget (${stale.ms} ms)`);
assert.strictEqual(stale.r.usageAvailable, true);
assert.strictEqual(stale.r.usageUsd, 1, 'last known usage while the sync runs');
await settle(); await settle();
(quota as any).__setQuotaReadDefaultsForTests?.({ maxAgeMs: 60_000 });
assert.strictEqual((await usage(kA)).r.usageUsd, 2, 'slow sync still landed');
console.log('  OK  stale cache: answered within budget, slow sync lands later');

// --- C: stale cache + fast upstream: waits for the fresh read ---
await quota.syncAiQuota(aId); // drain: completes after every sync B left running or queued
(quota as any).__setQuotaReadDefaultsForTests?.({ maxAgeMs: 0, waitMs: 1_000 });
delayMs = 50;
await settle();
remote.get('h1')!.usage = 3;
const t0 = Date.now();
const quick = await usage(kA);
assert.strictEqual(quick.r.usageUsd, 3, 'fast sync answered fresh');
assert.ok(Date.parse(quick.r.syncedAt) >= t0, 'syncedAt is from this read');
console.log('  OK  stale cache + fast upstream: fresh answer');

// --- D: no sync yet for this user in this process + slow upstream: degraded shape, syncedAt null ---
(quota as any).__setQuotaReadDefaultsForTests?.({ maxAgeMs: 60_000, waitMs: 400 });
delayMs = 1_500;
const cold = await usage(kC);                     // C has credits but no key: the sync is creating it
assert.ok(cold.ms < 400 + 250, `no-state read answers within the budget (${cold.ms} ms)`);
assert.strictEqual(cold.r.usageAvailable, false);
assert.strictEqual(cold.r.syncedAt, null);
assert.strictEqual(cold.r.creditsCents, getAiSpendableBalance(cId), 'local credits still reported');
await settle();
const { getActiveKeyRow } = await import('@/lib/openrouter-keys');
assert.ok(getActiveKeyRow(cId), 'background sync created the key');
delayMs = 0;
const warm = await usage(kC);
assert.strictEqual(warm.r.usageAvailable, true);
assert.ok(typeof warm.r.syncedAt === 'string');
console.log('  OK  no sync yet: degraded within budget, key created in the background');

// --- E: upstream error within the budget keeps today's responses ---
(quota as any).__setQuotaReadDefaultsForTests?.({ maxAgeMs: 0, waitMs: 1_000 });
delayMs = 50; await aiKey(kB); failGets = true;
const bad = await usage(kB);
assert.strictEqual(bad.r.usageAvailable, false, `ai-usage degrades as before: ${JSON.stringify(bad.r).slice(0, 300)}`);
assert.strictEqual(bad.r.syncedAt, null);
const badKey = await aiKey(kB);
assert.strictEqual(badKey.r.status, 502, 'ai-key keeps 502 upstream_failed');
failGets = false;
console.log('  OK  upstream error within budget: same responses as before');

// --- F: money: A's usage 0 -> 3 USD charged exactly once despite all the overlapping reads ---
await settle();
// whole cents of an exact charge; the rest is carried (lib/ai-carry.ts)
const wholeCents = (usd: number, rate: number, margin: number) => Math.floor(usd * rate * margin * 100 + 1e-6);
const owed = wholeCents(3, RATE, MARGIN);
assert.strictEqual(bal0A + 500 - getBalance(aId), owed, `charged once: ${owed} cents`);
// --- H (dev-board#2138): production budget. A last sync minutes old answers at once (was: wait on OpenRouter
// after 60 s, ~1 s from SG); past 10 min the read waits for the fresh sync again. Money is unaffected (F above).
(quota as any).__resetQuotaReadDefaultsForTests();
await quota.syncAiQuota(aId);                       // fresh cache for A at real time
delayMs = 1_200;
const realNow = Date.now;
try {
  const base = realNow();
  Date.now = () => base + 5 * 60_000;               // 5 min later
  remote.get('h1')!.usage = 4;
  const minutes = await usage(kA);
  assert.ok(minutes.ms < 300, `5-min-old cache answers at once (${minutes.ms} ms)`);
  assert.strictEqual(minutes.r.usageUsd, 3, 'last known usage while the background sync runs');
  assert.strictEqual(minutes.r.creditsCents, getAiSpendableBalance(aId), 'credits are still the live local balance');
  Date.now = realNow; await settle(); await quota.syncAiQuota(aId);
  const base2 = realNow();
  Date.now = () => base2 + 11 * 60_000;            // 11 min later: past the window
  const old = await usage(kA);
  assert.ok(old.ms >= 1_000, `past 10 min the read waits for OpenRouter again (${old.ms} ms)`);
} finally { Date.now = realNow; }
await settle();
console.log('  OK  production budget: minutes-old cache answers at once; past 10 min waits for a fresh read');

// --- I: the stale read is display-only. Enforcement must keep calling syncAiQuota (fresh), never readAiQuota.
{
  const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const callers: string[] = [];
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(f); }
    else if (/\.(ts|tsx|mts)$/.test(e.name) && /\breadAiQuota\(/.test(fs.readFileSync(f, 'utf8'))) callers.push(path.relative(repo, f));
  } };
  walk(path.join(repo, 'app')); walk(path.join(repo, 'lib'));
  assert.deepStrictEqual(callers.sort(), ['app/api/account/ai-usage/route.ts', 'lib/ai-quota.ts'],
    `readAiQuota is display-only; a new caller must not enforce quota with a stale read: ${callers}`);
}
console.log('  OK  readAiQuota callers: ai-usage only (enforcement keeps syncAiQuota)');

// --- G (dev-board#2138): every ai-usage answer carries phase timings, no user data ---
for (const k of [kB]) {
  const res = await aiUsageGET(req('http://localhost/api/account/ai-usage', k));
  const st = res.headers.get('server-timing') || '';
  assert.match(st, /^auth;dur=[\d.]+, bqt;dur=[\d.]+, quota;dur=[\d.]+, (lag;dur=[\d.]+, )?total;dur=[\d.]+$/, `Server-Timing: ${st}`);
}
console.log('  OK  Server-Timing on ai-usage answers (auth / bqt / quota / lag / total)');
console.log('verify-quota-fast-reads: OK');
process.exit(0);
