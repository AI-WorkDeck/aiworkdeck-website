// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'crypto';

/**
 * userId → 墓碑值。**确定性**：同一 userId 永远得到同一结果，跨表跨次调用一致。
 * 前缀 `deleted:` 保证它不可能与任何真实 UUID 相等。
 */
export function tombstoneUserId(userId: string): string {
  return 'deleted:' + crypto.createHash('sha256').update(userId, 'utf-8').digest('hex').slice(0, 16);
}
