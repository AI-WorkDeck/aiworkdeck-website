// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Platform AI charges exactly cost × margin: whole cents are taken, the fraction waits on the account (lib/ai-carry.ts).
 * Synthetic data, no network. Run from an empty directory; both sites (NEXT_PUBLIC_AWD_SITE=cn|intl).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Use a fresh temporary cwd');
globalThis.fetch = async () => { throw new Error('network is off'); };
fs.mkdirSync('data');
fs.writeFileSync('data/ai-config.json', JSON.stringify({ exchangeRateMode: 'manual', exchangeRate: 7.0521, marginMultiplier: 1.2 }));

const { MIGRATIONS, migrate, getDb, withTransaction } = await import('@/lib/db');
// ---- [1] migration: a version-62 database with rows of the old code ----
{
  const old = new Database('data/awd.db');
  migrate(old, MIGRATIONS.filter(m => m.version < 63));
  old.prepare("INSERT INTO wallet_ledger(userId,ts,kind,amountCents,balanceAfterCents) VALUES ('old','2026-12-01','ai_alloc',-1,99)").run();
  old.prepare("INSERT INTO credit_lots(userId,pool,originalCents,remainingCents,grantedAt,sourceKind) VALUES ('old','topup',100,99,'2026-12-01','recharge')").run();
  old.prepare(`INSERT INTO platform_ai_request(userId,requestId,payloadHash,state,model,reserveCents,reserveLedgerId,fundingJson,priceJson,thinking,exchangeRate,margin,createdAt,updatedAt,costCny,chargedCents,turnTag)
    VALUES ('old','old-1','h','settled','m',2,1,'{"periodId":null}','{}',0,7,1.2,'2026-12-01','2026-12-01',0.0001,1,'${'a'.repeat(32)}')`).run();
  old.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd,carryMicros) VALUES ('old','k1',1,'2026-12-01',0.5,5400),('old','k2',1,'2026-12-02',0,9200)").run();
  old.close();
}
const { grantCredits, getBalance } = await import('@/lib/credits');
const carry = await import('@/lib/ai-carry');
const { reserveCostCny, submitted, settleCostCny, pending, recoverPending, release, requestRow } = await import('@/lib/platform-ai/billing');
const { settleUsage } = await import('@/lib/ai-quota');
const { settleAiUsage } = await import('@/lib/ai-usage');
const { turnCost } = await import('@/lib/platform-ai/turn-cost');
const db = getDb();
const { dec, add, sub, mul, decString, ceilCents, displayCents, exactCents, addAiCharge, aiCarryAmount } = carry;

