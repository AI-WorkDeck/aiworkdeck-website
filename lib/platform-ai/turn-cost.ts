// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from '../db';
import { SITE_ID } from '../site-config';
import { bqtFunding } from '../bqt-ai';
import { add, dec, displayCents, type Dec } from '../ai-carry';

export interface TurnCost {
  cents: number; currency: 'CNY' | 'USD'; calls: number; pending: number;
  subscriptionCents: number; walletCents: number; bqtCents: number;
}

/**
 * Q24: exact charge of one desktop chat turn, summed from the caller's own platform_ai_request rows, shown to the
 * nearest cent (at least 1 when it did cost). Not the whole cents that happened to be deducted during the turn: those
 * can include an earlier remainder, or be 0 while the turn is still below a cent.
 * Only settled rows count; released/refunded rows cost 0. `pending` counts calls not yet settled,
 * and the desktop shows the amount only when it is 0. An unknown tag (or another account's) is all
 * zeros, so the endpoint never reveals whether a tag exists.
 */
export function turnCost(userId: string, tag: string): TurnCost {
  const rows = getDb().prepare(`
    SELECT r.state, r.chargedCents, r.chargeExact, r.fundingJson,
           CAST(json_extract(l.meta, '$.subscriptionCents') AS INTEGER) AS subscriptionCents
      FROM platform_ai_request r LEFT JOIN wallet_ledger l ON l.id = r.settleLedgerId
     WHERE r.userId = ? AND r.turnTag = ?`).all(userId, tag) as
    { state: string; chargedCents: number | null; chargeExact: string | null; fundingJson: string; subscriptionCents: number | null }[];
  const out: TurnCost = { cents: 0, currency: SITE_ID === 'cn' ? 'CNY' : 'USD', calls: rows.length, pending: 0,
    subscriptionCents: 0, walletCents: 0, bqtCents: 0 };
  let total: Dec = dec(0), points: Dec = dec(0), taken = 0, subscription = 0, bySubscription = true;
  for (const r of rows) {
    if (r.state === 'reserved' || r.state === 'submitted' || r.state === 'usage_pending') { out.pending++; continue; }
    if (r.state !== 'settled') continue;
    const cents = r.chargedCents ?? 0, exact = dec(r.chargeExact ?? cents);
    total = add(total, exact);
    if (bqtFunding(r.fundingJson)) { points = add(points, exact); continue; }
    taken += cents;
    bySubscription &&= JSON.parse(r.fundingJson).periodId != null;
    subscription += Math.min(cents, Math.max(0, r.subscriptionCents ?? 0));
  }
  out.cents = displayCents(total);
  out.bqtCents = Math.min(out.cents, displayCents(points));
  const rest = out.cents - out.bqtCents;
  // Nothing deducted yet: the source is the one these calls are authorized on
  out.subscriptionCents = (taken > 0 ? subscription === taken : bySubscription) ? rest : Math.min(rest, subscription);
  out.walletCents = rest - out.subscriptionCents;
  return out;
}
