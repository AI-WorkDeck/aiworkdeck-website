import { NextRequest, NextResponse } from 'next/server';
import { deleteSession, getUserByToken, SESSION_COOKIE } from '@/lib/sessions';
import { endRemoteSession, REMOTE_COOKIE, remoteCookieOptions } from '@/lib/web-agent-session';

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const userId = getUserByToken(token)?.id;
  if (token) {
    deleteSession(token);
  }
  await endRemoteSession(token, userId, request.cookies.get(REMOTE_COOKIE)?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.set(REMOTE_COOKIE, '', { ...remoteCookieOptions, maxAge: 0 });
  return res;
}