const stored = (u: string) => (db.prepare("SELECT carryCents FROM ai_charge_carry WHERE userId=? AND payer='wallet'").get(u) as { carryCents: string } | undefined)?.carryCents ?? '0';
const taken = (u: string) => (db.prepare(`SELECT COALESCE(SUM(-amountCents),0) n FROM wallet_ledger WHERE userId=? AND kind IN ('ai_alloc','service_spend','adjust')`).get(u) as { n: number }).n;
const user = (cents: number) => { const id = randomUUID(); if (cents) withTransaction(d => grantCredits(d, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' })); return id; };
/** taken + waiting == exact, less than one cent waiting, never ahead of exact */
function holds(u: string, exact: ReturnType<typeof dec>, why: string) {
  assert.equal(decString(add(taken(u), stored(u))), decString(exact), `${why}: taken + carried is the exact total`);
  assert.ok(Number(stored(u)) >= 0 && Number(stored(u)) < 1, `${why}: less than one cent waits`);
  assert.equal(taken(u), Number(decString(exact).split('.')[0]), `${why}: every whole cent is taken`);
}
let seed = 20261223; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

assert.equal((db.prepare('SELECT MAX(version) v FROM schema_version').get() as { v: number }).v, 70);
assert.equal(getBalance('old'), 99, 'migration moves no money');
assert.equal(turnCost('old', 'a'.repeat(32)).cents, 1, 'a turn settled by the old code still shows what it was charged');
assert.ok(Math.abs(aiCarryAmount('old') - 0.0146) < 1e-12, 'the account page keeps showing the remainder of old keys');
// Two old keys hold 0.54 + 0.92 cents. The next call takes no more than the old code would have for that call alone.
withTransaction(d => assert.equal(addAiCharge(d, 'old', dec('0.001')), 1));
assert.equal(stored('old'), '0.461');
assert.equal((db.prepare("SELECT SUM(carryMicros) n FROM openrouter_keys WHERE userId='old'").get() as { n: number }).n, 0, 'moved, not copied');
// Rolled back to the old code for a while: it adds to the key again. The next new charge picks that up once.
db.prepare("UPDATE openrouter_keys SET carryMicros=1000 WHERE orKeyHash='k2'").run();
withTransaction(d => assert.equal(addAiCharge(d, 'old', dec('0.039')), 0));
assert.equal(stored('old'), '0.6');
console.log('  OK  migration, old remainders, roll back and forward');

// ---- [2] decimals ----
assert.equal(decString(dec(1e-7)), '0.0000001'); assert.equal(decString(dec('2.50')), '2.5'); assert.equal(decString(dec(1.5e21)), '1500000000000000000000');
assert.equal(decString(mul(0.1, 3)), '0.3'); assert.equal(decString(add(0.1, 0.2)), '0.3'); assert.equal(decString(sub(0.3, 0.1)), '0.2');
assert.equal(decString(sub(1, 1.25)), '-0.25');
assert.deepEqual([0, '0.001', 1, '1.0001', 12].map(v => ceilCents(dec(v))), [0, 1, 1, 2, 12]);
assert.deepEqual([0, '0.001', '0.4', '1.4', '1.5', 12].map(v => displayCents(dec(v))), [0, 1, 1, 1, 2, 12]);
assert.throws(() => dec(NaN)); assert.throws(() => dec(Infinity)); assert.throws(() => addAiCharge(db, 'x', dec(1)), /inside withTransaction/);
// one hundred charges of exactly 0.01 cent are exactly one cent, taken on the hundredth
{ const u = user(0); const got = withTransaction(d => Array.from({ length: 100 }, () => addAiCharge(d, u, dec('0.01')))); assert.deepEqual([got.slice(0, 99).some(Boolean), got[99], stored(u)], [false, 1, '0']); }
// random charges against an independent integer total (1e-12 cents)
{
  const u = user(0); let total = BigInt(0), sum = 0; const U = BigInt(10) ** BigInt(12);
  withTransaction(d => {
    for (let i = 0; i < 20_000; i++) {
      const units = Math.floor(rnd() * (rnd() < 0.9 ? 1e9 : 5e12)), x = dec(`${units}e-12`), due = addAiCharge(d, u, x);
      assert.ok(due <= ceilCents(x), 'never more than the old rounding would have taken for this call');
      total += BigInt(units); sum += due;
      assert.equal(sum, Number(total / U), 'not ahead, not one cent behind');
    }
  });
}
console.log('  OK  exact decimals, 20,000 random charges');

// ---- [3] per-call settlement (China route; also paid Skills on both sites) ----
const open = (u: string, model = 'qwen-x', maxCny = 0.05) => { const id = randomUUID(); reserveCostCny(u, id, { id }, model, maxCny, {}); submitted(u, id); return id; };
{
  const u = user(5000); let exact = dec(0); const models = ['qwen3.8-max', 'qwen3.8-flash', 'deepseek-v4.1-flash-1017'];
  for (let round = 0; round < 150; round++) {
    // up to four calls in flight, settled in another order
    const ids = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => open(u, models[Math.floor(rnd() * 3)])).sort(() => rnd() - 0.5);
    for (const id of ids) {
      const how = rnd();
      if (how < 0.1) { release(u, id, true); release(u, id, true); continue; }
      const cost = Number((rnd() * (rnd() < 0.8 ? 0.003 : 0.05)).toFixed(8));
      settleCostCny(u, id, cost, {});
      const x = exactCents(cost, 1.2); exact = add(exact, x);
      if (how < 0.4) settleCostCny(u, id, cost, {}); // the same receipt twice
      assert.equal(requestRow(u, id)!.chargeExact, decString(x));
    }
  }
  holds(u, exact, 'mixed models, concurrent calls, repeats and rejections');
}
{ // a settlement that fails half way changes nothing; the retry charges once
  const u = user(100); let id = open(u); settleCostCny(u, id, 0.008, {}); // 0.96 fen waits
  id = open(u); const before = [getBalance(u), stored(u), taken(u)];
  db.exec(`CREATE TRIGGER boom BEFORE UPDATE OF state ON platform_ai_request WHEN NEW.state='settled' BEGIN SELECT RAISE(ABORT,'boom'); END;`);
  assert.throws(() => settleCostCny(u, id, 0.0025, {}), /boom/);
  assert.deepEqual([getBalance(u), stored(u), taken(u)], before, 'rolled back with the charge');
  db.exec('DROP TRIGGER boom');
  assert.equal(settleCostCny(u, id, 0.0025, {}).chargedCents, 1);
  holds(u, exactCents(0.0105, 1.2), 'after a failed settlement');
}
{ // unknown usage is refunded after 15 minutes; a late receipt is not charged and the waiting fraction is untouched
  const u = user(100); settleCostCny(u, open(u), 0.004, {});
  const id = open(u); pending(u, id); db.prepare('UPDATE platform_ai_request SET createdAt=? WHERE requestId=?').run(new Date(Date.now() - 16 * 60_000).toISOString(), id);
  recoverPending(); recoverPending();
  assert.throws(() => settleCostCny(u, id, 0.01, {}), /uncertain_request/);
  holds(u, exactCents(0.004, 1.2), 'refund'); assert.equal(getBalance(u), 100);
}
{ // almost empty: a hold of 1 fen is still needed, calls below one fen neither fail nor take anything until they add up
  const u = user(1);
  for (let i = 0; i < 4; i++) assert.equal(settleCostCny(u, open(u, 'm', 0.005), 0.002, {}).chargedCents, 0); // 4 x 0.24
  assert.equal(getBalance(u), 1);
  assert.equal(settleCostCny(u, open(u, 'm', 0.005), 0.002, {}).chargedCents, 1);
  assert.equal(getBalance(u), 0); assert.equal(stored(u), '0.2');
  assert.throws(() => open(u, 'm', 0.005), 'an empty balance still blocks the next call');
}
{ // the ceiling check is unchanged: a receipt above the hold stays pending and adds nothing
  const u = user(100), id = open(u, 'm', 0.01); assert.equal(requestRow(u, id)!.reserveCents, 2);
  assert.equal(settleCostCny(u, id, 0.02, {}).state, 'usage_pending'); assert.equal(stored(u), '0');
}
{ // points and Credits never share a remainder
  const u = user(0); withTransaction(d => { addAiCharge(d, u, dec('0.7'), 'bqt'); addAiCharge(d, u, dec('0.7')); assert.equal(addAiCharge(d, u, dec('0.4'), 'bqt'), 1); });
  assert.equal(stored(u), '0.7');
}
console.log('  OK  per-call settlement: concurrent, repeated, failed, refunded, almost empty');

// ---- [4] cumulative posting (OpenRouter keys) ----
{
  const u = user(2000);
  db.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,20,?,0)").run(u, `h-${u}`, new Date().toISOString());
  const row = () => db.prepare('SELECT * FROM openrouter_keys WHERE userId=?').get(u) as Parameters<typeof settleUsage>[0] & { settledUsageUsd: number };
  let usage = dec(0);
  for (let i = 0; i < 1500; i++) {
    usage = add(usage, (rnd() * (rnd() < 0.8 ? 0.0004 : 0.01)).toFixed(9));
    const now = carry.toNumber(usage), stale = row();
    settleUsage(stale, now, 1, 1.2);
    if (rnd() < 0.3) settleUsage(stale, now, 1, 1.2); // same reading again
    if (rnd() < 0.2) settleUsage(row(), now * 0.99, 1, 1.2); // OpenRouter answers with an older total
  }
  assert.equal(row().settledUsageUsd, carry.toNumber(usage), 'differences below 0.005 USD are counted too');
  holds(u, exactCents(usage, 1.2), 'cumulative posting');
  // a closed key of the China site keeps the small tail the old rule dropped
  const at = [taken(u), stored(u)]; settleUsage(row(), carry.toNumber(add(usage, 0.004)), 1, 1.2, undefined, true);
  assert.deepEqual([taken(u), stored(u)], at);
}
{ // more owed than the balance: down to zero, never below, shortfall recorded as before
  const u = user(3);
  db.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,20,?,0)").run(u, `h-${u}`, new Date().toISOString());
  const row = db.prepare('SELECT * FROM openrouter_keys WHERE userId=?').get(u) as Parameters<typeof settleUsage>[0];
  assert.equal(settleUsage(row, 0.1, 1, 1.2), 3); assert.equal(getBalance(u), 0); assert.equal(settleUsage(row, 0.1, 1, 1.2), 0);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action='ai_usage_shortfall' AND detail LIKE ?").get(`%${u}%`) as { n: number }).n, 1);
}
if (process.env.NEXT_PUBLIC_AWD_SITE === 'cn') { // China: closed OpenRouter keys. Late usage counts, except the small tail of keys closed before migration 63
  const { retireOpenRouter } = await import('@/lib/platform-ai/billing');
  const { __setFetchForTests } = await import('@/lib/openrouter-mgmt');
  process.env.OPENROUTER_PROVISIONING_KEY = 'synthetic'; let usage = 0.01;
  __setFetchForTests((async () => Response.json({ data: { hash: 'x', usage, limit: 1, disabled: true } })) as typeof fetch);
  for (const closedBefore of [false, true]) {
    const u = user(1000); usage = 0.01;
    db.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,1,?,0)").run(u, `r-${u}`, new Date().toISOString());
    await retireOpenRouter(u); const paid = () => Number(decString(add(taken(u), stored(u)))), first = paid(); assert.ok(first > 0);
    if (closedBefore) db.prepare("UPDATE openrouter_keys SET disabledAt='2026-11-01T00:00:00.000Z' WHERE userId=?").run(u);
    usage = 0.014; await retireOpenRouter(u, true);
    assert.equal(paid() > first, !closedBefore);
  }
}
console.log('  OK  cumulative posting');

