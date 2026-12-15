// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign-in change list for the cloud backend, and replacement of the platform AI key. Synthetic data; OpenRouter is a local stub.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
process.env.NEXT_PUBLIC_AWD_SITE = 'intl';
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-platform-encryption';
process.env.AWD_MOBILE_BILLING_SECRET = 'synthetic-internal-secret';
process.env.OPENROUTER_PROVISIONING_KEY = 'synthetic-management-key';
const { NextRequest } = await import('next/server');
const { getDb, withTransaction } = await import('../lib/db');
const { createUser } = await import('../lib/users');
const keys = await import('../lib/api-keys');
const { grantCredits, getBalance } = await import('../lib/wallet');
const { syncAiQuota } = await import('../lib/ai-quota');
const { getActiveKeyRow } = await import('../lib/openrouter-keys');
const { finishKeyReplacements } = await import('../lib/openrouter-rotation');
const { completeSetup, resetPassword } = await import('../lib/password-flow');
const mgmt = await import('../lib/openrouter-mgmt');
const { POST } = await import('../app/api/internal/account/route');
(await import('../lib/fx-rate')).__setFxFetchForTests(async () => { throw new Error('offline'); });

const remote = new Map<string, { limit: number; usage: number; disabled: boolean }>();
let down = false, refuseDisable = false;
let onCreate: (() => Promise<void>) | null = null, onRead: (() => Promise<void>) | null = null;
mgmt.__setFetchForTests((async (input: unknown, init?: RequestInit) => {
  if (down) throw new TypeError('fetch failed');
  const path = String(input).replace('https://openrouter.ai/api/v1', ''), method = init?.method ?? 'GET';
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  if (path === '/keys' && method === 'POST') {
    if (onCreate) { const f = onCreate; onCreate = null; await f(); }
    const hash = `hash-${remote.size + 1}`;
    remote.set(hash, { limit: body.limit, usage: 0, disabled: false });
    return json({ data: { hash, limit: body.limit }, key: `sk-or-${hash}` });
  }
  if (method === 'GET' && onRead) { const f = onRead; onRead = null; await f(); }
  const key = remote.get(path.slice('/keys/'.length));
  if (!key) return json({ error: 'not found' }, 404);
  if (method === 'PATCH' && refuseDisable) return json({ error: 'unavailable' }, 500);
  if (method === 'PATCH') Object.assign(key, body);
  return json({ data: { ...key, hash: path.slice(6), limit_remaining: key.limit - key.usage } });
}) as typeof fetch);

const db = getDb();
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const newUser = async (name: string) => (await createUser({ username: name, email: `${name}@example.test`, password: 'test-password-only', displayName: name })).user!.id;
const changes = async (after: unknown = 0, secret = 'synthetic-internal-secret') => {
  const res = await POST(new NextRequest('http://localhost/api/internal/account', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret }, body: JSON.stringify({ action: 'sign-in-changes', after }),
  }));
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
};
const reset = async (name: string) => {
  const email = `${name}@example.test`;
  db.prepare('INSERT OR REPLACE INTO mail_code(scene,email,codeHash,expiresAt,attempts) VALUES(?,?,?,?,0)').run('password_reset', email, sha(`${email}:444444`), Date.now() + 60_000);
  await resetPassword({ email, code: '444444', password: 'another-test-password' });
};
const fund = (userId: string) => withTransaction(d => grantCredits(d, { userId, pool: 'topup', amountCents: 5000, ledgerKind: 'recharge' }));
const idle = () => finishKeyReplacements().then(() => new Promise(r => setTimeout(r, 20)));

// 1. The list is only for the internal channel, and empty at first.
assert.equal((await changes(0, 'wrong')).status, 404);
assert.equal((await changes(-1)).status, 400);
assert.deepEqual((await changes()).body, { last: 0, changes: [] });

// 2. Removing one device lists exactly that key, by hash only, once.
const one = await newUser('one');
const phone = keys.issueLoginKey(one, 'Office Add-in', true).plaintextKey;
const word = keys.issueLoginKey(one, 'Office Add-in', true).plaintextKey;
const idOf = (plain: string) => (db.prepare('SELECT id FROM api_keys WHERE keyHash = ?').get(sha(plain)) as { id: number }).id;
assert.ok(keys.revokeApiKey(one, idOf(phone)));
assert.ok(!keys.revokeApiKey(one, idOf(phone)));
const single = (await changes()).body;
assert.equal(single.changes.length, 1);
assert.equal(single.changes[0].all, false);
assert.equal(single.changes[0].accountId, one);
assert.deepEqual(single.changes[0].keys.map((k: { hash: string }) => k.hash), [sha(phone)]);
assert.ok(!JSON.stringify(single).includes('awdk_'));

