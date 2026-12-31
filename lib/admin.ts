import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { maskForReadonly, readonlyAllows } from './admin-readonly';
import { SITE_ID } from './site-config';

/**
 * 管理后台鉴权：全权限凭据是服务器环境变量 AWD_ADMIN_TOKEN（部署时生成），
 * 登录后原样放入 HttpOnly cookie，请求时恒定时间比较。未配置 token 时后台整体不可用。
 *
 * 另可配一个只读口令 AWD_ADMIN_READONLY_TOKEN。它登录后拿到的不是口令本身，而是用它签名、带到期时间的会话：
 * 换掉或清空口令，旧会话随即失效；会话里没有「角色」可改，签名对不上就等于没登录。
 */
export const ADMIN_COOKIE = 'awd_admin';
const ADMIN_SESSION_SECONDS = 12 * 60 * 60; // 12 小时

export function getAdminToken(): string | undefined {
  const token = process.env.AWD_ADMIN_TOKEN?.trim();
  return token && token.length >= 12 ? token : undefined;
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function verifyAdminToken(candidate: string | undefined): boolean {
  const token = getAdminToken();
  return !!token && !!candidate && safeEqual(candidate, token);
}

const READONLY_TOKEN_MIN = 16;
let warnedReadonly = false;

/** 只有国内站有只读登录，国际站设了也不认。没设、太短，或与另外两个全权限口令之一相同时，同样不存在。 */
function getReadonlyToken(): string | undefined {
  const token = process.env.AWD_ADMIN_READONLY_TOKEN?.trim();
  if (!token) return undefined;
  const same = [process.env.AWD_ADMIN_TOKEN, process.env.AWD_ADMIN_RELAY_TOKEN].some(v => v?.trim() === token);
  if (SITE_ID === 'cn' && getAdminToken() && token.length >= READONLY_TOKEN_MIN && !same) return token;
  if (!warnedReadonly) {
    warnedReadonly = true;
    console.error(`[admin] AWD_ADMIN_READONLY_TOKEN is ignored: it works on the China site only, and needs AWD_ADMIN_TOKEN, at least ${READONLY_TOKEN_MIN} characters, and a value different from the other admin tokens`);
  }
  return undefined;
}

export function verifyReadonlyToken(candidate: string | undefined): boolean {
  const token = getReadonlyToken();
  return !!token && !!candidate && safeEqual(candidate, token);
}

function signReadonly(token: string, expires: string): string {
  const mac = crypto.createHmac('sha256', token).update(`awd-admin-readonly-v1:${expires}`).digest('base64url');
  return `ro.${expires}.${mac}`;
}

/** 只读会话的 cookie 值；口令无效时没有。 */
export function readonlySession(now = Date.now()): string | undefined {
  const token = getReadonlyToken();
  return token && signReadonly(token, String(now + ADMIN_SESSION_SECONDS * 1000));
}

/** full：原来的管理口令。readonly：只读会话。其余都算没登录。 */
export function adminRole(request: NextRequest): 'full' | 'readonly' | null {
  const value = request.cookies.get(ADMIN_COOKIE)?.value;
  if (verifyAdminToken(value)) return 'full';
  const token = getReadonlyToken();
  const expires = value?.match(/^ro\.(\d{13})\.[\w-]+$/)?.[1];
  if (!token || !expires || !safeEqual(value!, signReadonly(token, expires))) return null;
  const left = Number(expires) - Date.now();
  return left > 0 && left <= ADMIN_SESSION_SECONDS * 1000 ? 'readonly' : null;
}

const apiPath = (request: NextRequest) => request.nextUrl.pathname.replace(/^\/api\//, '');

/** 这个请求能不能做：全权限都行；只读会话只有 lib/admin-readonly.ts 列出的读取接口。 */
export function isAdminRequest(request: NextRequest): boolean {
  const role = adminRole(request);
  return role === 'full' || (role === 'readonly' && readonlyAllows(request.method, apiPath(request), request.nextUrl.searchParams));
}

/** other_site：只读登录不能看另一站。界面按这两个码给不同的提示。 */
export function readonlyDenied(error: 'admin_readonly' | 'admin_readonly_other_site' = 'admin_readonly'): NextResponse {
  return NextResponse.json({ error }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
}

/** isAdminRequest 不放行时的回答：只读会话 403，其他人还是接口原来的那个。 */
export function adminDenied(request: NextRequest, otherwise: NextResponse): NextResponse {
  return adminRole(request) === 'readonly' ? readonlyDenied() : otherwise;
}

/** 只读登录能读的接口，返回都用它包一层：遮住联系方式、姓名、凭证与完整支付编号。原口令看到的不变。 */
export function forAdmin<T>(request: NextRequest, body: T): T {
  return adminRole(request) === 'readonly' ? maskForReadonly(apiPath(request), body) : body;
}

export function adminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ADMIN_SESSION_SECONDS,
  };
}
