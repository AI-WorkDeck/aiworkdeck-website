// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// dev-board #1934: private plugins reach only allowlisted accounts; each plugin's assertion has its own key.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import AdmZip from 'adm-zip';

assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Run in a new isolated directory (npm run test:private-plugins)');
(globalThis as unknown as { AsyncLocalStorage: typeof AsyncLocalStorage }).AsyncLocalStorage = AsyncLocalStorage;
process.env.AWD_KEY_ENCRYPTION_SECRET = crypto.randomBytes(32).toString('hex');
delete process.env.AIFIRM_PLUGIN_ASSERTION_SECRET;
delete process.env.AIFIRM_BSH_PLUGIN_ASSERTION_SECRET;

const { NextRequest } = await import('next/server');
const store = await import('@/lib/plugins-store');
const signing = await import('@/lib/plugin-signing');
const { listStorePlugins, getStorePlugin, OFFICIAL_AUTHOR_ID } = await import('@/lib/store-plugins');
const { createUser } = await import('@/lib/users');
const { generateApiKey } = await import('@/lib/api-keys');
const registryRoute = await import('@/app/api/registry/plugins/route');
const bundleRoute = await import('@/app/api/registry/plugins/[id]/bundle/route');
const fileRoute = await import('@/app/api/registry/plugins/[id]/file/route');
const assertionRoute = await import('@/app/api/account/plugin-assertion/route');
process.env.AWD_PLUGIN_SIGNING_KEY = signing.generateKeyPair().privateKeyPem;
fs.mkdirSync('data', { recursive: true });

const publish = (id: string) => {
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({ id, version: '1.0.0', name: id, description: `${id} plugin`, contributes: { themes: [{ id: 'paper', file: 'themes/paper.json' }] } })));
  zip.addFile('themes/paper.json', Buffer.from(JSON.stringify({ colors: { 'surface-primary': '#ffffff' } })));
  assert.equal(store.submitPlugin(zip.toBuffer(), { id: OFFICIAL_AUTHOR_ID, username: 'AI WorkDeck' }).error, undefined);
  assert.deepEqual(store.approvePlugin(id, '1.0.0'), { ok: true });
};
publish('aifirm-partner-bsh');
publish('community-tool');

const account = async (username: string) => {
  const created = await createUser({ username, email: `${username}@example.invalid`, password: crypto.randomBytes(24).toString('hex'), displayName: username });
  assert.ok(created.user);
  return { user: created.user, key: generateApiKey(created.user.id).key!.plaintextKey };
};
const invited = await account('bsh-lawyer-a');
const byEmail = await account('bsh-lawyer-b');
const stranger = await account('other-lawyer');

