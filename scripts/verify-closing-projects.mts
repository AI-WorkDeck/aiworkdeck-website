// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// dev-board#3098: before closing an account the person sees what becomes of their cloud projects, asks colleagues to take
// some over, and says which ones nobody else took part in. Those answers reach the cloud before the account is closed.
// Synthetic data, no network. Run in an empty directory, once per site.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { NextResponse } from 'next/server';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-platform-encryption';
delete process.env.AWD_REMOTE_WORKBENCH_ENABLED;
const { createUser, findUserById } = await import('../lib/users');
const { getDb } = await import('../lib/db');
const { countActiveKeys, issueLoginKey } = await import('../lib/api-keys');
const { createSession, SESSION_COOKIE } = await import('../lib/sessions');
const { siteConfig } = await import('../lib/site-config');
const { NextRequest } = await import('next/server');
const { POST: projects } = await import('../app/api/auth/delete/projects/route');
const { POST: close } = await import('../app/api/auth/delete/route');
const { closedProjectsNote, readCloudProjects } = await import('../app/[lang]/account/ProjectsBeforeClosing');
const BACKEND = process.env.NEXT_PUBLIC_AWD_SITE === 'intl' ? 'https://addin.workdeck.ai' : 'https://addin.aiworkdeck.com';

const item = { projectId: 7, name: 'Lease', group: 'SHARED', ownerRevision: 3, bytes: 12, candidates: [{ userId: 9, name: 'Lin', role: 'ADMIN' }], invitation: null };
const page = { items: [item], page: 0, size: 20, total: 21, hasMore: true };
interface Call { method: string; path: string; body: unknown; token: string | null; lang: string | null }
const cloud = { calls: [] as Call[], down: false, refuse: '', garbled: false, partial: undefined as object | undefined, aliveAtConfirm: [] as boolean[], user: '' };
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input), headers = new Headers(init?.headers);
  assert.ok(url.startsWith(`${BACKEND}/api/`), `Only this site's cloud may be called, got ${url}`);
  const path = url.slice(BACKEND.length);
  if (cloud.down) throw new TypeError('fetch failed');
  if (path === '/api/auth/awdk-login') return Response.json({ code: 0, data: { token: 'awdt_synthetic' } });
  if (path === '/api/auth/me') return Response.json({ code: 0, data: { id: 1 } });
  cloud.calls.push({ method: init?.method ?? 'GET', path, body: init?.body ? JSON.parse(String(init.body)) : undefined, token: headers.get('x-session-id'), lang: headers.get('x-app-language') });
  if (cloud.garbled) return Response.json({ code: 1, message: 'Internal server error at row 5' });
  if (cloud.refuse) return Response.json({ code: 1, message: cloud.refuse, errorKind: 'not_eligible' }, { status: 403 });
  if (path.endsWith('closure-confirmations')) cloud.aliveAtConfirm.push(!!findUserById(cloud.user));
  return Response.json({ code: 0, data: path.includes('closure-preview') ? cloud.partial ?? page : {} });
}) as typeof fetch;

let n = 0;
/** A signed-in browser. withKey: whether this account has ever been connected to the cloud. */
const person = async (withKey = true) => {
  const name = `person${++n}`;
  const { user } = await createUser({ username: name, email: `${name}@example.test`, password: 'test-password-only', displayName: name });
  assert.ok(user);
  if (withKey) issueLoginKey(user.id, 'Desktop (Mac)');
  const jar = new Map([[SESSION_COOKIE, createSession(user.id).token]]);
  const send = async (handler: (request: InstanceType<typeof NextRequest>) => Promise<Response & { cookies: NextResponse['cookies'] }>, url: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await handler(new NextRequest(`${siteConfig.origin}${url}`, { method: 'POST', body: JSON.stringify(body), headers: {
      origin: siteConfig.origin, host: siteConfig.host, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'x-app-language': 'en',
      cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers } }));
    for (const c of res.cookies.getAll()) if (c.value) jar.set(c.name, c.value); else jar.delete(c.name);
    const text = await res.text();
    assert.doesNotMatch(text, /awdt_|awdk_/, 'No token or key reaches the page');
    return { status: res.status, body: JSON.parse(text) };
  };
  cloud.calls = []; cloud.aliveAtConfirm = []; cloud.user = user.id;
  return { id: user.id, name, jar, ask: (body: unknown, headers = {}) => send(projects, '/api/auth/delete/projects', body, headers),
    close: (more: object = {}) => send(close, '/api/auth/delete', { confirmUsername: name, ...more }) };
};
const seen = () => cloud.calls.map(c => `${c.method} ${c.path}`);

// 1. The list, also while the remote workbench page is switched off. Later pages reuse the token.
const ann = await person();
assert.deepEqual(await ann.ask({ action: 'list' }), { status: 200, body: { items: [item], hasMore: true } });
assert.equal((await ann.ask({ action: 'list', page: 1 })).status, 200);
assert.deepEqual(seen(), ['GET /api/account/closure-preview?page=0', 'GET /api/account/closure-preview?page=1']);
assert.deepEqual([cloud.calls[0].token, cloud.calls[0].lang], ['awdt_synthetic', 'en']);
assert.equal(countActiveKeys(ann.id), 2, 'One key for this browser, however often it asks');

