// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NextRequest, NextResponse } from 'next/server';
import { pickLangText, resolveRequestLocale } from './api-locale';
import { getDb } from './db';
import { SESSION_COOKIE } from './sessions';
import { siteConfig } from './site-config';
import type { User } from './users';
import { BackendUnavailable, openRemoteSession, REMOTE_COOKIE, remoteCookieOptions, writeRemoteCookie } from './web-agent-session';

/**
 * The cloud's side of closing an account (dev-board#3098): what becomes of the person's projects there, asking colleagues
 * to take some over, and handing in which ones nobody else took part in. The website signs in to the cloud for the person
 * as the remote workbench page does (lib/web-agent-session.ts); the token never reaches the page.
 */
export class CloudUnavailable extends Error {}
/** The cloud said no and gave a reason meant for the person. */
export class CloudRefused extends Error {}
export const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

type Call = (path: string, body?: object) => Promise<Record<string, unknown>>;
type Held = NonNullable<Awaited<ReturnType<typeof openRemoteSession>>>;

/** @returns undefined for an account that was never connected to the cloud: it has nothing there, and asking would create it. */
export async function openCloud(user: User, request: NextRequest): Promise<{ call: Call; keep(res: NextResponse): NextResponse } | undefined> {
  if (!getDb().prepare('SELECT 1 FROM api_keys WHERE userId = ? LIMIT 1').get(user.id)) return undefined;
  const lang = resolveRequestLocale(request);
  let held: Held | undefined;
  try {
    held = await openRemoteSession({
      user, session: request.cookies.get(SESSION_COOKIE)!.value, cookie: request.cookies.get(REMOTE_COOKIE)?.value,
      deviceName: pickLangText(lang, '官网注销页面', 'Account deletion page'), request,
    });
  } catch (e) {
    if (e instanceof BackendUnavailable) throw new CloudUnavailable();
    throw e;
  }
  if (!held) throw new CloudUnavailable();
  const { token } = held, cookie = writeRemoteCookie(held);
  return {
    async call(path, body) {
      let answer: { code?: unknown; data?: Record<string, unknown>; errorKind?: unknown; message?: unknown };
      try {
        const res = await fetch(`${siteConfig.addinOrigin}/api/${path}`, {
          method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000),
          headers: { 'X-Session-Id': token, 'X-App-Language': lang, ...(body && { 'Content-Type': 'application/json' }) },
        });
        answer = await res.json();
        if (res.ok && answer.code === 0 && answer.data) return answer.data;
      } catch { throw new CloudUnavailable(); }
      if (typeof answer?.errorKind === 'string' && typeof answer.message === 'string') throw new CloudRefused(answer.message);
      throw new CloudUnavailable();
    },
    keep(res) {
      res.cookies.set(REMOTE_COOKIE, cookie, remoteCookieOptions);
      return res;
    },
  };
}

/** The last answer counts. Call it before the account is closed: afterwards nobody can sign in for it any more. */
export async function sendConfirmedProjects(user: User, request: NextRequest, projectIds: number[]): Promise<void> {
  try {
    await (await openCloud(user, request))?.call('account/closure-confirmations', { projectIds });
  } catch (e) {
    throw e instanceof CloudRefused ? new CloudUnavailable() : e;
  }
}
