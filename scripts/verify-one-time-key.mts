// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// dev-board#430: phone / Office add-in sign-ins (one-time keys) never push out a desktop key.
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const { createUser } = await import('../lib/users');
const { getDb } = await import('../lib/db');
const { MAX_ACTIVE_KEYS, ONE_TIME_KEY_TTL_MS, countActiveKeys, findUserByApiKey, issueLoginKey, listApiKeys } = await import('../lib/api-keys');
const { NextRequest } = await import('next/server');
const { POST: exchange } = await import('../app/api/auth/exchange-key/route');
const { POST: revokeSelf } = await import('../app/api/account/keys/self/revoke/route');

const password = 'test-password-only';
const { user } = await createUser({ username: 'one-time', email: 'one-time@example.test', password, displayName: 'One' });
assert.ok(user);
// The China site refuses accounts without a phone number after the binding deadline.
const users = JSON.parse(fs.readFileSync('data/users.json', 'utf8'));
users.find((u: { id: string }) => u.id === user.id).phone = '13800000000';
fs.writeFileSync('data/users.json', JSON.stringify(users));

const signIn = async (extra: Record<string, unknown>) => {
  const res = await exchange(new NextRequest('https://site.example/api/auth/exchange-key', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ account: 'one-time', password, ...extra }),
  }));
  assert.equal(res.status, 200);
  return (await res.json()).key as string;
};
const addIn = () => signIn({ deviceName: 'Office 插件', oneTime: true });

// A full account: the desktop key is the oldest of MAX_ACTIVE_KEYS.
const desktop = await signIn({ deviceName: 'Laptop (Mac)' });
getDb().prepare("UPDATE api_keys SET createdAt = '2026-01-01T00:00:00.000Z' WHERE label = 'Laptop (Mac)'").run();
for (let i = 1; i < MAX_ACTIVE_KEYS; i++) issueLoginKey(user.id, 'Office 插件');
assert.equal(countActiveKeys(user.id), MAX_ACTIVE_KEYS);
const before = listApiKeys(user.id).map(k => k.id);

// No revoke at all here: the limit must hold even if the server's clean-up call never arrives.
const oneTimeKeys: string[] = [];
for (let i = 0; i < MAX_ACTIVE_KEYS + 5; i++) oneTimeKeys.push(await addIn());
assert.equal(findUserByApiKey(desktop)?.id, user.id, 'The desktop key survives one-time sign-ins on a full account');
assert.deepEqual(listApiKeys(user.id).map(k => k.id), before, 'One-time keys are neither listed nor remove another key');
assert.equal(countActiveKeys(user.id), MAX_ACTIVE_KEYS, 'One-time keys do not count towards the limit');

const key = oneTimeKeys[0];
assert.equal(findUserByApiKey(key)?.id, user.id, 'A fresh one-time key works');
const revoke = () => revokeSelf(new NextRequest('https://site.example/api/account/keys/self/revoke', { method: 'POST', headers: { authorization: `Bearer ${key}` } }));
assert.equal((await revoke()).status, 200);
assert.equal(findUserByApiKey(key), undefined, 'The server can revoke it after use');

const expired = oneTimeKeys[1];
getDb().prepare('UPDATE api_keys SET createdAt = ? WHERE oneTime = 1').run(new Date(Date.now() - ONE_TIME_KEY_TTL_MS - 1000).toISOString());
assert.equal(findUserByApiKey(expired), undefined, 'An unrevoked one-time key expires by itself');
assert.equal(findUserByApiKey(desktop)?.id, user.id, 'Ordinary keys do not expire');

// Ordinary device sign-ins keep the existing rule: the oldest device makes room.
await signIn({ deviceName: 'New laptop', oneTime: 'true' });
assert.equal(findUserByApiKey(desktop), undefined, 'Only a boolean true is one-time; an ordinary sign-in still removes the oldest device');
assert.equal(countActiveKeys(user.id), MAX_ACTIVE_KEYS);
console.log('PASS: one-time keys never remove, count or list; they can be revoked and expire; device sign-ins keep the 10-device rule');
