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
const changes = async (after: unknown = 0, secret = 'synthetic-internal-secret', reader?: string) => {
  const res = await POST(new NextRequest('http://localhost/api/internal/account', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret }, body: JSON.stringify({ action: 'sign-in-changes', after, ...(reader ? { reader } : {}) }),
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

// 14. Deleting an account: one row that ends every sign-in, removed once every expected server confirmed it (dev-board#2372).
const { deleteAccount } = await import('../lib/account-deletion');
const { purgeSignInChanges } = await import('../lib/sign-in-changes');
process.env.AWD_SIGN_IN_CHANGE_READERS = 'cloud,case';
const leaving = async (name: string) => {
  const u = await newUser(name);
  keys.issueLoginKey(u, 'Office Add-in', true);
  keys.revokeApiKey(u, (db.prepare('SELECT id FROM api_keys WHERE userId = ?').get(u) as { id: number }).id);
  const result = await deleteAccount(u);
  assert.equal((result as { deleted?: boolean }).deleted ?? true, true, JSON.stringify(result));
  const all = (await changes(0, undefined, 'probe')).body.changes.filter((c: { accountId: string }) => c.accountId === u);
  assert.equal(all.length, 1, 'Earlier rows of the account are gone; one deletion row is left');
  assert.deepEqual([all[0].deleted, all[0].all, all[0].keys], [true, true, []]);
  assert.match(all[0].at, /T\d\d:00:00\.000Z$/, 'The time is rounded to the hour, so it cannot be matched to the deletion record');
  assert.ok(Date.parse(all[0].at) >= Date.now() - 60_000);
  return all[0].id as number;
};
const gone1 = await leaving('leaving-1');
// 'probe' is not an expected reader, so looking does not confirm anything
const present = async (id: number) => (await changes(id - 1, undefined, 'probe')).body.changes.some((c: { id: number }) => c.id === id);
const old = (await changes(gone1 - 1)).body;
assert.ok(!old.changes.some((c: { id: number }) => c.id === gone1), 'A server that sends no reader stops before a deletion row');
assert.ok(old.last >= gone1, 'and still sees that the list goes on, so it reads it again after its upgrade');
assert.ok(!(await changes()).body.changes.some((c: { deleted: boolean }) => c.deleted), 'Never a deletion row without a reader');
const position = (r: string) => (db.prepare('SELECT position FROM sign_in_reader WHERE name = ?').get(r) as { position: number } | undefined)?.position;
await changes(old.last + 100, undefined, 'case');
assert.equal(position('case'), undefined, 'A position ahead of the list (restored database) is not taken as a confirmation');
await changes(gone1, undefined, 'cloud');
assert.ok(await present(gone1), 'Kept while the case server has not read it');
const lastBefore = (await changes()).body.last;
await changes(gone1, undefined, 'case');
assert.ok(!(await present(gone1)), 'Removed once both servers confirmed');
assert.equal((await changes()).body.last, lastBefore, 'The list never moves backwards');
const gone2 = await leaving('leaving-2');
await changes(gone2, undefined, 'cloud');
purgeSignInChanges(new Date(Date.now() + 86_400_000));
assert.ok(await present(gone2), 'One server down: kept for now');
const warnings: string[] = [];
const warn = console.warn;
console.warn = (m: string) => { warnings.push(String(m)); };
purgeSignInChanges(new Date(Date.now() + 8 * 86_400_000));
console.warn = warn;
assert.ok(!(await present(gone2)), 'Removed after the 7-day limit');
assert.ok(warnings.some(w => w.includes('case')), 'with a warning naming the server that did not confirm');
const gone3 = await leaving('leaving-3');
await changes(gone3, undefined, 'case');
assert.ok(await present(gone3));
await changes(gone3, undefined, 'cloud');
assert.ok(!(await present(gone3)), 'A server that catches up later confirms too');
assert.equal((await changes(0, 'synthetic-internal-secret', 'Bad Name')).status, 400);

// 15. The list of closed accounts, for a server that was away longer than a deletion row lasts (dev-board#2970).
const closed = async (body: Record<string, unknown> = {}, secret = 'synthetic-internal-secret') => {
  const res = await POST(new NextRequest('http://localhost/api/internal/account', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret }, body: JSON.stringify({ action: 'closed-accounts', ...body }),
  }));
  return { status: res.status, body: res.status === 200 ? await res.json() : await res.text() };
};
type Closed = { accountId: string; closedAt: string; status: string };
const refused = await closed({}, 'wrong');
assert.deepEqual([refused.status, refused.body], [404, ''], 'Only a caller with the shared secret gets an answer');
const list = (await closed()).body as { accounts: Closed[]; more: boolean };
const usersFile = () => JSON.parse(fs.readFileSync('data/users.json', 'utf8')) as { id: string; deletedAt?: string; email: string }[];
const gone3Id = usersFile().filter(u => u.deletedAt).map(u => u.id).sort();
assert.equal(gone3Id.length, 3);
assert.deepEqual(list.accounts.map(a => a.accountId).sort(), gone3Id, 'Every closed account and no open one, also after its deletion row is gone');
assert.equal(list.more, false);
for (const a of list.accounts) {
  assert.deepEqual(Object.keys(a).sort(), ['accountId', 'closedAt', 'status'], 'Nothing else about the person');
  assert.equal(a.status, 'closed');
  assert.match(a.closedAt, /T\d\d:00:00\.000Z$/, 'The hour, never the exact time');
}
// Clean-up on the website still running: the account is closed all the same
db.prepare("INSERT INTO account_closing (userId, startedAt, username, displayName) VALUES (?, ?, 'deleted-x', 'x')").run(gone3Id[0], new Date().toISOString());
assert.equal(((await closed()).body.accounts as Closed[]).find(a => a.accountId === gone3Id[0])!.status, 'closing');
db.prepare('DELETE FROM account_closing').run();
// Pages: 450 closures, 250 of them within one hour, each listed exactly once, oldest first
const many = Array.from({ length: 450 }, (_, i) => ({ id: crypto.randomUUID(), username: `deleted-${i}`, email: '', passwordHash: '', displayName: 'x', createdAt: '2024-01-01T00:00:00.000Z',
  deletedAt: new Date(Date.parse('2025-01-01T00:10:00.000Z') + (i < 250 ? i * 1000 : i * 3600_000)).toISOString() }));
