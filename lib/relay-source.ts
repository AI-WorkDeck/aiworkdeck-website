// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 云端替用户要验证码、登录、重设密码时，从签过名的请求头里取用户的真实地址（格式见 doc/relay-client-ip.md，云端照它写）。
 *
 * 来源在 AWD_RELAY_SOURCE_IPS 里、并且签名通过，才信；否则当作没有这两个头，照旧按来源地址限次，响应里不说明。
 * 两个环境变量缺一个就是关闭。
 */
import crypto from 'node:crypto';
import net from 'node:net';
import { trustedClientIp } from './client-ip';
import { getDb, withTransaction } from './db';

export const RELAY_IP_HEADER = 'X-AWD-Relay-Client-IP';
export const RELAY_SIG_HEADER = 'X-AWD-Relay-Sig';
export const RELAY_SIG_WINDOW_MS = 60_000;
const MIN_SECRET_LENGTH = 32;

/** 未同时配置来源和足够长的密钥时，所有新增计次行为均保持关闭。 */
export function relayEnabled(): boolean {
  return (process.env.AWD_RELAY_SECRET ?? '').length >= MIN_SECRET_LENGTH
    && (process.env.AWD_RELAY_SOURCE_IPS ?? '').split(',').some(s => s.trim());
}

/** 一次请求来自谁，用于限次。relayed：地址由云端代报并已核对；发码另受云端的总上限约束。 */
export interface CodeSource { ip: string; relayed: boolean }

/** IPv6 的 16 个字节里取前几段；写法不同（压缩、大小写、尾部写成 IPv4）的同一地址得到同一结果。 */
function ipv6Groups(ip: string): string[] {
  // 尾部的点分 IPv4 先换成两段十六进制
  const text = ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => ((+a << 8) | +b).toString(16) + ':' + ((+c << 8) | +d).toString(16));
  const [head, tail] = text.split('::').map(p => (p ? p.split(':') : []));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return groups.map(g => parseInt(g, 16).toString(16));
}

/**
 * 限次时用的地址：IPv4 用整个地址，IPv6 归到 /64——一个用户通常有一整段，换尾号不能算新来源。
 * 不是地址的（空串、测试用的字样）原样返回。
 */
export function ipBucket(ip: string): string {
  if (!relayEnabled()) return ip;
  if (net.isIP(ip) !== 6 || ip.includes('%')) return ip;
  const g = ipv6Groups(ip);
  if (g.slice(0, 5).every(x => x === '0') && g[5] === 'ffff') { // ::ffff:1.2.3.4 就是 IPv4
    const [hi, lo] = [parseInt(g[6], 16), parseInt(g[7], 16)];
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
  }
  return `${g.slice(0, 4).join(':')}::/64`;
}

/** 比较来源用：同一地址的不同写法算同一个，但不归网段。 */
function sameAddress(a: string, b: string): boolean {
  const full = (ip: string) => (net.isIP(ip) === 6 && !ip.includes('%') && !ipBucket(ip).includes('.') ? ipv6Groups(ip).join(':') : ipBucket(ip));
  return net.isIP(b) !== 0 && full(a) === full(b);
}

export function relaySignature(secret: string, timestamp: string, ip: string, path: string, account: string): string {
  return crypto.createHmac('sha256', secret).update(['awd-relay-v1', timestamp, ip, path, account].join('\n'), 'utf8').digest('hex');
}

/** 一个签名只认一次；落库是因为站点可能不止一个进程。 */
function firstUse(signature: string, now: number): boolean {
  return withTransaction(db => {
    db.prepare('DELETE FROM relay_signature WHERE expiresAt < ?').run(now);
    // 时间戳可以比现在晚 60 秒，所以要记满两个窗口
    return db.prepare('INSERT OR IGNORE INTO relay_signature (signature, expiresAt) VALUES (?, ?)').run(signature, now + 2 * RELAY_SIG_WINDOW_MS).changes === 1;
  });
}

let sourceLoggedAt = 0;
/** account：请求体里那个账号字段的原值，取哪个见 doc/relay-client-ip.md。每个请求只调用一次，签名用过就作废。 */
export function codeSource(request: Request, account: unknown, now = Date.now()): CodeSource {
  const source: CodeSource = { ip: trustedClientIp(request), relayed: false };
  const secret = process.env.AWD_RELAY_SECRET ?? '';
  const allowed = (process.env.AWD_RELAY_SOURCE_IPS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (secret.length < MIN_SECRET_LENGTH || !allowed.length) return source;

  const ip = request.headers.get(RELAY_IP_HEADER) ?? '';
  const header = request.headers.get(RELAY_SIG_HEADER) ?? '';
  if (!ip && !header) return source;
  if (!allowed.some(a => sameAddress(source.ip, a))) {
    // 名单填错时联调要看得出来；谁都能带这两个头来，所以每分钟最多记一条
    if (Math.abs(now - sourceLoggedAt) >= 60_000) { sourceLoggedAt = now; console.warn('[relay] ignored: source'); }
    return source;
  }
  // 只给运维看，不带地址和账号
  const ignore = (reason: string) => { console.warn(`[relay] ignored: ${reason}`); return source; };
  const match = /^v1:(\d{13}):([0-9a-f]{64})$/.exec(header);
  if (!match) return ignore('signature_format');
  if (net.isIP(ip) === 0 || ip.includes('%')) return ignore('address_format');
  const [, timestamp, signature] = match;
  if (Math.abs(now - Number(timestamp)) > RELAY_SIG_WINDOW_MS) return ignore('timestamp');
  const expected = relaySignature(secret, timestamp, ip, new URL(request.url).pathname, typeof account === 'string' ? account : '');
  if (!crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))) return ignore('signature');
  if (!firstUse(signature, now)) return ignore('replay');
  return { ip, relayed: true };
}

/** 云端转发的发码，10 分钟内合计最多几条。AWD_RELAY_SEND_CAP 填正整数可改，其他值按 200。 */
export function relaySendCap(): number {
  const raw = (process.env.AWD_RELAY_SEND_CAP ?? '').trim();
  return /^[1-9]\d{0,6}$/.test(raw) ? Number(raw) : 200;
}

export function relayedSince(since: number): number {
  const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE relayed = 1 AND sentAt > ?`).get(since) as { n: number }).n;
  return count('sms_send_log') + count('mail_send_log');
}