// 3. A password reset lists the whole account with its keys; reading on from a position returns only what is new.
await reset('one');
const whole = (await changes(single.last)).body;
assert.equal(whole.changes.length, 1);
assert.equal(whole.changes[0].all, true);
assert.deepEqual(whole.changes[0].keys.map((k: { hash: string }) => k.hash).sort(), [sha(phone), sha(word)].sort(), 'Every key ended by then, also ones removed earlier');
assert.equal((await changes(whole.last)).body.changes.length, 0);
const again = keys.issueLoginKey(one, 'Office Add-in', true).plaintextKey;
await reset('one');
const second = (await changes(whole.last)).body.changes[0];
assert.deepEqual(second.keys.map((k: { hash: string }) => k.hash), [sha(again)], 'A later change lists only what ended since the previous one');

// 4. The first password of an older account follows the same rule.
const older = await newUser('older');
const olderKey = keys.issueLoginKey(older, 'Office Add-in', true).plaintextKey;
const stored = JSON.parse(fs.readFileSync('data/users.json', 'utf8'));
stored.find((u: { id: string }) => u.id === older).passwordHash = null;
fs.writeFileSync('data/users.json', JSON.stringify(stored));
const ticket = crypto.randomBytes(32).toString('base64url');
db.prepare('INSERT INTO password_setup_ticket(tokenHash,userId,account,expiresAt) VALUES(?,?,?,?)').run(sha(ticket), older, 'older@example.test', Date.now() + 60_000);
await completeSetup({ setupToken: ticket, password: 'another-test-password' });
const setup = (await changes(whole.last + 1)).body;
assert.deepEqual([setup.changes[0].accountId, setup.changes[0].all, setup.changes[0].keys[0].hash], [older, true, sha(olderKey)]);

// 5. A reset replaces the AI key: old one disabled, its last usage charged once, then one new key.
const ai = await newUser('with-ai');
fund(ai);
await syncAiQuota(ai);
const before = getActiveKeyRow(ai)!;
remote.get(before.orKeyHash)!.usage = 0.5;
await reset('with-ai');
await idle();
assert.equal(remote.get(before.orKeyHash)!.disabled, true);
const charged = 5000 - getBalance(ai);
assert.ok(charged > 0, 'Usage before the reset is still charged');
await syncAiQuota(ai);
const after = getActiveKeyRow(ai)!;
assert.notEqual(after.orKeyHash, before.orKeyHash);
assert.equal(remote.get(after.orKeyHash)!.disabled, false);
assert.equal(5000 - getBalance(ai), charged, 'No second charge');

// 6. Provider unreachable during the reset: no new key meanwhile, and the job finishes once it is back.
down = true;
await reset('with-ai');
await idle();
assert.equal(getActiveKeyRow(ai), undefined, 'The old key is no longer handed out');
await assert.rejects(syncAiQuota(ai));
assert.equal(remote.size, 2, 'No extra key was created');
assert.equal((await finishKeyReplacements()).failed, 1);
down = false;
refuseDisable = true;
await assert.rejects(syncAiQuota(ai));
assert.equal(remote.size, 2, 'A new key waits until the old one is confirmed off');
refuseDisable = false;
assert.equal((await finishKeyReplacements()).failed, 0);
assert.equal(remote.get(after.orKeyHash)!.disabled, true);
assert.equal((await finishKeyReplacements()).failed, 0);
await syncAiQuota(ai);
assert.equal([...remote.values()].filter(k => !k.disabled).length, 1);

// 7. Usage the provider reports late is still charged, hourly.
const held = getBalance(ai);
remote.get(after.orKeyHash)!.usage += 0.5;
await finishKeyReplacements(new Date(Date.now() + 2 * 3600_000));
assert.ok(getBalance(ai) < held);

// 8. A key already gone at the provider does not block the account.
const gone = await newUser('gone');
fund(gone);
await syncAiQuota(gone);
remote.delete(getActiveKeyRow(gone)!.orKeyHash);
await reset('gone');
await idle();
assert.equal((await finishKeyReplacements()).failed, 0);