fs.writeFileSync('data/users.json', JSON.stringify([...usersFile(), ...many, { ...many[0], id: 'unreadable-time', deletedAt: '1' }]));
const seen: Closed[] = [];
let at: Record<string, unknown> = { since: '2025-01-01T00:00:00.000Z' }, pages = 0;
for (;;) {
  const page = (await closed(at)).body as { accounts: Closed[]; more: boolean };
  assert.ok(page.accounts.length <= 200 && ++pages < 10);
  seen.push(...page.accounts);
  if (!page.more) break;
  const lastSeen = page.accounts.at(-1)!;
  at = { since: lastSeen.closedAt, after: lastSeen.accountId };
}
assert.deepEqual(seen.map(a => a.accountId).sort(), [...many.map(u => u.id), ...gone3Id].sort());
assert.deepEqual(seen.map(a => a.closedAt), seen.map(a => a.closedAt).sort());
const recent = (await closed({ since: new Date(Date.now() - 86_400_000).toISOString() })).body.accounts as Closed[];
assert.deepEqual(recent.map(a => a.accountId).sort(), gone3Id, 'Only closures since the given time');
// A standard UTC time without milliseconds means the same moment; anything looser is still refused
const page2 = { since: seen[199].closedAt, after: seen[199].accountId };
assert.match(page2.since, /:00:00\.000Z$/);
assert.deepEqual(await closed({ ...page2, since: page2.since.replace('.000Z', 'Z') }), await closed(page2));
for (const since of ['2025-02-30T00:00:00Z', '2025-01-01T00:00:00', '2025-01-01T00:00Z', '2025-01-01T00:00:00+00:00', '2025-01-01T00:00:00.0Z', '2025-01-01', ''])
  assert.equal((await closed({ since })).status, 400, since);
for (const bad of [{ since: 'yesterday' }, { since: 5 }, { since: '2025-01-01T00:00:00.000Z', after: 5 }, { after: gone3Id[0] }])
  assert.equal((await closed(bad)).status, 400, JSON.stringify(bad));

console.log('PASS: change list per device and per account; AI key replaced, settled and retried; list of closed accounts');
process.exit(0);
