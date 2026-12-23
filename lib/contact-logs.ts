// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from './db';
import { WINDOW_MS } from './login-throttle';

/** 发送记录只用来算冷却与当日次数，最长看一天（lib/sms-auth.ts、lib/mail-auth.ts、lib/code-send-guard.ts）。 */
const SEND_LOG_MS = 86_400_000;

/** 删掉到期的发送记录与登录失败记录。原来只在下一次发送或失败时顺带删，这里由每小时的对账任务兜底。 */
export function purgeContactLogs(now = Date.now()): number {
  const db = getDb();
  return db.prepare('DELETE FROM sms_send_log WHERE sentAt < ?').run(now - SEND_LOG_MS).changes
    + db.prepare('DELETE FROM mail_send_log WHERE sentAt < ?').run(now - SEND_LOG_MS).changes
    + db.prepare('DELETE FROM login_attempt WHERE failedAt < ?').run(now - WINDOW_MS).changes;
}
