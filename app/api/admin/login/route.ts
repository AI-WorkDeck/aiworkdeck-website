import { NextRequest, NextResponse } from 'next/server';
import { trustedClientIp } from '@/lib/client-ip';
import { getDb } from '@/lib/db';
import { reserveAttempt } from '@/lib/login-throttle';
import { ADMIN_COOKIE, adminCookieOptions, getAdminToken, readonlySession, verifyAdminToken, verifyReadonlyToken } from '@/lib/admin';

export const dynamic = 'force-dynamic';

/** 成功记进后台操作记录，写明是哪种登录；记不上也不挡登录。 */
function recordLogin(role: 'full' | 'readonly', ip: string) {
  try {
    getDb().prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(new Date().toISOString(), 'admin_login', JSON.stringify({ role, ip }));
  } catch (e) {
    console.error('[admin] could not record a login', role, e);
  }
}

/**
 * 按 IP 计失败次数，两种口令算在一起，与用户登录同一套（15 分钟 30 次），键另起，免得互相挡住。
 * 取不到 IP（没经过反向代理）时都算在同一个键上。计次本身出错时不挡登录。
 */
function reserve(ip: string) {
  try {
    return reserveAttempt('', `admin:${ip}`);
  } catch (e) {
    console.error('[admin] could not count a login attempt', e);
    return undefined;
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
  const attempt = reserve(ip);
  if (attempt === null) {
    console.warn('[admin] login refused', JSON.stringify({ ip, reason: 'too_many_attempts' }));
    return NextResponse.json({ error: 'too_many_attempts' }, { status: 429 });
  }
  const role = verifyAdminToken(token) ? 'full' : verifyReadonlyToken(token) ? 'readonly' : null;
  const session = role === 'full' ? token : role ? readonlySession() : undefined;
  if (!role || !session) {
    // 只进服务日志，不写操作记录，免得被人反复试把库撑大；输入的内容不记。对不上时无从知道对方想用哪一种
    console.warn('[admin] login refused', JSON.stringify({ ip, reason: 'invalid_token' }));
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 }); // 占的那一次留下，就是一次失败
  }
  try {
    attempt?.release();
  } catch (e) {
    console.error('[admin] could not give back a login attempt', e);
  }
  recordLogin(role, ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, session, adminCookieOptions());
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
