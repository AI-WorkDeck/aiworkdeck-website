// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// AI runtime tokens are signed with their own secret. Offline; run in an empty temporary directory (npm run test:runtime-token-secret).
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const OLD = 'synthetic-encryption-secret-0123456789abcdef', NEW = 'synthetic-runtime-token-secret-0123456789', OTHER = 'synthetic-runtime-token-secret-9876543210';
Object.assign(process.env, { NEXT_PUBLIC_AWD_SITE: process.env.NEXT_PUBLIC_AWD_SITE || 'cn', AWD_KEY_ENCRYPTION_SECRET: OLD,
  DASHSCOPE_API_KEY: 'synthetic', BAILIAN_BASE_URL: 'https://ws-test.cn-beijing.maas.aliyuncs.com/compatible-mode/v1' });
delete process.env.AWD_RUNTIME_TOKEN_SECRET;
const { getDb, withTransaction } = await import('../lib/db');
const { createUser } = await import('../lib/users');
const { issueLoginKey, listApiKeys, revokeApiKey } = await import('../lib/api-keys');
const { issueRuntimeToken, resolveRuntimeUser } = await import('../lib/platform-ai/auth');
const { GET: models } = await import('../app/api/account/ai/v1/models/route');
const { POST: region } = await import('../app/api/account/ai-key/region/route');
const { bailianConfigured } = await import('../lib/platform-ai/config');
const { encryptKeyMaterial, decryptKeyMaterial } = await import('../lib/openrouter-keys');
const { retireUsername, usernameRetired } = await import('../lib/retired-usernames');

const { user } = await createUser({ username: 'person', email: 'person@example.test', password: 'test-password-only', displayName: 'person' });
assert.ok(user);
const { plaintextKey: accountKey } = issueLoginKey(user.id, 'Laptop');
const bearer = (token: string) => new Request('https://site.example/', { headers: { authorization: `Bearer ${token}` } });
const issue = () => issueRuntimeToken(user.id, bearer(accountKey));
const works = (token: string) => resolveRuntimeUser(bearer(token))?.id === user.id;
const setSecret = (value?: string) => { if (value === undefined) delete process.env.AWD_RUNTIME_TOKEN_SECRET; else process.env.AWD_RUNTIME_TOKEN_SECRET = value; };

// 1. Without the setting nothing changes.
const before = issue();
assert.ok(works(before) && bailianConfigured());
const stored = encryptKeyMaterial('synthetic-stored-key');
withTransaction((db) => retireUsername(db, 'closed-person'));

// 2. With it, only the new secret counts, and the account key fetches a working token.
setSecret(NEW);
assert.ok(bailianConfigured());
assert.equal(works(before), false, 'A token signed with the encryption secret is refused');
const after = issue();
assert.notEqual(after, before);
assert.equal(after.split('.')[0], before.split('.')[0], 'Only the signature differs');
assert.ok(works(after));

// 3. Stored keys and closed usernames stay on the encryption secret.
assert.equal(decryptKeyMaterial(stored), 'synthetic-stored-key');
assert.equal(usernameRetired('closed-person'), true);
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-another-encryption-secret-0123456789';
assert.ok(works(after), 'Changing the encryption secret leaves tokens alone');
process.env.AWD_KEY_ENCRYPTION_SECRET = OLD;

// 4. Changing the secret again ends the tokens of the one before.
setSecret(OTHER);
assert.equal(works(after), false);
setSecret(NEW);
assert.ok(works(after));

// 5. An unusable value closes platform AI. It never falls back to the encryption secret.
for (const bad of ['', '   ', 'short', ' '.repeat(40), OLD]) {
  setSecret(bad);
  assert.equal(bailianConfigured(), false);
  assert.throws(issue, /not_configured/);
  // An error (503), not "refused" (401): the token itself may be fine
  assert.throws(() => works(before), /not_configured/);
  assert.throws(() => works(after), /not_configured/);
  const reply = await models(bearer(after));
  assert.equal(reply.status, 503);
  assert.equal((await reply.json()).error.code, 'not_configured');
}

// 5b. A server marked as moved does not go back when the setting is missing. Without the mark it does.
setSecret();
getDb().prepare('INSERT INTO runtime_token_signer (id, since) VALUES (1, ?)').run(new Date().toISOString());
assert.throws(issue, /not_configured/);
assert.throws(() => works(before), /not_configured/);
assert.equal((await models(bearer(before))).status, 503);
// Only the international site has this route
assert.equal((await region(bearer(before) as never)).status, process.env.NEXT_PUBLIC_AWD_SITE === 'intl' ? 503 : 404);
setSecret(NEW);
assert.ok(works(after));
assert.equal((await models(bearer(before))).status, 401, 'With the setting, a token of the other secret is refused');
getDb().prepare('DELETE FROM runtime_token_signer').run();

// 6. Going back to no setting restores the earlier tokens (roll-back), and revoking the account key ends any token.
setSecret();
assert.ok(works(before));
assert.equal(works(after), false);
setSecret(NEW);
revokeApiKey(user.id, listApiKeys(user.id)[0].id);
assert.equal(works(after), false);

// 7. Every token handed out leaves one row, without the token. A refused request leaves none.
const rows = () => getDb().prepare('SELECT * FROM runtime_token_issue ORDER BY id').all() as { at: string; userId: string; keyId: number; purpose: string }[];
assert.equal(rows().length, 2);
assert.throws(issue, /unauthorized/);
assert.throws(() => issueRuntimeToken(user.id, new Request('https://site.example/')), /account_key_required/);
assert.equal(rows().length, 2);
const phone = issueLoginKey(user.id, 'Phone', true);
const phoneToken = issueRuntimeToken(user.id, bearer(phone.plaintextKey));
assert.deepEqual(rows().map(r => [r.userId, r.purpose]), [[user.id, 'account_key'], [user.id, 'account_key'], [user.id, 'bridge']]);
assert.equal(rows()[2].keyId, phone.info.id);
assert.ok(rows().every(r => !Number.isNaN(Date.parse(r.at))));
const dump = JSON.stringify(rows());
assert.ok([before, after, phoneToken].every(token => !dump.includes('awdai_') && !dump.includes(token.split('.')[1])));
// No record, no token.
getDb().exec("CREATE TRIGGER no_record BEFORE INSERT ON runtime_token_issue BEGIN SELECT RAISE(ABORT, 'full'); END");
assert.throws(() => issueRuntimeToken(user.id, bearer(phone.plaintextKey)), /full/);
console.log('verify-runtime-token-secret: ok');
