// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Exact unit prices of fixed-price services, the price migrations (64, 66) and the web search correction. Synthetic data, no network. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Use a fresh temporary cwd');
globalThis.fetch = async () => { throw new Error('network is off'); };
fs.mkdirSync('data');
process.env.AWD_TRANSFER_BILLING_SECRET = 'synthetic-secret';
fs.writeFileSync('data/users.json', JSON.stringify([{ id: 'xfer', username: 'xfer', email: 'xfer@example.invalid', passwordHash: 'x:y', displayName: 'x', createdAt: new Date().toISOString() }]));
const { getDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { listLedger } = await import('@/lib/wallet');
const { add, sub, dec, decString, mul, addAiCharge, reverseAiCharge, aiCarryAmount } = await import('@/lib/ai-carry');
const { listPricing, findPricing, upsertPricing, creditsFor, exactUnitPrice } = await import('@/lib/gateway/pricing');
const { chargeAfterSuccess, refundCharge, openHold, settleHold } = await import('@/lib/gateway/spend');
const { monthlyUsageByService } = await import('@/lib/gateway/usage');
const { gatewayCostWindow } = await import('@/lib/cost-ledger');
const { applyServicePrices, newCost, PRICE_CHANGES, SPEECH_CORRECTION } = await import('@/lib/gateway/price-migration');
const { chargeTransfer, refundTransfer } = await import('@/lib/gateway/spend');
const { getRefundableCents, InsufficientCreditsError } = await import('@/lib/credits');
const { SITE_ID } = await import('@/lib/site-config');
const db = getDb();
const user = (cents: number) => { const id = randomUUID(); withTransaction(d => grantCredits(d, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' })); return id; };
const carry = (u: string) => (db.prepare("SELECT carryCents c FROM ai_charge_carry WHERE userId=? AND payer='wallet'").get(u) as { c: string } | undefined)?.c ?? '0';
const set = (service: string, op: string, cost: number, exactPrice?: boolean) => { const r = findPricing(service, op)!; return upsertPricing({ service, op, unit: r.unit, costCentsPerUnit: cost, marginMultiplier: r.marginMultiplier, maxUnitsPerCall: r.maxUnitsPerCall, enabled: r.enabled, exactPrice }); };

// [1] the migration: every row before and after, guarded, once
type P = [string, string, number, number, boolean];
const table = (d = db): P[] => (d.prepare('SELECT service,op,costCentsPerUnit c,creditsPerUnit p,exactPrice e FROM service_pricing ORDER BY service,op').all() as { service: string; op: string; c: number; p: number; e: number }[]).map(r => [r.service, r.op, r.c, r.p, r.e === 1]);
const OLD: P[] = [['asr', 'transcribe', 2, 3, false], ['ocr', 'recognize', 8.25, 10, false], ['pkulaw', '*', 50, 60, false], ['qichacha', '*', 50, 60, false], ['qichacha', 'eci_info', 100, 120, false], ['search', 'web', 3.6, 5, false], ['transfer', 'relay', 50, 60, false], ['tushare', 'query', 2, 3, false]];
const NEW: Record<string, P[]> = {
  cn: OLD.map(r => r[0] === 'ocr' ? ['ocr', 'recognize', 22.5, 27, true] : r[0] === 'qichacha' && r[1] === '*' ? ['qichacha', '*', 10, 12, true] : r[0] === 'search' ? ['search', 'web', 3.6, 5, true] : r[0] === 'asr' ? ['asr', 'transcribe', 1.64, 2, true] : r[1] === 'eci_info' ? ['qichacha', 'eci_info', 200, 240, true] : r[0] === 'transfer' ? ['transfer', 'relay', 50, 60, true] : r) as P[],
  intl: [['asr', 'transcribe', 0.244557, 1, true], ['ocr', 'recognize', 3.355204, 5, true], ['pkulaw', '*', 7.45601, 9, true], ['qichacha', '*', 1.491202, 2, true], ['qichacha', 'eci_info', 29.824038, 36, true], ['search', 'web', 0.536833, 1, true], ['transfer', 'relay', 7.45601, 9, true], ['tushare', 'query', 0.3728, 1, true]],
};
for (const site of ['cn', 'intl']) {
  NEW[site] = NEW[site].map(r => r[0] === 'pkulaw' ? ['pkulaw', '*', site === 'cn' ? 37.5 : 5.592007, site === 'cn' ? 45 : 7, true] : r[0] === 'tushare' ? ['tushare', 'query', 0, 0, true] : r) as P[];
  for (const op of ['get_article', 'get_law_item_content', 'get_law_list']) NEW[site].push(['pkulaw', op, site === 'cn' ? 7.5 : 1.118401, site === 'cn' ? 9 : 2, true]);
  for (const op of ['search_tenders', 'get_tender_detail']) NEW[site].push(['qichacha', op, site === 'cn' ? 30 : 4.473606, site === 'cn' ? 36 : 6, true]);
  NEW[site].sort((a,b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
}
assert.deepEqual(table(), NEW[SITE_ID]);
{
  const { MIGRATIONS, migrate } = await import('@/lib/db'), { default: Database } = await import('better-sqlite3');
  const old = new Database(':memory:'); migrate(old, MIGRATIONS.filter(m => m.version < 64));
  assert.deepEqual((old.prepare('SELECT service,op,costCentsPerUnit c,creditsPerUnit p FROM service_pricing ORDER BY service,op').all() as { service: string; op: string; c: number; p: number }[]).map(r => [r.service, r.op, r.c, r.p]), OLD.map(r => r.slice(0, 4)));
  old.prepare("UPDATE service_pricing SET costCentsPerUnit=4, creditsPerUnit=5 WHERE service='search'").run(); // edited by a person: same price, other cost
  migrate(old); migrate(old);
  assert.deepEqual(table(old).find(r => r[0] === 'search'), ['search', 'web', 4, 5, false], 'an edited row is left alone');
  const log = old.prepare("SELECT detail FROM admin_audit WHERE action='service_pricing_update'").all() as { detail: string }[];
  assert.equal(log.length, PRICE_CHANGES[SITE_ID].length + 10 + (SITE_ID === 'cn' ? 1 : 0), 'one log line per row, once, one for the speech correction, and in China one for file transfer'); assert.equal(log.filter(l => JSON.parse(l.detail).skipped).length, 1);
  const again = table(); applyServicePrices(db, SITE_ID); assert.deepEqual(table().filter(r => r[0] !== 'search'), again.filter(r => r[0] !== 'search'), 'running it again changes no converted row');
  // 66 lands after higher numbers, as on both live sites: only what 64 wrote is corrected; a speech row edited in between stays, and that is logged
  const live = new Database(':memory:'); migrate(live, MIGRATIONS.filter(m => m.version !== 66));
  const speech = () => table(live).find(r => r[0] === 'asr')!, others = table(live).filter(r => r[0] !== 'asr');
  assert.deepEqual(speech(), SITE_ID === 'cn' ? ['asr', 'transcribe', 1, 2, true] : ['asr', 'transcribe', 0.14912, 1, true]);
  const edited = new Database(live.serialize()); edited.prepare("UPDATE service_pricing SET costCentsPerUnit=1.5 WHERE service='asr'").run(); migrate(edited);
  assert.equal(table(edited).find(r => r[0] === 'asr')![2], 1.5);
  const last = JSON.parse((edited.prepare('SELECT detail FROM admin_audit ORDER BY id DESC').get() as { detail: string }).detail); assert.deepEqual([last.migration, last.skipped], [66, true]);
  migrate(live); assert.deepEqual(speech(), NEW[SITE_ID].find(r => r[0] === 'asr')); assert.deepEqual(table(live).filter(r => r[0] !== 'asr'), others);
  applyServicePrices(live, SITE_ID, SPEECH_CORRECTION[SITE_ID], 66); assert.deepEqual(speech(), NEW[SITE_ID].find(r => r[0] === 'asr'));
}
{ // 88: file transfer in China. Same rate, exact from now on; what was charged before stays; an edited row stays; nothing on the international site
  const { MIGRATIONS, migrate } = await import('@/lib/db'), { default: Database } = await import('better-sqlite3');
  const old = new Database(':memory:'); migrate(old, MIGRATIONS.filter(m => m.version < 88));
  const relay = (d: typeof old) => table(d).find(r => r[0] === 'transfer')!, cn = SITE_ID === 'cn', log = (d: typeof old) => (d.prepare("SELECT detail FROM admin_audit WHERE json_extract(detail,'$.migration')=88").all() as { detail: string }[]).map(l => JSON.parse(l.detail));
  assert.deepEqual(relay(old), cn ? ['transfer', 'relay', 50, 60, false] : ['transfer', 'relay', 7.45601, 9, true]);
  old.prepare("INSERT INTO wallet_ledger(ts,userId,kind,amountCents,balanceAfterCents,meta) VALUES('2026-12-01','past','service_spend',-1,99,'{\"service\":\"transfer\"}')").run();
  const ledger = () => old.prepare('SELECT * FROM wallet_ledger').all(), before = ledger(), rest = table(old).filter(r => r[0] !== 'transfer'), edited = new Database(old.serialize());
  migrate(old); migrate(old);
  assert.ok(old.prepare('SELECT 1 FROM schema_version WHERE version=88').get());
  assert.deepEqual(relay(old), NEW[SITE_ID].find(r => r[0] === 'transfer')); assert.deepEqual(table(old).filter(r => r[0] !== 'transfer'), rest); assert.deepEqual(ledger(), before);
  assert.equal(log(old).length, cn ? 1 : 0);
  edited.prepare("UPDATE service_pricing SET costCentsPerUnit=77 WHERE service='transfer'").run(); const manual = relay(edited); migrate(edited);
  assert.deepEqual(relay(edited), manual); assert.deepEqual(log(edited).map(l => l.skipped), cn ? [true] : []);
}
{ // Item 777: upgrade existing installations, preserve manual edits, and replay safely.
  const { MIGRATIONS, migrate } = await import('@/lib/db'), { default: Database } = await import('better-sqlite3');
  const old = new Database(':memory:'); migrate(old, MIGRATIONS.filter(m => m.version < 80));
  const edited = new Database(old.serialize());
  edited.prepare("UPDATE service_pricing SET costCentsPerUnit=99 WHERE service='ocr' OR (service='qichacha' AND op='*')").run();
  migrate(edited);
  assert.equal(table(edited).find(r => r[0] === 'ocr')![2], 99);
  assert.equal(table(edited).find(r => r[0] === 'qichacha' && r[1] === '*')![2], 99);
  migrate(old); migrate(old); assert.deepEqual(table(old), NEW[SITE_ID]);
  assert.equal((old.prepare("SELECT COUNT(*) n FROM admin_audit WHERE json_extract(detail, '$.migration')=80").get() as { n: number }).n, 2);
}
{ // New tiers inherit manual wildcard overrides; exact overrides also survive, with audit.
  const { MIGRATIONS, migrate } = await import('@/lib/db'), { default: Database } = await import('better-sqlite3');
  const old = new Database(':memory:'); migrate(old, MIGRATIONS.filter(m => m.version <= 75 && m.version !== 66));
  old.prepare("UPDATE service_pricing SET costCentsPerUnit=99 WHERE service IN ('pkulaw','tushare')").run();
  old.prepare("INSERT INTO service_pricing(service,op,unit,costCentsPerUnit,marginMultiplier,creditsPerUnit,maxUnitsPerCall,enabled,updatedAt) SELECT service,'get_article',unit,77,marginMultiplier,creditsPerUnit,maxUnitsPerCall,enabled,updatedAt FROM service_pricing WHERE service='pkulaw' AND op='*'").run();
  migrate(old); migrate(old);
  for (const r of table(old).filter(r => ['pkulaw','tushare'].includes(r[0]))) assert.equal(r[2],r[1] === 'get_article' ? 77 : 99);
  assert.equal((old.prepare("SELECT COUNT(*) n FROM admin_audit WHERE json_extract(detail,'$.migration')=81 AND json_extract(detail,'$.skipped')=1").get() as {n:number}).n,5);
}
{ // dev-board#2934: tender rows are added once, never over a row a person made, and are off on the international site.
  const { MIGRATIONS, migrate } = await import('@/lib/db'), { default: Database } = await import('better-sqlite3');
  const { applyQichachaTenderPrices } = await import('@/lib/gateway/price-migration');
  const old = new Database(':memory:'); migrate(old, MIGRATIONS.filter(m => m.version !== 82));
  const rows = (d: typeof old) => d.prepare("SELECT * FROM service_pricing WHERE service='qichacha' AND op LIKE '%tender%' ORDER BY op").all() as Record<string, unknown>[];
  const log = (d: typeof old) => (d.prepare("SELECT detail FROM admin_audit WHERE json_extract(detail,'$.migration')=82").all() as { detail: string }[]).map(l => JSON.parse(l.detail));
  assert.equal(rows(old).length, 0);
  const rest = table(old), edited = new Database(old.serialize());
  migrate(old); const first = rows(old); migrate(old);
  assert.deepEqual(rows(old), first); assert.equal(log(old).length, 2); assert.deepEqual(table(old), NEW[SITE_ID]);
  assert.deepEqual(table(old).filter(r => !r[1].includes('tender')), rest, 'no other row changes');
  const cn = SITE_ID === 'cn';
  for (const [i, op] of ['get_tender_detail', 'search_tenders'].entries()) {
    const { updatedAt, ...row } = first[i]; assert.ok(updatedAt);
    assert.deepEqual(row, { service: 'qichacha', op, unit: 'call', costCentsPerUnit: cn ? 30 : 4.473606, marginMultiplier: 1.2, creditsPerUnit: cn ? 36 : 6, maxUnitsPerCall: 1, enabled: cn ? 1 : 0,
      exactPrice: 1, vendorFenPerUnit: cn ? null : 30, fxCnyPerUsd: cn ? null : 6.706, fxAsOf: cn ? null : '2026-12-22' });
  }
  // Replayed after its version record is lost: rows stay, the second run is logged as skipped
  old.prepare('DELETE FROM schema_version WHERE version=82').run(); migrate(old);
  assert.deepEqual(rows(old), first); assert.deepEqual(log(old).map(l => l.skipped === true), [false, false, true, true]);
  edited.prepare("INSERT INTO service_pricing(service,op,unit,costCentsPerUnit,marginMultiplier,creditsPerUnit,maxUnitsPerCall,enabled,updatedAt) VALUES('qichacha','search_tenders','call',77,1.5,116,3,0,'x')").run();
  const manual = rows(edited)[0]; migrate(edited); applyQichachaTenderPrices(edited, SITE_ID);
  assert.deepEqual(rows(edited).find(r => r.op === 'search_tenders'), manual, 'a row made by a person is left alone');
  assert.equal(log(edited).find(l => l.op === 'search_tenders').skipped, true);
  assert.equal(rows(edited).find(r => r.op === 'get_tender_detail')!.costCentsPerUnit, cn ? 30 : 4.473606);
}
assert.equal(newCost('intl', 200), 29.824038);
if (SITE_ID === 'intl') { const r = findPricing('search', 'web')!; assert.deepEqual([r.vendorFenPerUnit, r.fxCnyPerUsd, r.fxAsOf], [3.6, 6.706, '2026-12-22']); }
{ // a row that is off charges whole cents as before; saving other fields keeps the switch and the rate
  const u = user(100), r = chargeAfterSuccess({ userId: u, pricing: set('search', 'web', 3.6, false), actualUnits: 1 });
  assert.deepEqual([r.chargedCents, r.exactCents, getBalance(u), carry(u)], [5, undefined, 95, '0']);
  assert.equal(findPricing('search', 'web')!.fxCnyPerUsd, null, 'a hand-entered cost is no longer a converted one');
  const o = findPricing('ocr', 'recognize')!; assert.deepEqual([set('ocr', 'recognize', o.costCentsPerUnit).exactPrice, findPricing('ocr', 'recognize')!.fxCnyPerUsd], [o.exactPrice, o.fxCnyPerUsd]);
}
{ // what the app is told: never 0, exact when it can be
  const { GET } = await import('@/app/api/gateway/pricing/route'); const { generateApiKey } = await import('@/lib/api-keys');
  const key = generateApiKey('xfer').key!.plaintextKey, { NextRequest } = await import('next/server');
  const body = await (await GET(new NextRequest('https://x.invalid/api/gateway/pricing', { headers: { Authorization: `Bearer ${key}` } }))).json(), asr = body.pricing.find((r: { service: string }) => r.service === 'asr');
  assert.deepEqual([asr.creditsPerUnit, asr.exactCentsPerUnit], SITE_ID === 'cn' ? [1.968, 1.968] : [1, 0.2934684]);
  // The shape the app reads (dev-board#2827), in the site's own cents; no measured review on the international site
  assert.deepEqual(body.offers, SITE_ID === 'cn'
    ? { contractReviewCents: 443, pro: { monthlyLimitCents: 74500, weeklyLimitCents: 20000, cloudStorageBytes: 3221225472 } }
    : { contractReviewCents: null, pro: { monthlyLimitCents: 10000, weeklyLimitCents: 2700, cloudStorageBytes: 3221225472 } });
  for (const [service, op, expected] of [['pkulaw', '*', SITE_ID === 'cn' ? 45 : 6.7104084], ['pkulaw', 'get_article', SITE_ID === 'cn' ? 9 : 1.3420812], ['pkulaw', 'get_law_item_content', SITE_ID === 'cn' ? 9 : 1.3420812], ['pkulaw', 'get_law_list', SITE_ID === 'cn' ? 9 : 1.3420812], ['tushare', 'query', 0], ['ocr', 'recognize', SITE_ID === 'cn' ? 27 : 4.0262448], ['qichacha', '*', SITE_ID === 'cn' ? 12 : 1.7894424], ['qichacha', 'search_tenders', SITE_ID === 'cn' ? 36 : 5.3683272], ['qichacha', 'get_tender_detail', SITE_ID === 'cn' ? 36 : 5.3683272]] as const) {
    const row = body.pricing.find((r: { service: string; op: string }) => r.service === service && r.op === op);
    assert.equal(row.exactCentsPerUnit, expected, `${service}: display API agrees with approved price`);
    assert.equal(row.creditsPerUnit, expected);
  }
}

{ // a company record: 2.40 CNY in China, the same price in USD elsewhere
  const u = user(1000), r = chargeAfterSuccess({ userId: u, pricing: findPricing('qichacha', 'eci_info')!, actualUnits: 1 });
  assert.deepEqual([r.exactCents, r.chargedCents], SITE_ID === 'cn' ? [240, 240] : [35.7888456, 35]);
}

// Tushare: anonymous/free/expired blocked before vendor call; active Pro is free even with no funds.
{
  const { POST } = await import('@/app/api/gateway/[service]/[op]/route');
  const { NextRequest } = await import('next/server');
  const { generateApiKey } = await import('@/lib/api-keys');
  const key = generateApiKey('xfer').key!.plaintextKey;
  fs.writeFileSync('data/gateway-config.json', JSON.stringify({tushareToken:'synthetic-token'}));
  let calls = 0;
  const off = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return Response.json({code:0,data:{fields:[],items:[]}}); };
  const request = (auth = true, idem = randomUUID()) => POST(new NextRequest('https://x.invalid/api/gateway/tushare/query', {method:'POST',headers:{...(auth?{authorization:`Bearer ${key}`} : {}),'idempotency-key':idem},body:JSON.stringify({apiName:'stock_basic'})}), {params:Promise.resolve({service:'tushare',op:'query'})});
  assert.equal((await request(false)).status,401);
  assert.equal((await request()).status,409); assert.equal(calls,0);
  db.prepare("INSERT INTO subscription_period(userId,outTradeNo,cycle,startsAt,endsAt,monthlyCents,weeklyCents) VALUES('xfer','free-pro',0,?,?,1,1)").run(new Date(Date.now()-86400000).toISOString(),new Date(Date.now()+86400000).toISOString());
  db.prepare("INSERT INTO entitlements(userId,feature,orderId,createdAt,expiresAt) VALUES('xfer','pro','free-pro',?,?)").run(new Date().toISOString(),new Date(Date.now()-1000).toISOString());
  assert.equal((await request()).status,409); assert.equal(calls,0);
  db.prepare("UPDATE entitlements SET expiresAt=NULL WHERE userId='xfer'").run();
  const before = getBalance('xfer'), id = randomUUID();
  const first = await request(true,id); assert.equal(first.status,200); assert.equal((await first.json()).billing.chargedCents,0);
  assert.equal((await request(true,id)).status,200); assert.equal(calls,1); assert.equal(getBalance('xfer'),before);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM subscription_usage WHERE periodId IN (SELECT id FROM subscription_period WHERE userId='xfer')").get() as {n:number}).n,0);
  globalThis.fetch = async () => Response.json({code:40203,msg:'synthetic rate limit'});
  assert.equal((await request()).status,502); assert.equal(getBalance('xfer'),before);
  globalThis.fetch=off;
  db.prepare("DELETE FROM entitlements WHERE userId='xfer' AND orderId='free-pro'").run();
  db.prepare("DELETE FROM subscription_period WHERE outTradeNo='free-pro'").run();
}

// [2] switched on: many calls add up to cost x margin exactly, mixed with AI charges on the same account
{
  const u = user(1000), p = set('search', 'web', 3.6, true); assert.equal(exactUnitPrice(p), 4.32); assert.equal(creditsFor(p, 1), 5, 'the balance check still asks for the rounded-up price');
  let exact = dec(0), taken = 0;
  for (let i = 0; i < 60; i++) {
    const r = chargeAfterSuccess({ userId: u, pricing: p, actualUnits: 1 }); assert.equal(r.exactCents, 4.32); assert.ok(r.chargedCents <= 5);
    exact = add(exact, '4.32'); taken += r.chargedCents;
    if (i % 7 === 0) { exact = add(exact, '0.37'); taken += withTransaction(d => { const due = addAiCharge(d, u, dec('0.37')); if (due) grantCredits(d, { userId: u, pool: 'topup', amountCents: due, ledgerKind: 'recharge' }); return due; }); }
    assert.equal(decString(add(taken, carry(u))), decString(exact));
  }
}
// [3] a price below one cent: calls that take nothing are counted, not shown, and never fail
{
  const u = user(10), p = set('search', 'web', 0.536833, true); let taken = 0;
  for (let i = 0; i < 10; i++) taken += chargeAfterSuccess({ userId: u, pricing: p, actualUnits: 1 }).chargedCents;
  assert.equal(taken, 6); assert.equal(decString(add(taken, carry(u))), decString(mul('0.536833', '1.2', 10)));
  const use = monthlyUsageByService(u).services.find(s => s.service === 'search')!; assert.deepEqual([use.calls, use.cents], [10, 6]);
  assert.equal(listLedger(u).entries.filter(e => e.kind === 'service_spend').length, 6); assert.equal(listLedger(u).total, 7);
  assert.ok(gatewayCostWindow('2020-01-01', null).find(r => r.service === 'search')!.units >= 10);
}
// [4] a refund puts back the cent and the fraction, also when nothing was taken yet, and only once
{
  const u = user(100), p = set('search', 'web', 3.6, true);
  chargeAfterSuccess({ userId: u, pricing: p, actualUnits: 1 }); const before = [getBalance(u), carry(u)];
  const r = chargeAfterSuccess({ userId: u, pricing: p, actualUnits: 1 }); refundCharge(u, r.ledgerId!); refundCharge(u, r.ledgerId!);
  assert.deepEqual([getBalance(u), carry(u)], before);
  const s = set('search', 'web', 0.1, true), z = chargeAfterSuccess({ userId: u, pricing: s, actualUnits: 1 }); assert.equal(z.chargedCents, 0); assert.ok(z.ledgerId);
  const calls = () => monthlyUsageByService(u).services.find(x => x.service === 'search')!.calls, n = calls();
  refundCharge(u, z.ledgerId!); refundCharge(u, z.ledgerId!); assert.deepEqual([getBalance(u), carry(u)], before); assert.equal(calls(), n - 1, 'a call given back is not counted');
  // the fraction was already used by a later charge: the account is owed it, and the next charge is smaller
  withTransaction(d => { addAiCharge(d, u, dec('0.5')); }); // 0.32 + 0.5 = 0.82
  const v = chargeAfterSuccess({ userId: u, pricing: s, actualUnits: 1 }); // 0.94
  assert.equal(withTransaction(d => addAiCharge(d, u, dec('0.06'))), 1); assert.equal(carry(u), '0');
  refundCharge(u, v.ledgerId!); assert.equal(carry(u), '-0.12'); assert.equal(aiCarryAmount(u), 0, 'never shown as negative');
  assert.equal(withTransaction(d => addAiCharge(d, u, dec('1.1'))), 0); assert.equal(carry(u), '0.98');
  withTransaction(d => reverseAiCharge(d, u, dec('0.98'), 0)); assert.equal(carry(u), '0');
}
// [5] speech: hold on the rounded-up estimate, settle exactly, repeat settles once
{
  const u = user(200), p = set('asr', 'transcribe', 1.64, true), taskId = randomUUID();
  assert.equal(openHold({ userId: u, taskId, pricing: p, estimatedUnits: 40, nowMs: Date.now() }).heldCents, 79);
  const r = settleHold(taskId, 37.5, p); settleHold(taskId, 37.5, p);
  assert.deepEqual([r.exactCents, r.chargedCents, getBalance(u), carry(u)], [73.8, 73, 127, '0.8']);
}
// [6] a failed debit changes nothing
{
  const u = user(100), p = set('search', 'web', 3.6, true);
  db.exec("CREATE TRIGGER boom BEFORE INSERT ON wallet_ledger WHEN NEW.kind='service_spend' BEGIN SELECT RAISE(ABORT,'boom'); END;");
  assert.throws(() => chargeAfterSuccess({ userId: u, pricing: p, actualUnits: 1 }), /boom/); db.exec('DROP TRIGGER boom');
  assert.deepEqual([getBalance(u), carry(u)], [100, '0']);
}
// [7] file transfer: quote, charge below one cent, replay, refund, refused when the balance does not cover the whole cent
{
  const { POST } = await import('@/app/api/internal/transfer/route'); const { NextRequest } = await import('next/server');
  const call = async (b: object) => { const r = await POST(new NextRequest('https://x.invalid/api/internal/transfer', { method: 'POST', headers: { 'X-Internal-Secret': 'synthetic-secret', 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: 'xfer', ...b }) })); return { status: r.status, ...(await r.json()) }; };
  const p = set('transfer', 'relay', 7.45601, true), MB = 1024 * 1024, x = exactUnitPrice(p) * 5 / 1024; assert.ok(x < 0.05);
  const idem = () => randomUUID();
  assert.equal((await call({ action: 'charge', bytes: 5 * MB, idempotencyKey: idem(), refId: 'r0' })).status, 409, 'no balance: refused as before'); assert.equal(carry('xfer'), '0');
  withTransaction(d => grantCredits(d, { userId: 'xfer', pool: 'topup', amountCents: 50, ledgerKind: 'recharge' }));
  const q = await call({ action: 'quote', bytes: 5 * MB }); assert.equal(q.credits, 1); assert.ok(Math.abs(q.exactCents - x) < 1e-12);
  const k = idem(), a = await call({ action: 'charge', bytes: 5 * MB, idempotencyKey: k, refId: 'r1' }), b = await call({ action: 'charge', bytes: 5 * MB, idempotencyKey: k, refId: 'r1' });
  assert.deepEqual([a.credits, a.ledgerId], [0, b.ledgerId]); assert.ok(a.ledgerId > 0, 'a refund can always name the charge'); const one = carry('xfer');
  const c = await call({ action: 'charge', bytes: 5 * MB, idempotencyKey: idem(), refId: 'r2' });
  await call({ action: 'refund', ledgerId: String(c.ledgerId) }); await call({ action: 'refund', ledgerId: String(c.ledgerId) }); assert.equal(carry('xfer'), one);
  const big = await call({ action: 'charge', bytes: 1024 * MB, idempotencyKey: idem(), refId: 'r3' }); assert.equal(big.credits, 8); assert.equal(getBalance('xfer'), 42);
  await call({ action: 'refund', ledgerId: big.ledgerId }); await call({ action: 'refund', ledgerId: big.ledgerId }); assert.deepEqual([getBalance('xfer'), carry('xfer')], [50, one]);
  // the process dies after the charge, before the result is kept: the retry finds the same charge
  const kk = idem(), first = await call({ action: 'charge', bytes: 1024 * MB, idempotencyKey: kk, refId: 'r4' }), after = [getBalance('xfer'), carry('xfer')];
  db.prepare("UPDATE gateway_request SET status='failed', responseJson=NULL, spendLedgerId=NULL WHERE idempotencyKey=?").run(kk);
  const retry = await call({ action: 'charge', bytes: 1024 * MB, idempotencyKey: kk, refId: 'r4' });
  assert.deepEqual([retry.ledgerId, retry.credits, getBalance('xfer'), carry('xfer')], [first.ledgerId, first.credits, ...after]);
  // ...but a charge that was given back is not a payment: the same key pays again, small and large
  for (const bytes of [1024 * MB, 5 * MB]) {
    const k2 = idem(), forget = () => db.prepare("UPDATE gateway_request SET status='failed', responseJson=NULL, spendLedgerId=NULL WHERE idempotencyKey=?").run(k2);
    const total = () => decString(sub(getBalance('xfer'), carry('xfer'))), start = total();
    const p1 = await call({ action: 'charge', bytes, idempotencyKey: k2, refId: 'r5' }), paid = total(); assert.notEqual(paid, start);
    await call({ action: 'refund', ledgerId: p1.ledgerId }); assert.equal(total(), start); // nothing reset by hand: the refund itself ends the stored answer
    const p2 = await call({ action: 'charge', bytes, idempotencyKey: k2, refId: 'r5' }); assert.notEqual(p2.ledgerId, p1.ledgerId); assert.equal(total(), paid); forget();
    const p3 = await call({ action: 'charge', bytes: bytes * 2, idempotencyKey: k2, refId: 'r5' }); assert.deepEqual([p3.ledgerId, p3.exactCents, total()], [p2.ledgerId, p2.exactCents, paid], 'the answer matches the charge on record');
  }
  const cost = gatewayCostWindow('2020-01-01', null).find(r => r.service === 'transfer')!; assert.ok(cost.units > 1 && cost.unit === 'gb' && cost.rawCostCents! > 7);
  assert.throws(() => chargeTransfer({ userId: user(1), bytes: 1, credits: 9, exact: dec('8.9'), refId: 'z' }), InsufficientCreditsError); assert.throws(() => refundTransfer({ userId: 'someone-else', spendLedgerId: big.ledgerId }));
}
if (SITE_ID === 'intl') { // costs: US cents next to what users paid, fen for the vendor's bill
  const r = findPricing('ocr', 'recognize')!, u = user(100); chargeAfterSuccess({ userId: u, pricing: r, actualUnits: 2 });
  const c = gatewayCostWindow('2020-01-01', null).find(x => x.service === 'ocr')!; assert.ok(Math.abs(c.rawCostCents! - 6.710408) < 1e-9 && Math.abs(c.vendorCostFen! - 45) < 1e-9);
}
// [8] the web search correction: dry run, needs approval and the exact price, once, later overcharges only added, not cash
{
  const root = new URL('..', import.meta.url).pathname, run = (...a: string[]) => { try { return execFileSync(`${root}node_modules/.bin/tsx`, ['--tsconfig', `${root}tsconfig.json`, `${root}scripts/price-correction-search.mts`, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `FAILED ${(e as { stderr: string }).stderr}`; } };
  if (SITE_ID !== 'intl') assert.match(run('--apply', '--approved', 'x'), /International site only/);
  else {
    db.exec("DELETE FROM wallet_ledger WHERE json_extract(meta,'$.service')='search'");
    const A = user(300), B = user(300), C = user(300), old = set('search', 'web', 3.6, false);
    for (let i = 0; i < 36; i++) chargeAfterSuccess({ userId: A, pricing: old, actualUnits: 1 });
    chargeAfterSuccess({ userId: B, pricing: old, actualUnits: 1 }); const back = chargeAfterSuccess({ userId: B, pricing: old, actualUnits: 1 }); refundCharge(B, back.ledgerId!);
    assert.match(run('--apply', '--approved', 'x'), /not live yet/);
    chargeAfterSuccess({ userId: C, pricing: set('search', 'web', 0.536833, true), actualUnits: 1 });
    const before = [A, B, C].map(u => getBalance(u)); const dry = JSON.parse(run()); assert.deepEqual([dry.searches, dry.accountsToCredit, dry.creditUsd], [37, 2, 1.62]); // 180-23.19 -> 157, 5-0.64 -> 5
    assert.deepEqual([A, B, C].map(u => getBalance(u)), before); assert.match(run('--apply'), /needs --approved/);
    assert.equal(JSON.parse(run('--apply', '--approved', 'synthetic')).creditUsd, 1.62); assert.equal(JSON.parse(run('--apply', '--approved', 'synthetic')).creditUsd, 0);
    assert.deepEqual([A, B, C].map(u => getBalance(u)), [before[0] + 157, before[1] + 5, before[2]]);
    const e = listLedger(A).entries[0]; assert.deepEqual([e.kind, e.amountCents, e.meta?.note], ['adjust', 157, 'Web search price correction']);
    assert.equal((db.prepare("SELECT expiresAt x FROM credit_lots WHERE userId=? AND sourceKind='price_correction'").get(A) as { x: string | null }).x, null);
    assert.equal(getRefundableCents(A), before[0], 'the correction is not refundable as cash');
  }
}
console.log(`PASS verify-exact-service-prices (${SITE_ID})`);
process.exit(0);
