import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { getDb, withTransaction } from './db';
import { recordSignInChange } from './sign-in-changes';
import { queueKeyReplacement } from './openrouter-keys';
import { parseClient, recordsClientVersions } from './client-version';
import { findUserById, isDeletedUser, recordUserLogin, User } from './users';

/**
 * AWD Key（PR-W1）：桌面端连接账户用的 Bearer 凭据。
 *
 * - 格式：`awdk_` + 32 字节 base64url（总长 48 字符）
 * - 官网只存 SHA-256 哈希 + 前 12 字符前缀（用于列表展示），明文仅生成时返回一次
 * - 每用户同时有效（未吊销）的 key 上限 10 个（MAX_ACTIVE_KEYS）
 */

export const API_KEY_PREFIX = 'awdk_';
export const MAX_ACTIVE_KEYS = 10;
const DISPLAY_PREFIX_LEN = 12;
/** 桥接 Key 的明文只在登录流程里用，几秒内用完；过了这段时间明文不再被接受。 */
export const BRIDGE_KEY_TTL_MS = 10 * 60 * 1000;

export interface ApiKeyInfo {
  id: number;
  prefix: string;
  createdAt: string;
  /** 设备名，登录换 Key 时由桌面端上报（如「Zhiweis-MacBook-Pro (Mac)」）。存量与手工生成的 key 为 null。 */
  label: string | null;
}

export interface ApiKeyRow {
  id: number;
  userId: string;
  keyHash: string;
  prefix: string;
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  label: string | null;
  bridge: number;
  clientVersion: string | null;
  clientOs: string | null;
  clientSeenAt: string | null;
}

/** 后台「最后活跃」只要小时级精度；每次请求都写库是无谓的写放大。 */
const LAST_USED_RESOLUTION_MS = 60 * 60 * 1000;

/** 有 `bridge` 标记之前，云端后端替手机 / 插件登录时固定用的设备名；桌面端报的是主机名加系统后缀，不会与此相同。 */
const CLOUD_SIGN_IN_LABELS = ['Office 插件', 'Office Add-in'];

/** 手机端 / Office 插件登录留下的 Key。按名字认旧 Key 用于决定满额时先挤谁，以及按谁的国家判断模型（platform-ai/person-region.ts），不影响它能访问哪些接口。 */
function isPhoneOrAddinKey(key: { bridge: number; label: string | null }): boolean {
  return !!key.bridge || CLOUD_SIGN_IN_LABELS.includes(key.label ?? '');
}

/**
 * 记下这把 Key 最近一次请求来自哪个桌面端版本：只留最新一次，同一版本一小时内不重复写。
 * 云端后端替手机 / 插件登录拿到的 Key 不记：那些请求带的是后端自己的版本，不是用户的。
 * 记不上不影响这次请求。
 */
export function recordClient(row: ApiKeyRow, userAgent: string | null): void {
  try {
    if (!recordsClientVersions() || isPhoneOrAddinKey(row)) return;
    const client = parseClient(userAgent);
    if (!client) return;
    const now = Date.now();
    if (client.version === row.clientVersion && (!client.os || client.os === row.clientOs)
      && row.clientSeenAt && now - Date.parse(row.clientSeenAt) < LAST_USED_RESOLUTION_MS) return;
    getDb().prepare(`UPDATE api_keys SET clientVersion = ?, clientKind = ?, clientOs = COALESCE(?, clientOs), clientSeenAt = ?
      WHERE id = ? AND revokedAt IS NULL`).run(client.version, client.kind, client.os, new Date(now).toISOString(), row.id);
  } catch {
    console.warn('[api-keys] client version not recorded');
  }
}