// 9. Postpaid accounts: the last usage is charged once, the reserved amount moves to the new key.
process.env.AWD_POSTPAID_ENABLED = 'true';
const { acceptPostpaid, registerCreditGrant, cloudState, POSTPAID_VERSION } = await import('../lib/postpaid');
const post = await newUser('postpaid');
acceptPostpaid(post, POSTPAID_VERSION);
withTransaction(d => registerCreditGrant(d, post, 'grant', 1000, new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString()));
await syncAiQuota(post);
const postKey = getActiveKeyRow(post)!;
const reserved = cloudState(post).billing.reservedCreditCents;
remote.get(postKey.orKeyHash)!.usage = 0.1;
await reset('postpaid');
await idle();
assert.equal(remote.get(postKey.orKeyHash)!.disabled, true);
const owed = cloudState(post).billing.debtCents;
assert.ok(owed > 0);
assert.ok(cloudState(post).billing.reservedCreditCents < reserved, 'The last usage is taken out of the reservation, not on top of it');
const reservedAfter = cloudState(post).billing.reservedCreditCents;
await syncAiQuota(post);
const postNext = getActiveKeyRow(post)!;
assert.notEqual(postNext.orKeyHash, postKey.orKeyHash);
await syncAiQuota(post);
assert.equal(cloudState(post).billing.debtCents, owed, 'Charged once');
assert.equal(cloudState(post).billing.reservedCreditCents, reservedAfter, 'The rest of the reservation moves to the new key');
assert.equal(remote.get(postKey.orKeyHash)!.disabled, true, 'Never switched on again');

// 10. Deleting an account removes its rows without moving the list backwards.
const lastBefore = (await changes()).body.last;
withTransaction(d => { keys.deleteApiKeysByUser(d, gone); });
const left = (await changes()).body;
assert.ok(!left.changes.some((c: { accountId: string }) => c.accountId === gone));
assert.equal(left.last, lastBefore);

// 11. One quota lock per process: the timer bundle and the route bundles share it through globalThis.
const locks = (globalThis as unknown as Record<symbol, { running: Map<string, Promise<unknown>> }>)[Symbol.for('awd.ai-quota.locks')];
assert.ok(locks?.running instanceof Map, 'The lock lives on globalThis');
const locked = await newUser('locked');
fund(locked);
let release!: () => void;
locks.running.set(locked, new Promise<void>(r => { release = r; }));
let synced = false;
const waiting = syncAiQuota(locked).then(() => { synced = true; });
await new Promise(r => setTimeout(r, 50));
assert.equal(synced, false, 'A sync waits for a lock taken in another module instance');
release();
await waiting;

// 12. A password change while a new key is being made: that key is never handed out and gets switched off.
for (const postpaidUser of [false, true]) {
  const name = postpaidUser ? 'race-post' : 'race';
  const racer = await newUser(name);
  if (postpaidUser) {
    acceptPostpaid(racer, POSTPAID_VERSION);
    withTransaction(d => registerCreditGrant(d, racer, 'grant', 1000, new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString()));
  } else fund(racer);
  const count: number = remote.size;
  onCreate = () => reset(name);
  await assert.rejects(syncAiQuota(racer), /key_superseded/);
  const made: string = [...remote.keys()][count];
  assert.equal(getActiveKeyRow(racer), undefined, `${name}: the key made during the change is not in use`);
  await idle();
  assert.equal(remote.get(made)!.disabled, true, `${name}: and it is switched off at the provider`);
  await syncAiQuota(racer);
  assert.ok(getActiveKeyRow(racer), `${name}: the next sync makes a fresh key`);
}

// 13. A device removed while its AI-key request waits on the provider gets no key.
const { POST: aiKey } = await import('../app/api/account/ai-key/route');
const asker = await newUser('asker');
fund(asker);
await syncAiQuota(asker);
const askerKey = keys.issueLoginKey(asker, 'Office Add-in', true).plaintextKey;
const ask = () => aiKey(new NextRequest('http://localhost/api/account/ai-key', { method: 'POST', headers: { authorization: `Bearer ${askerKey}` } }));
assert.equal((await ask()).status, 200);
onRead = async () => { keys.revokeApiKey(asker, idOf(askerKey)); };
assert.equal((await ask()).status, 401);

console.log('PASS: change list per device and per account; AI key replaced, settled and retried');
process.exit(0);
