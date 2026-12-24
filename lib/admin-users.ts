// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** 后台「用户」页：账号列表带真实使用情况。手机号与邮箱只给打码的，点开某一个时再单独取。 */
import { accountMarks, allAccounts, installMarks, type AutoReason } from './account-marks';
import { addDays, beijingDay, beijingMidnight, isWork } from './admin-metrics';
import { costRows, readWork } from './admin-summary';
import { getDb } from './db';
import { siteConfig } from './site-config';

const ACTIVE_WINDOW_DAYS = 30;
/** 有记录以来最早的一天；再往前没有可用的记录。 */
const HISTORY_DAYS = 365;

export interface AdminUser {
  id: string; username: string; displayName: string;
  email: string; phone: string;
  registeredAt: string; lastLoginAt: string | null;
  /** 最后一次真正干活的日期（北京时间），一年内没有则为 null */
  lastWorkDay: string | null;
  activeDays: number;
  costCents: number;
  internal: boolean; auto: AutoReason | null;
  /** 看起来像我们自己的账号，等人确认 */
  suggested: 'name' | 'sharedDevice' | null;
}

export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  return domain ? `${name.slice(0, 1)}***@${domain}` : '';
}
export function maskPhone(phone: string): string {
  return phone ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : '';
}

const TEST_NAME = /(^|[^a-z])(qa|test|demo|probe|smoke|e2e)([^a-z]|$)|测试|审核|演示/i;

export function listAdminUsers(nowMs = Date.now()): { currency: string; days: number; users: AdminUser[] } {
  const all = allAccounts();
  const marks = accountMarks(all);
  const today = beijingDay(nowMs);
  const from = addDays(today, 1 - ACTIVE_WINDOW_DAYS);

  const last = new Map<string, string>();
  const days = new Map<string, Set<string>>();
  for (const w of readWork(beijingMidnight(addDays(today, -HISTORY_DAYS)))) {
    if (!isWork(w.use)) continue;
    if (w.day > (last.get(w.who) ?? '')) last.set(w.who, w.day);
    if (w.day >= from) days.set(w.who, (days.get(w.who) ?? new Set()).add(w.day));
  }
  const cost = new Map<string, number>();
  for (const r of costRows(beijingMidnight(from))) cost.set(r.userId, (cost.get(r.userId) ?? 0) + r.cents);
  // 同一台电脑登录过三个以上账号，多半是我们自己的测试机
  const shared = new Set((getDb().prepare(`SELECT DISTINCT userId FROM api_keys WHERE label IN (
    SELECT label FROM api_keys WHERE label LIKE '% (Mac)' OR label LIKE '% (Windows)' GROUP BY label HAVING COUNT(DISTINCT userId) >= 3)`)
    .all() as { userId: string }[]).map(r => r.userId));

  return {
    currency: siteConfig.currency,
    days: ACTIVE_WINDOW_DAYS,
    users: all.filter(u => !u.deletedAt && marks.get(u.id)?.auto !== 'seed').map(u => {
      const mark = marks.get(u.id)!;
      return {
        id: u.id, username: u.username, displayName: u.displayName,
        email: maskEmail(u.email ?? ''), phone: maskPhone(u.phone ?? ''),
        registeredAt: u.createdAt, lastLoginAt: u.lastLoginAt ?? null,
        lastWorkDay: last.get(u.id) ?? null, activeDays: days.get(u.id)?.size ?? 0, costCents: cost.get(u.id) ?? 0,
        internal: mark.internal, auto: mark.auto,
        suggested: mark.internal || mark.decided ? null
          : TEST_NAME.test(u.username) || TEST_NAME.test(u.displayName) ? 'name'
            : shared.has(u.id) ? 'sharedDevice' : null,
      };
    }),
  };
}

export function contactOf(id: string): { email: string; phone: string } | null {
  const u = allAccounts().find(x => x.id === id && !x.deletedAt);
  return u ? { email: u.email ?? '', phone: u.phone ?? '' } : null;
}

export interface AdminInstall { id: string; platform: string; version: string; firstDay: string; lastDay: string; days: number; internal: boolean; auto: AutoReason | null }

export function listAdminInstalls(): AdminInstall[] {
  const marks = installMarks();
  return (getDb().prepare(`SELECT installId AS id, MIN(date) AS firstDay, MAX(date) AS lastDay, COUNT(*) AS days,
      (SELECT platform FROM telemetry_rollup x WHERE x.installId = t.installId ORDER BY date DESC LIMIT 1) AS platform,
      (SELECT appVersion FROM telemetry_rollup x WHERE x.installId = t.installId ORDER BY date DESC LIMIT 1) AS version
    FROM telemetry_rollup t GROUP BY installId ORDER BY lastDay DESC, days DESC`).all() as (Omit<AdminInstall, 'internal' | 'auto'> & { platform: string | null; version: string | null })[])
    .map(r => ({ ...r, platform: r.platform ?? '', version: r.version ?? '', internal: marks.get(r.id)?.internal ?? false, auto: marks.get(r.id)?.auto ?? null }));
}
