/**
 * W21-post: intl per-request settlement against the fake OpenRouter (scripts/fake-openrouter.mjs). Synthetic data only.
 * Run from a fresh temporary cwd:
 *   cd "$(mktemp -d)" && NEXT_PUBLIC_AWD_SITE=intl npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-intl-per-request.mts
 * On cn it only checks that the route is absent.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startFakeOpenRouter } from './fake-openrouter.mjs';

assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Use a fresh temporary cwd');
const fake = await startFakeOpenRouter();
process.env.OPENROUTER_API_BASE = fake.base;
process.env.OPENROUTER_PROVISIONING_KEY = 'fake-management-key';
process.env.AWD_KEY_ENCRYPTION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.INTL_PER_REQUEST_SETTLE = '1';
fs.mkdirSync('data');
const A = crypto.randomUUID(), B = crypto.randomUUID(), now = new Date().toISOString();
fs.writeFileSync(path.join('data', 'users.json'), JSON.stringify([A, B].map((id, i) => ({ id, username: `pr-${i}`, email: `pr${i}@example.test`, passwordHash: 'x:y', displayName: `PR ${i}`, createdAt: now }))));

(await import('@/lib/fx-rate')).__setFxFetchForTests(async () => { throw new Error('offline'); });
const { SITE_ID } = await import('@/lib/site-config');
const route = await import('@/app/api/account/ai/v1/generations/route');
const turnRoute = await import('@/app/api/account/ai/turn-cost/route');
const tag = () => crypto.randomBytes(16).toString('hex');
const post = (token: string, body: unknown) => route.POST(new Request('https://www.workdeck.ai/api/account/ai/v1/generations', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

if (SITE_ID !== 'intl') {
  assert.equal((await post('x', {})).status, 404, 'cn: route absent');
  await fake.close();
  console.log('PASS W21-post (cn: route absent)');
  process.exit(0);
}

const { getDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { generateApiKey } = await import('@/lib/api-keys');
const { issueRuntimeToken } = await import('@/lib/platform-ai/auth');
const { syncAiQuota, withQuotaLock } = await import('@/lib/ai-quota');
const { settlePendingGenerationsLocked, __setBackstopLagForTests } = await import('@/lib/platform-ai/or-generations');
__setBackstopLagForTests(0); // [1]-[13] and [8]: immediate backstop; [14] runs the real 10-min lag
const { getUserMarginMultiplier } = await import('@/lib/circle-firms');
const { getExchangeRateInfo } = await import('@/lib/ai-config');

const accountKeys: Record<string, string> = {};
function setup(userId: string) {
  withTransaction(db => grantCredits(db, { userId, pool: 'topup', amountCents: 2000, ledgerKind: 'recharge' }));
  const k = generateApiKey(userId).key!.plaintextKey;
  accountKeys[userId] = k;
  return issueRuntimeToken(userId, new Request('https://www.workdeck.ai/x', { headers: { Authorization: `Bearer ${k}` } }));
}
const tA = setup(A), tB = setup(B);
await syncAiQuota(A); await syncAiQuota(B); // provisions one fake key each
const keyRow = (u: string) => getDb().prepare('SELECT * FROM openrouter_keys WHERE userId=? ORDER BY id DESC LIMIT 1').get(u) as any;
const kA = keyRow(A), kB = keyRow(B);
const margin = getUserMarginMultiplier(A), fx = getExchangeRateInfo().rate;
const micros = (usd: number) => Math.ceil(usd * margin * fx * 1e6 - 1e-6);
const gen = async (keyHash: string, costUsd: number, opts: { createdAt?: string; readyAfterMs?: number } = {}) =>
  (await (await fetch(fake.base.replace('/api/v1', '/__fake/generation'), { method: 'POST', body: JSON.stringify({ keyHash, costUsd, readyAfterMs: 0, ...opts }) })).json()).id as string;
const later = new Date(Date.now() + 10 * 60_000).toISOString(); // well after the last usage read (+5 min skew)
const settle = (u: string) => withQuotaLock(u, () => settlePendingGenerationsLocked(u));
const state = (id: string) => (getDb().prepare('SELECT state FROM or_generation WHERE genId=?').get(id) as any)?.state;
// AI charges below a cent wait on the account; what the next charge of `usd` takes in whole cents.
const carryCents = (u: string) => Number((getDb().prepare("SELECT carryCents FROM ai_charge_carry WHERE userId=? AND payer='wallet'").get(u) as any)?.carryCents ?? 0);
const due = (u: string, usd: number) => Math.floor(carryCents(u) + usd * fx * margin * 100 + 1e-9);
const perRequestCents = (u: string) => (getDb().prepare("SELECT COALESCE(SUM(-amountCents),0) n FROM wallet_ledger WHERE userId=? AND kind='ai_alloc' AND json_extract(meta,'$.phase')='per_request'").get(u) as any).n;

// [1] flag off -> 404; validation
process.env.INTL_PER_REQUEST_SETTLE = '0';
assert.equal((await post(tA, { turnTag: tag(), ids: ['gen-1'] })).status, 404, 'flag off: 404');
process.env.INTL_PER_REQUEST_SETTLE = '1';
assert.equal((await post('awdai_bad.sig', { turnTag: tag(), ids: ['gen-1'] })).status, 401);
for (const bad of [{ turnTag: 'x', ids: ['gen-1'] }, { turnTag: tag(), ids: [] }, { turnTag: tag(), ids: ['nope'] }, { turnTag: tag(), ids: Array.from({ length: 51 }, (_, i) => `gen-${i}`) }])
  assert.equal((await post(tA, bad)).status, 400, `rejects ${JSON.stringify(bad).slice(0, 40)}`);

// [2] happy path: two ready + one not ready yet; exact micros, carry, watermark
const T1 = tag();
const g1 = await gen(kA.orKeyHash, 0.0004, { createdAt: later }), g2 = await gen(kA.orKeyHash, 0.0003, { createdAt: later }), g3 = await gen(kA.orKeyHash, 0.0125, { createdAt: later, readyAfterMs: 60_000 });
const r = await post(tA, { turnTag: T1, ids: [g1, g2, g3] });
assert.equal(r.status, 202); assert.deepEqual((await r.json()).data, { accepted: 3, duplicate: 0, ignored: 0 });
const W0 = keyRow(A).settledUsageUsd, bal0 = getBalance(A);
const s1 = await settle(A);
assert.deepEqual([s1.settled, s1.pending], [2, 1]);
assert.deepEqual([state(g1), state(g2), state(g3)], ['settled', 'settled', 'pending']);
const m12 = micros(0.0004) + micros(0.0003);
const c12 = 0.0007 * fx * margin * 100;
assert.ok(Math.abs(keyRow(A).settledUsageUsd - (W0 + 0.0007)) < 1e-12, 'watermark advanced by the per-request cost');
assert.ok(Math.abs(carryCents(A) - c12 % 1) < 1e-9, 'remainder below a cent carried');
assert.equal(bal0 - getBalance(A), Math.floor(c12), 'only whole cents deducted');

// [3] duplicate report: idempotent, no extra charge; another account cannot take the id
assert.deepEqual((await (await post(tA, { turnTag: T1, ids: [g1] })).json()).data, { accepted: 0, duplicate: 1, ignored: 0 });
assert.deepEqual((await (await post(tB, { turnTag: tag(), ids: [g2] })).json()).data, { accepted: 0, duplicate: 0, ignored: 1 });

// [4] backstop never double-charges: unreported usage is charged once, per-request usage excluded
await fetch(fake.base.replace('/api/v1', '/__fake/usage'), { method: 'POST', body: JSON.stringify({ keyHash: kA.orKeyHash, usd: 0.02 }) });
const bal1 = getBalance(A), due4 = due(A, 0.02 + 0.0125);
const q1 = await syncAiQuota(A);
// Unreported 0.02 plus g3 (reported but not readable yet, so not excluded): charged once here, never the settled g1/g2.
assert.equal(q1.settledCents, due4, 'backstop excludes per-request usage');
assert.equal(bal1 - getBalance(A), q1.settledCents);

// [5] pending g3 becomes readable after that sync: it was inside the backstop's read -> covered, 0 extra
fake.gens.get(g3).readyAt = 0;
fake.gens.get(g3).created_at = new Date().toISOString();
const bal2 = getBalance(A); await settle(A);
assert.equal(state(g3), 'covered', 'already inside the aggregate watermark -> covered');
assert.equal(getBalance(A), bal2, 'covered costs nothing extra');

// [6] guard: B claims a fresh id minted on A's key (never reported by A). B's key has no unbilled usage -> rejected,
// and A still pays it through the backstop.
const foreign = await gen(kA.orKeyHash, 0.006, { createdAt: later }); // above the backstop's 0.005 USD epsilon
await post(tB, { turnTag: tag(), ids: [foreign] }); await settle(B);
assert.equal(state(foreign), 'rejected', 'cannot claim usage your own key did not incur');
const bal3 = getBalance(A), due6 = due(A, 0.006); const q2 = await syncAiQuota(A);
assert.equal(q2.settledCents, due6, 'true owner pays it via the backstop');
assert.equal(bal3 - getBalance(A), q2.settledCents);

// [7] turn-cost on intl: micro-USD sum of settled + covered; pending/rejected counted
const tc = await (await turnRoute.GET(new Request(`https://www.workdeck.ai/api/account/ai/turn-cost?tag=${T1}`, { headers: { Authorization: `Bearer ${tA}` } }))).json();
assert.equal(tc.data.micros, m12 + micros(0.0125)); assert.equal(tc.data.calls, 3); assert.equal(tc.data.pending, 0); assert.equal(tc.data.currency, 'USD');

const ctl = (p: string, body: unknown) => fetch(fake.base.replace('/api/v1', `/__fake/${p}`), { method: 'POST', body: JSON.stringify(body) });
const spentCents = (u: string) => (getDb().prepare("SELECT COALESCE(SUM(-amountCents),0) n FROM wallet_ledger WHERE userId=? AND kind='ai_alloc'").get(u) as any).n;
await syncAiQuota(A); await syncAiQuota(B);

// [9] clock skew: OpenRouter's created_at runs > 5 min ahead for a call the sync already charged. The guard refuses
// it (no unbilled usage left), so it is never charged twice.
const skewed = await gen(kA.orKeyHash, 0.25, { createdAt: later });
const before9 = spentCents(A), due9 = due(A, 0.25); await syncAiQuota(A); // backstop takes it before it is reported
await post(tA, { turnTag: tag(), ids: [skewed] }); await settle(A);
assert.equal(state(skewed), 'rejected', 'already charged by the backstop: the guard refuses a second charge');
assert.equal(spentCents(A) - before9, due9, 'charged exactly once');

// [10] B HAS unbilled usage and claims A's fresh id: B pays it early out of its own usage, A pays its own call via the
// backstop, and both totals equal their own usage (no one pays twice, no one escapes).
await ctl('usage', { keyHash: kB.orKeyHash, usd: 1.0 });
const stolen = await gen(kA.orKeyHash, 0.5, { createdAt: later });
const a10 = spentCents(A), b10 = spentCents(B), carryB = carryCents(B), due10 = due(A, 0.5);
await post(tB, { turnTag: tag(), ids: [stolen] }); await settle(B);
assert.equal(state(stolen), 'settled', "B's own unbilled usage covers the claim");
await syncAiQuota(A); await syncAiQuota(B);
assert.equal(spentCents(A) - a10, due10, 'A pays its 0.5 once, via the backstop');
const bExact = carryB + 1.0 * fx * margin * 100; // B's total in cents: whatever path, it must match 1.0 USD of usage
assert.ok(Math.abs(spentCents(B) - b10 + carryCents(B) - bExact) < 1e-9, `B charged for its own 1.0 only (${spentCents(B) - b10} vs ${bExact})`);

// [11] a provider failure inside the per-request settle never blocks the aggregate backstop
const late = await gen(kA.orKeyHash, 0.3, { createdAt: later });
await post(tA, { turnTag: tag(), ids: [late] });
await ctl('fail', { keyReads: 1 }); // the per-request step's key read fails; the backstop's read succeeds
const a11 = spentCents(A), due11 = due(A, 0.3); const q11 = await syncAiQuota(A);
assert.equal(q11.settledCents, due11, 'backstop still charged');
await settle(A);
assert.equal(state(late), 'rejected', 'absorbed by the backstop, never charged again');
assert.equal(spentCents(A) - a11, q11.settledCents);

// [12] flood: pending ids per account are capped
const flood = Array.from({ length: 50 }, (_, i) => `gen-flood-${i}`);
for (let i = 0; i < 4; i++) await post(tA, { turnTag: tag(), ids: flood.map(f => `${f}-${i}`) });
assert.equal((await post(tA, { turnTag: tag(), ids: ['gen-one-more'] })).status, 429, 'over MAX_PENDING -> 429');
getDb().prepare("DELETE FROM or_generation WHERE genId LIKE 'gen-flood-%'").run();

// [13] intl desktops on OpenRouter hold only the account key (awdk_): both routes accept it, scoped to its owner
const T13 = tag(), g13 = await gen(kA.orKeyHash, 0.0002, { createdAt: later });
const r13 = await post(accountKeys[A], { turnTag: T13, ids: [g13] });
assert.equal(r13.status, 202, 'account key accepted on POST');
assert.deepEqual((await r13.json()).data, { accepted: 1, duplicate: 0, ignored: 0 });
const tc13 = await (await turnRoute.GET(new Request(`https://www.workdeck.ai/api/account/ai/turn-cost?tag=${T13}`, { headers: { Authorization: `Bearer ${accountKeys[A]}` } }))).json();
assert.equal(tc13.data.calls, 1, 'account key accepted on turn-cost');
const tc13b = await (await turnRoute.GET(new Request(`https://www.workdeck.ai/api/account/ai/turn-cost?tag=${T13}`, { headers: { Authorization: `Bearer ${accountKeys[B]}` } }))).json();
assert.equal(tc13b.data.calls, 0, "another account's key sees nothing");
assert.equal((await post('awdk_not-a-real-key', { turnTag: tag(), ids: ['gen-x'] })).status, 401);
await settle(A);

// [8] exactly once overall: after a final sync the watermark equals the provider's usage
await syncAiQuota(A);
assert.ok(Math.abs(keyRow(A).settledUsageUsd - fake.keys.get(kA.orKeyHash).usage) < 1e-9, 'watermark == provider usage');
assert.ok(Math.abs(spentCents(A) + carryCents(A) - fake.keys.get(kA.orKeyHash).usage * fx * margin * 100) < 1e-6, 'taken + carried == provider usage x margin, exactly');

// [14] D36 staging finding: the desktop polls /ai-usage DURING a turn, before reporting. With the 10-min backstop lag
// those syncs must not absorb the turn, so every id settles per request and the ledger matches the footer exactly.
__setBackstopLagForTests(10 * 60_000);
// Steady state under the lag: the last backstop read is >= 10 min old (the lag-0 steps above just read moments ago).
getDb().prepare("UPDATE openrouter_keys SET usageReadAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-11 minutes') WHERE id=?").run(kA.id);
const T14 = tag(), now14 = () => new Date().toISOString();
const ids14 = [await gen(kA.orKeyHash, 0.00228551, { createdAt: now14() }), await gen(kA.orKeyHash, 0.00101065, { createdAt: now14() }), await gen(kA.orKeyHash, 0.0000112, { createdAt: now14() })];
const spent14 = spentCents(A), perReq14 = perRequestCents(A), carry14 = carryCents(A);
await syncAiQuota(A); await syncAiQuota(A); // polls during the turn
assert.equal(spentCents(A), spent14, 'lagged backstop charges nothing for the fresh turn');
await new Promise(r => setTimeout(r, 40)); // provider clock vs ours: created_at precedes the report
await post(tA, { turnTag: T14, ids: ids14 }); await settle(A);
assert.deepEqual(ids14.map(state), ['settled', 'settled', 'settled'], 'reported within the lag window -> per request');
const m14 = ids14.reduce((n, id) => n + (getDb().prepare('SELECT chargedMicros m FROM or_generation WHERE genId=?').get(id) as any).m, 0);
assert.ok(Math.abs(perRequestCents(A) - perReq14 + carryCents(A) - carry14 - (0.00228551 + 0.00101065 + 0.0000112) * fx * margin * 100) < 1e-9, 'ledger per_request + carry == exact charge');
const tc14 = (await (await turnRoute.GET(new Request(`https://www.workdeck.ai/api/account/ai/turn-cost?tag=${T14}`, { headers: { Authorization: `Bearer ${tA}` } }))).json()).data;
assert.equal(tc14.micros, m14); assert.notEqual(tc14.micros, Math.round(0.00330736 * 1e6), 'footer is the charged amount, never the raw provider cost');
// Aging: once the in-turn reads are older than the lag, the backstop sees no extra usage for those ids...
const age = () => getDb().prepare("UPDATE or_usage_snapshot SET readAt = strftime('%Y-%m-%dT%H:%M:%fZ', readAt, '-11 minutes') WHERE keyId=?").run(kA.id);
age(); const s14 = spentCents(A); await syncAiQuota(A);
assert.equal(spentCents(A), s14, 'aged reads include only usage already charged per request');
// ...and unreported usage (old desktop) is billed once its read ages past the lag.
await ctl('usage', { keyHash: kA.orKeyHash, usd: 0.0517 }); const due14 = due(A, 0.0517);
await syncAiQuota(A); assert.equal(spentCents(A), s14, 'not before the lag');
age(); const q14 = await syncAiQuota(A);
assert.equal(q14.settledCents, due14, 'unreported usage billed after the lag, once');
assert.ok(Math.abs(keyRow(A).settledUsageUsd - fake.keys.get(kA.orKeyHash).usage) < 1e-9, 'watermark == provider usage');

// [16] admin CostLedger summary agrees with the rows and the ledger
const { perRequestSettlementSummary } = await import('@/lib/platform-ai/or-generations');
const sum = perRequestSettlementSummary();
const cnt = (st: string) => (getDb().prepare('SELECT COUNT(*) n FROM or_generation WHERE state=?').get(st) as any).n;
assert.equal(sum.enabled, true);
for (const st of ['settled', 'covered', 'rejected', 'pending'] as const) assert.equal(sum.byState[st].calls, cnt(st), `summary ${st}`);
assert.equal(sum.ledgerCents.perRequest, perRequestCents(A) + perRequestCents(B), 'per-request ledger cents');
assert.ok(sum.ledgerCents.backstop > 0, 'backstop ledger cents present');
// [17] wallet carry line: what the account has not been charged yet
const { aiCarryAmount } = await import('@/lib/ai-carry');
assert.ok(Math.abs(aiCarryAmount(A) - carryCents(A) / 100) < 1e-12, 'carry line equals the account carry');

// [15] staging run 2: OpenRouter lagged ~4 min. Frequent desktop polls must not reject a readable-later id; it stays
// pending until older than the backstop lag + 5 min, then goes to the backstop.
const slow = await gen(kA.orKeyHash, 0.0009, { createdAt: now14(), readyAfterMs: 10 * 60_000 });
await post(tA, { turnTag: tag(), ids: [slow] });
for (let i = 0; i < 12; i++) await settle(A);
assert.equal(state(slow), 'pending', 'many failed lookups during a provider lag: still pending');
getDb().prepare("UPDATE or_generation SET reportedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 minutes') WHERE genId=?").run(slow);
await settle(A);
assert.equal(state(slow), 'rejected', 'older than lag + 5 min: left to the backstop');
// [18] both routes interleaved at random on one key, with duplicate reports and repeated syncs: after every step
// taken + carried == what the watermark covers, and at the end that is the provider's usage. Never double, never lost.
__setBackstopLagForTests(0);
await syncAiQuota(A);
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
for (let i = 0; i < 80; i++) {
  const usd = Number((rnd() * (rnd() < 0.7 ? 0.0009 : 0.02)).toFixed(9)), kind = rnd();
  if (kind < 0.45) await ctl('usage', { keyHash: kA.orKeyHash, usd });
  else {
    const id = await gen(kA.orKeyHash, usd, { createdAt: rnd() < 0.5 ? later : new Date().toISOString() }), body = { turnTag: tag(), ids: [id] };
    await post(tA, body); if (rnd() < 0.5) await post(tA, body);
    if (rnd() < 0.6) await Promise.all([settle(A), settle(A)]);
  }
  if (rnd() < 0.4) await Promise.all([syncAiQuota(A), syncAiQuota(A)]);
  const covered = keyRow(A).settledUsageUsd * fx * margin * 100;
  assert.ok(Math.abs(spentCents(A) + carryCents(A) - covered) < 1e-6, `step ${i}: taken + carried == covered usage`);
  assert.ok(carryCents(A) >= 0 && carryCents(A) < 1, 'less than one cent waits');
}
await syncAiQuota(A);
assert.equal(spentCents(A), Math.floor(fake.keys.get(kA.orKeyHash).usage * fx * margin * 100 + 1e-9), 'whole cents of provider usage x margin');
await fake.close();
console.log('PASS W21-post intl per-request settlement: flag, validation, carry, idempotency, backstop split, covered, guard, turn-cost');
process.exit(0);
