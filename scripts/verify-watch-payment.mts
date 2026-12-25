/** A payment window that has no answer yet must not call it a failure (lib/watch-payment.ts). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mock } from 'node:test';
import { askPayment, latestOnly, watchPayment, QUICK_MS, SLOW_MS, CODE_LIFE_MS } from '../lib/watch-payment';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const pass = async (ms: number, step: number) => { for (let t = 0; t < ms; t += step) { mock.timers.tick(step); await settle(); } };
let expired = 0, paidShown = 0;
const start = async (keepWatching: boolean, answer: () => Promise<boolean>) => {
  const seen = { asked: 0, unconfirmed: 0 };
  expired = 0; paidShown = 0;
  const stop = watchPayment(() => { seen.asked++; return answer(); }, { quickTries: 60, onPaid: () => { paidShown++; }, onUnconfirmed: () => { seen.unconfirmed++; }, keepWatching, onExpired: () => { expired++; } });
  await settle();
  return { seen, stop };
};

{ // nobody pays for a while, then somebody does
  let paid = false;
  const { seen } = await start(true, async () => paid);
  assert.equal(seen.asked, 1, 'asks at once');
  await pass(58 * QUICK_MS, QUICK_MS); assert.deepEqual(seen, { asked: 59, unconfirmed: 0 });
  await pass(QUICK_MS, QUICK_MS); assert.deepEqual(seen, { asked: 60, unconfirmed: 1 }, 'says once that nothing is confirmed');
  await pass(3 * SLOW_MS, SLOW_MS); assert.deepEqual(seen, { asked: 63, unconfirmed: 1 }, 'and goes on asking, slower');
  paid = true; await pass(SLOW_MS, SLOW_MS); assert.equal(seen.asked, 64, 'a late payment is still noticed');
  await pass(5 * SLOW_MS, SLOW_MS); assert.equal(seen.asked, 64, 'then it is over'); assert.equal(paidShown, 1);
}
{ // the window closes
  const { seen, stop } = await start(true, async () => false);
  await pass(5 * QUICK_MS, QUICK_MS); stop(); const n = seen.asked;
  await pass(CODE_LIFE_MS + 20 * SLOW_MS, SLOW_MS); assert.deepEqual([seen, expired], [{ asked: n, unconfirmed: 0 }, 0], 'a closed window says and asks nothing');
}
{ // nobody pays: the code expires
  const { seen } = await start(true, async () => false);
  await pass(CODE_LIFE_MS - 10 * SLOW_MS, SLOW_MS); assert.equal(expired, 0, 'not before the two hours are over');
  await pass(20 * SLOW_MS, SLOW_MS); const n = seen.asked; assert.equal(expired, 1, 'an expired code is called expired, once');
  await pass(20 * SLOW_MS, SLOW_MS); assert.equal(seen.asked, n, 'nobody asks for ever');
}
{ // paid by phone, the computer sleeps for three hours and wakes before the network is back
  let online = true, paid = false;
  await start(true, async () => { if (!online) throw new Error('offline'); return paid; });
  await pass(5 * QUICK_MS, QUICK_MS); paid = true; online = false;
  mock.timers.tick(3 * 60 * 60_000); await settle(); await pass(5 * SLOW_MS, SLOW_MS);
  assert.deepEqual([expired, paidShown], [0, 0], 'no answer does not mean expired');
  online = true; await pass(SLOW_MS, SLOW_MS); assert.deepEqual([expired, paidShown], [0, 1], 'the first answer counts');
}
{ // the answer arrives when the window is already closed
  let answer = (_: boolean) => {};
  const { stop } = await start(true, () => new Promise<boolean>(r => { answer = r; }));
  stop(); answer(true); await settle(); assert.equal(paidShown, 0, 'it must not cover the next code');
}
{ // back from the Stripe page: no code to keep
  const { seen } = await start(false, async () => false);
  await pass(300 * QUICK_MS, QUICK_MS); assert.deepEqual(seen, { asked: 60, unconfirmed: 1 });
}
{ // the window was closed, or another order begun, while this one was being made
  const orders = latestOnly();
  const first = orders.begin(); assert.equal(first(), true);
  orders.cancel(); assert.equal(first(), false);
  const second = orders.begin(), third = orders.begin(); assert.deepEqual([first(), second(), third()], [false, false, true]);
  orders.leave(); assert.equal(third(), false); orders.enter(); assert.equal(third(), true);
}
mock.timers.reset();
{ // what counts as an answer
  const real = globalThis.fetch; const reply = (status: number, body: unknown) => { globalThis.fetch = (async () => Response.json(body, { status })) as typeof fetch; };
  reply(200, { order: { status: 'paid', kind: 'recharge' } }); assert.equal((await askPayment('x')).status, 'paid');
  reply(200, { order: { status: 'pending' } }); assert.equal((await askPayment('x')).status, 'pending');
  reply(404, { error: 'x' }); await assert.rejects(askPayment('x'), 'signed out in another tab: says nothing about the payment');
  reply(409, { error: 'x' }); await assert.rejects(askPayment('x'), 'needs a person: not "not paid"');
  reply(502, { error: 'x' }); await assert.rejects(askPayment('x'), 'the server could not ask: no answer');
  globalThis.fetch = real;
}
for (const f of ['app/[lang]/account/RechargeDialog.tsx', 'components/purchase/BuyButton.tsx', 'components/pricing/ProCheckout.tsx']) {
  const s = fs.readFileSync(f, 'utf8');
  assert.match(s, /onUnconfirmed: \(\) => setUnconfirmed\(true\)|\(\) => setUnconfirmed\(true\), true\)/, `${f}: keeps the code`);
  assert.match(s, /newCode/, `${f}: the button says what it does`);
  assert.match(s, /if \([^)]*!wanted\(\)\) return;/, `${f}: an order that is no longer wanted is not shown`);
  assert.ok(s.includes('orders.cancel()') && s.includes('orders.leave()'), `${f}: closing the window and leaving the page both count`);
  assert.match(s, /codeExpired|labels\.expired/, `${f}: an expired code is not offered`);
  assert.doesNotMatch(s, /setErrorMsg\((labels\.timeout|t\.rechargeTimeout)\)/, `${f}: no timeout as an error`);
}
assert.match(fs.readFileSync('app/[lang]/account/RechargeDialog.tsx', 'utf8'), /rechargeAmountLabel\}: \{formatSiteAmount\(codeCents\)\}/, 'the amount belongs to the code, not to the input field');
assert.match(fs.readFileSync('app/[lang]/account/RechargeDialog.tsx', 'utf8'), /setLoading\(true\);\s*setStatus\('idle'\)/, 'a new code is being made: not "payment failed"');
console.log('PASS an unconfirmed payment keeps its code and is not called failed');