const req = (path: string, key?: string, body?: unknown) =>
  new NextRequest('https://www.aiworkdeck.com' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const ids = async (key?: string) => ((await (await registryRoute.GET(req('/api/registry/plugins', key))).json()) as { id: string }[]).map(p => p.id).sort();
const params = (id: string) => ({ params: Promise.resolve({ id }) });

// 1. Fail closed: no allowlist, a broken one, or an account outside it sees nothing.
delete process.env.PRIVATE_PLUGIN_ACCESS;
assert.deepEqual(await ids(invited.key), ['community-tool']);
process.env.PRIVATE_PLUGIN_ACCESS = '{not json';
assert.deepEqual(await ids(invited.key), ['community-tool']);
process.env.PRIVATE_PLUGIN_ACCESS = JSON.stringify({ 'aifirm-partner-bsh': ['BSH-Lawyer-A', 'bsh-lawyer-b@example.invalid'] });
assert.deepEqual(await ids(), ['community-tool']);
assert.deepEqual(await ids(stranger.key), ['community-tool']);
console.log('PASS private plugin hidden from anonymous, unlisted and misconfigured callers');

// 2. Allowlisted accounts (username or email, any case) see it marked private, with a no-store answer.
const listed = await registryRoute.GET(req('/api/registry/plugins', invited.key));
assert.equal(listed.headers.get('Cache-Control'), 'private, no-store');
assert.equal(listed.headers.get('Vary'), 'Authorization');
const entry = ((await listed.json()) as { id: string; visibility?: string }[]).find(p => p.id === 'aifirm-partner-bsh');
assert.equal(entry?.visibility, 'private');
assert.deepEqual(await ids(byEmail.key), ['aifirm-partner-bsh', 'community-tool']);
const pub = ((await (await registryRoute.GET(req('/api/registry/plugins'))).json()) as { id: string; visibility?: string }[])[0];
assert.equal(pub.visibility, undefined, 'public entries carry no visibility field');
console.log('PASS allowlisted accounts see the private plugin by username or email');

// 3. Bundle and file: 404 (same as missing) outside the allowlist, 200 inside, never publicly cacheable.
assert.equal((await bundleRoute.GET(req('/api/registry/plugins/aifirm-partner-bsh/bundle'), params('aifirm-partner-bsh'))).status, 404);
assert.equal((await bundleRoute.GET(req('/api/registry/plugins/aifirm-partner-bsh/bundle', stranger.key), params('aifirm-partner-bsh'))).status, 404);
const bundle = await bundleRoute.GET(req('/api/registry/plugins/aifirm-partner-bsh/bundle', invited.key), params('aifirm-partner-bsh'));
assert.equal(bundle.status, 200);
assert.equal(bundle.headers.get('Cache-Control'), 'private, no-store');
const filePath = '/api/registry/plugins/aifirm-partner-bsh/file?path=manifest.json';
assert.equal((await fileRoute.GET(req(filePath, stranger.key), params('aifirm-partner-bsh'))).status, 404);
const file = await fileRoute.GET(req(filePath, invited.key), params('aifirm-partner-bsh'));
assert.equal(file.status, 200);
assert.equal(file.headers.get('Cache-Control'), 'private, no-store');
const publicFile = await fileRoute.GET(req('/api/registry/plugins/community-tool/file?path=manifest.json'), params('community-tool'));
assert.equal(publicFile.headers.get('Cache-Control'), 'public, max-age=86400, immutable', 'public plugins keep their cache policy');
console.log('PASS private bundle and files download only for allowlisted accounts');

// 4. The public web store never shows it, whoever is allowlisted.
assert.deepEqual(listStorePlugins('en').map(p => p.id), ['community-tool']);
assert.equal(getStorePlugin('aifirm-partner-bsh', 'en'), undefined);
console.log('PASS web store and detail page do not show private plugins');

// 5. Assertions: one key per plugin; a partner's key cannot sign for another plugin.
const assertFor = async (pluginId: string) => assertionRoute.POST(req('/api/account/plugin-assertion', invited.key, { pluginId }));
assert.equal((await assertFor('community-tool')).status, 400);
const mainSecret = crypto.randomBytes(32).toString('hex');
process.env.AIFIRM_PLUGIN_ASSERTION_SECRET = mainSecret;
const unconfigured = await assertFor('aifirm-partner-bsh');
assert.equal(unconfigured.status, 503, 'the main key never signs the partner plugin');
const bshSecret = crypto.randomBytes(32).toString('hex');
process.env.AIFIRM_BSH_PLUGIN_ASSERTION_SECRET = bshSecret;
const verify = async (res: Response, secret: string, pluginId: string) => {
  assert.equal(res.status, 200);
  const [, payload, sig] = ((await res.json()) as { token: string }).token.split('.');
  assert.equal(sig, crypto.createHmac('sha256', secret).update('awdpa1.' + payload, 'utf8').digest('base64url'));
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  assert.equal(claims.pluginId, pluginId);
  assert.equal(claims.sub, invited.user.id);
};
await verify(await assertFor('aifirm-partner-bsh'), bshSecret, 'aifirm-partner-bsh');
await verify(await assertFor('aifirm-partner'), mainSecret, 'aifirm-partner');
console.log('PASS each plugin assertion is signed with its own key');