/** 这次请求带的账户 Key（或 `runtimeKeyId`：AI 令牌所属的 Key）是不是云端后端替手机 / 插件登录拿到的那种。 */
export function bearerIsAppServerKey(authorization: string, runtimeKeyId: number | null): boolean {
  const awdk = /^Bearer\s+(awdk_\S+)$/i.exec(authorization.trim())?.[1];
  if (!awdk && runtimeKeyId === null) return false;
  const row = (awdk
    ? getDb().prepare('SELECT bridge, label FROM api_keys WHERE keyHash = ?').get(hashApiKey(awdk))
    : getDb().prepare('SELECT bridge, label FROM api_keys WHERE id = ?').get(runtimeKeyId)) as { bridge: number; label: string | null } | undefined;
  return !!row && isPhoneOrAddinKey(row);
}

/** 桥接 Key 的明文是否已过可用时间；由它换出的 AI 令牌不受此限，只随 Key 吊销。 */
export function isBridgeKeyExpired(row: { bridge: number; createdAt: string }): boolean {
  return !!row.bridge && Date.now() - Date.parse(row.createdAt) > BRIDGE_KEY_TTL_MS;
}

export function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key, 'utf-8').digest('hex');
}

export function countActiveKeys(userId: string): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS c FROM api_keys WHERE userId = ? AND revokedAt IS NULL')
    .get(userId) as { c: number };
  return row.c;
}

/** Desktop app, Office add-in or phone: each sign-in leaves a row, and signing out only marks it revoked. */
export function hasEverSignedInToApp(userId: string): boolean {
  return !!getDb().prepare('SELECT 1 FROM api_keys WHERE userId = ? LIMIT 1').get(userId);
}

/**
 * 生成新 key。达到上限返回 error，不生成。
 * 返回的 plaintextKey 是唯一一次拿到明文的机会。
 * 上限检查与插入包在同一事务里，多进程并发生成也不会超上限。
 */
export function generateApiKey(
  userId: string
): { key?: { plaintextKey: string; info: ApiKeyInfo }; error?: 'key_limit_reached' } {
  const plaintextKey = API_KEY_PREFIX + crypto.randomBytes(32).toString('base64url');
  return withTransaction((db) => {
    if (countActiveKeys(userId) >= MAX_ACTIVE_KEYS) {
      return { error: 'key_limit_reached' as const };
    }
    const createdAt = new Date().toISOString();
    const result = db
      .prepare(
        'INSERT INTO api_keys (userId, keyHash, prefix, createdAt) VALUES (?, ?, ?, ?)'
      )
      .run(userId, hashApiKey(plaintextKey), plaintextKey.slice(0, DISPLAY_PREFIX_LEN), createdAt);
    return {
      key: {
        plaintextKey,
        info: {
          id: Number(result.lastInsertRowid),
          prefix: plaintextKey.slice(0, DISPLAY_PREFIX_LEN),
          createdAt,
          label: null,
        },
      },
    };
  });
}

/**
 * 登录换 key：与 {@link generateApiKey} 的唯一差别是**达到上限不失败，而是吊销最旧的一枚**。
 *
 * `MAX_ACTIVE_KEYS` 这条上限是给「人工在账户页生成 Key」设计的，那时每枚 key 都是
 * 用户有意识的一次操作，撞上限让他去清理是合理的。桌面端改成账户登录之后语义变了：
 * **每次登录都要消耗一个 key 槽**，再沿用「达到上限就失败」等于第 4 次登录直接登不进去——
 * 那是把上限做成了锁门闩，是这份 spec 从头到尾在防的那类事故。
 *
 * 因此这里改成最旧淘汰（登录满 MAX_ACTIVE_KEYS 台设备后，下一台把最早登录的一台挤下线；上限取 10，覆盖桌面、手机、Word 插件、网页工作台等多端并存）。
 * 这是可解释的策略，也是「最多 N 台设备」类产品的通行做法；**登录永远不因 key 数量失败**。
 *
 * `bridge`：云端后端替手机端 / Office 插件登录时换的 Key（dev-board#430）。后端用完不保存明文，但国内站的 AI 通道
 * 令牌绑定在这一行上（`platform-ai/auth.ts`），所以**不能用完就吊销**；明文本身只在 `BRIDGE_KEY_TTL_MS` 内、
 * 且只有登录所需的路由认它（`allowBridge`）。
 *
 * 满额时先挤手机 / 插件的 Key（最旧的先走），没有可挤的才挤最旧的桌面端：桌面端长期使用自己那把 Key，
 * 而后端每个用户只留最近一次登录的 AI 令牌，更旧的手机 / 插件 Key 没有人在用。
 * 新登录的是桌面端时，最新的那把手机 / 插件 Key 不能挤，AI 令牌还靠它；新登录的就是手机 / 插件时，令牌随即换新，可以挤。
 */
