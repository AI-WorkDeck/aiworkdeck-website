// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// dev-board#430: one limit of 10 keys; a desktop key goes only when no phone / Office add-in key may go, and AI keeps working.
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-platform-encryption';
const { createUser } = await import('../lib/users');
const { getDb } = await import('../lib/db');
const { BRIDGE_KEY_TTL_MS, MAX_ACTIVE_KEYS, countActiveKeys, findUserByApiKey, issueLoginKey, listApiKeys, revokeApiKey } = await import('../lib/api-keys');
const { listSignInChanges } = await import('../lib/sign-in-changes');
const { resolveKeyUser } = await import('../lib/account-auth');
const { issueRuntimeToken, resolveRuntimeUser } = await import('../lib/platform-ai/auth');
const { NextRequest } = await import('next/server');
const { POST: exchange } = await import('../app/api/auth/exchange-key/route');
const { GET: me } = await import('../app/api/account/me/route');
const { GET: aiUsage } = await import('../app/api/account/ai-usage/route');

const password = 'test-password-only';
const newUser = async (name: string) => {
  const { user } = await createUser({ username: name, email: `${name}@example.test`, password, displayName: name });
  assert.ok(user);
  // The China site refuses accounts without a phone number after the binding deadline.
  const users = JSON.parse(fs.readFileSync('data/users.json', 'utf8'));
  users.find((u: { id: string }) => u.id === user.id).phone = `138${String(users.length).padStart(8, '0')}`;
  fs.writeFileSync('data/users.json', JSON.stringify(users));
  return user.id;
};
const signIn = async (account: string, extra: Record<string, unknown>) => {
  const res = await exchange(new NextRequest('https://site.example/api/auth/exchange-key', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account, password, ...extra }),
  }));
  assert.equal(res.status, 200);
  return (await res.json()).key as string;
};
const bearer = (token: string, path = '/api/account/me', method = 'GET') =>
  new NextRequest(`https://site.example${path}`, { method, headers: { authorization: `Bearer ${token}` } });
/** One phone / add-in sign-in as the cloud backend does it: exchange, read the account, keep only the AI token. */
const bridgeSignIn = async (userId: string, account: string) => {
  const key = await signIn(account, { deviceName: addinLabel, bridge: true });
  assert.equal((await me(bearer(key))).status, 200);
  return { key, ai: issueRuntimeToken(userId, bearer(key)), id: listApiKeys(userId)[0].id };
};
const aiWorks = (ai: string, userId: string) => resolveRuntimeUser(bearer(ai))?.id === userId;

const addinLabel = process.env.NEXT_PUBLIC_AWD_SITE === 'intl' ? 'Office Add-in' : 'Office 插件';
/** These rounds stand for days of use; one account has a limit of sign-ins in a quarter of an hour (lib/login-throttle.ts). */
const later = () => getDb().prepare("DELETE FROM login_attempt WHERE scope = 'signin'").run();
const atMostTen = (userId: string) => assert.ok(countActiveKeys(userId) <= MAX_ACTIVE_KEYS, 'Never more than 10 keys in total');
/** Age every key the account has now, so later sign-ins are strictly newer. */
const age = (userId: string) => getDb().prepare("UPDATE api_keys SET createdAt = strftime('%Y-%m-%dT%H:%M:%fZ', createdAt, '-1 day') WHERE userId = ?").run(userId);

// 1a. Full with one old desktop and nine keys from before the mark: phone / add-in keys go first, the desktop and AI stay.
const full = await newUser('full');
const desktop = await signIn('full', { deviceName: 'Laptop (Mac)' });
age(full);
for (let i = 1; i < MAX_ACTIVE_KEYS; i++) issueLoginKey(full, addinLabel);
age(full);
assert.equal(countActiveKeys(full), MAX_ACTIVE_KEYS);
let last = '';
for (let i = 0; i < 15; i++) { last = (await bridgeSignIn(full, 'full')).ai; atMostTen(full); assert.ok(aiWorks(last, full)); }
const second = await signIn('full', { deviceName: 'New laptop (Mac)', bridge: 'true' });
atMostTen(full);
assert.equal(findUserByApiKey(desktop)?.id, full, 'The old desktop still works');
assert.equal(findUserByApiKey(second)?.id, full, 'Only a boolean true marks a bridge key');
assert.ok(aiWorks(last, full), 'AI on the phone still works');
// More desktops: the newest phone key is kept while any other key can go, then the oldest desktop goes.
later();
for (let i = 0; i < 7; i++) { await signIn('full', { deviceName: `Desktop ${i} (Mac)` }); atMostTen(full); }
assert.ok(findUserByApiKey(desktop) && aiWorks(last, full), 'Nine desktops and the newest phone key fit');
await signIn('full', { deviceName: 'Desktop 10 (Mac)' });
atMostTen(full);
assert.equal(findUserByApiKey(desktop), undefined, 'Only then does the oldest desktop go');
assert.ok(findUserByApiKey(second) && aiWorks(last, full), 'The key behind the AI token is kept');

