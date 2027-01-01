/**
 * Personal Pro on the international site (USD, Stripe Checkout one-time 30-day pass), and the mainland site unchanged.
 *
 * intl: create subscription order -> Stripe Checkout called with 199 / 1999 USD cents and return URLs on the host the
 * buyer started on -> signed webhook settles -> Pro period with the USD allowance (2000 cents, no weekly limit, 3 GiB) visible to
 * the desktop endpoints; wrong amount / currency / session never settles; replays write nothing; intro limited to 3.
 * cn: CNY constants, allowance and the WeChat create path are unchanged.
 *
 * Run in an empty directory (data/awd.db is created in cwd), once per site:
 *   cd <empty dir> && NEXT_PUBLIC_AWD_SITE=intl npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-intl-pro.mts
 *   cd <empty dir> && NEXT_PUBLIC_AWD_SITE=cn   npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-intl-pro.mts
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { AsyncLocalStorage } from 'node:async_hooks';

// Next's request storage expects this global outside the Next runtime.
(globalThis as unknown as { AsyncLocalStorage: typeof AsyncLocalStorage }).AsyncLocalStorage = AsyncLocalStorage;

const require = createRequire(import.meta.url);
const cwd = process.cwd();
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), 'run in an isolated empty directory');
delete process.env.PRO_PURCHASE_ENABLED;
delete process.env.NEXT_PUBLIC_BASE_URL;
process.env.AWD_KEY_ENCRYPTION_SECRET = 'verify-intl-pro-secret';
process.env.STRIPE_SECRET_KEY = 'sk_test_verify_only';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_verify_only';
fs.mkdirSync(path.join(cwd, 'data'), { recursive: true });
const users = ['buyer', 'intro', 'forged'].map((name) => ({
  id: crypto.randomUUID(), username: `${name}-user`, email: `${name}@test.local`, passwordHash: 'x:y', displayName: name, createdAt: new Date().toISOString(),
}));
fs.writeFileSync(path.join(cwd, 'data', 'users.json'), JSON.stringify(users));
const [buyer, introUser, earlyBuyer] = users.map((u) => u.id);

const { siteConfig } = await import('@/lib/site-config');
const { agreed } = await import('./agreed-account.mjs');
users.forEach((u) => agreed(u.id));
const pricing = await import('@/lib/saas-pricing');
const pro = await import('@/lib/pro-products');
const { getOrder, createOrder } = await import('@/lib/orders');
const { getDb } = await import('@/lib/db');
const { generateApiKey } = await import('@/lib/api-keys');
const { getPaymentAdapter } = await import('@/lib/payments');
const { subscriptionSnapshot } = await import('@/lib/subscription');
const { getSpendableBalance } = await import('@/lib/credits');
const { POST: createPayment } = await import('@/app/api/payment/create/route');
const { workAsyncStorage } = require('next/dist/server/app-render/work-async-storage.external.js');
const { NextRequest } = require('next/server');

let checked = 0;
const ok = (name: string) => { checked++; console.log('  OK  ', name); };
const db = getDb();
const count = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const bearer = (userId: string) => `Bearer ${generateApiKey(userId).key!.plaintextKey}`;
const create = (authorization: string, body: Record<string, unknown>, host = 'www.aiworkdeck.us') =>
  workAsyncStorage.run({ forceStatic: true }, () => createPayment(new NextRequest(`https://${host}/api/payment/create`, {
    method: 'POST', headers: { 'content-type': 'application/json', host, authorization }, body: JSON.stringify({ lang: 'en', ...body }),
  })));

if (siteConfig.currency === 'CNY') {
  console.log('\n[cn] mainland Pro unchanged');
  assert.deepEqual(pricing.SAAS_PRICE_FEN, { proIntroMonthly: 990, proMonthly: 14900, proYearly: 149000 });
  assert.equal(pricing.SAAS_PRICING.proIntroMonthly, '¥9.9');
  assert.equal(pricing.SAAS_PRICING.proMonthly, '¥149');
  assert.equal(pricing.SITE_SAAS_PRICING, pricing.SAAS_PRICING, 'cn pages use the CNY display prices');
  assert.equal(pricing.SITE_PRO_PRICE_MINOR, pricing.SAAS_PRICE_FEN, 'cn checkout uses the CNY fen prices');
  assert.deepEqual({ ...pricing.SUBSCRIPTION_LIMITS }, { monthlyCents: 74500, weeklyCents: 20000, cloudStorageBytes: 3 * 1024 ** 3, relayBytes: 200 * 1024 ** 2 });
  const quote = pro.getProIntroQuote(db, buyer);
  assert.equal(quote.priceCents, 990);
  assert.equal(quote.standardPriceCents, 14900);
  ok('CNY prices, allowance (74500 / 20000) and intro quote unchanged');

  const adapter = getPaymentAdapter();
  const saved = { isConfigured: adapter.isConfigured, createCharge: adapter.createCharge };
  const amounts: number[] = [];
  adapter.isConfigured = () => true;
  adapter.createCharge = async (input) => {
    amounts.push(input.amountMinor);
    return { channel: 'wxpay', present: 'qrcode', codeUrl: 'weixin://fixture', qrCode: 'fixture' };
  };
  try {
    const auth = bearer(buyer);
    const res = await create(auth, { amount: 990, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: 'cn-intro' }, 'www.aiworkdeck.com');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.present, 'qrcode');
    assert.equal(getOrder(body.outTradeNo)?.currency, 'CNY');
    assert.equal((await create(auth, { amount: 199, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: 'cn-usd' }, 'www.aiworkdeck.com')).status, 400);
    assert.deepEqual(amounts, [990]);
    ok('cn create: WeChat QR at 990 fen; a USD-cents amount is rejected');
  } finally {
    Object.assign(adapter, saved);
  }
  console.log(`\nverify-intl-pro (cn): ${checked} checks passed`);
  process.exit(0);
}

console.log('\n[1] USD prices and allowance come from lib/saas-pricing.ts');
{
  assert.deepEqual(pricing.SAAS_PRICE_CENTS_USD, { proIntroMonthly: 199, proMonthly: 1999 });
  assert.equal(pricing.SAAS_PRICING_USD.proIntroMonthly, `$${(199 / 100).toFixed(2)}`);
  assert.equal(pricing.SAAS_PRICING_USD.proMonthly, `$${(1999 / 100).toFixed(2)}`);
  assert.equal(pricing.SITE_SAAS_PRICING, pricing.SAAS_PRICING_USD);
  assert.equal(pricing.SITE_PRO_PRICE_MINOR, pricing.SAAS_PRICE_CENTS_USD);
  assert.deepEqual({ ...pricing.SUBSCRIPTION_LIMITS }, { monthlyCents: 2000, weeklyCents: 2000, cloudStorageBytes: 3 * 1024 ** 3, relayBytes: 200 * 1024 ** 2 });
  assert.ok('product' in pro.validateProPurchase('pro_monthly', 1999, 'USD'));
  assert.ok('product' in pro.validateProPurchase('pro_monthly_intro', 199, 'USD'));
  assert.deepEqual(pro.validateProPurchase('pro_monthly', 14900, 'USD'), { error: 'amount_mismatch' });
  assert.deepEqual(pro.validateProPurchase('pro_yearly', 149000, 'USD'), { error: 'not_purchasable' });
  ok('$1.99 intro / $19.99 monthly = 199 / 1999 cents; allowance 2000 / 2000 cents; yearly not sold');
}

// Intercept the Stripe SDK at its outbound boundary: no network, no real Checkout Session.
const Stripe = require('stripe');
const proto = Stripe.StripeResource.prototype as { _makeRequest: (...a: unknown[]) => Promise<unknown> };
const originalRequest = proto._makeRequest;
type SessionParams = { mode: string; client_reference_id: string; metadata: Record<string, string>; success_url: string; cancel_url: string;
  line_items: { quantity: number; price_data: { currency: string; unit_amount: number } }[] };
const sessions: SessionParams[] = [];
type Remote = { id: string; url: string | null; status: string; payment_status: string; client_reference_id: string; amount_total: number; currency: string; payment_intent: string };
/** What Stripe knows. It gives the same answer to the same idempotency key, and refuses the key with other parameters. */
const remote = new Map<string, Remote>();
const byKey = new Map<string, { params: string; id: string }>();
let stripeDown = false;
proto._makeRequest = async (method: unknown, endpoint: unknown, params: unknown, options: unknown) => {
  await new Promise((r) => setTimeout(r, 5));
  if (stripeDown) throw new Error('fixture: Stripe cannot be reached');
  if (method === 'GET') {
    const found = remote.get(String(endpoint).split('/').pop()!);
    if (!found) throw Object.assign(new Error('No such checkout.session'), { code: 'resource_missing', statusCode: 404 });
    return { ...found };
  }
  assert.equal(method, 'POST');
  assert.equal(endpoint, '/v1/checkout/sessions');
  const p = params as SessionParams;
  const key = (options as { idempotencyKey?: string } | undefined)?.idempotencyKey;
  const known = key ? byKey.get(key) : undefined;
  if (known) {
    if (known.params !== JSON.stringify(p)) throw new Stripe.errors.StripeIdempotencyError({ message: 'Keys for idempotent requests can only be used with the same parameters' });
    return { ...remote.get(known.id)! };
  }
  sessions.push(p);
  const id = `cs_test_${sessions.length}`;
  remote.set(id, { id, url: `https://checkout.stripe.com/c/test_${sessions.length}`, status: 'open', payment_status: 'unpaid', client_reference_id: p.client_reference_id,
    amount_total: p.line_items[0].price_data.unit_amount, currency: 'usd', payment_intent: `pi_${id}` });
  if (key) byKey.set(key, { params: JSON.stringify(p), id });
  return { ...remote.get(id)! };
};
const { POST: stripeWebhook } = await import('@/app/api/payment/stripe/webhook/route');
const deliver = async (outTradeNo: string, overrides: Record<string, unknown> = {}, type = 'checkout.session.completed') => {
  const order = getOrder(outTradeNo)!;
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, data: { object: {
    id: order.providerRef, client_reference_id: outTradeNo, payment_status: 'paid', amount_total: order.amount, currency: 'usd',
    payment_intent: `pi_${outTradeNo}`, metadata: { outTradeNo, app: 'aiworkdeck' }, ...overrides,
  } } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_verify_only' });
  const res = await stripeWebhook(new NextRequest('https://www.workdeck.ai/api/payment/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body: payload }));
  return { status: res.status as number, body: await res.json() };
};

try {
  console.log('\n[2] create: Stripe Checkout one-time payment at the USD price, back to the starting host');
  const auth = bearer(buyer);
  let introOrder: string;
  {
    const res = await create(auth, { amount: 199, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: 'intl-intro-1' });
    assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
    const body = await res.json();
    assert.equal(body.present, 'redirect');
    assert.match(body.redirectUrl, /^https:\/\/checkout\.stripe\.com\//);
    introOrder = body.outTradeNo;
    const s = sessions.at(-1)!;
    assert.equal(s.mode, 'payment', 'one-time Checkout payment, not a Stripe subscription');
    assert.deepEqual(s.line_items.map((l) => [l.quantity, l.price_data.currency, l.price_data.unit_amount]), [[1, 'usd', 199]]);
    assert.equal(s.client_reference_id, introOrder);
    assert.deepEqual(s.metadata, { outTradeNo: introOrder, app: 'aiworkdeck' });
    for (const [key, result] of [['success_url', 'success'], ['cancel_url', 'cancel']] as const) {
      const url = new URL(s[key]);
      assert.equal(url.origin, 'https://www.aiworkdeck.us');
      assert.equal(url.pathname, '/en/account');
      assert.equal(url.searchParams.get('checkout'), result);
      assert.equal(url.searchParams.get('order'), introOrder);
    }
    const order = getOrder(introOrder)!;
    assert.deepEqual([order.kind, order.skuId, order.amount, order.currency, order.channel, order.status, order.userId, order.providerRef],
      ['subscription', 'pro_monthly_intro', 199, 'USD', 'stripe', 'pending', buyer, `cs_test_${sessions.length}`]);
    ok('pro_monthly_intro -> Checkout mode=payment, 199 usd cents; return to https://www.aiworkdeck.us/en/account');
  }
  {
    const n = sessions.length;
    const ws = await create(auth, { amount: 199, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: 'intl-host-ws' }, 'www.workdeck.ai');
    assert.equal(ws.status, 200);
    assert.equal(new URL(sessions.at(-1)!.success_url).origin, 'https://www.workdeck.ai');
    const evil = await create(auth, { amount: 199, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: 'intl-host-evil' }, 'www.aiworkdeck.us.evil.test');
    assert.equal(evil.status, 200);
    assert.equal(new URL(sessions.at(-1)!.success_url).origin, siteConfig.origin);
    assert.equal(sessions.length, n + 2);
    ok('workdeck.ai buyers return to workdeck.ai; an unknown Host falls back to the site origin');
  }
  {
    const n = sessions.length;
    for (const [amount, skuId, status] of [[14900, 'pro_monthly', 400], [990, 'pro_monthly_intro', 400], [1999, 'pro_monthly_intro', 400], [199, 'pro_monthly', 400], [149000, 'pro_yearly', 400]] as const) {
      const res = await create(auth, { amount, kind: 'subscription', skuId, idempotencyKey: `bad-${skuId}-${amount}` });
      assert.equal(res.status, status, `${skuId} ${amount}`);
    }
    process.env.PRO_PURCHASE_ENABLED = 'false';
    const off = await create(auth, { amount: 1999, kind: 'subscription', skuId: 'pro_monthly', idempotencyKey: 'flag-off' });
    assert.equal(off.status, 403);
    assert.equal((await off.json()).code, 'pro_purchase_disabled');
    delete process.env.PRO_PURCHASE_ENABLED;
    assert.equal(sessions.length, n, 'rejected orders never reach Stripe');
    ok('CNY amounts, swapped intro/standard amounts and yearly rejected; kill switch 403; zero Stripe calls');
  }

  console.log('\n[3] webhook settle activates Pro with the USD allowance');
  {
    const r = await deliver(introOrder);
    assert.deepEqual([r.status, r.body.settled], [200, true]);
    assert.equal(getOrder(introOrder)!.status, 'paid');
    const ent = db.prepare("SELECT expiresAt FROM entitlements WHERE userId = ? AND feature = 'pro'").get(buyer) as { expiresAt: string };
    const days = (Date.parse(ent.expiresAt) - Date.now()) / 86400000;
    assert.ok(days > 29.9 && days < 30.1, `30-day pass, got ${days}`);
    const pay = db.prepare('SELECT plan, amountCents FROM pro_payment WHERE outTradeNo = ?').get(introOrder) as { plan: string; amountCents: number };
    assert.deepEqual({ ...pay }, { plan: 'monthly', amountCents: 199 });
    const period = db.prepare('SELECT monthlyCents, weeklyCents FROM subscription_period WHERE outTradeNo = ?').get(introOrder) as { monthlyCents: number; weeklyCents: number };
    assert.deepEqual({ ...period }, { monthlyCents: 2000, weeklyCents: 2000 });
    const attrs = JSON.parse((db.prepare("SELECT attrs FROM billing_event WHERE eventName = 'subscription_paid' AND outTradeNo = ?").get(introOrder) as { attrs: string }).attrs);
    assert.deepEqual([attrs.currency, attrs.channel, attrs.amount_cents], ['USD', 'stripe', 199]);
    const snap = subscriptionSnapshot(buyer);
    assert.deepEqual([snap.active, snap.monthlyLimitCents, snap.weeklyLimitCents, snap.availableCents, snap.cloudStorageBytes], [true, 2000, 2000, 2000, 3 * 1024 ** 3]);
    assert.equal(getSpendableBalance(buyer), 2000, 'AI quota sync funds from the whole USD allowance');
    ok('paid -> 30-day Pro, pro_payment 199, period allowance 2000 / 2000 USD cents, spendable 2000');

    const { GET: subscriptionGET } = await import('@/app/api/account/subscription/route');
    const { GET: entitlementsGET } = await import('@/app/api/account/entitlements/route');
    const desktop = (url: string) => new NextRequest(url, { headers: { authorization: auth } });
    const sub = (await (await subscriptionGET(desktop('https://www.aiworkdeck.us/api/account/subscription'))).json()).subscription;
    assert.deepEqual([sub.active, sub.monthlyLimitCents, sub.weeklyLimitCents, sub.cloudStorageBytes], [true, 2000, 2000, 3 * 1024 ** 3]);
    assert.deepEqual([sub.introOffer.priceCents, sub.introOffer.standardPriceCents, sub.introOffer.remainingMonths], [199, 1999, 2]);
    const ents = (await (await entitlementsGET(desktop('https://www.aiworkdeck.us/api/account/entitlements'))).json()).entitlements.map((e: { feature: string }) => e.feature);
    for (const f of ['pro', 'plan.pro', 'cloud.storage.3gb']) assert.ok(ents.includes(f), f);
    ok('desktop /api/account/subscription and /entitlements report Pro, USD allowance, 3 GiB, intro 2 of 3 left');

    const snapshot = () => [count('SELECT COUNT(*) AS n FROM pro_payment'), count('SELECT COUNT(*) AS n FROM billing_event'), count('SELECT COUNT(*) AS n FROM subscription_period'),
      (db.prepare("SELECT expiresAt FROM entitlements WHERE userId = ? AND feature = 'pro'").get(buyer) as { expiresAt: string }).expiresAt];
    const before = snapshot();
    const again = await deliver(introOrder, {}, 'checkout.session.async_payment_succeeded');
    assert.deepEqual([again.status, again.body.settled], [200, true]);
    assert.deepEqual(snapshot(), before, 'replayed event writes nothing');
    ok('replayed / async event -> settled, zero writes');
  }

  console.log('\n[4] wrong amount / currency / session never settles');
  {
    const res = await create(auth, { amount: 1999, kind: 'subscription', skuId: 'pro_monthly', idempotencyKey: 'intl-std-1' });
    assert.equal(res.status, 200);
    const std = (await res.json()).outTradeNo;
    assert.equal(sessions.at(-1)!.line_items[0].price_data.unit_amount, 1999);
    const writes = () => [count('SELECT COUNT(*) AS n FROM pro_payment'), count('SELECT COUNT(*) AS n FROM subscription_period')];
    const before = writes();
    for (const [overrides, reason] of [[{ amount_total: 199 }, 'amount_mismatch'], [{ currency: 'cny' }, 'currency_mismatch'], [{ currency: 'cny', amount_total: 14900 }, 'currency_mismatch']] as const) {
      const r = await deliver(std, overrides);
      assert.deepEqual([r.status, r.body.settled, r.body.reason], [200, false, reason]);
    }
    const other = await deliver(std, { id: 'cs_not_ours' });
    assert.deepEqual([other.status, other.body.settled], [200, undefined]);
    assert.equal(getOrder(std)!.status, 'pending');
    assert.deepEqual(writes(), before);
    const good = await deliver(std);
    assert.equal(good.body.settled, true);
    ok('199 for a 1999 order, CNY currency, foreign session: 2xx, not settled; exact USD amount settles');

    // The list price changed while the order was open: the customer who pays the amount of the order gets Pro, once.
    createOrder({ id: 'INTL-OLD-PRICE', outTradeNo: 'INTL-OLD-PRICE', description: 'Pro', amount: 1499, status: 'pending', userId: earlyBuyer,
      kind: 'subscription', skuId: 'pro_monthly', channel: 'stripe', currency: 'USD', providerRef: 'cs_old_price' });
    const wrong = await deliver('INTL-OLD-PRICE', { amount_total: 1999 });
    assert.deepEqual([wrong.status, wrong.body.settled, wrong.body.reason], [200, false, 'amount_mismatch'], "today's price does not pay an order with another amount");
    for (let i = 0; i < 2; i++) assert.equal((await deliver('INTL-OLD-PRICE')).body.settled, true);
    assert.equal(getOrder('INTL-OLD-PRICE')!.status, 'paid');
    assert.equal(count("SELECT COUNT(*) AS n FROM entitlements WHERE userId = ? AND feature = 'pro'", earlyBuyer), 1);
    assert.equal(count('SELECT COUNT(*) AS n FROM pro_payment WHERE userId = ? AND amountCents = 1499', earlyBuyer), 1);
    ok('order made before a price change: settles for its own amount, once; the new price is refused');
  }

  console.log('\n[4b] one order has one checkout: a retry never loses a payment');
  {
    const audit = (no: string) => count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'stripe_payment_not_matched' AND json_extract(detail, '$.outTradeNo') = ?", no);
    const passes = (no: string) => count('SELECT COUNT(*) AS n FROM pro_payment WHERE outTradeNo = ?', no);
    const ask = (key: string, host?: string) => create(auth, { amount: 1999, kind: 'subscription', skuId: 'pro_monthly', idempotencyKey: key }, host);
    const open = async (key: string) => (await (await ask(key)).json()) as { outTradeNo: string; redirectUrl: string };

    const first = await open('retry-1');
    const paidWith = getOrder(first.outTradeNo)!.providerRef!;
    const made = sessions.length;
    const again = await open('retry-1');
    assert.deepEqual([again.outTradeNo, again.redirectUrl, sessions.length], [first.outTradeNo, first.redirectUrl, made], 'the retry gives the same checkout');
    const late = await deliver(first.outTradeNo, { id: paidWith }, 'checkout.session.async_payment_succeeded');
    assert.deepEqual([late.body.settled, getOrder(first.outTradeNo)!.status, passes(first.outTradeNo)], [true, 'paid', 1], 'a late payment of the first checkout counts');
    ok('retry -> the same checkout; its late payment gives Pro');

    const [a, b, c] = await Promise.all([open('retry-2'), open('retry-2'), ask('retry-2', 'www.workdeck.ai').then((r: Response) => r.json())]);
    assert.equal(sessions.length, made + 1, 'requests at the same time make one checkout');
    assert.deepEqual([b.redirectUrl, c.redirectUrl], [a.redirectUrl, a.redirectUrl]);
    ok('requests at the same time, also from the other domain -> one checkout');

    // The answer of Stripe got lost before it was stored.
    db.prepare('UPDATE orders SET providerRef = NULL WHERE outTradeNo = ?').run(a.outTradeNo);
    assert.equal((await open('retry-2')).redirectUrl, a.redirectUrl); assert.equal(sessions.length, made + 1);
    stripeDown = true;
    assert.equal((await ask('retry-2')).status, 500, 'no second checkout while the first cannot be read');
    stripeDown = false;
    ok('lost answer or no connection -> no second checkout');

    // Paid, but our webhook has not come yet: the retry settles it instead of asking for more money.
    const ref = getOrder(a.outTradeNo)!.providerRef!;
    Object.assign(remote.get(ref)!, { status: 'complete', url: null });
    const waiting = await ask('retry-2');
    assert.deepEqual([waiting.status, (await waiting.json()).code, getOrder(a.outTradeNo)!.status], [409, 'payment_processing', 'pending'], 'a bank transfer on its way');
    Object.assign(remote.get(ref)!, { payment_status: 'paid' });
    const settled = await (await ask('retry-2')).json();
    assert.deepEqual([settled.success, settled.status, passes(a.outTradeNo), sessions.length], [true, 'paid', 1, made + 1]);
    assert.equal((await deliver(a.outTradeNo)).body.settled, true); assert.equal(passes(a.outTradeNo), 1);
    ok('checkout already paid -> settled once; payment on its way -> no new checkout');

    // The phone apps' top-up goes through its own route.
    process.env.AWD_MOBILE_BILLING_SECRET = 'verify-mobile-secret-0123456789';
    const { POST: internal } = await import('@/app/api/internal/account/route');
    const topUp = async () => {
      const res = await workAsyncStorage.run({ forceStatic: true }, () => internal(new NextRequest('http://127.0.0.1/api/internal/account', { method: 'POST',
        headers: { 'content-type': 'application/json', 'x-internal-secret': process.env.AWD_MOBILE_BILLING_SECRET! }, body: JSON.stringify({ action: 'create-recharge', accountId: buyer, amountCents: 1000, idempotencyKey: 'app-1' }) })));
      return { status: res.status, ...(await res.json()) } as { status: number; outTradeNo: string; redirectUrl?: string; error?: string };
    };
    const app = await topUp();
    assert.equal(app.status, 200);
    assert.equal((await topUp()).redirectUrl, app.redirectUrl);
    const appRef = remote.get(getOrder(app.outTradeNo)!.providerRef!)!;
    Object.assign(appRef, { status: 'complete', url: null });
    assert.deepEqual([(await topUp()).error, getOrder(app.outTradeNo)!.status], ['payment_processing', 'pending']);
    appRef.payment_status = 'paid';
    assert.deepEqual([(await topUp()).error, getOrder(app.outTradeNo)!.status], ['order_already_paid', 'paid']);
    assert.equal(count("SELECT COUNT(*) AS n FROM wallet_ledger WHERE refOrderId = ? AND kind = 'recharge'", app.outTradeNo), 1);
    ok('phone app top-up: the same checkout; already paid -> settled once');

    // The price list changes between the order and the retry (the case of the review): same checkout, and its payment counts.
    const early = await open('retry-price'); const earlyRef = getOrder(early.outTradeNo)!.providerRef!; const soFar = sessions.length;
    const monthly = pro.PRO_PRODUCTS.find((p) => p.skuId === 'pro_monthly') as { priceCentsUsd?: number };
    monthly.priceCentsUsd = 2200;
    try {
      assert.deepEqual([(await open('retry-price')).redirectUrl, sessions.length], [early.redirectUrl, soFar]);
      assert.equal((await ask('new-order-old-price')).status, 400, 'a new order takes the new price');
      assert.equal((await deliver(early.outTradeNo, { id: earlyRef }, 'checkout.session.async_payment_succeeded')).body.settled, true);
      assert.deepEqual([passes(early.outTradeNo), audit(early.outTradeNo)], [1, 0]);
    } finally { monthly.priceCentsUsd = 1999; }
    ok('retry after a price change -> the same checkout; its late payment gives Pro');

    // Only a checkout that nobody can pay any more is replaced.
    const old = await open('retry-3'); const oldRef = getOrder(old.outTradeNo)!.providerRef!;
    Object.assign(remote.get(oldRef)!, { status: 'expired', url: null });
    const fresh = await open('retry-3');
    assert.notEqual(fresh.redirectUrl, old.redirectUrl); assert.equal(fresh.outTradeNo, old.outTradeNo);
    // A paid checkout that is not the one of the order, from before this fix: not given out, reported for a person to see.
    for (let i = 0; i < 2; i++) assert.equal((await deliver(old.outTradeNo, { id: oldRef, payment_intent: 'pi_other' })).body.settled, undefined);
    assert.deepEqual([getOrder(old.outTradeNo)!.status, passes(old.outTradeNo), audit(old.outTradeNo)], ['pending', 0, 1]);
    assert.equal((await deliver(old.outTradeNo)).body.settled, true);
    await deliver(old.outTradeNo, { id: oldRef, payment_intent: 'pi_other' });
    assert.equal(audit(old.outTradeNo), 1, 'the same payment again, now that the order is paid: still one entry');
    await deliver(old.outTradeNo, { id: 'cs_second', payment_intent: 'pi_second' });
    assert.deepEqual([passes(old.outTradeNo), audit(old.outTradeNo)], [1, 2], 'a second payment is reported for a refund');
    await deliver(old.outTradeNo, { id: 'cs_foreign', metadata: { app: 'another-product' } });
    assert.equal(audit(old.outTradeNo), 2, "another product's checkout is none of our business");
    ok('expired -> a new checkout; other or second payments are reported once, not given out');
  }

  console.log('\n[5] intro offer limited to 3 monthly passes, then $19.99');
  {
    const auth2 = bearer(introUser);
    for (let i = 1; i <= 3; i++) {
      const res = await create(auth2, { amount: 199, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: `intro-${i}` });
      assert.equal(res.status, 200);
      assert.equal((await deliver((await res.json()).outTradeNo)).body.settled, true);
    }
    const fourth = await create(auth2, { amount: 199, kind: 'subscription', skuId: 'pro_monthly_intro', idempotencyKey: 'intro-4' });
    assert.equal(fourth.status, 409);
    const body = await fourth.json();
    assert.equal(body.code, 'intro_quota_exhausted');
    assert.match(body.error, /\$19\.99 per 30 days/);
    assert.doesNotMatch(body.error, /¥/);
    assert.equal((await create(auth2, { amount: 1999, kind: 'subscription', skuId: 'pro_monthly', idempotencyKey: 'intro-std' })).status, 200);
    ok('3 intro passes at 199 -> 4th 409 quoting $19.99 -> pro_monthly 1999 accepted');
  }
} finally {
  proto._makeRequest = originalRequest;
}

console.log(`\nverify-intl-pro (intl): ${checked} checks passed`);
