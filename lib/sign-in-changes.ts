// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type Database from 'better-sqlite3';
import { getDb } from './db';

/**
 * 登录变更清单：账户页移除一台设备、或密码变更时各记一行，云端后端按 id 顺序拉取
 * （`/api/internal/account` 的 `sign-in-changes`）并同步自己那侧的登录状态。
 * 由对方保存进度，连不上时下次接着拉，所以这里不需要投递状态。重复处理同一行必须无副作用。
 */
export interface SignInChange {
  id: number;
  accountId: string;
  /** ISO 时间。全账户变更只影响这一刻之前的登录。 */
  at: string;
  /** true = 全账户；false = 只有 keys 里那一把对应的登录。 */
  all: boolean;
  /** 涉及的账户 Key（全账户 = 上一条全账户变更之后、到这一刻为止失效的全部）：SHA-256 与签发时间，永远不含明文。 */
  keys: { hash: string; createdAt: string }[];
}

const PAGE = 200;

/** 必须在事务内调用，与它描述的那次写入同生共死。keyId 为 null = 全账户。 */
export function recordSignInChange(db: Database.Database, userId: string, keyId: number | null, at: string): void {
  if (!db.inTransaction) throw new Error('recordSignInChange 必须在事务内调用（withTransaction 包裹）');
  db.prepare('INSERT INTO sign_in_change (userId, keyId, at) VALUES (?, ?, ?)').run(userId, keyId, at);
}

/** 该账户最近一次全账户变更的 id，没有为 0。跨异步调用前后比较，就知道中途有没有改过密码。 */
export function lastFullSignOut(userId: string): number {
  return (getDb().prepare('SELECT MAX(id) AS id FROM sign_in_change WHERE userId = ? AND keyId IS NULL').get(userId) as { id: number | null }).id ?? 0;
}

export function listSignInChanges(after: number): { changes: SignInChange[]; last: number } {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM sign_in_change WHERE id > ? ORDER BY id LIMIT ?').all(after, PAGE) as
    { id: number; userId: string; keyId: number | null; at: string }[];
  // 用自增序号而不是 MAX(id)：注销账户会删行，不能让对方误以为清单回退了
  const last = (db.prepare("SELECT seq AS n FROM sqlite_sequence WHERE name = 'sign_in_change'").get() as { n: number } | undefined)?.n ?? 0;
  const one = db.prepare('SELECT keyHash AS hash, createdAt FROM api_keys WHERE id = ? AND userId = ?');
  // 只列上一条全账户变更之后失效的 Key：更早的已由上一条列过，清单不随历史变长
  const all = db.prepare(`SELECT keyHash AS hash, createdAt FROM api_keys WHERE userId = ? AND revokedAt <= ? AND revokedAt > COALESCE(
    (SELECT at FROM sign_in_change WHERE userId = ? AND keyId IS NULL AND id < ? ORDER BY id DESC LIMIT 1), '')`);
  return {
    last,
    changes: rows.map((r) => ({
      id: r.id, accountId: r.userId, at: r.at, all: r.keyId == null,
      keys: (r.keyId == null ? all.all(r.userId, r.at, r.userId, r.id) : one.all(r.keyId, r.userId)) as SignInChange['keys'],
    })),
  };
}
