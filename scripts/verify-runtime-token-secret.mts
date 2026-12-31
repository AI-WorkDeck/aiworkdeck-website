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
const intl = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
// Section 8: a catalogue of one model, no network
const MODEL = intl ? 'deepseek/deepseek-v4-pro' : 'deepseek-v4.1-flash-1017';
fs.writeFileSync('models.json', JSON.stringify({ workspaceId: 'ws-test', models: [MODEL] }));
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/ai-config.json', JSON.stringify({ exchangeRateMode: 'manual', exchangeRate: 10, marginMultiplier: 1 }));
Object.assign(process.env, { BAILIAN_AUTHORIZED_MODELS_FILE: process.cwd() + '/models.json', BAILIAN_AVAILABLE_MODELS_FILE: process.cwd() + '/models.json', INTL_PER_REQUEST_SETTLE: '1' });
let upstreamDown = false;
const price = (type: string) => ({ type, price: '1', price_unit: '每百万tokens', time_band: 'standard' });
globalThis.fetch = async (resource) => {
  const url = String(resource);
  if (upstreamDown) throw new Error('synthetic outage');
  if (url.startsWith('https://ws-test.cn-beijing.maas.aliyuncs.com/api/v1/models')) return Response.json({ success: true, output: { total: 1, models: [{ model: MODEL, name: 'Synthetic', capabilities: ['TG'],
    features: ['function-calling'], inference_metadata: { request_modality: ['Text'], response_modality: ['Text'] }, model_info: { context_window: 1000000, max_input_tokens: 991808, max_output_tokens: 131072 },
    prices: [{ range_name: 'Default', prices: [price('input_token'), price('output_token')] }] }] } });
  if (url === 'https://openrouter.ai/api/v1/endpoints/zdr') return Response.json({ data: [{ model_id: MODEL, provider_name: 'Azure', pricing: { prompt: '0.000001', completion: '0.000002' } }] });
  if (url === 'https://openrouter.ai/api/v1/models') return Response.json({ data: [{ id: MODEL, name: MODEL, context_length: 32000, pricing: { prompt: '0.000001', completion: '0.000002' },
    architecture: { input_modalities: ['text'], output_modalities: ['text'] }, supported_parameters: ['tools'] }] });
  throw new Error(`Unexpected network blocked: ${url}`);
};
const mail = await (await import('./fake-mail.mjs')).fakeMail();
const { getDb, withTransaction } = await import('../lib/db');
const { createUser } = await import('../lib/users');
const { issueLoginKey, listApiKeys, revokeApiKey } = await import('../lib/api-keys');
const { issueRuntimeToken, resolveRuntimeUser, purgeRuntimeTokenIssues } = await import('../lib/platform-ai/auth');
const { GET: models } = await import('../app/api/account/ai/v1/models/route');
const { POST: region } = await import('../app/api/account/ai-key/region/route');
const { bailianConfigured, runtimeTokenMark } = await import('../lib/platform-ai/config');
const { encryptKeyMaterial, decryptKeyMaterial } = await import('../lib/openrouter-keys');
const { retireUsername, usernameRetired } = await import('../lib/retired-usernames');
const { NextRequest } = await import('next/server');
const { grantCredits } = await import('../lib/credits');
const { clearCatalogCache } = await import('../lib/platform-ai/catalog');
const { clearZeroRetentionCache } = await import('../lib/platform-ai/zero-retention');
const { POST: aiKey } = await import('../app/api/account/ai-key/route');
const { POST: chat } = await import('../app/api/account/ai/v1/chat/completions/route');
const { GET: usage } = await import('../app/api/account/ai/v1/usage/route');
const { POST: generations } = await import('../app/api/account/ai/v1/generations/route');
const { GET: turnCost } = await import('../app/api/account/ai/turn-cost/route');

