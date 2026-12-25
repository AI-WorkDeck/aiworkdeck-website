/** A payment window that has no answer yet must not call it a failure (lib/watch-payment.ts). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mock } from 'node:test';
import { latestOnly, watchPayment, QUICK_MS, SLOW_MS, CODE_LIFE_MS } from '../lib/watch-payment';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const pass = async (ms: number, step: number) => { for (let t = 0; t < ms; t += step) { mock.timers.tick(step); await settle(); } };
let expired = 0;
const start = async (keepWatching: boolean, answer: () => Promise<boolean>) => {
  const seen = { asked: 0, unconfirmed: 0 };
  expired = 0;
  const stop = watchPayment(() => { seen.asked++; return answer(); }, { quickTries: 60, onUnconfirmed: () => seen.unconfirmed++, keepWatching, onExpired: () => expired++ });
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
  await pass(5 * SLOW_MS, SLOW_MS); assert.equal(seen.asked, 64, 'then it is over');
}
{ // the window closes
  const { seen, stop } = await start(true, async () => false);
  await pass(5 * QUICK_MS, QUICK_MS); stop(); const n = seen.asked;
  await pass(CODE_LIFE_MS + 20 * SLOW_MS, SLOW_MS); assert.deepEqual([seen, expired], [{ asked: n, unconfirmed: 0 }, 0], 'a closed window says and asks nothing');
}
{ // a lost connection is not a failure, and nobody asks for ever
  const { seen } = await start(true, async () => { throw new Error('offline'); });
  await pass(CODE_LIFE_MS - 10 * SLOW_MS, SLOW_MS); assert.equal(expired, 0, 'not before the two hours are over');
  await pass(20 * SLOW_MS, SLOW_MS); const n = seen.asked; assert.equal(seen.unconfirmed, 1);
  assert.equal(expired, 1, 'an expired code is called expired, once');
  await pass(20 * SLOW_MS, SLOW_MS); assert.equal(seen.asked, n, 'stops when the code has expired');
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
for (const f of ['app/[lang]/account/RechargeDialog.tsx', 'components/purchase/BuyButton.tsx', 'components/pricing/ProCheckout.tsx']) {
  const s = fs.readFileSync(f, 'utf8');
  assert.match(s, /onUnconfirmed: \(\) => setUnconfirmed\(true\)|\(\) => setUnconfirmed\(true\), true\)/, `${f}: keeps the code`);
  assert.match(s, /if \([^)]*!wanted\(\)\) return;/, `${f}: an order that is no longer wanted is not shown`);
  assert.ok(s.includes('orders.cancel()') && s.includes('orders.leave()'), `${f}: closing the window and leaving the page both count`);
  assert.match(s, /codeExpired|labels\.expired/, `${f}: an expired code is not offered`);
  assert.doesNotMatch(s, /setErrorMsg\((labels\.timeout|t\.rechargeTimeout)\)/, `${f}: no timeout as an error`);
}
assert.match(fs.readFileSync('app/[lang]/account/RechargeDialog.tsx', 'utf8'), /rechargeAmountLabel\}: \{formatSiteAmount\(codeCents\)\}/, 'the amount belongs to the code, not to the input field');
console.log('PASS an unconfirmed payment keeps its code and is not called failed');