export function issueLoginKey(
  userId: string,
  label?: string | null,
  bridge = false
): { plaintextKey: string; info: ApiKeyInfo } {
  const plaintextKey = API_KEY_PREFIX + crypto.randomBytes(32).toString('base64url');
  return withTransaction((db) => {
    // 淘汰与插入必须同一事务：分开做的话并发登录可能挤掉两枚只插进一枚
    const overflow = countActiveKeys(userId) - (MAX_ACTIVE_KEYS - 1);
    if (overflow > 0) {
      const active = db
        .prepare('SELECT id, label, bridge FROM api_keys WHERE userId = ? AND revokedAt IS NULL ORDER BY createdAt ASC, id ASC')
        .all(userId) as Array<{ id: number; label: string | null; bridge: number }>;
      const phones = active.filter(isPhoneOrAddinKey);
      const inUse = isPhoneOrAddinKey({ label: label ?? null, bridge: bridge ? 1 : 0 }) ? undefined : phones.pop();
      const desktops = active.filter((k) => !isPhoneOrAddinKey(k));
      for (const k of [...phones, ...desktops, ...(inUse ? [inUse] : [])].slice(0, overflow)) {
        revokeApiKeyInTransaction(db, userId, k.id);
      }
    }
    const createdAt = new Date().toISOString();
    const labelValue = label ?? null;
    const result = db
      .prepare('INSERT INTO api_keys (userId, keyHash, prefix, createdAt, label, bridge) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userId, hashApiKey(plaintextKey), plaintextKey.slice(0, DISPLAY_PREFIX_LEN), createdAt, labelValue, bridge ? 1 : 0);
    recordUserLogin(userId, createdAt);
    return {
      plaintextKey,
      info: {
        id: Number(result.lastInsertRowid),
        prefix: plaintextKey.slice(0, DISPLAY_PREFIX_LEN),
        createdAt,
        label: labelValue,
      },
    };
  });
}

/** 有效（未吊销）key 列表，新的在前。永不返回哈希。 */
export function listApiKeys(userId: string): ApiKeyInfo[] {
  const rows = getDb()
    .prepare(
      'SELECT id, prefix, createdAt, label FROM api_keys WHERE userId = ? AND revokedAt IS NULL ORDER BY id DESC'
    )
    .all(userId) as Array<{ id: number; prefix: string; createdAt: string; label: string | null }>;
  return rows;
}

/**
 * 注销账户：**删除整行**，不是软吊销。
 *
 * 隐私政策第八条逐字承诺「账户 Key 哈希：吊销或账户注销后删除」，留下 revokedAt
 * 的软吊销行不满足这个措辞。哈希本身也没有留存价值——它不进任何账，
 * 财务对账链路上一个字段都不引用 api_keys。
 *
 * 必须在 withTransaction 内调用（与其余注销写入同生共死）。返回删掉的行数。
 */
export function deleteApiKeysByUser(db: Database.Database, userId: string): number {
  if (!db.inTransaction) {
    throw new Error('deleteApiKeysByUser 必须在事务内调用（withTransaction 包裹）');
  }
  return db.prepare('DELETE FROM api_keys WHERE userId = ?').run(userId).changes;
}

/** 在当前事务内吊销单把未吊销的 key，并同步记一条登录变更（供单台移除与满上限自动淘汰共用）。 */
function revokeApiKeyInTransaction(db: Database.Database, userId: string, keyId: number): boolean {
  const at = new Date().toISOString();
  const result = db
    .prepare('UPDATE api_keys SET revokedAt = ? WHERE id = ? AND userId = ? AND revokedAt IS NULL')
    .run(at, keyId, userId);
  if (result.changes > 0) recordSignInChange(db, userId, keyId, at);
  return result.changes > 0;
}

/** 吊销。只允许吊销本人的 key；成功返回 true。同一事务里记一条登录变更，云端后端据此同步。 */
export function revokeApiKey(userId: string, keyId: number): boolean {
  return withTransaction((db) => revokeApiKeyInTransaction(db, userId, keyId));
}

/** 密码变更：该账户所有设备都要重新登录，平台 AI Key 一并更换。必须与密码写入在同一事务里。 */
export function signOutAllDevices(db: Database.Database, userId: string): void {
  const at = new Date().toISOString();
  db.prepare('UPDATE api_keys SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL').run(at, userId);
  recordSignInChange(db, userId, null, at);
  queueKeyReplacement(db, userId, at);
}

/**
 * 吊销调用方手里的这把 key 本身（桌面端「断开连接」用，dev-board#2159）。
 * 只认未吊销的 key；成功返回被吊销的行（供审计），未知或已吊销返回 undefined。
 */
export function revokeApiKeyByPlaintext(key: string): Pick<ApiKeyRow, 'id' | 'userId' | 'prefix'> | undefined {
  const row = getDb()
    .prepare('SELECT id, userId, prefix FROM api_keys WHERE keyHash = ? AND revokedAt IS NULL')
    .get(hashApiKey(typeof key === 'string' ? key : '')) as Pick<ApiKeyRow, 'id' | 'userId' | 'prefix'> | undefined;
  if (!row) return undefined;
  const changes = getDb()
    .prepare('UPDATE api_keys SET revokedAt = ? WHERE id = ? AND revokedAt IS NULL')
    .run(new Date().toISOString(), row.id).changes;
  return changes > 0 ? row : undefined;
}

/**
 * 按明文 key 找用户（未吊销才算）。
 * 计时口径：无论 key 是否存在/格式是否合法，都完整走「SHA-256 哈希 + 哈希等值索引查库」，
 * 不让早退分支泄露 key 存在性。安全性来自 SHA-256 原像抗性 + 索引查找耗时与 key 内容无关；
 * 下面的 timingSafeEqual 只是防御性冗余（row 本就是按 keyHash 等值查出的，二者必然相等）。
 */
export function findUserByApiKey(key: string, opts: { allowBridge?: boolean; userAgent?: string | null } = {}): User | undefined {
  const candidate = typeof key === 'string' ? key : '';
  const candidateHash = hashApiKey(candidate);
  const row = getDb()
    .prepare('SELECT * FROM api_keys WHERE keyHash = ? AND revokedAt IS NULL')
    .get(candidateHash) as ApiKeyRow | undefined;
  // 找不到时与一个哑哈希比较，保持比较路径恒定
  const storedHash = row?.keyHash ?? hashApiKey('awdk_dummy-nonexistent');
  const equal = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(storedHash, 'hex')
  );
  if (!row || !equal || !candidate.startsWith(API_KEY_PREFIX)) return undefined;
  // 桥接 Key 默认一律不认，只有登录流程要用的路由显式放行；新路由忘了写也不会放宽
  if (row.bridge && (!opts.allowBridge || isBridgeKeyExpired(row))) return undefined;
  const user = findUserById(row.userId);
  // 墓碑行不是可用账户。注销会删光 api_keys 行，这里是第二道闸（同 getUserByToken）。
  if (!user || isDeletedUser(user)) return undefined;
  const now = Date.now();
  if (!row.lastUsedAt || now - Date.parse(row.lastUsedAt) >= LAST_USED_RESOLUTION_MS) {
    getDb().prepare('UPDATE api_keys SET lastUsedAt = ? WHERE id = ?').run(new Date(now).toISOString(), row.id);
  }
  recordClient(row, opts.userAgent ?? null);
  return user;
}
