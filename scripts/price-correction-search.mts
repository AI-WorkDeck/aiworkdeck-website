// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * International site, once: give back what web search was charged above vendor price × 1.2 while fen were charged as US
 * cents (owner's decision of 2026-12-23). Covers every search charged before the exact price; those carry chargeExact.
 *   npx tsx scripts/price-correction-search.mts                               shows counts and totals, changes nothing
 *   npx tsx scripts/price-correction-search.mts --apply --approved "<ref>"    credits the accounts
 * Per account: one ledger entry, rounded up to a whole cent in the user's favour, never expiring, not refundable as cash.
 * Safe to run twice: what an account already got is subtracted. No message is sent. Prints no account data.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { SITE_ID } = require('../lib/site-config') as typeof import('../lib/site-config');
const { getDb, withTransaction } = require('../lib/db') as typeof import('../lib/db');
const { grantCredits, PRICE_CORRECTION_SOURCE_KIND } = require('../lib/credits') as typeof import('../lib/credits');
const { findPricing } = require('../lib/gateway/pricing') as typeof import('../lib/gateway/pricing');
const { ceilCents, decString, mul, sub, add } = require('../lib/ai-carry') as typeof import('../lib/ai-carry');
const { newCost } = require('../lib/gateway/price-migration') as typeof import('../lib/gateway/price-migration');

const ID = 'search-price-2026-12', SINCE = '2026-11-07T00:00:00.000Z', UNIT = mul(newCost('intl', 3.6), 1.2);
const args = process.argv.slice(2), apply = args.includes('--apply');
const approved = args.includes('--approved') ? args[args.indexOf('--approved') + 1] : undefined;
if (SITE_ID !== 'intl') throw new Error('International site only');
if (apply && (!approved || approved.startsWith('--'))) throw new Error('--apply needs --approved "<reference to the approval>"');
const live = findPricing('search', 'web')?.exactPrice === true;
if (apply && !live) throw new Error('The exact search price is not live yet; searches would still be overcharged after this run');

const db = getDb();
const SQL = `SELECT l.userId, COUNT(*) searches, SUM(json_extract(l.meta,'$.units')) units,
    SUM(COALESCE(json_extract(l.meta,'$.billedCents'), -l.amountCents)) charged
  FROM wallet_ledger l
  WHERE l.kind='service_spend' AND json_extract(l.meta,'$.service')='search' AND l.ts>=? AND json_extract(l.meta,'$.chargeExact') IS NULL
    AND l.userId NOT LIKE 'deleted:%'
    AND NOT EXISTS (SELECT 1 FROM wallet_ledger r WHERE json_extract(r.meta,'$.refundOf')=l.id)
    AND (? IS NULL OR l.userId=?)
  GROUP BY l.userId`;
interface Row { userId: string; searches: number; units: number; charged: number }
/** Whole cents still due to one account; 0 when it has been corrected. */
function due(r: Row) {
  const got = (db.prepare("SELECT COALESCE(SUM(amountCents),0) n FROM wallet_ledger WHERE userId=? AND json_extract(meta,'$.correctionId')=?").get(r.userId, ID) as { n: number }).n;
  const over = sub(r.charged, mul(UNIT, r.units));
  return over.n <= BigInt(0) ? 0 : Math.max(0, ceilCents(over) - got);
}
const rows = db.prepare(SQL).all(SINCE, null, null) as Row[];
let accounts = 0, total = 0;
for (const { userId } of rows) {
  const give = apply ? withTransaction(d => {
    const r = d.prepare(SQL).get(SINCE, userId, userId) as Row, cents = due(r);
    if (cents > 0) grantCredits(d, { userId, pool: 'topup', amountCents: cents, ledgerKind: 'adjust', sourceKind: PRICE_CORRECTION_SOURCE_KIND,
      meta: { reason: 'price_correction', note: 'Web search price correction', service: 'search', correctionId: ID, searches: r.searches, chargedCents: r.charged, exactCents: decString(mul(UNIT, r.units)), approved } });
    return cents;
  }) : due(rows.find(r => r.userId === userId)!);
  if (give > 0) { accounts++; total += give; }
}
const charged = rows.reduce((n, r) => n + r.charged, 0), exact = add(0, ...rows.map(r => mul(UNIT, r.units)));
console.log(JSON.stringify({ mode: apply ? 'applied' : 'dry run, nothing changed', exactPriceLive: live, exactCentsPerSearch: decString(UNIT), searches: rows.reduce((n, r) => n + r.searches, 0),
  accountsWithSearches: rows.length, chargedUsd: charged / 100, exactUsd: Number(decString(exact)) / 100, accountsToCredit: accounts, creditUsd: total / 100 }, null, 1));
