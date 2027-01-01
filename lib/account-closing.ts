// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { getDb, withTransaction } from './db';
import { clearLeftoverRows, leftoverFiles, readDataList, type ClosedAccount } from './account-leftovers';
import { cancelPendingCharges } from './payments/cancel-pending';
import { deleteSessionsByUser } from './sessions';
import { isContactInUse, saveClosedRows } from './users';
import { sendClosedAccountAlerts } from './closed-account-review';
import { tombstoneUserId } from './tombstone';
import * as mgmt from './openrouter-mgmt';

/**
 * 注销的收尾。
 *
 * 提交前（lib/account-deletion.ts，失败 = 没有开始，账户原样）：检查能不能注销、停用已知的 AI Key。
 * 提交：一个数据库事务里清完所有表、登记旧用户名指纹、存一行 account_closing。**从这一刻起账户就是已关闭的**：
 *   lib/users.ts 读用户时见到这一行就当已注销返回，登录、会话、扣费都据此拒绝，不需要另设一种账户状态。
 * 提交后（这里）：下面各步都可以重复做。注销请求当场做一遍；没做完的由站点进程每分钟接着做，不用本人再点。
 *
 * 收尾材料（旧用户名、手机号、邮箱）在本地各步做完后立刻清空，不等对外的两步；全部做完删掉整行。
 */
interface ClosingRow { userId: string; startedAt: string; material: string | null; attempts: number; alertedAt: string | null }
export type ClosingMaterial = Pick<ClosedAccount, 'phone' | 'email' | 'username'>;
export interface FinishResult { done: boolean; purgedDrafts: number; submissions: { total: number; unpriced: number } }

export function openClosing(db: Database.Database, input: { userId: string; startedAt: string; username: string; displayName: string; material: ClosingMaterial }): void {
  db.prepare('INSERT INTO account_closing (userId, startedAt, username, displayName, material) VALUES (?, ?, ?, ?, ?)')
    .run(input.userId, input.startedAt, input.username, input.displayName, JSON.stringify(input.material));
}

/**
 * 把该作者的付费投稿改成免费，并统计他一共有多少条投稿。不删投稿：已分发的副本收不回。
 * 但价格必须归零，否则平台在替一个不存在的人收钱。归零的写法是删字段，与两个 store「0 = 免费不落字段」一致。
 */
function unpriceSubmissions(name: string, userId: string): { total: number; unpriced: number } {
  const file = path.join(process.cwd(), 'data', name);
  return withTransaction(() => {
    const list = readDataList<{ authorId?: string; priceCents?: number }>(name) ?? [];
    const mine = list.filter(e => e?.authorId === userId);
    const paid = mine.filter(e => (e.priceCents ?? 0) > 0);
    for (const e of paid) delete e.priceCents;
    if (paid.length) {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
      fs.renameSync(`${file}.tmp`, file);
    }
    return { total: mine.length, unpriced: paid.length };
  });
}

/**
 * 停掉还挂在原账户上的 AI Key：注销前后才签发或才启用的（之后才签发的，由 openrouter-keys.ts 的 holdForClosedAccount 重新登记收尾）。
 * 远端确认停用后，才改挂占位编号、抹掉密文、结掉更换队列里的那一行。
 */
async function disableLateKeys(userId: string, tombstone: string): Promise<void> {
  const keys = getDb().prepare('SELECT id, orKeyHash FROM openrouter_keys WHERE userId = ?').all(userId) as { id: number; orKeyHash: string }[];
  for (const key of keys) {
    await disableRemoteKey(key.orKeyHash, true);
    retireStoppedKey(getDb(), key.id, tombstone, new Date().toISOString());
  }
}

/**
 * 只用于远端已确认停用的 Key。本地的 disabledAt 不算数：那只表示不再发给客户端。
 * 还在更换队列里的，可能有一个启用请求正在路上（lib/platform-ai/closed-block.ts 的 releaseNewKey），晚到会把它重新启用：放进回读清单，由定时任务再核对。
 */
export function retireStoppedKey(db: Database.Database, keyId: number, tombstone: string, at: string): void {
  db.transaction(() => {
    db.prepare('UPDATE openrouter_keys SET userId = ?, encKey = NULL, disabledAt = COALESCE(disabledAt, ?) WHERE id = ?').run(tombstone, at, keyId);
    db.prepare('INSERT OR IGNORE INTO openrouter_rotated_key (keyId, retiredAt, lastCheckedAt, lastChangedAt) SELECT keyId, ?, ?, ? FROM openrouter_key_replacement WHERE keyId = ? AND doneAt IS NULL').run(at, at, at, keyId);
    db.prepare('UPDATE openrouter_key_replacement SET doneAt = COALESCE(doneAt, ?) WHERE keyId = ?').run(at, keyId);
  })();
}