// 1b. Ten desktops and no phone key: the first phone sign-in takes one desktop, later ones take none.
const ten = await newUser('ten');
const desktops = Array.from({ length: MAX_ACTIVE_KEYS }, (_, i) => { age(ten); return issueLoginKey(ten, `Desktop ${i} (Windows)`).plaintextKey; });
for (let i = 0; i < 4; i++) {
  assert.ok(aiWorks((await bridgeSignIn(ten, 'ten')).ai, ten));
  atMostTen(ten);
  assert.deepEqual(desktops.map(k => !!findUserByApiKey(k)), desktops.map((_, d) => d > 0), 'Only the oldest desktop was removed');
}

// 1c. A server that does not send the mark yet is recognised by its fixed device name.
const oldServer = await newUser('old');
const laptop = await signIn('old', { deviceName: 'Laptop (Mac)' });
for (let i = 0; i < 12; i++) { age(oldServer); await signIn('old', { deviceName: addinLabel }); atMostTen(oldServer); }
assert.equal(findUserByApiKey(laptop)?.id, oldServer, 'Old-server sign-ins do not push out the desktop either');
const oldAi = issueRuntimeToken(oldServer, bearer(await signIn('old', { deviceName: addinLabel })));
later();
for (let i = 0; i < 11; i++) await signIn('old', { deviceName: `Desktop ${i} (Mac)` });
assert.ok(aiWorks(oldAi, oldServer), 'The newest phone / add-in key is kept for old servers too');

// 2. Phone then Word, and Word then phone: both sign-ins' AI tokens stay valid.
const both = await newUser('both');
const phone = await bridgeSignIn(both, 'both');
const word = await bridgeSignIn(both, 'both');
assert.ok(aiWorks(phone.ai, both) && aiWorks(word.ai, both), 'A second sign-in does not end AI for the first');

// 3. After 10 minutes the key itself is refused everywhere, while the AI token derived from it keeps working.
getDb().prepare('UPDATE api_keys SET createdAt = ? WHERE id = ?').run(new Date(Date.now() - BRIDGE_KEY_TTL_MS - 1000).toISOString(), phone.id);
assert.equal((await me(bearer(phone.key))).status, 401, 'The key stops working for direct calls');
assert.throws(() => issueRuntimeToken(both, bearer(phone.key)), 'An expired key cannot mint an AI token');
assert.ok(aiWorks(phone.ai, both), 'The AI token outlives the key');

// 4. Even a fresh key is refused wherever the sign-in flow does not need it.
// The exact set of files that opt in, helpers included: adding one must be a deliberate change here too.
const root = new URL('..', import.meta.url).pathname;
const optedIn = ['app', 'lib', 'middleware.ts'].flatMap(d => d.endsWith('.ts') ? [d]
  : (fs.readdirSync(`${root}${d}`, { recursive: true }) as string[]).filter(f => /\.tsx?$/.test(f)).map(f => `${d}/${f}`))
  .filter(f => fs.readFileSync(`${root}${f}`, 'utf8').includes('allowBridge')).sort();
assert.deepEqual(optedIn, ['app/api/account/ai-key/route.ts', 'app/api/account/ai-usage/route.ts', 'app/api/account/me/route.ts',
  'lib/account-auth.ts', 'lib/api-keys.ts'], 'The last two define the option');
assert.notEqual((await aiUsage(bearer(word.key, '/api/account/ai-usage'))).status, 401, 'The backend reads the AI price basis with it');
assert.equal(findUserByApiKey(word.key), undefined);
assert.equal(resolveKeyUser(bearer(word.key)), null, 'Refused unless a route opts in');
for (const [path, method] of [['ledger', 'GET'], ['entitlements', 'GET'], ['redeem', 'POST'], ['keys/self/revoke', 'POST'], ['trial', 'GET']] as const) {
  const route = await import(`../app/api/account/${path}/route`);
  const res = await route[method](bearer(word.key, `/api/account/${path}`, method)).catch((e: Error) => e);
  // Routes that fall back to the browser session need Next's request scope, which only runs once the key was refused.
  assert.ok(res instanceof Error ? /request scope/.test(res.message) : res.status === 401, `${path} refuses a bridge key`);
}

// 5. The eleventh phone / add-in sign-in removes the oldest one; newer sign-ins keep their AI.
const many = await newUser('many');
const all: Awaited<ReturnType<typeof bridgeSignIn>>[] = [];
for (let i = 0; i < MAX_ACTIVE_KEYS + 1; i++) {
  all.push(await bridgeSignIn(many, 'many'));
  getDb().prepare('UPDATE api_keys SET createdAt = ? WHERE id = ?').run(new Date(Date.now() - (60 - i) * 1000).toISOString(), all[i].id);
}
assert.deepEqual(all.map(s => aiWorks(s.ai, many)), all.map((_, i) => i > 0), 'Only the oldest sign-in lost its key');

// 6. Revoking one key on the account page stops AI for that sign-in only.
assert.ok(revokeApiKey(many, all[5].id));
assert.ok(!aiWorks(all[5].ai, many) && aiWorks(all[6].ai, many));