const { user } = await createUser({ username: 'person', email: 'person@example.test', password: 'test-password-only', displayName: 'person' });
assert.ok(user);
const { plaintextKey: accountKey } = issueLoginKey(user.id, 'Laptop');
const bearer = (token: string) => new Request('https://site.example/', { headers: { authorization: `Bearer ${token}` } });
const issue = () => issueRuntimeToken(user.id, bearer(accountKey));
const works = (token: string) => resolveRuntimeUser(bearer(token))?.id === user.id;
const mark = (secret: string) => getDb().prepare('INSERT INTO runtime_token_signer (id, since, mark) VALUES (1, ?, ?)').run(new Date().toISOString(), runtimeTokenMark(secret));
/** Every route that takes a runtime token. */
async function statuses(token: string) {
  const req = (path: string, body?: unknown) => new NextRequest(`https://site.example/${path}`, { headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  const tag = '0123456789abcdef0123456789abcdef';
  return { models: (await models(req('models'))).status, chat: (await chat(req('chat', { model: MODEL, messages: [{ role: 'user', content: 'x' }] }))).status, usage: (await usage(req('usage'))).status,
    turnCost: (await turnCost(req(`turn-cost?tag=${tag}`))).status, ...(intl ? { generations: (await generations(req('generations', { turnTag: tag, ids: ['gen-0123456789'] }))).status, region: (await region(req('region', {}))).status } : {}) };
}
const everywhere = async (token: string, status: number) => { for (const [route, got] of Object.entries(await statuses(token))) assert.equal(got, status, route); };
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
for (const bad of ['', '   ', 'short', ' '.repeat(40), OLD, `${OLD} `, ` ${OLD}`, `${OLD}\r`]) {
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
await everywhere(after, 503);
// Spaces around a good value change nothing
setSecret(` ${NEW} \r`);
assert.ok(bailianConfigured() && works(after));
assert.equal(issue(), after);
getDb().prepare('DELETE FROM runtime_token_issue WHERE id = (SELECT max(id) FROM runtime_token_issue)').run();

// 5b. A server marked as moved works with the secret of the mark only. Missing or another one: an error, never "refused".
mark(NEW);
for (const wrong of [undefined, OTHER, OLD, '']) {
  setSecret(wrong);
  assert.equal(bailianConfigured(), false);
  assert.throws(issue, /not_configured/);
  await everywhere(before, 503);
  await everywhere(after, 503);
}
setSecret(NEW);
assert.ok(bailianConfigured() && works(after));
await everywhere(before, 401); // with the right setting, a token of the other secret is refused
assert.ok(![NEW, OLD].some(secret => JSON.stringify(getDb().prepare('SELECT * FROM runtime_token_signer').all()).includes(secret)));
getDb().prepare('DELETE FROM runtime_token_signer').run();

// 6. Going back to no setting restores the earlier tokens (roll-back), and revoking the account key ends any token.
setSecret();
assert.ok(works(before));
assert.equal(works(after), false);
setSecret(NEW);
revokeApiKey(user.id, listApiKeys(user.id)[0].id);
assert.equal(works(after), false);

// 7. Every token handed out leaves one row, without the token. A refused request leaves none.
const rows = () => getDb().prepare('SELECT * FROM runtime_token_issue ORDER BY id').all() as { id: number; at: string; userId: string; keyId: number; purpose: string }[];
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
getDb().exec('DROP TRIGGER no_record');

// 8. POST /api/account/ai-key: a record for every token in an answer, and only then. On the international site: a partner firm's account.
const { user: buyer } = await createUser({ username: 'buyer', email: 'buyer@example.test', password: 'test-password-only', displayName: 'buyer' });
assert.ok(buyer);
const buyerKey = issueLoginKey(buyer.id, 'Laptop').plaintextKey;
const issued = () => (getDb().prepare('SELECT count(*) AS n FROM runtime_token_issue WHERE userId = ?').get(buyer.id) as { n: number }).n;
if (intl) {
  // Straight into the table: binding through the site would give credits
  (await import('./circle-test-firms.mjs')).seedTestCircleFirms(getDb());
  const cols = (getDb().prepare('PRAGMA table_info(user_circle_binding)').all() as { name: string; type: string; notnull: number; dflt_value: unknown }[]).filter(c => c.notnull && c.dflt_value === null || c.name === 'userId');
  const value = (c: { name: string; type: string }) => c.name === 'userId' ? buyer.id : c.name === 'code' ? 'KW-QA01-2026' : /INT|REAL/.test(c.type) ? 1 : new Date().toISOString();
  getDb().prepare(`INSERT INTO user_circle_binding (${cols.map(c => c.name)}) VALUES (${cols.map(() => '?')})`).run(...cols.map(value));
}
const fetchKey = async () => {
  clearCatalogCache(); clearZeroRetentionCache();
  const res = await aiKey(new NextRequest('https://site.example/api/account/ai-key', { method: 'POST', headers: { authorization: `Bearer ${buyerKey}`, 'x-awd-ai-protocol': '2', 'x-awd-ai-capabilities': 'intl-gateway' } }));
  return { status: res.status, body: await res.json() };
};
let got = await fetchKey();
assert.deepEqual([got.status, got.body.error, issued()], [409, 'no_credits', 0]);
withTransaction(db => grantCredits(db, { userId: buyer.id, pool: 'topup', amountCents: 10_000, ledgerKind: 'recharge' }));
upstreamDown = true;
got = await fetchKey();
assert.deepEqual([got.status, got.body.error, issued()], [503, 'upstream_failed', 0]);
upstreamDown = false;
for (const n of [1, 2]) {
  got = await fetchKey();
  assert.deepEqual([got.status, got.body.provider, issued()], [200, 'bailian', n], JSON.stringify(got.body.error));
  assert.equal(resolveRuntimeUser(bearer(got.body.apiKey))?.id, buyer.id);
}
// The record cannot be written: 503 (never 401), no token, one mail an hour to the maintainer. A mail that did not go out is tried again.
process.env.AWD_COST_ALERT_EMAIL = 'ops@test.local';
getDb().exec("CREATE TRIGGER no_record BEFORE INSERT ON runtime_token_issue BEGIN SELECT RAISE(ABORT, 'full'); END");
mail.replies.push('no');
for (const mails of [0, 1, 1]) {
  got = await fetchKey();
  assert.deepEqual([got.status, got.body.error, got.body.apiKey, issued()], [503, 'upstream_failed', undefined, 2]);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(mail.mails.length, mails);
}
assert.deepEqual(mail.mails[0].to, ['ops@test.local']);
assert.match(mail.mails[0].text, /runtime_token_issue[^]*SQLITE_CONSTRAINT/);
assert.ok([buyer.id, buyerKey, 'awdai_', 'buyer'].every(s => !mail.mails[0].text.includes(s)));
getDb().exec('DROP TRIGGER no_record');
got = await fetchKey();
assert.deepEqual([got.status, issued()], [200, 3]);
assert.equal(resolveRuntimeUser(bearer(got.body.apiKey))?.id, buyer.id);
mark(NEW);
for (const wrong of [undefined, OTHER]) {
  setSecret(wrong);
  got = await fetchKey();
  assert.deepEqual([got.status, got.body.error, issued()], [503, 'not_configured', 3]);
}

// 9. Records go after 12 months.
const total = rows().length;
getDb().prepare('UPDATE runtime_token_issue SET at = ? WHERE id = ?').run('2026-01-30T23:59:59.000Z', rows()[0].id);
getDb().prepare('UPDATE runtime_token_issue SET at = ? WHERE id = ?').run('2026-01-31T00:00:01.000Z', rows()[1].id);
assert.equal(purgeRuntimeTokenIssues(new Date('2027-01-31T00:00:00.000Z')), 1);
assert.equal(rows().length, total - 1);
mail.stop();
console.log('verify-runtime-token-secret: ok');