/** 远端停用一把 Key。404 = 远端已经没有，等同于已停用。`readBack`：再读一次，确认真的停了，没停就抛错。 */
export async function disableRemoteKey(hash: string, readBack = false): Promise<void> {
  try {
    await mgmt.disableKey(hash);
    if (readBack && !(await mgmt.getKey(hash)).disabled) throw Object.assign(new Error('disable_unconfirmed'), { code: 'NOT_DISABLED' });
  } catch (e) {
    if (!(e instanceof mgmt.OpenRouterMgmtError && e.kind === 'client_error' && e.status === 404)) throw e;
  }
}

const ORDER_RETRY_MS = 3_600_000;

/** 把一个账户的收尾从头做一遍。一步失败不耽误别的步骤。**不抛错**：账户已经关闭，出什么错都不能报成注销失败。 */
export async function finishClosing(userId: string, tombstone: string, authorLabel: string): Promise<FinishResult> {
  const result: FinishResult = { done: true, purgedDrafts: 0, submissions: { total: 0, unpriced: 0 } };
  try {
    return await runSteps(userId, tombstone, authorLabel, result);
  } catch (e) {
    console.error(`[account] closed account ${userId} is not cleaned up yet, will retry:`, (e as { code?: string })?.code || (e instanceof Error ? e.name : 'error'));
    return { ...result, done: false };
  }
}

async function runSteps(userId: string, tombstone: string, authorLabel: string, result: FinishResult): Promise<FinishResult> {
  const db = getDb();
  const row = db.prepare('SELECT * FROM account_closing WHERE userId = ?').get(userId) as ClosingRow | undefined;
  if (!row) return result;
  const material = JSON.parse(row.material ?? '{}') as ClosingMaterial;
  const account: ClosedAccount = {
    id: userId, tombstone, authorLabel, username: material.username,
    // 本人可能已经用同一个手机号或邮箱重新注册，那就不再按它清
    phone: material.phone && !isContactInUse(material.phone) ? material.phone : undefined,
    email: material.email && !isContactInUse(material.email) ? material.email : undefined,
  };
  const failed: string[] = [];
  const step = async (name: string, run: () => unknown) => {
    try {
      await run();
    } catch (e) {
      // 只记步骤与错误类别：底层错误文字可能带文件内容或联系方式
      failed.push(`${name}(${(e as { code?: string })?.code || (e instanceof Error ? e.name : 'error')})`);
    }
  };

  await step('rows', () => withTransaction(d => clearLeftoverRows(d, account)));
  await step('files', () => { result.purgedDrafts = leftoverFiles(account, true).find(c => c.place === 'failed-submissions.jsonl')?.rows ?? 0; });
  for (const f of ['skills.json', 'plugins.json']) await step('submissions', () => {
    const r = unpriceSubmissions(f, userId);
    result.submissions = { total: result.submissions.total + r.total, unpriced: result.submissions.unpriced + r.unpriced };
  });
  await step('users', () => saveClosedRows());
  await step('sessions', () => deleteSessionsByUser(userId));
  if (!failed.length && row.material) await step('material', () => db.prepare('UPDATE account_closing SET material = NULL WHERE userId = ?').run(userId));
  await step('ai-keys', () => disableLateKeys(userId, tombstone));
  await step('orders', async () => {
    // 关不了的多半是已经付了或已过期：试一小时就算，之后付款到了会转人工
    if (await cancelPendingCharges(tombstone) > 0 && Date.now() - Date.parse(row.startedAt) < ORDER_RETRY_MS) throw Object.assign(new Error('orders'), { code: 'NOT_CANCELLED' });
  });
  if (!failed.length) await step('finish', () => {
    // 等上一步的这段时间里又有 Key 落库，就留着这一行，下一轮去停
    const { changes } = db.prepare('DELETE FROM account_closing WHERE userId = ? AND NOT EXISTS (SELECT 1 FROM openrouter_keys WHERE userId = account_closing.userId)').run(userId);
    if (!changes && db.prepare('SELECT 1 FROM openrouter_keys WHERE userId = ?').get(userId)) throw Object.assign(new Error('late key'), { code: 'LATE_KEY' });
  });

  if (failed.length) {
    result.done = false;
    console.error(`[account] closed account ${userId} is not cleaned up yet, will retry. Failed: ${failed.join(', ')}`);
    try {
      db.prepare('UPDATE account_closing SET attempts = attempts + 1, lastError = ? WHERE userId = ?').run(failed.join(', '), userId);
    } catch { /* 下一轮照样会重做 */ }
  }
  return result;
}

let running = false;
/** 站点进程每分钟调用：接着做没做完的收尾，并把该告警的发出去。 */
export async function finishClosings(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const rows = getDb().prepare('SELECT userId, displayName FROM account_closing ORDER BY startedAt').all() as { userId: string; displayName: string }[];
    for (const r of rows) await finishClosing(r.userId, tombstoneUserId(r.userId), r.displayName);
    await sendClosedAccountAlerts();
  } finally {
    running = false;
  }
}
