/** "Email me the link": one mail per person and window, and the answer is what really happened (lib/one-per-window.ts). */
import assert from 'node:assert/strict';
import { onePerWindow } from '../lib/one-per-window';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let sent = 0;
const mail = (ok: boolean) => async () => { sent++; await wait(10); return ok; };

const once = onePerWindow(150);
assert.deepEqual(await Promise.all(Array.from({ length: 10 }, () => once('a', mail(true)))), Array(10).fill(true));
assert.equal(sent, 1, 'ten requests at the same moment send one mail');
assert.equal(await once('a', mail(true)), true); assert.equal(sent, 1, 'and none later in the window');
assert.equal(await once('b', mail(true)), true); assert.equal(sent, 2, 'another person is not held up');
await wait(170); assert.equal(await once('a', mail(true)), true); assert.equal(sent, 3, 'after the window it sends again');

sent = 0;
assert.deepEqual(await Promise.all([once('c', mail(false)), once('c', mail(false))]), [false, false], 'a refused mail is not called sent, to nobody');
assert.equal(sent, 1);
assert.equal(await once('c', mail(true)), true, 'and can be tried again at once'); assert.equal(sent, 2);
assert.equal(await once('d', async () => { throw new Error('down'); }), false);
console.log('PASS one mail per person and window, with the true answer');
