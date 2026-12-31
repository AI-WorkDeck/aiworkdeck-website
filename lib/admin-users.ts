// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** 后台「用户」页：账号列表带真实使用情况。手机号与邮箱只给打码的，点开某一个时再单独取。 */
import { accountGroups, accountMarks, allAccounts, installMarks, suggestedAccounts, type AutoReason, type Suggestion } from './account-marks';
import { addDays, beijingDay, beijingMidnight, isWork } from './admin-metrics';
import { costRows, readWork } from './admin-summary';
import { clientVersionsOn } from './client-version';
import { getDb } from './db';
import { compareSemver } from './plugins-store';
import { siteConfig } from './site-config';

const ACTIVE_WINDOW_DAYS = 30;
/** 有记录以来最早的一天；再往前没有可用的记录。 */
const HISTORY_DAYS = 365;

/** 看多少天内用过 AI 的人各在用哪个版本。 */
const VERSION_WINDOW_DAYS = 14;

/** 一把在用的账户 Key 最近一次请求带的桌面端版本；一台电脑登录一次是一把。 */
export interface AdminDevice { version: string; os: string | null; seenAt: string; old: boolean }

export interface AdminVersions {
  days: number;
  /** 当前公开版本；没查到为 null，这时不标旧版 */
  published: string | null;
  /** 这些天里用过 AI 的外部用户 */
  people: number;
  /** 按每人最近用的那台算，新版本在前 */
  by: { version: string; people: number; old: boolean }[];
  unknown: number;
}

export interface AdminUser {
  id: string; username: string; displayName: string;
  email: string; phone: string;
  registeredAt: string; lastLoginAt: string | null;
  /** 最后一次真正干活的日期（北京时间），一年内没有则为 null */
  lastWorkDay: string | null;
  activeDays: number;
  costCents: number;
  group: string | null;
  internal: boolean; auto: AutoReason | null;
  /** 看起来像我们自己的账号，等人确认 */
  suggested: Suggestion | null;
  /** 最近用的在前；还没有记录就是空的 */
  devices: AdminDevice[];
}

export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  return domain ? `${name.slice(0, 1)}***@${domain}` : '';
}
export function maskPhone(phone: string): string {
  // 7 位以内留前 3 后 4 等于没遮
  if (phone.replace(/\D/g, '').length <= 7) return phone && '****';
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

function devicesByUser(published: string | null): Map<string, AdminDevice[]> {
  const out = new Map<string, AdminDevice[]>();
  if (!clientVersionsOn) return out;
  const rows = getDb().prepare(`SELECT userId, clientVersion AS version, clientOs AS os, clientSeenAt AS seenAt FROM api_keys
    WHERE revokedAt IS NULL AND clientVersion IS NOT NULL ORDER BY clientSeenAt DESC, id DESC`).all() as (Omit<AdminDevice, 'old'> & { userId: string })[];
  for (const { userId, ...d } of rows) {
    out.set(userId, [...(out.get(userId) ?? []), { ...d, old: !!published && compareSemver(d.version, published) < 0 }]);
  }
  return out;
}

/** `published`：当前公开版本（lib/latest-release.ts），低于它的标旧版。`versions` 为 null：本站不记录版本。 */
export function listAdminUsers(nowMs = Date.now(), published: string | null = null): { currency: string; days: number; users: AdminUser[]; versions: AdminVersions | null } {
  const all = allAccounts();
  const marks = accountMarks(all);
  const today = beijingDay(nowMs);
  const from = addDays(today, 1 - ACTIVE_WINDOW_DAYS);

  const last = new Map<string, string>();
  const days = new Map<string, Set<string>>();
  const usedAi = new Set<string>();
  const aiFrom = addDays(today, 1 - VERSION_WINDOW_DAYS);
  for (const w of readWork(beijingMidnight(addDays(today, -HISTORY_DAYS)))) {
    if (!isWork(w.use)) continue;
    if ((w.use === 'ai' || w.use === 'webAi') && w.day >= aiFrom) usedAi.add(w.who);
    if (w.day > (last.get(w.who) ?? '')) last.set(w.who, w.day);
    if (w.day >= from) days.set(w.who, (days.get(w.who) ?? new Set()).add(w.day));
  }
  const cost = new Map<string, number>();
  for (const r of costRows(beijingMidnight(from))) cost.set(r.userId, (cost.get(r.userId) ?? 0) + r.cents);
  const suggested = suggestedAccounts(all, marks);
  const groups = accountGroups();
  const devices = devicesByUser(published);

  const users = all.filter(u => !u.deletedAt && marks.get(u.id)?.auto !== 'seed').map(u => {
    const mark = marks.get(u.id)!;
    return {
      id: u.id, username: u.username, displayName: u.displayName,
      email: maskEmail(u.email ?? ''), phone: maskPhone(u.phone ?? ''),
      registeredAt: u.createdAt, lastLoginAt: u.lastLoginAt ?? null,
      lastWorkDay: last.get(u.id) ?? null, activeDays: days.get(u.id)?.size ?? 0, costCents: cost.get(u.id) ?? 0,
      group: groups.get(u.id) ?? null,
      internal: mark.internal, auto: mark.auto,
      suggested: suggested.get(u.id) ?? null,
      devices: devices.get(u.id) ?? [],
    };
  });
  return { currency: siteConfig.currency, days: ACTIVE_WINDOW_DAYS, users, versions: clientVersionsOn ? versionsOf(users.filter(u => !u.internal && usedAi.has(u.id)), published) : null };
}

function versionsOf(people: AdminUser[], published: string | null): AdminVersions {
  const by = new Map<string, AdminVersions['by'][number]>();
  for (const [latest] of people.map(u => u.devices)) {
    if (latest) by.set(latest.version, { version: latest.version, people: (by.get(latest.version)?.people ?? 0) + 1, old: latest.old });
  }
  return {
    days: VERSION_WINDOW_DAYS, published, people: people.length,
    by: [...by.values()].sort((a, b) => compareSemver(b.version, a.version)),
    unknown: people.filter(u => !u.devices.length).length,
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
