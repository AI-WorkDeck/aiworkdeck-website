// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// dev-board#1918 (B1): the remote workbench page gets a cloud-backend device token for the signed-in website account.
// One browser keeps one key, each site talks to its own backend only, and the account key never leaves the server.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-platform-encryption';
delete process.env.AWD_REMOTE_WORKBENCH_ENABLED;
const { createUser } = await import('../lib/users');
const { getDb } = await import('../lib/db');
const { MAX_ACTIVE_KEYS, countActiveKeys, findUserByApiKey, issueLoginKey, listApiKeys } = await import('../lib/api-keys');
const { createSession, deleteSession, SESSION_COOKIE } = await import('../lib/sessions');
const { listSignInChanges } = await import('../lib/sign-in-changes');
const { issueRuntimeToken, resolveRuntimeUser } = await import('../lib/platform-ai/auth');
const { siteConfig, SITE_ID } = await import('../lib/site-config');
const { NextRequest } = await import('next/server');
const { GET: me } = await import('../app/api/account/me/route');
const { POST: agentSession } = await import('../app/api/web/agent-session/route');
const { POST: logout } = await import('../app/api/auth/logout/route');

const COOKIE = 'awd_remote';
const intl = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
const BACKEND = intl ? 'https://addin.workdeck.ai' : 'https://addin.aiworkdeck.com';
const OTHER_SITE = intl ? 'https://www.aiworkdeck.com' : 'https://www.workdeck.ai';
assert.equal(SITE_ID, intl ? 'intl' : 'cn');

// Everything the server prints, returns or puts in an address is searched for an account key at the end.
const visible: string[] = [];
for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
  const print = console[level].bind(console);
  console[level] = (...args: unknown[]) => { visible.push(args.map(a => a instanceof Error ? `${a.stack}` : JSON.stringify(a)).join(' ')); print(...args); };
}

// The cloud backend, as AuthController does it: reads the account with the key, binds the user's one AI token to it, issues awdt_.
const bearer = (token: string) => new NextRequest('https://site.example/', { headers: { authorization: `Bearer ${token}` } });
const backend = {
  mode: 'up' as 'up' | 'down' | 'refuses' | 'broken' | 'fails' | 'half',
  cursor: 0,
  calls: [] as string[],
  tokens: new Map<string, { user: string; keyHash: string }>(),
  ai: new Map<string, string>(),
  duringLogin: undefined as undefined | (() => void),
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  visible.push(url);
  backend.calls.push(url);
  assert.ok(url.startsWith(`${BACKEND}/api/auth/`), `Only this site's backend may be called, got ${url}`);
  await new Promise(r => setTimeout(r, 5));
  if (backend.mode === 'down') throw new TypeError('fetch failed');
  if (backend.mode === 'broken') return new Response('<html>502</html>', { status: 502 });
  // GlobalExceptionHandler: an internal error is HTTP 200 with code 1.
  if (backend.mode === 'fails') return Response.json({ code: 1, message: 'Internal server error' });
  if (backend.mode === 'half') return Response.json({ code: 0 }, { status: 500 });
  const token = new Headers(init?.headers).get('x-session-id') ?? '';
  if (url.endsWith('/me')) return Response.json(backend.tokens.has(token) ? { code: 0, data: { id: 1 } } : { code: 4010, message: 'Not signed in' });
  if (url.endsWith('/logout')) { backend.tokens.delete(token); return Response.json({ code: 0 }); }
  assert.ok(url.endsWith('/awdk-login'), url);
  const { key } = JSON.parse(String(init?.body));
  if (backend.mode === 'refuses') return Response.json({ code: 1, message: `refused ${key}` });
  const account = await me(bearer(key));
  assert.equal(account.status, 200, 'The backend can read the account with the key it was given');
  const user = (await account.json()).accountId as string;
  backend.ai.set(user, issueRuntimeToken(user, bearer(key)));
  const issued = `awdt_${crypto.randomBytes(24).toString('base64url')}`;
  backend.tokens.set(issued, { user, keyHash: crypto.createHash('sha256').update(key).digest('hex') });
  backend.duringLogin?.();
  return Response.json({ code: 0, data: { token: issued, userId: 1, username: 'x', tokenId: 1 } });
}) as typeof fetch;

