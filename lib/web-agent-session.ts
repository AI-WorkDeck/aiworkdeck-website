// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto';
import { countActiveKeys, issueLoginKey, revokeApiKey } from './api-keys';
import { getDb, withTransaction } from './db';
import { auditLoginKey } from './firm-audit-account';
import { getUserByToken } from './sessions';
import { recordSignInChange } from './sign-in-changes';
import { siteConfig } from './site-config';
import type { User } from './users';

/**
 * Cloud-backend device token (`awdt_`) for the remote workbench page (/web/remote, dev-board#1918).
 *
 * The website swaps a fresh account key for the token on the server, so the key never reaches the browser. The browser
 * keeps token and key id in an httpOnly cookie and gets the same token back on every reload: an account holds ten keys at
 * most, and one key per reload would sign the person's other devices out.
 *
 * Signing out ends the token on the backend and leaves the key row alone. The backend keeps one AI token per person, bound
 * to the key of the newest sign-in; revoking that key would switch off AI on the phone and in the Office add-in. The key
 * itself is a bridge key, useless after ten minutes. It is revoked only when the backend does not confirm that the token
 * has ended: the backend then ends the token when it next reads the list of sign-in changes.
 *
 * The website session may have run out by then, so whose token it is comes from the cookie. The browser can edit that, so
 * the cookie carries a proof made with the hash in the key's own row, which never leaves the servers. Without a matching
 * row and proof the cookie counts for nothing.
 */
export const REMOTE_COOKIE = 'awd_remote';
export const remoteCookieOptions = {
  httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production',
  path: '/api', // /api/web/agent-session and /api/auth/logout
  maxAge: 30 * 24 * 60 * 60,
};

/** Off by default, like `mobile.relay.workbench-enabled` on the cloud backend. */
export const remoteWorkbenchEnabled = () => process.env.AWD_REMOTE_WORKBENCH_ENABLED === '1';

export class BackendUnavailable extends Error {}

interface Held { userId: string; keyId: number; token: string }
const TOKEN = /^awdt_[\w-]{1,200}$/;
function proof(h: Held): string | undefined {
  const row = getDb().prepare('SELECT keyHash FROM api_keys WHERE id = ? AND userId = ?').get(h.keyId, h.userId) as { keyHash: string } | undefined;
  return row && crypto.createHmac('sha256', row.keyHash).update(`awd_remote.${h.userId}.${h.keyId}.${h.token}`).digest('base64url');
}
export const writeRemoteCookie = (h: Held) => `${h.userId}.${h.keyId}.${h.token}.${proof(h) ?? ''}`;
function readRemoteCookie(value: string | undefined): Held | undefined {
  const [userId, keyId, token, given, ...rest] = (value ?? '').split('.');
  if (rest.length || !given || !/^\d{1,15}$/.test(keyId) || !TOKEN.test(token)) return undefined;
  const held = { userId, keyId: Number(keyId), token };
  const [a, b] = [Buffer.from(proof(held) ?? ''), Buffer.from(given)];
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? held : undefined;
}

/** A reload can leave before the answer with the cookie arrives; for this long the next one finds the token here. */
const REMEMBER_MS = 60_000;
// On globalThis: the two routes that use this may be bundled separately.
const turns: Map<string, { tail: Promise<unknown>; held?: Held }> =
  ((globalThis as { __awdRemoteTurns?: typeof turns }).__awdRemoteTurns ??= new Map());

async function backend(path: string, init: RequestInit, timeoutMs: number): Promise<{ code: number; data?: { token?: unknown } }> {
  try {
    const res = await fetch(`${siteConfig.addinOrigin}/api/auth/${path}`, {
      ...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.json();
    if (typeof body?.code === 'number' && (res.ok || body.code !== 0)) return body;
  } catch { /* the reason may repeat the request; it is neither logged nor passed on */ }
  throw new BackendUnavailable();
}

async function stillValid(token: string): Promise<boolean> {
  const { code } = await backend('me', { headers: { 'X-Session-Id': token } }, 10_000);
  if (code !== 0 && code !== 4010) throw new BackendUnavailable();
  return code === 0;
}

/** Ends the token now, or leaves it to the list of sign-in changes unless the backend says that it has ended. */
async function end({ userId, keyId, token }: Held) {
  try {
    if ((await backend('logout', { method: 'POST', headers: { 'X-Session-Id': token } }, 5_000)).code === 0) return;
  } catch { /* not confirmed either */ }
  withTransaction(db => {
    // A key pushed out by a later sign-in is revoked already, but the backend was not told.
    if (!revokeApiKey(userId, keyId) && db.prepare('SELECT 1 FROM api_keys WHERE id = ? AND userId = ?').get(keyId, userId))
      recordSignInChange(db, userId, keyId, new Date().toISOString());
  });
}

async function exchange(user: User, deviceName: string, request: Request): Promise<Held> {
  const activeBefore = countActiveKeys(user.id);
  const key = issueLoginKey(user.id, deviceName, true);
  auditLoginKey(user, key.info, 'login', activeBefore, request);
  try {
    const { code, data } = await backend('awdk-login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.plaintextKey, deviceName }),
    }, 30_000);
    if (code !== 0 || typeof data?.token !== 'string' || !TOKEN.test(data.token)) throw new BackendUnavailable();
    return { userId: user.id, keyId: key.info.id, token: data.token };
  } catch (e) {
    revokeApiKey(user.id, key.info.id);
    throw e;
  }
}

/**
 * The token of this browser: the one it has while the backend still accepts it, otherwise a new one.
 * undefined = the website session ended meanwhile. Throws {@link BackendUnavailable}, and then keeps what the browser has.
 */
export async function openRemoteSession(o: { user: User; session: string; cookie?: string; deviceName: string; request: Request }): Promise<Held | undefined> {
  const turn = turns.get(o.session) ?? { tail: Promise.resolve() };
  turns.set(o.session, turn);
  const signedIn = () => getUserByToken(o.session)?.id === o.user.id;
  const run = async () => {
    let held = turn.held ?? readRemoteCookie(o.cookie);
    if (held && held.userId !== o.user.id) {
      await end(held);
      held = undefined;
    }
    if (held && !await stillValid(held.token)) held = undefined;
    if (!signedIn()) return void (held && await end(held));
    held ??= await exchange(o.user, o.deviceName, o.request);
    if (!signedIn()) return void await end(held);
    turn.held = held;
    return held;
  };
  // One after the other per website session, so that tabs opened together share one key.
  const mine = turn.tail.then(run, run);
  turn.tail = mine;
  try {
    return await mine;
  } finally {
    setTimeout(() => { if (turn.tail === mine) turns.delete(o.session); }, REMEMBER_MS).unref();
  }
}

/** Website sign-out. Call it after the session is deleted, so that an exchange still running ends its own token. */
export async function endRemoteSession(session: string | undefined, cookie: string | undefined): Promise<void> {
  const kept = readRemoteCookie(cookie);
  const recent = session ? turns.get(session)?.held : undefined;
  if (session) turns.delete(session);
  await Promise.all([kept, recent?.token === kept?.token ? undefined : recent].map(h => h && end(h)));
}
