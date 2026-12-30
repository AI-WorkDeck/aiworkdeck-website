/**
 * Asking again for a code of an order that already exists (app/api/payment/create). WeChat refuses a number that is paid
 * or closed; the person must then see "paid" or get a new order, never "payment failed". WeChat is a stand-in here.
 * Run in an empty directory: NEXT_PUBLIC_AWD_SITE=cn npx tsx --tsconfig "$REPO/tsconfig.json" "$REPO/scripts/verify-payment-retry.mts"
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
process.env.NEXT_PUBLIC_AWD_SITE = 'cn';
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = (await import('node:async_hooks')).AsyncLocalStorage;
const { NextRequest } = await import('next/server');
const { workAsyncStorage } = await import('next/dist/server/app-render/work-async-storage.external.js');
const { createUser } = await import('../lib/users');
const { generateApiKey } = await import('../lib/api-keys');
const { getDb } = await import('../lib/db');
const { getOrder } = await import('../lib/orders');
const { wxpayAdapter } = await import('../lib/payments/wxpay-adapter');
const { hasEntitlement } = await import('../lib/purchases');
const { POST } = await import('../app/api/payment/create/route');

const at = new Date().toISOString();
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/plugins.json', JSON.stringify(['test-one'].map(id => ({ id, name: id, version: '1.0.0', description: 'x', permissions: [], status: 'approved', authorId: 'nobody', authorName: 'x', publishedAt: at, submittedAt: at, updatedAt: at, downloads: 0, priceCents: 1990, pricingModel: 'once' }))));
const price = 1990;
const newUser = async (name: string) => { const { user } = await createUser({ username: name, displayName: name, email: `${name}@firm.example`, password: 'made-up-password' }); return { id: user!.id, auth: `Bearer ${generateApiKey(user!.id).key!.plaintextKey}` }; };
const buy = async (auth: string, amount = price) => {
  const res = await workAsyncStorage.run({ forceStatic: true } as never, () => POST(new NextRequest('https://www.aiworkdeck.com/api/payment/create', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: auth },
    body: JSON.stringify({ amount, kind: 'purchase', skuId: 'plugin:test-one', idempotencyKey: `purchase:plugin:test-one:${amount}`, lang: 'en' }),
  })));
  return { status: res.status, ...(await res.json()) };
};
const orders = (id: string) => getDb().prepare('SELECT outTradeNo, status, idempotencyKey FROM orders WHERE userId = ? ORDER BY rowid').all(id) as { outTradeNo: string; status: string; idempotencyKey: string | null }[];

// WeChat: a number is open until it is paid or closed; then it takes no new order with that number
type State = 'NOTPAY' | 'SUCCESS' | 'CLOSED';
const wechat = new Map<string, State>(); let down = false, asked = 0, received = price;
wxpayAdapter.isConfigured = () => true;
wxpayAdapter.createCharge = async ({ outTradeNo }) => {
  if (down) throw new Error('unreachable');
  const state = wechat.get(outTradeNo) ?? 'NOTPAY';
  if (state !== 'NOTPAY') throw new Error(state === 'SUCCESS' ? 'ORDERPAID' : 'ORDER_CLOSED');
  wechat.set(outTradeNo, state);
  return { channel: 'wxpay', present: 'qrcode', codeUrl: `weixin://${outTradeNo}`, qrCode: 'fixture' };
};
wxpayAdapter.queryCharge = async no => {
  if (++asked > 200) throw new Error('asks WeChat without an end');
  if (down) throw new Error('unreachable');
  const state = wechat.get(no);
  return { channel: 'wxpay', outTradeNo: no, paid: state === 'SUCCESS', closed: state === 'CLOSED', amountMinor: received, currency: 'CNY', transactionId: `t-${no}` };
};

{ // asked again while it is open: the same order, so nobody can pay twice
  const u = await newUser('open');
  const a = await buy(u.auth), b = await buy(u.auth);
  assert.equal(a.status, 200); assert.equal(b.outTradeNo, a.outTradeNo); assert.equal(orders(u.id).length, 1);
}
{ // left unpaid until WeChat closed it: a new order, and the old one is over
  const u = await newUser('closed');
  const a = await buy(u.auth); wechat.set(a.outTradeNo, 'CLOSED');
  const b = await buy(u.auth);
  assert.equal(b.status, 200, JSON.stringify(b)); assert.equal(b.present, 'qrcode'); assert.notEqual(b.outTradeNo, a.outTradeNo);
  assert.deepEqual(orders(u.id).map(o => [o.status, !!o.idempotencyKey]), [['closed', false], ['pending', true]]);
  assert.equal((await buy(u.auth)).outTradeNo, b.outTradeNo, 'and the new one is used from now on');
}
{ // closed, and the price has changed since: the old price is not kept
  const u = await newUser('price');
  const a = await buy(u.auth); wechat.set(a.outTradeNo, 'CLOSED');
  getDb().prepare('UPDATE orders SET amountCents = ?, idempotencyKey = ? WHERE outTradeNo = ?').run(price - 100, `purchase:plugin:test-one:${price - 100}`, a.outTradeNo);
  const b = await buy(u.auth, price - 100);
  assert.equal(b.status, 400); assert.match(b.error, /current price/); assert.deepEqual(orders(u.id).map(o => o.status), ['closed']);
}
{ // paid, but the notice has not reached us: credited once, and the answer is "paid"
  const u = await newUser('paid');
  const a = await buy(u.auth); wechat.set(a.outTradeNo, 'SUCCESS');
  const b = await buy(u.auth);
  assert.deepEqual([b.status, b.success], ['paid', true]); assert.equal(getOrder(a.outTradeNo)!.status, 'paid'); assert.equal(hasEntitlement(u.id, 'plugin:test-one'), true);
  const c = await buy(u.auth);
  assert.ok(c.status === 'paid' || c.code === 'already_owned', 'later: the window can show success'); assert.equal(orders(u.id).length, 1);
}
{ // WeChat cannot be reached: an error, and nothing is given up
  const u = await newUser('down');
  const a = await buy(u.auth); down = true;
  assert.equal((await buy(u.auth)).status, 500); down = false;
  assert.deepEqual(orders(u.id).map(o => o.status), ['pending']); assert.equal((await buy(u.auth)).outTradeNo, a.outTradeNo);
}
{ // closed here already, for example by hand, but the key was kept: a new order all the same
  const u = await newUser('byhand');
  const a = await buy(u.auth); wechat.set(a.outTradeNo, 'CLOSED');
  getDb().prepare("UPDATE orders SET status = 'closed' WHERE outTradeNo = ?").run(a.outTradeNo);
  const b = await buy(u.auth); assert.equal(b.status, 200, JSON.stringify(b)); assert.notEqual(b.outTradeNo, a.outTradeNo);
}
{ // the old order cannot be let go: goes round once, then says so
  const u = await newUser('stuck');
  const a = await buy(u.auth); wechat.set(a.outTradeNo, 'CLOSED');
  getDb().exec('CREATE TEMP TRIGGER stuck BEFORE UPDATE ON orders BEGIN SELECT RAISE(IGNORE); END'); asked = 0;
  assert.equal((await buy(u.auth)).status, 500); assert.equal(asked, 2, 'a hard limit'); getDb().exec('DROP TRIGGER stuck');
}
{ // paid, but our own checks refuse it: a person has to look, nothing is credited and no second order made
  const u = await newUser('refused');
  const a = await buy(u.auth); wechat.set(a.outTradeNo, 'SUCCESS');
  received = price - 1;
  const b = await buy(u.auth); assert.equal(b.status, 409); assert.match(b.error, /manual verification/);
  received = price;
  // an order in another currency was not placed here: no payment is offered, WeChat is not asked
  getDb().prepare('UPDATE orders SET currency = ? WHERE outTradeNo = ?').run('USD', a.outTradeNo); asked = 0;
  const c = await buy(u.auth); assert.equal(c.status, 409); assert.equal(c.code, 'order_sold_elsewhere'); assert.equal(asked, 0);
  assert.equal(hasEntitlement(u.id, 'plugin:test-one'), false); assert.deepEqual(orders(u.id).map(o => o.status), ['pending']);
}
console.log('PASS asking again for a payment code: open, closed, new price, paid, WeChat down, closed by hand, no endless loop, needs a person');
