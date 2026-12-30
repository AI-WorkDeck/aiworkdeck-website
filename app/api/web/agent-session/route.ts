// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server';
import { pickLangText, resolveRequestLocale } from '@/lib/api-locale';
import { gateForUser, SUPPORT_EMAIL } from '@/lib/phone-policy';
import { SESSION_COOKIE } from '@/lib/sessions';
import { siteConfig } from '@/lib/site-config';
import { BackendUnavailable, openRemoteSession, REMOTE_COOKIE, remoteCookieOptions, remoteWorkbenchEnabled, writeRemoteCookie } from '@/lib/web-agent-session';
import { WebError } from '@/lib/web-ai/contract';
import { authorize, json } from '@/lib/web-ai/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Device token of this site's cloud backend for the remote workbench page. See lib/web-agent-session.ts. */
export async function POST(request: NextRequest) {
  const lang = resolveRequestLocale(request);
  const refuse = (error: string, status: number, zh: string, en: string, more = {}) => json({ error, message: pickLangText(lang, zh, en), ...more }, status);
  const signIn = () => refuse('unauthorized', 401, '请先登录', 'Please sign in first');
  if (!remoteWorkbenchEnabled()) return refuse('not_found', 404, '远程工作台尚未开放', 'The remote workbench is not available yet');
  try {
    const user = authorize(request, true);
    if (gateForUser(user) === 'blocked')
      return refuse('phone_binding_required', 403, '请先绑定手机号', 'Please add a phone number to your account first', { supportEmail: SUPPORT_EMAIL });
    const held = await openRemoteSession({
      user, session: request.cookies.get(SESSION_COOKIE)!.value, cookie: request.cookies.get(REMOTE_COOKIE)?.value,
      deviceName: pickLangText(lang, '网页远程工作台', 'Web remote workbench'), request,
    });
    if (!held) return signIn();
    const res = json({ token: held.token, backend: siteConfig.addinOrigin });
    res.cookies.set(REMOTE_COOKIE, writeRemoteCookie(held), remoteCookieOptions);
    return res;
  } catch (e) {
    if (e instanceof WebError && e.status === 401) return signIn();
    if (e instanceof WebError) return refuse(e.code, e.status, '请求来源不正确，请从本站页面打开', 'This request did not come from this website');
    if (e instanceof BackendUnavailable) return refuse('backend_unavailable', 503, '暂时连不上云端，请稍后再试', 'The cloud service cannot be reached right now. Please try again shortly');
    throw e;
  }
}
