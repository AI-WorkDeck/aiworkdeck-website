import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { maskForReadonly, readonlyAllows } from './admin-readonly';
import { trustedClientIp } from './client-ip';
import { getDb } from './db';
import { reserveAttempt } from './login-throttle';
import { SITE_ID } from './site-config';

/**
 * 管理后台鉴权。全权限口令是服务器环境变量 AWD_ADMIN_TOKEN（部署时生成），未配置时后台整体不可用。
 * 另可配一个只读口令 AWD_ADMIN_READONLY_TOKEN。
 *
 * - 浏览器：登录后 HttpOnly cookie 里放的是会话，不是口令。会话用登录的那个口令签名、带到期时间：
 *   换掉或清空口令，旧会话随即失效；会话里没有「角色」可改，签名对不上就等于没登录。
 *   退出登录时把这一次会话记进 admin_session_ended，以后都不认，别人的会话不受影响。
 * - 定时任务和两站之间的转接：每次在请求头 ADMIN_HEADER 里带全权限口令，不用 cookie。
 * - 凭据不对的次数在 adminRole 里计，所有认后台身份的接口都经过它，与登录页是同一个数。
 */
export const ADMIN_COOKIE = 'awd_admin';
export const ADMIN_HEADER = 'x-awd-admin-token';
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

const SESSIONS = {
  full: { prefix: 'ad', label: 'awd-admin-session-v1', token: getAdminToken },
  readonly: { prefix: 'ro', label: 'awd-admin-readonly-v1', token: getReadonlyToken },
} as const;
type Role = keyof typeof SESSIONS;

/** id：到期时间，后面跟一段随机数，同一毫秒登录的两个人也是两次会话。 */
function sign(role: Role, token: string, id: string): string {
  const { prefix, label } = SESSIONS[role];
  return `${prefix}.${id}.${crypto.createHmac('sha256', token).update(`${label}:${id}`).digest('base64url')}`;
}

/** 登录成功后放进 cookie 的会话；这种登录没有配置口令时没有。 */
export function newSession(role: Role): string | undefined {
  const token = SESSIONS[role].token();
  return token && sign(role, token, `${Date.now() + ADMIN_SESSION_SECONDS * 1000}-${crypto.randomBytes(9).toString('base64url')}`);
}

/** 签名对的会话给出角色，到期后是 expired；签名不对是 null。加随机数之前发的会话没有那一段，照样认。 */
function sessionRole(value: string): Role | 'expired' | null {
  const [, prefix, id, expires] = value.match(/^(ad|ro)\.((\d{13})(?:-[\w-]+)?)\.[\w-]+$/) ?? [];
  if (!expires) return null;
  const role = prefix === 'ad' ? 'full' : 'readonly';
  const token = SESSIONS[role].token();
  if (!token || !safeEqual(value, sign(role, token, id))) return null;
  const left = Number(expires) - Date.now();
  return left > 0 && left <= ADMIN_SESSION_SECONDS * 1000 ? role : 'expired';
}

const digest = (session: string) => crypto.createHash('sha256').update(session).digest('hex');

/** 这次会话退出过没有。查不了就当退出过。 */
function hasEnded(session: string): boolean {
  try {
    return !!getDb().prepare('SELECT 1 FROM admin_session_ended WHERE digest = ?').get(digest(session));
  } catch (e) {
    console.error('[admin] could not check whether a session has ended', e);
    return true;
  }
}

/** 到期的会话本来就不认，不用再记着。登录和退出时各清一次。 */
export function forgetExpiredSessions(): void {
  getDb().prepare('DELETE FROM admin_session_ended WHERE expiresAt <= ?').run(Date.now());
}

/** 退出登录：只作废这个请求带着的会话。不是本站签发的、已到期的不记。记不上会抛错。 */
export function endSession(request: NextRequest): void {
  const session = request.cookies.get(ADMIN_COOKIE)?.value;
  const role = session ? sessionRole(session) : null;
  if (!session || !role || role === 'expired') return;
  getDb().prepare('INSERT OR IGNORE INTO admin_session_ended (digest, expiresAt) VALUES (?, ?)').run(digest(session), Number(session.slice(3, 16)));
  forgetExpiredSessions();
}

/**
 * 后台凭据不对的次数，按 IP 计，与用户登录同一套（15 分钟 30 次），键另起，免得互相挡住。
 * 先占一次再核对，对了退回；次数已满返回 null。取不到 IP（没经过反向代理）时都算在同一个键上。
 * 计次本身出错时不挡，返回 undefined。
 */
export function reserveAdminAttempt(request: NextRequest) {
  try {
    return reserveAttempt('', `admin:${trustedClientIp(request)}`);
  } catch (e) {
    console.error('[admin] could not count an attempt', e);
    return undefined;
  }
}

export function releaseAdminAttempt(attempt: ReturnType<typeof reserveAdminAttempt>): void {
  try {
    attempt?.release();
  } catch (e) {
    console.error('[admin] could not give back an attempt', e);
  }
}

function findRole(request: NextRequest): Role | null {
  const cookie = request.cookies.get(ADMIN_COOKIE)?.value;
  const header = request.headers.get(ADMIN_HEADER);
  // 普通访客到此为止，不碰数据库
  if ((!cookie && !header) || !getAdminToken()) return null;
  let session = cookie ? sessionRole(cookie) : null;
  if (cookie && session && session !== 'expired' && hasEnded(cookie)) session = 'expired';
  if (session === 'full' || session === 'readonly') return session;
  if (!header && session === 'expired') return null; // 重新登录即可，不算一次失败
  const attempt = reserveAdminAttempt(request);
  if (attempt === null) return null;
  const allowed = header ? verifyAdminToken(header) : false;
  // 改用会话之前留在浏览器里的 cookie 不再放行，但也不算一次失败；其余的占着那一次，就是一次失败
  if (allowed || (!header && verifyAdminToken(cookie))) releaseAdminAttempt(attempt);
  return allowed ? 'full' : null;
}

const roles = new WeakMap<NextRequest, Role | null>();

/** full：全权限。readonly：只读会话。其余都算没登录。一个接口里会问几次，同一个请求只核对、只计一次。 */
export function adminRole(request: NextRequest): Role | null {
  let role = roles.get(request);
  if (role === undefined) roles.set(request, role = findRole(request));
  return role;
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