// 7. Auto-evicting keys at the 10-key limit records one sign_in_change row per evicted key,
//    matching single-device revocation, without touching the newly issued key or other active keys.
const storedKey = (id: number) => getDb()
  .prepare('SELECT keyHash AS hash, createdAt, revokedAt FROM api_keys WHERE id = ?')
  .get(id) as { hash: string; createdAt: string; revokedAt: string | null };
const changesFor = (userId: string) => listSignInChanges(0).changes
  .filter(c => c.accountId === userId)
  .map(c => ({ accountId: c.accountId, at: c.at, all: c.all, deleted: c.deleted, keys: c.keys }));
const expectedRow = (userId: string, keyId: number) => {
  const row = storedKey(keyId);
  assert.ok(row.revokedAt, `evicted key ${keyId} has revokedAt`);
  return { accountId: userId, at: row.revokedAt, all: false, deleted: false, keys: [{ hash: row.hash, createdAt: row.createdAt }] };
};

// Same format for auto-evicted all[0] and manually revoked all[5].
assert.deepEqual(changesFor(many), [expectedRow(many, all[0].id), expectedRow(many, all[5].id)],
  'Auto-eviction and manual revoke write identical sign_in_change rows');

const evict = await newUser('evict');
const bridge0 = issueLoginKey(evict, addinLabel, true);
age(evict);
const evictDesktops = Array.from({ length: MAX_ACTIVE_KEYS - 1 }, (_, i) => {
  const k = issueLoginKey(evict, `Evict Desktop ${i} (Mac)`);
  age(evict);
  return k;
});
assert.equal(countActiveKeys(evict), MAX_ACTIVE_KEYS);
assert.deepEqual(changesFor(evict), [], 'Issuing up to 10 keys writes no sign_in_change rows');

// 7a. 11th sign-in (bridge) evicts bridge0 and records it in sign_in_change.
const bridge1 = issueLoginKey(evict, addinLabel, true);
assert.equal(countActiveKeys(evict), MAX_ACTIVE_KEYS);
assert.ok(storedKey(bridge0.info.id).revokedAt);
assert.equal(storedKey(bridge1.info.id).revokedAt, null);
assert.ok(evictDesktops.every(d => findUserByApiKey(d.plaintextKey)?.id === evict));
assert.deepEqual(changesFor(evict), [expectedRow(evict, bridge0.info.id)],
  'Auto-evicting a phone/add-in key records one sign_in_change row for that key only');

// 7b. 12th sign-in (desktop) keeps bridge1 (inUse) and evicts the oldest desktop (evictDesktops[0]).
age(evict);
const deskNext = issueLoginKey(evict, 'Evict Desktop Next (Mac)');
assert.equal(countActiveKeys(evict), MAX_ACTIVE_KEYS);
assert.equal(findUserByApiKey(evictDesktops[0].plaintextKey), undefined);
assert.equal(findUserByApiKey(deskNext.plaintextKey)?.id, evict);
assert.equal(storedKey(bridge1.info.id).revokedAt, null);
assert.ok(evictDesktops.slice(1).every(d => findUserByApiKey(d.plaintextKey)?.id === evict));
assert.deepEqual(changesFor(evict), [expectedRow(evict, bridge0.info.id), expectedRow(evict, evictDesktops[0].info.id)],
  'Auto-evicting a desktop key records one sign_in_change row for that key only');

// 7c. Multi-key overflow (> 1 evicted in one transaction) records one row per evicted key.
const nowIso = new Date().toISOString();
for (const idx of [1, 2]) {
  getDb().prepare('INSERT INTO api_keys (userId, keyHash, prefix, createdAt, label, bridge) VALUES (?, ?, ?, ?, ?, 0)')
    .run(evict, `synthetic-overflow-hash-${idx}`, 'awdk_overflo', nowIso, `Overflow ${idx} (Mac)`);
}
assert.equal(countActiveKeys(evict), MAX_ACTIVE_KEYS + 2);
const deskAfterOverflow = issueLoginKey(evict, 'Evict Desktop After Overflow (Mac)');
assert.equal(countActiveKeys(evict), MAX_ACTIVE_KEYS);
assert.equal(findUserByApiKey(deskAfterOverflow.plaintextKey)?.id, evict);
assert.equal(storedKey(bridge1.info.id).revokedAt, null);
assert.deepEqual(
  changesFor(evict),
  [
    expectedRow(evict, bridge0.info.id),
    expectedRow(evict, evictDesktops[0].info.id),
    expectedRow(evict, evictDesktops[1].info.id),
    expectedRow(evict, evictDesktops[2].info.id),
    expectedRow(evict, evictDesktops[3].info.id),
  ],
  'Multi-key overflow records one sign_in_change row per evicted key and none for active/new keys'
);

console.log('PASS: one limit of 10, phone / add-in keys go first; bridge keys have short, narrow direct use; AI tokens survive expiry and stop on revoke; auto-eviction records sign_in_change');
