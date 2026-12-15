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
  /** true = 账户已注销：该账户的全部登录都作废，不分先后（dev-board#2372）。 */
  deleted: boolean;
  /** 涉及的账户 Key（全账户 = 上一条全账户变更之后、到这一刻为止失效的全部）：SHA-256 与签发时间，永远不含明文。 */
  keys: { hash: string; createdAt: string }[];
}

const PAGE = 200;
/** 注销行最多留多久：正常情况下各服务器几秒内确认读过就删，这是某台服务器长时间停机时的上限。 */
export const DELETION_ROW_MAX_MS = 7 * 86_400_000;

/** 必须在事务内调用，与它描述的那次写入同生共死。keyId 为 null = 全账户。 */
export function recordSignInChange(db: Database.Database, userId: string, keyId: number | null, at: string): void {
  if (!db.inTransaction) throw new Error('recordSignInChange 必须在事务内调用（withTransaction 包裹）');
  db.prepare('INSERT INTO sign_in_change (userId, keyId, at) VALUES (?, ?, ?)').run(userId, keyId, at);
}

/** 该账户最近一次全账户变更的 id，没有为 0。跨异步调用前后比较，就知道中途有没有改过密码。 */
export function lastFullSignOut(userId: string): number {
  return (getDb().prepare('SELECT MAX(id) AS id FROM sign_in_change WHERE userId = ? AND keyId IS NULL').get(userId) as { id: number | null }).id ?? 0;
}

/**
 * 注销账户时记一行（必须在注销事务内）：此前该账户的变更行与 Key 行都会被删掉，这一行让各服务器
 * 结束它的全部登录。行里只有账户 id 与时间；确认读过或到上限即删（{@link purgeSignInChanges}）。
 */
export function recordAccountDeleted(db: Database.Database, userId: string, at: string): void {
  if (!db.inTransaction) throw new Error('recordAccountDeleted 必须在事务内调用（withTransaction 包裹）');
  db.prepare('DELETE FROM sign_in_change WHERE userId = ?').run(userId);
  // 时间取到下一个整点：注销事务里别的表也记了这一刻，精确时间会把原账户 id 与注销后的占位记录对上
  const hour = 3_600_000;
  const t = Date.parse(at);
  const coarse = Math.ceil(t / hour) * hour;
  // 上限按向下取整算，保证不超过 7 天
  const purgeAfter = Math.floor(t / hour) * hour + DELETION_ROW_MAX_MS;
  db.prepare('INSERT INTO sign_in_change (userId, keyId, at, deleted, purgeAfter) VALUES (?, NULL, ?, 1, ?)')
    .run(userId, new Date(coarse).toISOString(), new Date(purgeAfter).toISOString());
}

/** 本站要等哪些服务器确认（AWD_SIGN_IN_CHANGE_READERS，逗号分隔，如国内站 `cloud,case`、国际站 `cloud`）。 */
function expectedReaders(): string[] {
  return (process.env.AWD_SIGN_IN_CHANGE_READERS ?? '').split(',').map(s => s.trim()).filter(Boolean);
}

/** 记下某台服务器读到哪里：它带着 after 来读下一页，说明 after 及之前的行都已处理并保存。 */
export function noteReader(name: string, after: number, now = new Date().toISOString()): void {
  // 比清单还靠前的位置不算数：本站库从备份恢复后 id 会重用，旧进度不能替新行作确认
  if (after > lastSignInChange()) return;
  getDb().prepare(`INSERT INTO sign_in_reader (name, position, seenAt) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET position = excluded.position, seenAt = excluded.seenAt`).run(name, after, now);
}

/**
 * 删掉已不需要的注销行：本站要等的每台服务器都读过了，或已到上限（那时记一条警告：有服务器长时间没来读）。
 * 没配要等哪些服务器时只按上限删。返回删掉的行数。
 */
export function purgeSignInChanges(now = new Date()): number {
  const db = getDb();
  const readers = expectedReaders();
  const positions = readers.map(r => (db.prepare('SELECT position FROM sign_in_reader WHERE name = ?').get(r) as { position: number } | undefined)?.position ?? -1);
  const confirmedUpTo = readers.length ? Math.min(...positions) : -1;
  const confirmed = db.prepare('DELETE FROM sign_in_change WHERE deleted = 1 AND id <= ?').run(confirmedUpTo).changes;
  const expired = db.prepare('SELECT COUNT(*) AS n, MAX(id) AS last FROM sign_in_change WHERE deleted = 1 AND purgeAfter <= ?')
    .get(now.toISOString()) as { n: number; last: number | null };
  if (expired.n) {
    const behind = readers.filter((_, i) => positions[i] < (expired.last ?? 0));
    console.warn(`[sign-in-changes] removed ${expired.n} account-deletion row(s) past the retention limit; not confirmed by: ${behind.join(',') || (readers.length ? '-' : 'AWD_SIGN_IN_CHANGE_READERS not set')}`);
    db.prepare('DELETE FROM sign_in_change WHERE deleted = 1 AND purgeAfter <= ?').run(now.toISOString());
  }
  return confirmed + expired.n;
}

/** 清单到哪了。用自增序号而不是 MAX(id)：注销账户会删行，不能让对方误以为清单回退了。 */
function lastSignInChange(): number {
  return (getDb().prepare("SELECT seq AS n FROM sqlite_sequence WHERE name = 'sign_in_change'").get() as { n: number } | undefined)?.n ?? 0;
}

/**
 * @param knowsDeletion 调用方报了 reader（认得注销行）。不认得的旧版服务器会把注销行当成一次不带 Key 的
 *   全账户变更，带 Key 指纹的登录因此留下，读过之后升级也补不回来，所以对它停在第一条注销行之前，等它升级。
 */
export function listSignInChanges(after: number, knowsDeletion = true): { changes: SignInChange[]; last: number } {
  const db = getDb();
  let rows = db.prepare('SELECT * FROM sign_in_change WHERE id > ? ORDER BY id LIMIT ?').all(after, PAGE) as
    { id: number; userId: string; keyId: number | null; at: string; deleted: number }[];
  if (!knowsDeletion) {
    const stop = rows.findIndex(r => r.deleted === 1);
    if (stop >= 0) rows = rows.slice(0, stop);
  }
  const last = lastSignInChange();
  const one = db.prepare('SELECT keyHash AS hash, createdAt FROM api_keys WHERE id = ? AND userId = ?');
  // 只列上一条全账户变更之后失效的 Key：更早的已由上一条列过，清单不随历史变长
  const all = db.prepare(`SELECT keyHash AS hash, createdAt FROM api_keys WHERE userId = ? AND revokedAt <= ? AND revokedAt > COALESCE(
    (SELECT at FROM sign_in_change WHERE userId = ? AND keyId IS NULL AND id < ? ORDER BY id DESC LIMIT 1), '')`);
  return {
    last,
    changes: rows.map((r) => ({
      id: r.id, accountId: r.userId, at: r.at, all: r.keyId == null, deleted: r.deleted === 1,
      keys: (r.deleted === 1 ? [] : r.keyId == null ? all.all(r.userId, r.at, r.userId, r.id) : one.all(r.keyId, r.userId)) as SignInChange['keys'],
    })),
  };
}