// ---- [5] Skill drafting: same rule; the platform still pays a run the balance cannot cover ----
{
  const u = user(100), run = (costCny: number) => settleAiUsage({ userId: u, costUsd: 0, costCny, marginMultiplier: 1.2, model: 'm', service: 'skill_chat' });
  let exact = dec(0);
  for (let i = 0; i < 40; i++) { const c = Number((rnd() * 0.004).toFixed(7)), r = run(c); assert.equal(r.charged, true); assert.equal(r.costCents, 1, 'shown as the smallest amount, not as free'); exact = add(exact, exactCents(c, 1.2)); }
  holds(u, exact, 'skill runs');
  const poor = user(0), r = settleAiUsage({ userId: poor, costUsd: 0.001, model: 'm', service: 'skill_draft' });
  assert.deepEqual([r.charged, r.balanceCents, stored(poor)], [false, 0, '0'], 'on the house, nothing waits for a later top-up');
  assert.equal(settleAiUsage({ userId: u, costUsd: 0, model: 'm', service: 'skill_draft' }).costCents, 0);
}
console.log('  OK  Skill drafting');

// ---- [6] Web AI ----
{
  const store = await import('@/lib/web-ai/store');
  const { getExchangeRateInfo } = await import('@/lib/ai-config');
  const u = user(500), rate = getExchangeRateInfo().rate; let exact = dec(0);
  (await import('@/lib/web-ai/consent')).giveConsent(u);
  for (let i = 0; i < 30; i++) {
    const requestId = randomUUID(), costUsd = Number((rnd() * 0.0009).toFixed(8));
    const input = { requestId, mode: 'chat', language: 'en', message: 'x', history: [], document: { id: 'd', name: 'd', version: 1, text: 'x' } } as unknown as Parameters<typeof store.reserveRequest>[1];
    store.reserveRequest(u, input, rate, 1.2, new Date(Date.now() - (40 - i) * 61_000).toISOString());
    store.markSubmitted(u, requestId);
    const waive = i % 10 === 9, row = store.settleRequest(u, requestId, costUsd, waive); store.settleRequest(u, requestId, costUsd, waive);
    if (!waive) exact = add(exact, exactCents(costUsd, rate, 1.2));
    assert.equal((store.receipt(row) as { chargeExact?: number }).chargeExact, waive ? 0 : Number(decString(exactCents(costUsd, rate, 1.2))));
  }
  holds(u, exact, 'web AI');
}
console.log('  OK  Web AI');
console.log(`PASS verify-ai-carry (${process.env.NEXT_PUBLIC_AWD_SITE ?? 'default site'})`);