/** SignInChangeService: the backend is back, reads the changes it has not seen and ends the tokens of the keys in them. */
const catchUp = () => {
  backend.mode = 'up';
  const { changes, last } = listSignInChanges(backend.cursor);
  backend.cursor = last;
  const hashes = new Set(changes.flatMap(c => c.keys.map(k => k.hash)));
  for (const [token, t] of backend.tokens) if (hashes.has(t.keyHash)) backend.tokens.delete(token);
};

let phoneNumber = 0;
const newUser = async (name: string, phone = true) => {
  const { user } = await createUser({ username: name, email: `${name}@example.test`, password: 'test-password-only', displayName: name });
  assert.ok(user);
  if (phone) {
    const users = JSON.parse(fs.readFileSync('data/users.json', 'utf8'));
    users.find((u: { id: string }) => u.id === user.id).phone = `138${String(++phoneNumber).padStart(8, '0')}`;
    fs.writeFileSync('data/users.json', JSON.stringify(users));
  }
  return user.id;
};
/** A browser: keeps the cookies the server sets, for as long as it is told to. */
class Browser {
  jar = new Map<string, string>();
  constructor(userId?: string) { if (userId) this.signIn(userId); }
  signIn(userId: string) { this.jar.set(SESSION_COOKIE, createSession(userId).token); }
  request(url: string, headers: Record<string, string> = {}) {
    return new NextRequest(`${siteConfig.origin}${url}`, { method: 'POST', headers: {
      origin: siteConfig.origin, host: siteConfig.host, 'sec-fetch-site': 'same-origin',
      cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
  }
  keep(res: Response & { cookies: { getAll(): { name: string; value: string }[] } }) {
    for (const c of res.cookies.getAll()) if (c.value) this.jar.set(c.name, c.value); else this.jar.delete(c.name);
  }
  async open(opts: { headers?: Record<string, string>; aborted?: boolean } = {}) {
    const res = await agentSession(this.request('/api/web/agent-session', opts.headers));
    const text = await res.clone().text();
    visible.push(text, JSON.stringify([...res.headers]));
    if (!opts.aborted) this.keep(res);
    return { status: res.status, body: JSON.parse(text), headers: res.headers };
  }
  async signOut() {
    const res = await logout(this.request('/api/auth/logout'));
    visible.push(await res.clone().text(), JSON.stringify([...res.headers]));
    this.keep(res);
    return res;
  }
}
/** The website session runs out by itself. The browser drops an expired cookie; one with a wrong clock still sends it. */
const expireSession = (b: Browser, cookieStays: boolean) => {
  const sessions = JSON.parse(fs.readFileSync('data/sessions.json', 'utf8'));
  sessions.find((s: { token: string }) => s.token === b.jar.get(SESSION_COOKIE)).expiresAt = new Date(Date.now() - 1000).toISOString();
  fs.writeFileSync('data/sessions.json', JSON.stringify(sessions));
  if (!cookieStays) b.jar.delete(SESSION_COOKIE);
};
const restart = () => (globalThis as unknown as { __awdRemoteTurns: Map<string, unknown> }).__awdRemoteTurns.clear();
const works = (token: string) => backend.tokens.has(token);
const aiWorks = (userId: string) => resolveRuntimeUser(bearer(backend.ai.get(userId)!))?.id === userId;

// 1. Off until switched on: nothing is issued and no server is called.
const alice = await newUser('alice');
const browser = new Browser(alice);
assert.equal((await browser.open()).status, 404);
assert.equal(countActiveKeys(alice), 0);
assert.equal(backend.calls.length, 0);
process.env.AWD_REMOTE_WORKBENCH_ENABLED = '1';

// 2. Requests from other sites and without a sign-in are refused.
for (const [headers, status] of [
  [{ origin: 'https://evil.example' }, 403], [{ origin: OTHER_SITE }, 403], [{ origin: 'null' }, 403],
  [{ 'sec-fetch-site': 'cross-site' }, 403], [{ origin: '' }, 403], [{ cookie: '' }, 401],
] as const) assert.equal((await browser.open({ headers })).status, status, JSON.stringify(headers));
assert.equal(countActiveKeys(alice), 0);
assert.equal(backend.calls.length, 0, 'Refused before anything else happens');

// 3. The page gets a device token and the address of this site's backend.
const first = await browser.open();
assert.equal(first.status, 200);
assert.match(first.body.token, /^awdt_/);
assert.deepEqual(Object.keys(first.body).sort(), ['backend', 'token']);
assert.equal(first.body.backend, BACKEND);
assert.match(first.headers.get('cache-control') ?? '', /no-store/);
const setCookie = first.headers.get('set-cookie') ?? '';
assert.match(setCookie, /HttpOnly/i); assert.match(setCookie, /SameSite=strict/i); assert.match(setCookie, /Path=\/api/i);
assert.equal(countActiveKeys(alice), 1);

// 4. Ten reloads: same token, same key. Every other one after a server restart, with nothing left but the cookie.
const keyId = listApiKeys(alice)[0].id;
for (let i = 0; i < 10; i++) {
  if (i % 2) restart();
  assert.equal((await browser.open()).body.token, first.body.token);
}
assert.deepEqual(listApiKeys(alice).map(k => k.id), [keyId], 'Reloading issues no further key');

// 5. An account with ten computers: opening the page takes the oldest one at most, reloading takes none.
const ten = await newUser('ten');
const computers = Array.from({ length: MAX_ACTIVE_KEYS }, (_, i) => {
  getDb().prepare("UPDATE api_keys SET createdAt = strftime('%Y-%m-%dT%H:%M:%fZ', createdAt, '-1 day') WHERE userId = ?").run(ten);
  return issueLoginKey(ten, `Desktop ${i} (Mac)`).plaintextKey;
});
const tenBrowser = new Browser(ten);
for (let i = 0; i < 10; i++) {
  assert.equal((await tenBrowser.open()).status, 200);
  assert.deepEqual(computers.map(k => !!findUserByApiKey(k)), computers.map((_, c) => c > 0));
}

// 6. Several tabs at once, and reloads that leave before the answer arrives, still use one key.
const tabs = await newUser('tabs');
const tabBrowser = new Browser(tabs);
const opened = await Promise.all(Array.from({ length: 5 }, () => tabBrowser.open({ aborted: true })));
opened.push(await tabBrowser.open({ aborted: true }), await tabBrowser.open());
assert.equal(new Set(opened.map(o => o.body.token)).size, 1);
assert.equal(countActiveKeys(tabs), 1);

// 7. The backend cannot be reached: say so, keep the key and the token.
for (const mode of ['down', 'broken'] as const) {
  backend.mode = mode;
  const res = await browser.open();
  assert.equal(res.status, 503); assert.equal(res.body.error, 'backend_unavailable'); assert.ok(res.body.message);
  assert.deepEqual(listApiKeys(alice).map(k => k.id), [keyId]);
}
backend.mode = 'up';
assert.equal((await browser.open()).body.token, first.body.token);

// 8. The token was ended on the backend (device removed, password changed): one new one, then stable again.
backend.tokens.delete(first.body.token);
const renewed = await browser.open();
assert.equal(renewed.status, 200);
assert.notEqual(renewed.body.token, first.body.token);
assert.equal((await browser.open()).body.token, renewed.body.token);

// 9. Another account signs in with the same browser: never the previous person's token, and that one ends.
const bob = await newUser('bob');
browser.signIn(bob);
const bobs = await browser.open();
assert.equal(backend.tokens.get(bobs.body.token)?.user, bob);
assert.ok(!works(renewed.body.token), 'The token of the previous account ends');

// 10. Signing out ends this browser's token only. The person's phone keeps its AI, which hangs on the newest sign-in's key.
const other = new Browser(bob);
const othersToken = (await other.open()).body.token;
await browser.signOut();
assert.ok(!works(bobs.body.token), 'Signed out: the token is dead');
assert.ok(!browser.jar.has(COOKIE) && !browser.jar.has(SESSION_COOKIE));
assert.equal((await browser.open()).status, 401);
assert.ok(works(othersToken), 'The other browser stays signed in');
await other.signOut();
assert.ok(!works(othersToken));
assert.ok(aiWorks(bob), 'Signing out of the page does not switch off AI on the phone and in the add-in');

// 11. Signing out while the backend is away: it learns of it from the list of sign-in changes, also for a key already pushed out.
for (const pushedOut of [false, true]) {
  const user = await newUser(`away${pushedOut}`);
  const b = new Browser(user);
  const token = (await b.open()).body.token;
  if (pushedOut) getDb().prepare('UPDATE api_keys SET revokedAt = ? WHERE userId = ?').run(new Date().toISOString(), user);
  backend.mode = 'down';
  assert.equal((await b.signOut()).status, 200, 'Signing out of the website works anyway');
  backend.mode = 'up';
  assert.ok(!b.jar.has(SESSION_COOKIE));
  const change = listSignInChanges(0).changes.filter(c => c.accountId === user);
  assert.deepEqual(change.map(c => c.keys.map(k => k.hash)), [[backend.tokens.get(token)!.keyHash]], `pushedOut=${pushedOut}`);
}

// 12. Signing out right after a reload that never got its cookie ends that token too.
const quick = await newUser('quick');
const quickBrowser = new Browser(quick);
const lost = (await quickBrowser.open({ aborted: true })).body.token;
await quickBrowser.signOut();
assert.ok(!works(lost));

// 13. The exchange fails: no key is left behind, and the backend's sentence (which may repeat the key) is not passed on.
const carol = await newUser('carol');
for (const mode of ['refuses', 'down', 'broken'] as const) {
  backend.mode = mode;
  const res = await new Browser(carol).open();
  assert.equal(res.status, 503); assert.equal(res.body.error, 'backend_unavailable');
  assert.equal(countActiveKeys(carol), 0, mode);
}
backend.mode = 'up';

// 14. Signed out while the exchange was running: nothing is handed over and nothing stays valid.
const dave = await newUser('dave');
const daveBrowser = new Browser(dave);
const before = new Set(backend.tokens.keys());
backend.duringLogin = () => deleteSession(daveBrowser.jar.get(SESSION_COOKIE)!);
const late = await daveBrowser.open();
backend.duringLogin = undefined;
assert.equal(late.status, 401);
assert.deepEqual([...backend.tokens.keys()].filter(t => !before.has(t)), []);

// 15. The mainland site refuses accounts without a phone number here as at every other sign-in.
const noPhone = await newUser('nophone', false);
const gated = await new Browser(noPhone).open();
if (intl) assert.equal(gated.status, 200);
else { assert.equal(gated.status, 403); assert.equal(gated.body.error, 'phone_binding_required'); assert.equal(countActiveKeys(noPhone), 0); }

// 16. Someone else's cookie value cannot be used to reach another account's keys.
const mallory = await newUser('mallory');
const m = new Browser(mallory);
m.jar.set(COOKIE, tabBrowser.jar.get(COOKIE)!.replace(tabs, mallory).replace(/awdt_.*/, 'awdt_made-up'));
backend.mode = 'down';
await m.signOut();
backend.mode = 'up';
assert.equal(countActiveKeys(tabs), 1);
assert.deepEqual(listSignInChanges(0).changes.filter(c => c.accountId === mallory || c.accountId === tabs), []);
for (const junk of ['x', '..', `${mallory}.1.awdk_no`, `${mallory}.NaN.awdt_x`]) {
  const b = new Browser(mallory); b.jar.set(COOKIE, junk);
  assert.equal((await b.open()).status, 200, junk);
}

// 16a. The backend answers, but does not say that the token was ended: it is ended through the list of sign-in changes.
let n = 0;
const twoBrowsers = async () => {
  const user = await newUser(`pair${++n}`);
  const [b, elsewhere] = [new Browser(user), new Browser(user)];
  return { user, b, token: (await b.open()).body.token as string, elsewhere, kept: (await elsewhere.open()).body.token as string };
};
for (const mode of ['fails', 'half', 'broken'] as const) {
  const { b, token, kept } = await twoBrowsers();
  backend.mode = mode;
  assert.equal((await b.signOut()).status, 200);
  assert.ok(works(token), 'The backend did not end it');
  catchUp();
  assert.ok(!works(token), `Sign-out answered with "${mode}": the token is dead once the backend has caught up`);
  assert.ok(works(kept), 'The other browser stays signed in');
}

// 16b. The website session ran out before signing out, with the backend up, away or failing.
for (const cookieStays of [false, true]) for (const mode of ['up', 'down', 'fails'] as const) {
  const { b, token, elsewhere, kept } = await twoBrowsers();
  expireSession(b, cookieStays);
  restart();
  backend.mode = mode;
  assert.equal((await b.signOut()).status, 200);
  assert.ok(!b.jar.has(COOKIE));
  if (mode === 'up') assert.ok(!works(token), 'Ended at once');
  catchUp();
  assert.ok(!works(token), `Session ran out, backend "${mode}", cookieStays=${cookieStays}: the token is dead`);
  assert.ok(works(kept));
  assert.equal((await elsewhere.open()).body.token, kept, 'The other browser goes on with its token');
}

// 16c. Somebody else has signed in on this browser: the previous person's token ends all the same.
for (const opens of [false, true]) {
  const { b, token, kept } = await twoBrowsers();
  b.signIn(await newUser(`next${opens}`));
  backend.mode = 'fails';
  if (opens) await b.open(); else await b.signOut();
  catchUp();
  assert.ok(!works(token), `opens=${opens}`);
  assert.ok(works(kept));
}

// 16d. The ids in the cookie are the browser's word only: changed ones reach nobody's key, with or without a session.
for (const signedIn of [true, false]) {
  const victim = await twoBrowsers();
  const thief = await twoBrowsers();
  const [vUser, vKey, ...vRest] = victim.b.jar.get(COOKIE)!.split('.');
  const [tUser, , ...tRest] = thief.b.jar.get(COOKIE)!.split('.');
  const changes = listSignInChanges(0).changes.length;
  for (const forged of [[vUser, vKey, ...tRest], [tUser, vKey, ...tRest], [vUser, vKey, 'awdt_made-up'], [vUser, vKey, 'awdt_made-up', ...vRest.slice(1)]]) {
    const b = new Browser(signedIn ? thief.user : undefined);
    b.jar.set(COOKIE, forged.join('.'));
    backend.mode = 'down';
    await b.signOut();
    catchUp();
  }
  assert.ok(works(victim.token) && works(victim.kept));
  assert.equal(countActiveKeys(victim.user), 2);
  assert.equal(listSignInChanges(0).changes.length, changes);
}

// 17. No account key in any response, header, log line or address.
assert.ok(visible.length > 100);
assert.deepEqual(visible.filter(v => /awdk_/.test(v)), []);

// 18. Only /web/remote may connect to a backend, and only to this site's.
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cwd = process.cwd();
process.chdir(repo);
const { default: nextConfig } = await import('../next.config');
const rules = await nextConfig.headers!();
process.chdir(cwd);
const csp = (source: string) => rules.filter(r => r.source === source).at(-1)!.headers.find(h => h.key === 'Content-Security-Policy')!.value;
const connect = (source: string) => csp(source).split('; ').find(d => d.startsWith('connect-src'));
assert.equal(connect('/web/:path*'), "connect-src 'self' blob:");
assert.equal(connect('/web/remote'), `connect-src 'self' blob: ${BACKEND}`);
assert.equal(csp('/web/remote').replace(` ${BACKEND}`, ''), csp('/web/:path*'), 'Nothing else differs');
assert.deepEqual(rules.filter(r => JSON.stringify(r).includes('//addin.')).map(r => r.source), ['/web/remote']);
assert.ok(rules.findIndex(r => r.source === '/web/remote') > rules.findIndex(r => r.source === '/web/:path*'), 'A later rule wins');

console.log(`PASS (${SITE_ID}): one key per browser, own backend only, sign-out ends the token, no account key leaves the server`);