// 2. Asking a colleague and taking it back.
cloud.calls = [];
assert.equal((await ann.ask({ action: 'invite', projectId: 7, targetUserId: 9, ownerRevision: 3 })).status, 200);
assert.equal((await ann.ask({ action: 'cancel', projectId: 7, invitationId: 4 })).status, 200);
assert.deepEqual(seen(), ['POST /api/projects/7/handover-invitations', 'POST /api/projects/7/handover-invitations/4/cancel']);
assert.deepEqual(cloud.calls[0].body, { targetUserId: 9, expectedOwnerRevision: 3 });

// 3. The cloud's reason for refusing is shown; anything else it says is not.
cloud.refuse = 'Lin has already been asked.';
assert.deepEqual(await ann.ask({ action: 'invite', projectId: 7, targetUserId: 9, ownerRevision: 3 }), { status: 409, body: { error: 'refused', message: cloud.refuse } });
cloud.refuse = ''; cloud.garbled = true;
assert.deepEqual(await ann.ask({ action: 'list' }), { status: 503, body: { error: 'unavailable' } });
cloud.garbled = false;
// An answer without the list, or without saying whether there is more, is not "no projects".
for (const partial of [{}, { items: null, hasMore: false }, { items: {}, hasMore: false }, { items: [item] }]) {
  cloud.partial = partial;
  assert.deepEqual(await ann.ask({ action: 'list' }), { status: 503, body: { error: 'unavailable' } }, JSON.stringify(partial));
}
cloud.partial = undefined; cloud.down = true;
assert.deepEqual(await ann.ask({ action: 'list' }), { status: 503, body: { error: 'unavailable' } });
cloud.down = false;

// 4. Other sites, strangers and made-up numbers get nowhere.
cloud.calls = [];
assert.equal((await ann.ask({ action: 'list' }, { origin: 'https://evil.example' })).status, 403);
assert.equal((await ann.ask({ action: 'list' }, { cookie: '' })).status, 401);
for (const bad of [{}, { action: 'accept' }, { action: 'list', page: -1 }, { action: 'list', page: '0&x=1' }, { action: 'invite', projectId: '7/../8', targetUserId: 9, ownerRevision: 3 },
  { action: 'invite', projectId: 7, targetUserId: 9 }, { action: 'cancel', projectId: 7, invitationId: 1.5 }]) assert.equal((await ann.ask(bad)).status, 400, JSON.stringify(bad));
assert.deepEqual(cloud.calls, []);

// 5. Somebody who never connected anything to the cloud has nothing there, and is not signed in there to find out.
const ben = await person(false);
assert.deepEqual(await ben.ask({ action: 'list' }), { status: 200, body: { items: [], hasMore: false } });
assert.equal(countActiveKeys(ben.id), 0);
assert.equal((await ben.close({ confirmedProjectIds: [] })).status, 200);
assert.deepEqual(cloud.calls, []);

// 6. The answers reach the cloud while the account still exists.
const cat = await person();
await cat.ask({ action: 'list' });
cloud.calls = [];
assert.equal((await cat.close({ confirmedProjectIds: [7, 8] })).status, 200);
assert.deepEqual(seen(), ['POST /api/account/closure-confirmations']);
assert.deepEqual(cloud.calls[0].body, { projectIds: [7, 8] });
assert.deepEqual(cloud.aliveAtConfirm, [true]);
assert.deepEqual([...cat.jar.keys()], [], 'Neither the session nor the cloud token stays in the browser');

// 7. They cannot be delivered: nothing is closed. Without them the account can still be closed; the projects are then kept for checking.
const dan = await person();
cloud.down = true;
assert.deepEqual(await dan.close({ confirmedProjectIds: [7] }), { status: 503, body: { error: 'projects_unavailable' } });
assert.ok(findUserById(dan.id));
cloud.down = false;
assert.equal((await dan.close({ confirmedProjectIds: ['7'] })).status, 400);
assert.ok(findUserById(dan.id));
cloud.down = true;
assert.equal((await dan.close()).status, 200);
cloud.down = false;

// 8. The website refuses to close the account: the answers no longer stand.
const eve = await person();
getDb().prepare("INSERT INTO gateway_hold (taskId, userId, service, op, holdLedgerId, estimatedUnits, status, createdAt, holdExpiresAt) VALUES ('h1', ?, 'asr', 'x', 1, 1, 'held', ?, ?)")
  .run(eve.id, new Date().toISOString(), new Date(Date.now() + 3_600_000).toISOString());
assert.equal((await eve.close({ confirmedProjectIds: [7] })).status, 409);
assert.deepEqual(cloud.calls.map(c => c.body), [{ projectIds: [7] }, { projectIds: [] }]);
assert.ok(findUserById(eve.id));

// 9. The done page claims only what happened: a request is being processed when the person confirmed projects; when the
// projects could not be read, they are kept until somebody has checked them.
const texts = { dangerProjectsAccepted: 'accepted', dangerProjectsKept: 'kept' };
const mine = { ...item, group: 'DELETE_WITH_ACCOUNT' as const };
assert.deepEqual(closedProjectsNote('unavailable', [], texts), ['kept']);
assert.deepEqual(closedProjectsNote([mine], [7], texts), ['accepted']);
assert.deepEqual(closedProjectsNote([mine], [], texts), [], 'Nothing was confirmed');
assert.deepEqual(closedProjectsNote([], [], texts), []);
assert.deepEqual(closedProjectsNote(null, [], texts), []);

// 10. The page itself does not take an answer without a list for "no projects" either.
globalThis.fetch = (async () => Response.json({ hasMore: false })) as typeof fetch;
await assert.rejects(readCloudProjects('en'));
console.log('closing projects: ok');
