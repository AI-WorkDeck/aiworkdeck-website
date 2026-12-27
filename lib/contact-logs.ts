// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type Database from 'better-sqlite3';
import { getDb } from './db';
import { WINDOW_MS } from './login-throttle';

/** 发送记录只用来算冷却与当日次数，最长看一天（lib/sms-auth.ts、lib/mail-auth.ts、lib/code-send-guard.ts）。 */
const SEND_LOG_MS = 86_400_000;

const CODE_TABLES = ['sms_code', 'mail_code'] as const;
/** 迁移 72 上线的时刻：更早过期的验证码行只由补清脚本手动删。 */
const CLEANUP_SINCE = "CAST(strftime('%s', (SELECT appliedAt FROM schema_version WHERE version = 72)) AS INTEGER) * 1000";

/** 删掉到期的发送记录、登录失败记录与过期没用的验证码。原来只在下一次发送或失败时顺带删，这里由每小时的对账任务兜底。 */
export function purgeContactLogs(now = Date.now()): number {
  const db = getDb();
  return db.prepare('DELETE FROM sms_send_log WHERE sentAt < ?').run(now - SEND_LOG_MS).changes
    + db.prepare('DELETE FROM mail_send_log WHERE sentAt < ?').run(now - SEND_LOG_MS).changes
    + db.prepare('DELETE FROM login_attempt WHERE failedAt < ?').run(now - WINDOW_MS).changes
    + CODE_TABLES.reduce((n, t) => n + db.prepare(`DELETE FROM ${t} WHERE expiresAt < ? AND expiresAt >= ${CLEANUP_SINCE}`).run(now).changes, 0);
}

/** 数出或删掉更早版本留下的过期验证码行。 */
export function oldCodes(db: Database.Database, apply: boolean): Record<string, number> {
  return Object.fromEntries(CODE_TABLES.map(t => [t, apply
    ? db.prepare(`DELETE FROM ${t} WHERE expiresAt < ${CLEANUP_SINCE}`).run().changes
    : (db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE expiresAt < ${CLEANUP_SINCE}`).get() as { n: number }).n]));
}
