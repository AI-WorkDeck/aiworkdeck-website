/**
 * Money for clipboard and staging, which became free (dev-board#2827): an order from before the change that is paid after
 * it goes into the buyer's balance, once; refund-free-features gives back what was paid from the balance, all or nothing,
 * and only counts what was paid directly. Both sites, made-up accounts and payments.
 * Run in an empty directory: NEXT_PUBLIC_AWD_SITE=cn npx tsx --tsconfig "$REPO/tsconfig.json" "$REPO/scripts/verify-free-features-money.mts"
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Run in an empty temporary directory');
globalThis.fetch = async () => { throw new Error('no network'); };
const { NextRequest } = await import('next/server');
const { siteConfig, SITE_ID } = await import('../lib/site-config');
const { getDb, withTransaction } = await import('../lib/db');
const { generateApiKey } = await import('../lib/api-keys');
const { createOrder, getOrder } = await import('../lib/orders');
const { getBalance, getBalanceBreakdown, grantCredits, spendCredits } = await import('../lib/credits');
const { hasEntitlement } = await import('../lib/purchases');
const { getPaymentAdapter } = await import('../lib/payments');
const { GET: query } = await import('../app/api/payment/query/route');
const { POST: callback } = SITE_ID === 'intl' ? await import('../app/api/payment/stripe/webhook/route') : await import('../app/api/payment/notify/route');

const db = getDb(), channel = getPaymentAdapter();
const FEATURES = ['clipboard.unlimited', 'stage.unlimited'] as const;
fs.writeFileSync('data/users.json', JSON.stringify(['levels', 'late', 'pro', 'mixed', 'ours', 'other', 'direct'].map(id => ({ id, username: id, displayName: id, email: `${id}@firm.example`, passwordHash: 'x:y', createdAt: '2026-01-01T00:00:00.000Z' }))));
const count = (sql: string, ...args: unknown[]) => (db.prepare(`SELECT COUNT(*) n FROM ${sql}`).get(...args) as { n: number }).n;
const order = (id: string, userId: string, kind: 'purchase' | 'recharge' | 'subscription', skuId: string | null, amount: number, status: 'pending' | 'paid' = 'pending') =>
  createOrder({ id, outTradeNo: id, userId, kind, skuId, description: 'made-up order', amount, status, channel: channel.id, currency: channel.currency });
const answer = (id: string) => ({ channel: channel.id, outTradeNo: id, amountMinor: getOrder(id)!.amount, currency: channel.currency, paid: true, transactionId: `made-up-${id}` });
// The provider's own message and signature are covered by verify-payments; here only what the site does with a confirmed payment.
const byCallback = async (id: string) => {
  channel.parseWebhook = async () => answer(id);
  assert.equal((await callback(new NextRequest(`${siteConfig.origin}/api/payment/notify`, { method: 'POST', body: '{}' }))).status, 200, 'the confirmation is accepted');
};
const byQuery = async (id: string) => {
  channel.queryCharge = async () => answer(id);
  const r = await query(new NextRequest(`${siteConfig.origin}/api/payment/query?outTradeNo=${id}`, { headers: { authorization: `Bearer ${generateApiKey(getOrder(id)!.userId!).key!.plaintextKey}` } }));
  assert.deepEqual([r.status, (await r.json()).order?.status], [200, 'paid']);
};

{ // an order from before the change, paid after it
  order('top-up', 'levels', 'recharge', null, 100_000); await byCallback('top-up');
  assert.ok(count("credit_lots WHERE userId = 'levels' AND sourceKind = 'membership_bonus'") > 0, 'a top-up still has the bonus of the level');
  for (const [userId, first, again] of [['levels', byCallback, byQuery], ['late', byQuery, byCallback]] as const) for (const feature of FEATURES) {
    const id = `${userId}-${feature}`, before = getBalance(userId), bonuses = count('wallet_ledger WHERE userId = ? AND kind = ?', userId, 'gift');
    order(id, userId, 'purchase', `feature:${feature}`, 1990);
    await first(id); await first(id); await again(id);
    assert.equal(getBalance(userId) - before, 1990, `${id}: the full amount, once`);
    assert.equal(count('wallet_ledger WHERE userId = ? AND kind = ?', userId, 'gift'), bonuses, 'no bonus');
    const lot = db.prepare('SELECT pool, expiresAt FROM credit_lots ORDER BY id DESC LIMIT 1').get();
    assert.deepEqual(lot, { pool: 'topup', expiresAt: null }, 'money paid, without an end date');
    const lines = db.prepare('SELECT kind, amountCents, meta FROM wallet_ledger WHERE refOrderId = ?').all(id) as { kind: string; amountCents: number; meta: string }[];
    assert.deepEqual(lines.map(l => [l.kind, l.amountCents, JSON.parse(l.meta).reason, JSON.parse(l.meta).skuId]), [['recharge', 1990, 'feature_now_free', `feature:${feature}`]]);
    assert.match(getOrder(id)!.description, /^made-up order（该功能已免费，全额存入余额）$/);
    assert.equal(count("admin_audit WHERE action = 'paid_for_free_feature' AND json_extract(detail, '$.outTradeNo') = ?", id), 1);
    assert.ok(hasEntitlement(userId, feature), 'still free');
  }
  assert.deepEqual([count('purchases'), count('creator_earnings'), count("entitlements WHERE feature IN ('clipboard.unlimited', 'stage.unlimited')")], [0, 0, 0], 'no purchase, no share');
  assert.equal(getBalanceBreakdown('late').topupCents, 3980);
}
{ // everything else settles as before
  order('pro-1', 'pro', 'subscription', 'pro_monthly', 990); await byCallback('pro-1'); await byCallback('pro-1');
  order('plugin-1', 'pro', 'purchase', 'plugin:made-up', 1990); await byCallback('plugin-1'); await byCallback('plugin-1');
  assert.deepEqual([count("pro_payment WHERE outTradeNo = 'pro-1'"), hasEntitlement('pro', 'pro'), count("purchases WHERE orderId = 'plugin-1'"), hasEntitlement('pro', 'plugin:made-up'), getBalance('pro')], [1, true, 1, true, 0]);
}
console.log('  ✓ paid after the change: in the balance once, no purchase, no bonus; Pro, plugins and top-ups as before');

{ // what was paid before the change
  const repo = fileURLToPath(new URL('..', import.meta.url));
  const refund = (...args: string[]) => {
    const r = spawnSync(`${repo}/node_modules/.bin/tsx`, ['--tsconfig', `${repo}/tsconfig.json`, `${repo}/scripts/refund-free-features.mts`, '--except-device', 'our-mac%', ...args], { encoding: 'utf8' });
    return [r.status, r.stdout.trim().split('\n')] as const;
  };
  const fromBalance = (id: string, userId: string, skuId: string, free: number, paid: number) => {
    order(id, userId, 'purchase', skuId, 1990, 'paid');
    withTransaction(d => {
      if (free) grantCredits(d, { userId, pool: 'reward', amountCents: free, ledgerKind: 'gift', sourceKind: 'signup_grant' });
      if (paid) grantCredits(d, { userId, pool: 'topup', amountCents: paid, ledgerKind: 'recharge' });
      spendCredits(d, { userId, amountCents: 1990, ledgerKind: 'purchase', refOrderId: id });
    });
    bought(id, userId, skuId);
  };
  const bought = (id: string, userId: string, skuId: string) => db.prepare("INSERT INTO purchases (userId, itemType, itemId, orderId, priceCents, creatorShareCents, platformShareCents, createdAt) VALUES (?, ?, ?, ?, 1990, 0, 1990, '2026-10-01')").run(userId, skuId.split(':')[0], skuId.split(':')[1], id);
  const lots = () => db.prepare('SELECT id, userId, originalCents, remainingCents FROM credit_lots ORDER BY id').all() as { id: number; userId: string; originalCents: number; remainingCents: number }[];
  const DIRECT = 'paid directly, not given back: 2 purchases, 1 people, 3980 cents';
  assert.deepEqual(refund(), [0, ['to give back: 0 purchases, 0 people, 0 cents', 'paid directly, not given back: 0 purchases, 0 people, 0 cents']], 'the late payments above are settled');

  fromBalance('b1', 'mixed', `feature:${FEATURES[0]}`, 1000, 990); fromBalance('b2', 'mixed', `feature:${FEATURES[1]}`, 1990, 0);
  fromBalance('b3', 'other', 'plugin:made-up', 1000, 990); fromBalance('b4', 'ours', `feature:${FEATURES[0]}`, 0, 1990);
  for (const [i, feature] of FEATURES.entries()) { order(`d${i}`, 'direct', 'purchase', `feature:${feature}`, 1990, 'paid'); bought(`d${i}`, 'direct', `feature:${feature}`); }
  order('d2', 'ours', 'purchase', `feature:${FEATURES[1]}`, 1990, 'paid'); bought('d2', 'ours', `feature:${FEATURES[1]}`);
  generateApiKey('ours'); db.prepare("UPDATE api_keys SET label = 'our-mac-1' WHERE userId = 'ours'").run();

  const before = lots(), ledger = count('wallet_ledger');
  assert.deepEqual(refund(), [0, ['to give back: 2 purchases, 1 people, 3980 cents', DIRECT]]);
  assert.deepEqual([lots(), count('wallet_ledger')], [before, ledger], 'counting changes nothing');
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON credit_lots WHEN OLD.userId = 'mixed' AND OLD.originalCents = 1990 BEGIN SELECT RAISE(ABORT, 'made-up interruption'); END");
  assert.notEqual(refund('--apply')[0], 0);
  assert.deepEqual([lots(), count('wallet_ledger')], [before, ledger], 'interrupted at the second one: nothing is given back');
  db.exec('DROP TRIGGER stop');
  assert.deepEqual(refund('--apply'), [0, ['given back: 2 purchases, 1 people, 3980 cents', DIRECT]]);
  const after = lots();
  assert.deepEqual(after, before.map(l => l.userId === 'mixed' ? { ...l, remainingCents: l.originalCents } : l), 'into the credit it was taken from, nobody else');
  assert.deepEqual(refund('--apply'), [0, ['given back: 0 purchases, 0 people, 0 cents', DIRECT]]);
  assert.deepEqual(lots(), after, 'once');
}
console.log(`PASS money for the free features (${siteConfig.currency})`);
