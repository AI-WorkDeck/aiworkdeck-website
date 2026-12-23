// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from './db';

export const CODE_TABLES = ['sms_code', 'mail_code'] as const;

/** 到期清理（迁移 73）上线的时刻。更早留下的行只由 scripts/clean-gateway-responses.mts 手动处理。 */
export function retentionStartedAt(): number {
  return Date.parse((getDb().prepare('SELECT appliedAt FROM schema_version WHERE version = 73').get() as { appliedAt: string }).appliedAt);
}

/** 删掉过期没用的验证码行。发码时顺带调用，每小时的对账任务也调用。返回删掉的行数。 */
export function purgeExpiredCodes(now = Date.now()): number {
  const since = retentionStartedAt();
  return CODE_TABLES.reduce((n, t) => n + getDb().prepare(`DELETE FROM ${t} WHERE expiresAt < ? AND expiresAt >= ?`).run(now, since).changes, 0);
}
