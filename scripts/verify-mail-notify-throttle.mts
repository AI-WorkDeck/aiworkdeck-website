/**
 * W36: notification mail stays near 5 a second (the sending service is shared with login codes) and retries when it is told to slow down.
 *   npx tsx --tsconfig tsconfig.json scripts/verify-mail-notify-throttle.mts
 */
import assert from 'node:assert/strict';
import { fakeMail } from './fake-mail.mjs';
const { attempts: calls, replies, leaks } = await fakeMail();
const { sendNotifyMail } = await import('../lib/mail-notify');

// The first mail also loads the mail library: not part of the timing.
assert.ok(await sendNotifyMail({ to: 'first@example.test', subject: 's', text: 't' }));
calls.length = 0;
const results = await Promise.all(Array.from({ length: 12 }, (_, i) => sendNotifyMail({ to: `u${i}@example.test`, subject: 's', text: 't' })));
assert.ok(results.every(Boolean), 'all 12 sent');
assert.equal(calls.length, 12);
// Measured when each mail arrives, so a busy machine moves single gaps a little; the rate over all of them is the strict check.
for (let i = 1; i < calls.length; i++) assert.ok(calls[i] - calls[i - 1] >= 150, `gap ${i} is ${calls[i] - calls[i - 1]}ms`);
const span = calls[calls.length - 1] - calls[0];
assert.ok(11 / (span / 1000) <= 5.5, `rate ${(11 / (span / 1000)).toFixed(1)}/s stays near 5/s`);

calls.length = 0; replies.push('busy');
assert.equal(await sendNotifyMail({ to: 'r@example.test', subject: 's', text: 't' }), true, '429 is retried');
assert.equal(calls.length, 2);
assert.ok(calls[1] - calls[0] >= 990, 'waits Retry-After');

calls.length = 0; replies.push('busy', 'busy', 'busy', 'busy', 'busy');
assert.equal(await sendNotifyMail({ to: 'r@example.test', subject: 's', text: 't' }), false, 'gives up after 3 attempts');
assert.equal(calls.length, 3);
assert.deepEqual(leaks, []);
console.log('PASS mail-notify: ≤5/s queue, 429 retry with Retry-After, 3 attempts max');
