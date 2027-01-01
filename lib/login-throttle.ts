/**
 * 口令登录的失败计次与锁定。
 *
 * 上这个的直接原因：`/api/auth/exchange-key` 是**匿名**端点，验对口令就发一枚
 * `awdk_` Bearer Key（吊销前一直有效、任何地方都能用）。没有计次的话它就是一个
 * 无限次数的口令试探口，而这个站背后是支付与 Credits。
 *
 * 顺手也接到 `/api/auth/login` 上：那条此前同样没有任何防爆破，只是返回 Cookie
 * 而不是 Key。只护住新端点、把旧端点晾着，等于攻击者换个 URL 就绕过去了。
 *
 * **先占一次，再核对**（{@link reserveAttempt}）：核对成功就退回，失败就留作一次失败。查和记在同一个事务里，
 * 同时到的请求也按次数算。进程中途停了，占着的那次随统计窗口自然过期。
 *
 * **只记失败**：成功即清零，正常用户永远碰不到这条闸。
 * 手机号密码登录同样走这里；首次验证码自带 5 次作废 + 60 秒冷却 + 单号日配额。
 */
import { getDb, withTransaction } from './db';
import { normalizeLoginAccount } from './users';
import { trustedClientIp } from './client-ip';
import { ipBucket } from './relay-source';

/** 同一账号在窗口内允许的失败次数。 */
export const MAX_ACCOUNT_FAILURES = 10;
/** 同一 IP 在窗口内允许的失败次数（同办公室共用出口，比账号宽松）。 */
export const MAX_IP_FAILURES = 30;
/** 统计与锁定窗口。 */
export const WINDOW_MS = 15 * 60 * 1000;

/** 同一账户在窗口内登录成功的次数。平常用不到；成功会退回占的那次，没有这一条就等于不限。 */
export const MAX_SIGN_INS = 20;

export type ThrottleScope = 'account' | 'ip' | 'signin';

function countFailures(scope: ThrottleScope, key: string, now: number): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM login_attempt WHERE scope = ? AND key = ? AND failedAt > ?')
    .get(scope, key, now - WINDOW_MS) as { n: number };
  return row.n;
}

/**
 * 尝试之前调用。已被锁定则返回 false（调用方回 429，**不要**顺带透露账号是否存在）。
 * 账号为空串时只查 IP——不能让空账号把所有请求都算到同一个桶里。
 */
export function loginAllowed(account: string, address: string, relayed = false): boolean {
  const ip = address;
  const now = Date.now();
  const acc = normalizeLoginAccount(account);
  if (acc && countFailures('account', acc, now) >= MAX_ACCOUNT_FAILURES) return false;
  const ipCount = relayed && ip
    ? (getDb().prepare("SELECT key, COUNT(*) AS n FROM login_attempt WHERE scope = 'ip' AND failedAt > ? GROUP BY key").all(now - WINDOW_MS) as { key: string; n: number }[]).reduce((n, row) => n + (ipBucket(row.key) === ipBucket(ip) ? row.n : 0), 0)
    : countFailures('ip', ip, now);
  if (ip && ipCount >= MAX_IP_FAILURES) return false;
  return true;
}

/** 口令错时调用。 */
export function recordLoginFailure(account: string, address: string): void {
  const ip = address;
  const now = Date.now();
  const db = getDb();
  const acc = normalizeLoginAccount(account);
  const insert = db.prepare('INSERT INTO login_attempt (scope, key, failedAt) VALUES (?, ?, ?)');
  if (acc) insert.run('account', acc, now);
  if (ip) insert.run('ip', ip, now);
  // 顺手清理过期记录，避免这张表无限增长
  db.prepare('DELETE FROM login_attempt WHERE failedAt < ?').run(now - WINDOW_MS);
}

/** 登录成功时调用：清掉该账号的失败记录，正常用户不会被自己之前的手误拖住。 */
export function clearLoginFailures(account: string): void {
  const acc = normalizeLoginAccount(account);
  if (!acc) return;
  getDb().prepare('DELETE FROM login_attempt WHERE scope = ? AND key = ?').run('account', acc);
}

/**
 * 取客户端 IP：X-Real-IP，否则 XFF 最后一段（见 lib/client-ip.ts）。
 * 此前取 XFF 第一段——那是客户端自己写的，换着写就能绕过按 IP 的失败锁定。
 */
export function clientIp(request: Request): string {
  return trustedClientIp(request);
}

/** 用口令登录成功后调用。只记账户编号和时间，不记地址。 */
export function recordSignIn(userId: string, relayed = false): void {
  if (!relayed) return;
  getDb().prepare('INSERT INTO login_attempt (scope, key, failedAt) VALUES (?, ?, ?)').run('signin', userId, Date.now());
}
/** 排队核对口令之前调用。 */
export function signInAllowed(userId: string, relayed = false): boolean {
  if (!relayed) return true;
  return countFailures('signin', userId, Date.now()) < MAX_SIGN_INS;
}

export interface Attempt {
  /** 核对成功：退回这一次，并清掉该账号之前的失败记录。 */
  succeed(): void;
  /** 核对不对：这一次留下，时间记为现在。 */
  fail(): void;
  /** 没有核对成（例如太忙）：只退回这一次。 */
  release(): void;
}

/**
 * 核对口令或验证码**之前**调用，占一次。次数已满返回 null（调用方回 429）。
 * 拿到之后必须调用三个方法之一；没来得及调用的，按一次失败算到窗口结束。
 */
export function reserveAttempt(account: string, ip: string, relayed = false): Attempt | null {
  const last = () => (getDb().prepare('SELECT COALESCE(MAX(rowid), 0) AS id FROM login_attempt').get() as { id: number }).id;
  const reserved = withTransaction(() => {
    const now = Date.now(); // 拿到锁之后才取：等锁的时间不能算进去
    if (!loginAllowed(account, ip, relayed)) return null;
    getDb().prepare('DELETE FROM login_attempt WHERE failedAt < ?').run(now - WINDOW_MS);
    const before = last();
    recordLoginFailure(account, ip);
    return { rows: [before, last()], now };
  });
  if (!reserved) return null;
  // 行号可能在别处清空后被重新使用，所以连同时间和对象一起比
  const giveBack = () => getDb().prepare('DELETE FROM login_attempt WHERE rowid > ? AND rowid <= ? AND failedAt BETWEEN ? AND ? AND key IN (?, ?)')
    .run(...reserved.rows, reserved.now, reserved.now + 1000, normalizeLoginAccount(account), ip);
  return {
    succeed: () => withTransaction(() => { giveBack(); clearLoginFailures(account); }),
    // 占着的行可能已被同一账号的一次成功清掉，所以重新记
    fail: () => withTransaction(() => { giveBack(); recordLoginFailure(account, ip); }),
    release: () => { giveBack(); },
  };
}
