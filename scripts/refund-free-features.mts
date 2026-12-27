/**
 * Clipboard and staging became free (dev-board#2827). Gives back what was paid for them from the balance, into the very
 * credit it was taken from. Run in the folder of the site; prints counts and sums only, no accounts.
 *   npx tsx scripts/refund-free-features.mts --except-device 'our-mac%'            counts
 *   ... --apply                                                                    gives it back, once; again does nothing
 * What was paid for them directly through WeChat or Stripe is counted on a line of its own, closed accounts included, and
 * never given back here: whether to do that is the owner's decision.
 */
import { parseArgs } from 'node:util';
import { refundSpend } from '@/lib/credits';
import { getDb, withTransaction } from '@/lib/db';

const { values } = parseArgs({ options: { apply: { type: 'boolean' }, 'except-device': { type: 'string', multiple: true } } });
const ours = new Set((values['except-device'] ?? []).flatMap(d => (getDb().prepare('SELECT DISTINCT userId u FROM api_keys WHERE label LIKE ?').all(d) as { u: string }[]).map(r => r.u)));
const rows = (getDb().prepare(`SELECT l.id, l.userId, -l.amountCents AS cents FROM wallet_ledger l JOIN orders o ON o.id = l.refOrderId
    WHERE l.kind = 'purchase' AND l.amountCents < 0 AND o.status = 'paid' AND o.skuId IN ('feature:clipboard.unlimited', 'feature:stage.unlimited')
      AND l.userId NOT LIKE 'deleted:%' AND NOT EXISTS (SELECT 1 FROM wallet_ledger r WHERE json_extract(r.meta, '$.refundOf') = l.id)`)
    .all() as { id: number; userId: string; cents: number }[]).filter(r => !ours.has(r.userId));
const direct = (getDb().prepare(`SELECT o.userId, o.amountCents AS cents FROM purchases p JOIN orders o ON o.id = p.orderId
    WHERE o.status = 'paid' AND o.refundedAt IS NULL AND o.skuId IN ('feature:clipboard.unlimited', 'feature:stage.unlimited')
      AND NOT EXISTS (SELECT 1 FROM wallet_ledger l WHERE l.refOrderId = o.id AND l.kind = 'purchase')`)
    .all() as { userId: string; cents: number }[]).filter(r => !ours.has(r.userId));
if (values.apply) withTransaction(d => rows.forEach(r => refundSpend(d, r.id, { meta: { reason: 'feature_now_free' } })));
console.log(`${values.apply ? 'given back' : 'to give back'}: ${rows.length} purchases, ${new Set(rows.map(r => r.userId)).size} people, ${rows.reduce((n, r) => n + r.cents, 0)} cents`);
console.log(`paid directly, not given back: ${direct.length} purchases, ${new Set(direct.map(r => r.userId)).size} people, ${direct.reduce((n, r) => n + r.cents, 0)} cents`);
