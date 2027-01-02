import { NextRequest, NextResponse } from 'next/server';
import { trustedClientIp } from '@/lib/client-ip';
import { getDb } from '@/lib/db';
import { ADMIN_COOKIE, adminCookieOptions, endSession, forgetExpiredSessions, getAdminToken, newSession, releaseAdminAttempt, reserveAdminAttempt, verifyAdminToken, verifyReadonlyToken } from '@/lib/admin';

export const dynamic = 'force-dynamic';

/** 成功记进后台操作记录，写明是哪种登录；记不上也不挡登录。 */
function recordLogin(role: 'full' | 'readonly', ip: string) {
  try {
    getDb().prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(new Date().toISOString(), 'admin_login', JSON.stringify({ role, ip }));
    forgetExpiredSessions();
  } catch (e) {
    console.error('[admin] could not record a login', role, e);
  }
}

export async function POST(request: NextRequest) {
  if (!getAdminToken()) {
    return NextResponse.json({ error: 'admin_not_configured' }, { status: 503 });
  }
  let token = '';
  try {
    const body = await request.json();
    token = String(body.token || '');
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  const ip = trustedClientIp(request);
  const attempt = reserveAdminAttempt(request);
  if (attempt === null) {
    console.warn('[admin] login refused', JSON.stringify({ ip, reason: 'too_many_attempts' }));
    return NextResponse.json({ error: 'too_many_attempts' }, { status: 429 });
  }
  const role = verifyAdminToken(token) ? 'full' : verifyReadonlyToken(token) ? 'readonly' : null;
  const session = role && newSession(role);
  if (!role || !session) {
    // 只进服务日志，不写操作记录，免得被人反复试把库撑大；输入的内容不记。对不上时无从知道对方想用哪一种
    console.warn('[admin] login refused', JSON.stringify({ ip, reason: 'invalid_token' }));
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 }); // 占的那一次留下，就是一次失败
  }
  releaseAdminAttempt(attempt);
  recordLogin(role, ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, session, adminCookieOptions());
  return res;
}

export async function DELETE(request: NextRequest) {
  try {
    endSession(request);
  } catch (e) {
    // 没有作废就不说退出了；cookie 留着，好再退一次
    console.error('[admin] could not end a session', e);
    return NextResponse.json({ error: 'logout_failed' }, { status: 503 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { ...adminCookieOptions(), maxAge: 0 });
  return res;
}
