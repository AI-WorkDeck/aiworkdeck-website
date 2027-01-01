// dev-board#2159: a desktop key can revoke itself (Bearer), only itself, once; cookies are not accepted.
// Each one adds a single row for that key to the sign-in change list.
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const { createUser } = await import('../lib/users');
const { createSession } = await import('../lib/sessions');
const { issueLoginKey, findUserByApiKey, listApiKeys, hasEverSignedInToApp } = await import('../lib/api-keys');
const { listSignInChanges } = await import('../lib/sign-in-changes');
const { getDb } = await import('../lib/db');
const { NextRequest } = await import('next/server');
const { POST } = await import('../app/api/account/keys/self/revoke/route');
const call = (headers: Record<string, string>) => POST(new NextRequest('https://site.example/api/account/keys/self/revoke', { method: 'POST', headers }));

const { user } = await createUser({ username: 'self-revoke', email: 'self-revoke@example.test', password: 'test-password-only', displayName: 'Self' });
assert.ok(user);
assert.equal(hasEverSignedInToApp(user.id), false, 'A new account has not signed in to an app');
const laptop = issueLoginKey(user.id, 'lost laptop');
const other = issueLoginKey(user.id, 'office desktop');
assert.equal(findUserByApiKey(laptop.plaintextKey)?.id, user.id);

assert.equal((await call({})).status, 401, 'No key -> 401');
const session = createSession(user.id);
assert.equal((await call({ cookie: `awd_session=${session.token}` })).status, 401, 'A browser session cannot revoke keys here');
assert.equal((await call({ authorization: 'Bearer awdk_not-a-real-key' })).status, 401, 'Unknown key -> 401');

assert.equal(listSignInChanges(0).changes.length, 0, 'Refused calls leave the sign-in change list alone');

const ok = await call({ authorization: `Bearer ${laptop.plaintextKey}` });
assert.equal(ok.status, 200);
assert.deepEqual(await ok.json(), { success: true });
assert.equal(findUserByApiKey(laptop.plaintextKey), undefined, 'The revoked key no longer authenticates');
const stored = (id: number) => getDb().prepare('SELECT keyHash AS hash, createdAt, revokedAt FROM api_keys WHERE id = ?').get(id) as { hash: string; createdAt: string; revokedAt: string | null };
const gone = stored(laptop.info.id);
const changes = () => listSignInChanges(0).changes.map(c => ({ accountId: c.accountId, at: c.at, all: c.all, deleted: c.deleted, keys: c.keys }));
const first = { accountId: user.id, at: gone.revokedAt, all: false, deleted: false, keys: [{ hash: gone.hash, createdAt: gone.createdAt }] };
assert.deepEqual(changes(), [first], 'One row in the sign-in change list, for the calling key only');
assert.equal(findUserByApiKey(other.plaintextKey)?.id, user.id, 'Other keys of the same user stay valid');
assert.deepEqual(listApiKeys(user.id).map(k => k.id), [other.info.id], 'Only the calling key left the device list');
assert.equal((await call({ authorization: `Bearer ${laptop.plaintextKey}` })).status, 401, 'Second call: already revoked -> 401');
assert.deepEqual(changes(), [first], 'A repeated call adds no row');
assert.equal((await call({ authorization: `Bearer ${other.plaintextKey}` })).status, 200);
assert.deepEqual([listApiKeys(user.id).length, hasEverSignedInToApp(user.id)], [0, true], 'Signed out everywhere still counts as having signed in once');
assert.deepEqual(changes().map(c => [c.all, c.keys.map(k => k.hash)]), [[false, [gone.hash]], [false, [stored(other.info.id).hash]]], 'The next key gets a row of its own');
console.log('PASS: Bearer self-revoke revokes only the calling key and lists it once; cookie, unknown and repeated calls get 401');
