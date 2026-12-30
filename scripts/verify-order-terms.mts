// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The price list decides about new orders only. An order keeps what it sold: after a change of price, period or
 * credits, and after the product is gone, the customer who pays its amount gets it, once. An order of another brand or
 * site is reported and never given out. Run it in an empty folder, once per site (NEXT_PUBLIC_AWD_SITE).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

assert.ok(!fs.existsSync('package.json'), 'run it in an empty folder');
fs.mkdirSync('data');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'offline';
fs.writeFileSync('data/users.json', JSON.stringify(['buyer', 'author'].map((id, i) => ({ id, username: id, displayName: id, email: `${id}@example.org`, phone: `1390000000${i}`, passwordHash: 'x:y', createdAt: '2026-01-01' }))));
const skill = { id: 'lease-review', name: 'Lease', description: 'd', triggers: ['lease'], allowedTools: [], prompt: 'p', version: '1.0.0', authorId: 'author', downloads: 0, createdAt: '2026-01-01', updatedAt: '2026-01-01', priceCents: 1000 };
const skills = (list: object[]) => fs.writeFileSync('data/skills.json', JSON.stringify(list));
skills([skill]);

const { getDb } = await import('@/lib/db');
const { createOrder, getOrder } = await import('@/lib/orders');
const { settleFromChannel } = await import('@/lib/payments');
const { siteConfig } = await import('@/lib/site-config');
const { SUBSCRIPTION_LIMITS } = await import('@/lib/saas-pricing');
const { PRO_PRODUCTS } = await import('@/lib/pro-products');
const { PLUGIN_SUBSCRIPTION_PLANS } = await import('@/lib/plugin-subscriptions');
const { getBalance } = await import('@/lib/wallet');
const db = getDb();
const one = (sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as any;
const count = (sql: string, ...args: unknown[]): number => one(`SELECT COUNT(*) AS n FROM ${sql}`, ...args).n;
const daysOf = (feature: string) => { const e = one('SELECT createdAt, expiresAt FROM entitlements WHERE userId = ? AND feature = ?', 'buyer', feature); return e && Math.round((Date.parse(e.expiresAt) - Date.parse(e.createdAt)) / 86400000); };
const { id: site, currency, paymentChannel: channel } = siteConfig;
const make = (id: string, kind: any, skuId: string | null, amount: number) =>
    createOrder({ id, outTradeNo: id, description: id, amount, status: 'pending', userId: 'buyer', kind, skuId, channel, currency });
const pay = (id: string, amountMinor: number) => settleFromChannel({ outTradeNo: id, paid: true, amountMinor, currency: currency as any, channel: channel as any, transactionId: `tx-${id}` } as any);
/** Pays with wrong amounts, then the amount of the order, then again. */
function once(id: string, amount: number) {
    for (const wrong of [amount + 1, amount - 1]) assert.deepEqual(pay(id, wrong), { ok: false, reason: 'amount_mismatch' });
    assert.equal(getOrder(id)!.status, 'pending');
    assert.deepEqual(pay(id, amount), { ok: true, alreadyPaid: false });
    assert.deepEqual(pay(id, amount), { ok: true, alreadyPaid: true });
}

const { monthlyCents, weeklyCents } = SUBSCRIPTION_LIMITS;
const ids = { pro: 'pro', pass: 'pass', skill: 'skill', unlock: 'unlock', topUp: 'topup' };
const fillOrders = (suffix: string) => {
    make(ids.pro + suffix, 'subscription', 'pro_monthly', 5000);
    make(ids.pass + suffix, 'subscription', 'plugin_sub:aifirm-partner:monthly', 700);
    make(ids.skill + suffix, 'purchase', 'skill:lease-review', 1000);
    make(ids.unlock + suffix, 'purchase', 'feature:clipboard.unlimited', 600);
    make(ids.topUp + suffix, 'recharge', null, 1000);
};
fillOrders('');
fillOrders('-elsewhere'); fillOrders('-othersite');

// An order from before the record holds the credits of that time, also where Pro includes less today.
createOrder({ id: 'pro-earlier', outTradeNo: 'pro-earlier', description: 'd', amount: 5000, status: 'pending', userId: 'author', kind: 'subscription', skuId: 'pro_monthly', channel, currency } as any);
db.prepare("UPDATE orders SET terms = NULL WHERE id = 'pro-earlier'").run();
assert.deepEqual(pay('pro-earlier', 5000), { ok: true, alreadyPaid: false });
const earlier = one("SELECT * FROM subscription_period WHERE outTradeNo = 'pro-earlier'");
assert.deepEqual([earlier.monthlyCents, earlier.weeklyCents], site === 'intl' ? [10000, 2700] : [74500, 20000]);

// The whole price list changes, and the products disappear.
const now = PRO_PRODUCTS.find(p => p.skuId === 'pro_monthly') as any;
Object.assign(now, { days: 7, priceCents: 9999, priceCentsUsd: 9999 });
Object.assign(SUBSCRIPTION_LIMITS, { monthlyCents: 111, weeklyCents: 11 });
(PRO_PRODUCTS as any[]).length = 0; (PLUGIN_SUBSCRIPTION_PLANS as any[]).length = 0; skills([]);

once('pro', 5000);
assert.equal(daysOf('pro'), 30);
const period = one("SELECT * FROM subscription_period WHERE outTradeNo = 'pro'");
assert.deepEqual([period.monthlyCents, period.weeklyCents], [monthlyCents, weeklyCents], 'the credits that were sold');
assert.equal(count("pro_payment WHERE userId = 'buyer'"), 1);
once('pass', 700);
assert.equal(daysOf('plugin:aifirm-partner'), 30); assert.equal(count('plugin_subscription_payment'), 1);
once('skill', 1000);
assert.equal(count("entitlements WHERE userId = 'buyer' AND feature = 'skill:lease-review'"), 1);
assert.equal(getBalance('author'), 700, "the author gets the share although the skill has left the shop");
assert.equal(JSON.parse(one("SELECT meta FROM wallet_ledger WHERE userId = 'author'").meta).sharePercent, 70);
once('unlock', 600);
assert.deepEqual([count("entitlements WHERE userId = 'buyer' AND feature = 'clipboard.unlimited'"), getBalance('buyer')], [0, 600], 'free by now: into the balance');
once('topup', 1000);
assert.equal(getBalance('buyer'), 1600);
console.log(`  OK   ${site}: five kinds of order, paid after the products changed and disappeared`);

// Copied from another brand's database, or from the other site.
const before = { ledger: count('wallet_ledger'), rights: count('entitlements'), bought: count('purchases'), pro: count('pro_payment') };
for (const [suffix, change] of [['-elsewhere', { brand: 'acme' }], ['-othersite', { site: site === 'cn' ? 'intl' : 'cn' }]] as const) for (const [name, amount] of [['pro', 5000], ['pass', 700], ['skill', 1000], ['unlock', 600], ['topup', 1000]] as const) {
    const id = name + suffix;
    db.prepare('UPDATE orders SET terms = ? WHERE id = ?').run(JSON.stringify({ ...getOrder(id)!.terms, ...change }), id);
    for (let i = 0; i < 2; i++) assert.deepEqual(pay(id, amount), { ok: false, reason: 'sold_elsewhere' }, id);
    assert.equal(getOrder(id)!.status, 'pending');
    assert.equal(count("admin_audit WHERE action = 'paid_order_sold_elsewhere' AND json_extract(detail, '$.outTradeNo') = ?", id), 1, 'reported once');
}
assert.deepEqual({ ledger: count('wallet_ledger'), rights: count('entitlements'), bought: count('purchases'), pro: count('pro_payment') }, before, 'nothing was given out');
console.log(`  OK   ${site}: orders of another brand and of the other site are reported, not given out`);

// From before the record: AI WorkDeck's own, as before.
make('old-topup', 'recharge', null, 2500);
db.prepare("UPDATE orders SET terms = NULL WHERE id = 'old-topup'").run();
once('old-topup', 2500);
assert.equal(one("SELECT SUM(amountCents) AS n FROM wallet_ledger WHERE refOrderId = 'old-topup' AND kind = 'recharge'").n, 2500);
console.log(`  OK   ${site}: an order from before the record is settled as before`);
process.exit(0);
