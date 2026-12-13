// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// dev-board#430: phone / Office add-in sign-ins (bridge keys) never push out a desktop key, and their AI keeps working.
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-platform-encryption';
const { createUser } = await import('../lib/users');
const { getDb } = await import('../lib/db');
const { BRIDGE_KEY_TTL_MS, MAX_ACTIVE_KEYS, countActiveKeys, findUserByApiKey, issueLoginKey, listApiKeys, revokeApiKey } = await import('../lib/api-keys');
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
  const key = await signIn(account, { deviceName: 'Office 插件', bridge: true });
  assert.equal((await me(bearer(key))).status, 200);
  return { key, ai: issueRuntimeToken(userId, bearer(key)), id: listApiKeys(userId)[0].id };
};
const aiWorks = (ai: string, userId: string) => resolveRuntimeUser(bearer(ai))?.id === userId;

// 1. A full account whose desktop key is the oldest survives phone / add-in sign-ins.
const full = await newUser('full');
const desktop = await signIn('full', { deviceName: 'Laptop (Mac)' });
getDb().prepare("UPDATE api_keys SET createdAt = '2026-01-01T00:00:00.000Z' WHERE label = 'Laptop (Mac)'").run();
for (let i = 1; i < MAX_ACTIVE_KEYS; i++) issueLoginKey(full, 'Office 插件');
for (let i = 0; i < MAX_ACTIVE_KEYS + 5; i++) await bridgeSignIn(full, 'full');
assert.equal(findUserByApiKey(desktop)?.id, full, 'The desktop key survives');
assert.equal(countActiveKeys(full), MAX_ACTIVE_KEYS, 'Device keys are untouched');
assert.equal(countActiveKeys(full, true), MAX_ACTIVE_KEYS, 'Bridge keys are capped on their own');
// Ordinary device sign-ins keep the old rule; only a boolean true selects the bridge limit (older backends send nothing).
const newest = (await bridgeSignIn(full, 'full')).ai;
await signIn('full', { deviceName: 'New laptop', bridge: 'true' });
assert.equal(findUserByApiKey(desktop), undefined, 'An eleventh device still removes the oldest device');
assert.ok(aiWorks(newest, full), 'A device sign-in never removes a bridge key');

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

// 5. The eleventh phone / add-in sign-in removes the oldest bridge key; newer sign-ins keep their AI.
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

// 7. Rolling back to code that counts both kinds together: the script trims bridge keys only, down to the old shared limit.
const back = await newUser('back');
const devices = Array.from({ length: 7 }, (_, i) => issueLoginKey(back, `Desktop ${i}`));
const bridges: Awaited<ReturnType<typeof bridgeSignIn>>[] = [];
for (let i = 0; i < 6; i++) {
  bridges.push(await bridgeSignIn(back, 'back'));
  getDb().prepare('UPDATE api_keys SET createdAt = ? WHERE id = ?').run(new Date(Date.now() - (60 - i) * 1000).toISOString(), bridges[i].id);
}
getDb().exec(fs.readFileSync(`${root}scripts/rollback-bridge-keys.sql`, 'utf8'));
assert.equal(countActiveKeys(back), 7, 'Every desktop key is kept');
assert.equal(countActiveKeys(back) + countActiveKeys(back, true), MAX_ACTIVE_KEYS, 'Both kinds fit the old shared limit');
assert.ok(devices.every(d => findUserByApiKey(d.plaintextKey)), 'Desktops still sign in');
assert.deepEqual(bridges.map(b => aiWorks(b.ai, back)), [false, false, false, true, true, true], 'The newest phone / add-in sign-ins keep AI');
console.log('PASS: bridge keys have their own limit, short direct use and narrow scope; AI tokens survive expiry and stop on revoke');
