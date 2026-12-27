// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 「内部 / 测试」标记（迁移 77）：我们自己人、测试账号、应用商店审核账号、自动测试的电脑。
 * 标上的不进任何统计数字。
 *
 * 人工标记优先；没有人工标记时按下面几条自动认定，新建的测试账号不用等人来标：
 * - 账号：种子账号、本公司域名的邮箱、配置里的商店审核账号；
 * - 电脑：版本号是 dev（源码构建，正式版一定带版本号）。
 */
import fs from 'fs';
import path from 'path';
import { getDb, withTransaction } from './db';
import { isReviewIdentity } from './review-account';
import { REVIEW_IDENTITY } from './review-access';
import { siteConfigOf } from './site-config';
import { tombstoneUserId } from './tombstone';
import type { User } from './users';

export type MarkKind = 'account' | 'install';
export type AutoReason = 'seed' | 'ownMail' | 'review' | 'devBuild';
/** decided：有人明确标过（标成内部，或标成不是内部） */
export interface Mark { internal: boolean; decided: boolean; auto: AutoReason | null }

const OWN_DOMAINS = (['cn', 'intl'] as const).map(id => new URL(siteConfigOf(id).origin).hostname.replace(/^www\./, ''));

function autoAccount(u: User): AutoReason | null {
  const email = (u.email ?? '').toLowerCase();
  const domain = email.split('@')[1] ?? '';
  if (domain.startsWith('seed.')) return 'seed';
  if (email === REVIEW_IDENTITY || isReviewIdentity(email) || isReviewIdentity(u.phone)) return 'review';
  return OWN_DOMAINS.some(d => domain === d || domain.endsWith(`.${d}`)) ? 'ownMail' : null;
}

function manualMarks(kind: MarkKind): Map<string, boolean> {
  return new Map((getDb().prepare('SELECT id, internal FROM internal_mark WHERE kind = ?').all(kind) as { id: string; internal: number }[])
    .map(r => [r.id, r.internal === 1]));
}

/** 全部账号，含已注销的占位行。文件不存在 = 还没有账号；读不懂就抛错，不能当成 0 个人。 */
export function allAccounts(): User[] {
  const file = path.join(process.cwd(), 'data', 'users.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) as User[] : [];
}

export function accountMarks(users: User[] = allAccounts()): Map<string, Mark> {
  const manual = manualMarks('account');
  return new Map(users.map(u => {
    const auto = autoAccount(u);
    // 注销时标记跟着换成占位编号（lib/account-leftovers.ts）
    const decided = manual.get(u.id) ?? (u.deletedAt ? manual.get(tombstoneUserId(u.id)) : undefined);
    return [u.id, { internal: decided ?? auto !== null, decided: decided !== undefined, auto: decided === undefined ? auto : null }];
  }));
}

export type Suggestion = 'name' | 'sharedDevice';
const TEST_NAME = /(^|[^a-z])(qa|test|demo|probe|smoke|e2e)([^a-z]|$)|测试|审核|演示/i;

/** 看起来像我们自己的账号，还没有人确认。确认之前照样算真实用户。 */
export function suggestedAccounts(users: User[], marks: Map<string, Mark>): Map<string, Suggestion> {
  // 同一台电脑登录过三个以上账号，多半是我们自己的测试机
  const shared = new Set((getDb().prepare(`SELECT DISTINCT userId FROM api_keys WHERE label IN (
    SELECT label FROM api_keys WHERE label LIKE '% (Mac)' OR label LIKE '% (Windows)' GROUP BY label HAVING COUNT(DISTINCT userId) >= 3)`)
    .all() as { userId: string }[]).map(r => r.userId));
  const out = new Map<string, Suggestion>();
  for (const u of users) {
    const mark = marks.get(u.id);
    if (u.deletedAt || !mark || mark.internal || mark.decided) continue;
    if (TEST_NAME.test(u.username) || TEST_NAME.test(u.displayName)) out.set(u.id, 'name');
    else if (shared.has(u.id)) out.set(u.id, 'sharedDevice');
  }
  return out;
}

export function installMarks(): Map<string, Mark> {
  const manual = manualMarks('install');
  const rows = getDb().prepare("SELECT installId AS id, MAX(CASE WHEN appVersion = 'dev' THEN 1 ELSE 0 END) AS dev FROM telemetry_rollup GROUP BY installId")
    .all() as { id: string; dev: number }[];
  return new Map(rows.map(r => {
    const auto = r.dev ? 'devBuild' as const : null;
    return [r.id, { internal: manual.get(r.id) ?? auto !== null, decided: manual.has(r.id), auto: manual.has(r.id) ? null : auto }];
  }));
}

export function setMark(kind: MarkKind, id: string, internal: boolean, nowIso = new Date().toISOString()): void {
  getDb().prepare(`INSERT INTO internal_mark (kind, id, internal, markedAt) VALUES (?, ?, ?, ?)
    ON CONFLICT (kind, id) DO UPDATE SET internal = excluded.internal, markedAt = excluded.markedAt`)
    .run(kind, id, internal ? 1 : 0, nowIso);
}

export function markTargetExists(kind: MarkKind, id: string): boolean {
  return kind === 'account'
    ? allAccounts().some(u => u.id === id)
    : !!getDb().prepare('SELECT 1 FROM telemetry_rollup WHERE installId = ? LIMIT 1').get(id);
}

export const GROUP_NAME_MAX = 20;

/** 账号 → 分组名。分组仍是真实用户，照常计入；首页漏斗可以选择不算某一组。 */
export function accountGroups(): Map<string, string> {
  return new Map((getDb().prepare('SELECT userId, name FROM account_group').all() as { userId: string; name: string }[]).map(r => [r.userId, r.name]));
}

/** 把几个账号放进一个组；name 为空则移出分组。不存在的账号整批拒绝。 */
export function setGroup(ids: string[], name: string, nowIso = new Date().toISOString()): boolean {
  const known = new Set(allAccounts().filter(u => !u.deletedAt).map(u => u.id));
  if (ids.some(id => !known.has(id))) return false;
  withTransaction(db => {
    for (const id of ids) {
      if (!name) db.prepare('DELETE FROM account_group WHERE userId = ?').run(id);
      else db.prepare(`INSERT INTO account_group (userId, name, updatedAt) VALUES (?, ?, ?)
        ON CONFLICT (userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt`).run(id, name, nowIso);
    }
  });
  return true;
}

/**
 * 找出我们自己的账号：在指定的电脑上登录过（电脑名用 LIKE 通配），或手机号符合给定的打码形式。
 * 电脑名与号码由调用方传入，不写在代码里。已经自动认定或人工标过的不再返回。
 */
export function findOwnAccounts(by: { devices: string[]; phoneMasks: string[] }): string[] {
  const users = allAccounts().filter(u => !u.deletedAt);
  const marks = accountMarks(users);
  const byDevice = new Set(by.devices.flatMap(d => (getDb().prepare('SELECT DISTINCT userId FROM api_keys WHERE label LIKE ?').all(d) as { userId: string }[]).map(r => r.userId)));
  const phones = by.phoneMasks.map(mask => new RegExp(`^${mask.replace(/[^0-9*]/g, '').replace(/\*/g, '\\d')}$`));
  return users.filter(u => {
    const mark = marks.get(u.id)!;
    return !mark.internal && !mark.decided && (byDevice.has(u.id) || phones.some(p => p.test(u.phone ?? '')));
  }).map(u => u.id);
}
