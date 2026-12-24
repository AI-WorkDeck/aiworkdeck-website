// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 后台首屏的取数：从本站已有的记录里读，交给 lib/admin-metrics.ts 计算。
 * 只读，不新增任何采集；返回的只有汇总数，不含账号、姓名或联系方式——
 * 另一个站点经 lib/admin-relay.ts 取的也是这一份。
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { tombstoneUserId } from './account-deletion';
import { accountGroups, accountMarks, allAccounts, installMarks, suggestedAccounts } from './account-marks';
import {
  activeThisWeek, addDays, beijingDay, beijingMidnight, failingMoreThanUsual, funnels, uses, weekly, WEEKS,
  type Member, type Money, type SiteSummary, type Todo, type Use, type Work,
} from './admin-metrics';
import { listCostAccounts } from './cost-ledger';
import { getDb } from './db';
import { listDevelopers } from './developers';
import { inboxBase, inboxConfigured, inboxFetch } from './feedback-inbox';
import { listOpenReports } from './forum';
import { findPricing } from './gateway/pricing';
import { listPacks } from './packs-store';
import { listPlugins } from './plugins-store';
import { SITE_ID, siteConfig } from './site-config';

const HOUR_MS = 3_600_000;

/** 国际站的插件每小时从国内站同步一次；超过两次没成功就算晚了。 */
export const PLUGIN_SYNC_LATE_MS = 2 * HOUR_MS + 15 * 60_000;

export interface PluginSync { lastAt: string | null; versions: number | null; late: boolean }

/**
 * 国际站专用：最近一次同步成功的时间。同步脚本每次成功都用新文件替换 plugins.json，
 * 所以文件的 ctime 就是那一刻（mtime 被 rsync 改成国内站的修改时间，不能用）。
 */
export function pluginSync(nowMs = Date.now()): PluginSync | null {
  if (SITE_ID !== 'intl') return null;
  try {
    const at = fs.statSync(path.join(process.cwd(), 'data', 'plugins.json')).ctimeMs;
    return { lastAt: new Date(at).toISOString(), versions: listPlugins().length, late: nowMs - at > PLUGIN_SYNC_LATE_MS };
  } catch {
    return { lastAt: null, versions: null, late: true };
  }
}

const GATEWAY_USE: Record<string, Use> = {
  ocr: 'ocr', asr: 'asr', pkulaw: 'law', qichacha: 'company', search: 'search', tushare: 'securities', transfer: 'transfer',
};

/** 每行 = 某人某时用成了某样东西。不含任何内容。 */
export function readWork(sinceIso: string): Work[] {
  const db = getDb();
  const out: Work[] = [];
  const add = (use: Use, sql: string) => {
    for (const r of db.prepare(sql).all(sinceIso) as { who: string; at: string }[]) out.push({ who: r.who, day: beijingDay(r.at), use });
  };
  add('ai', "SELECT userId AS who, createdAt AS at FROM platform_ai_request WHERE state = 'settled' AND createdAt >= ?");
  add('ai', "SELECT userId AS who, COALESCE(createdAtProvider, reportedAt) AS at FROM or_generation WHERE state IN ('settled','covered') AND COALESCE(createdAtProvider, reportedAt) >= ?");
  add('ai', "SELECT accountId AS who, createdAt AS at FROM ai_turn_ledger WHERE outcome = 'completed' AND reason IS NOT 'no_assistant_result' AND createdAt >= ?");
  add('webAi', "SELECT userId AS who, createdAt AS at FROM web_ai_request WHERE state = 'settled' AND createdAt >= ?");
  add('skill', "SELECT userId AS who, createdAt AS at FROM skill_ai_request WHERE state = 'settled' AND createdAt >= ?");
  add('team', 'SELECT authorId AS who, createdAt AS at FROM vault_revision WHERE createdAt >= ?');
  // 转写在提交时就记成 done，成没成要看后来有没有结算
  add('asr', "SELECT userId AS who, createdAt AS at FROM gateway_hold WHERE service = 'asr' AND status = 'settled' AND createdAt >= ?");
  for (const r of db.prepare("SELECT userId AS who, service, createdAt AS at FROM gateway_request WHERE status = 'done' AND service <> 'asr' AND createdAt >= ?")
    .all(sinceIso) as { who: string; service: string; at: string }[]) {
    if (GATEWAY_USE[r.service]) out.push({ who: r.who, day: beijingDay(r.at), use: GATEWAY_USE[r.service] });
  }
  for (const r of db.prepare('SELECT DISTINCT accountId AS who, date FROM team_project_daily WHERE aiTurns > 0 AND date >= ?')
    .all(beijingDay(sinceIso)) as { who: string; date: string }[]) out.push({ who: r.who, day: r.date, use: 'ai' });

  // 早期与旧版客户端没有逐次记录，只有按小时汇总的扣费。汇总可能晚到、落到第二天，
  // 所以只在这个人当天和前一天都没有逐次记录时才采用，宁可少算一天。
  const seen = new Set(out.filter(w => w.use === 'ai').map(w => `${w.who} ${w.day}`));
  for (const r of db.prepare("SELECT userId AS who, ts AS at FROM wallet_ledger WHERE kind = 'ai_alloc' AND amountCents < 0 AND json_extract(meta, '$.phase') IS NULL AND json_extract(meta, '$.aiUsageUsd') > 0 AND ts >= ?")
    .all(sinceIso) as { who: string; at: string }[]) {
    const day = beijingDay(r.at);
    if (!seen.has(`${r.who} ${day}`) && !seen.has(`${r.who} ${addDays(day, -1)}`)) out.push({ who: r.who, day, use: 'ai' });
  }
  // 注销后有的表改挂墓碑 id、有的没有：并回同一个人，免得算成两个
  const alias = tombstones();
  return out.map(w => ({ ...w, who: alias.get(w.who) ?? w.who }));
}

/** 墓碑 id → 原账号 id。注销只改 id，「内部 / 测试」标记照样要认得出来。 */
function tombstones(): Map<string, string> {
  return new Map(allAccounts().filter(u => u.deletedAt).map(u => [tombstoneUserId(u.id), u.id]));
}

/** 某时刻以来每个账号花掉的采购成本，单位是本站币种的分（带小数，最后显示时再取整）。 */
export function costRows(from: string): { userId: string; kind: 'ai' | 'service'; cents: number }[] {
  const db = getDb();
  const out: { userId: string; kind: 'ai' | 'service'; cents: number }[] = [];
  const ai = (sql: string) => {
    for (const r of db.prepare(sql).all(from) as { userId: string; cents: number | null }[]) out.push({ userId: r.userId, kind: 'ai', cents: r.cents ?? 0 });
  };
  ai('SELECT userId, SUM(costCny) * 100 AS cents FROM platform_ai_request WHERE createdAt >= ? GROUP BY userId');
  ai('SELECT userId, SUM(costCny) * 100 AS cents FROM skill_ai_request WHERE createdAt >= ? GROUP BY userId');
  ai('SELECT userId, SUM(costUsd * exchangeRate) * 100 AS cents FROM web_ai_request WHERE createdAt >= ? GROUP BY userId');
  // covered 与 rejected 的用量由按小时汇总的那一笔收走，这里只加 settled，否则算两遍
  ai("SELECT userId, SUM(costUsd) * 100 AS cents FROM or_generation WHERE state = 'settled' AND COALESCE(createdAtProvider, reportedAt) >= ? GROUP BY userId");
  ai("SELECT userId, SUM(json_extract(meta, '$.aiUsageUsd') * COALESCE(json_extract(meta, '$.exchangeRate'), 1)) * 100 AS cents FROM wallet_ledger WHERE kind = 'ai_alloc' AND json_extract(meta, '$.phase') IS NULL AND ts >= ? GROUP BY userId");
  for (const r of db.prepare(`SELECT userId, json_extract(meta, '$.service') AS service, json_extract(meta, '$.op') AS op, SUM(json_extract(meta, '$.units')) AS units
      FROM wallet_ledger WHERE kind = 'service_spend' AND ts >= ?
       AND (json_extract(meta, '$.phase') IS NULL OR json_extract(meta, '$.phase') = 'settle')
      GROUP BY userId, service, op`).all(from) as { userId: string; service: string | null; op: string | null; units: number | null }[]) {
    const price = r.service && r.units ? findPricing(r.service, r.op ?? '*', db) : null;
    if (price) out.push({ userId: r.userId, kind: 'service', cents: r.units! * price.costCentsPerUnit });
  }
  return out;
}

function readMoney(month: string, internal: (id: string | null) => boolean, includeMarked: boolean): Money {
  const db = getDb();
  const from = beijingMidnight(`${month}-01`);
  const money: Money = { month, currency: siteConfig.currency, incomeCents: 0, refundCents: 0, aiCostCents: 0, serviceCostCents: 0, internalCostCents: 0, appleSubscriptions: 0 };
  // paidAt 为空的「已付」订单是用余额买的，钱在充值时已经算过一次
  for (const o of db.prepare("SELECT userId, amountCents, paidAt, refundedAt FROM orders WHERE status = 'paid' AND currency = ? AND (paidAt >= ? OR refundedAt >= ?)")
    .all(siteConfig.currency, from, from) as { userId: string | null; amountCents: number; paidAt: string | null; refundedAt: string | null }[]) {
    if (!o.paidAt || (!includeMarked && internal(o.userId))) continue;
    if (o.paidAt >= from) money.incomeCents += o.amountCents;
    if (o.refundedAt && o.refundedAt >= from) money.refundCents += o.amountCents;
  }
  for (const r of costRows(from)) {
    money[r.kind === 'ai' ? 'aiCostCents' : 'serviceCostCents'] += r.cents;
    if (internal(r.userId)) money.internalCostCents += r.cents;
  }
  money.appleSubscriptions = (db.prepare('SELECT userId FROM appstore_subscription_transaction WHERE startsAt >= ? AND revokedAt IS NULL').all(from) as { userId: string }[])
    .filter(r => includeMarked || !internal(r.userId)).length;
  return money;
}

/** 反馈收件箱：未处理且不是重复灌入的，同一段话只算一条。 */
export async function openFeedback(): Promise<SiteSummary['feedback']> {
  if (!inboxConfigured()) return null;
  try {
    const lists = await Promise.all(['NEW', 'FAILED'].map(async status => {
      const res = await inboxFetch(`/api/feedback?limit=200&status=${status}`, AbortSignal.timeout(8000));
      const body = await res.json();
      if (!res.ok || body?.code !== 0 || !Array.isArray(body.data?.items)) throw new Error('inbox');
      return body.data.items as { id: number; text: string | null; appVersion: string | null }[];
    }));
    const open = new Set(lists.flat().filter(f => f.appVersion !== 'dev').map(f => f.text?.trim() || `#${f.id}`));
    return { inbox: crypto.createHash('sha256').update(inboxBase()).digest('hex').slice(0, 12), open: open.size };
  } catch {
    return null;
  }
}

function hasTable(name: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

interface Attempt { userId: string; service: string; createdAt: string; failed: number }

/** 有结果的请求，成了或败了。转写看结算，不看提交。 */
function attempts(from: string): Attempt[] {
  return getDb().prepare(`SELECT userId, 'ai' AS service, createdAt, state = 'released' AS failed FROM platform_ai_request WHERE state IN ('settled','released') AND createdAt >= @from
    UNION ALL SELECT userId, 'webAi', createdAt, state = 'released' FROM web_ai_request WHERE state IN ('settled','released') AND createdAt >= @from
    UNION ALL SELECT userId, service, createdAt, status = 'released' FROM gateway_hold WHERE service = 'asr' AND status IN ('settled','released') AND createdAt >= @from
    UNION ALL SELECT userId, service, createdAt, status = 'failed' FROM gateway_request WHERE (status = 'failed' OR (status = 'done' AND service <> 'asr')) AND createdAt >= @from`)
    .all({ from }) as Attempt[];
}

/** 最近 24 小时各项请求的失败数，不含内部和测试账号。 */
export function recentFailures(nowMs = Date.now()): { name: string; failed: number; total: number }[] {
  const marks = accountMarks();
  const out = new Map<string, { name: string; failed: number; total: number }>();
  for (const r of attempts(new Date(nowMs - 24 * HOUR_MS).toISOString())) {
    if (marks.get(r.userId)?.internal) continue;
    const name = GATEWAY_USE[r.service] ?? r.service;
    const row = out.get(name) ?? { name, failed: 0, total: 0 };
    row.total++;
    row.failed += r.failed;
    out.set(name, row);
  }
  return [...out.values()];
}

/**
 * 用量已经产生、超过一小时还没结清的 AI 扣费。
 * retry：定时任务每小时会再结一次；manual：自动结不了（已退给用户、或做技能那条通道），要技术同事核对。
 */
export function stuckCharges(nowMs = Date.now()): { retry: number; manual: number; oldestAt: string | null } {
  return getDb().prepare(`SELECT COALESCE(SUM(manual = 0), 0) AS retry, COALESCE(SUM(manual), 0) AS manual, MIN(createdAt) AS oldestAt FROM (
    SELECT createdAt, updatedAt AS at, state = 'refunded_pending' AS manual FROM platform_ai_request WHERE state IN ('usage_pending','refunded_pending')
    UNION ALL SELECT createdAt, updatedAt, state = 'refunded_pending' FROM web_ai_request WHERE state IN ('usage_pending','refunded_pending')
    UNION ALL SELECT createdAt, createdAt, 1 FROM skill_ai_request WHERE state = 'usage_pending') WHERE at < ?`)
    .get(new Date(nowMs - HOUR_MS).toISOString()) as { retry: number; manual: number; oldestAt: string | null };
}

function readTodo(nowMs: number, include: (id: string) => boolean, requestsAvailable: boolean): Todo[] {
  const db = getDb();
  const one = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
  const ago = (ms: number) => new Date(nowMs - ms).toISOString();

  const day = 24 * HOUR_MS;
  const f = { recentFailed: 0, recentTotal: 0, usualFailed: 0, usualTotal: 0 };
  for (const r of attempts(ago(15 * day))) {
    if (!include(r.userId)) continue;
    const when = r.createdAt >= ago(day) ? 'recent' : 'usual';
    f[`${when}Total`]++;
    f[`${when}Failed`] += r.failed;
  }

  const stuck = stuckCharges(nowMs);
  const low = listCostAccounts(nowMs).filter(a => a.alerting);
  const sync = pluginSync(nowMs);
  return [
    // 国际站的插件目录是国内站的副本，待审核的只在国内站处理
    { kind: 'plugins', count: sync ? 0 : new Set(listPlugins({ status: 'pending' }).map(p => p.id)).size },
    { kind: 'developers', count: listDevelopers().filter(d => d.status === 'pending').length },
    { kind: 'packs', count: listPacks({ status: 'pending' }).length },
    { kind: 'reports', count: listOpenReports().length },
    { kind: 'requests', count: requestsAvailable ? one("SELECT COUNT(*) AS n FROM account_request WHERE status <> 'done'") : 0 },
    { kind: 'charges', count: stuck.retry + stuck.manual },
    { kind: 'balance', count: low.length, names: low.map(a => a.name.replace(/（.*/, '')) },
    { kind: 'failures', count: failingMoreThanUsual(f) ? f.recentFailed : 0 },
    { kind: 'pluginSync', count: sync?.late ? 1 : 0 },
  ];
}

export async function siteSummary(includeMarked: boolean, nowMs = Date.now()): Promise<SiteSummary> {
  const today = beijingDay(nowMs);
  const users = allAccounts();
  const marks = accountMarks(users);
  const alias = tombstones();
  const internal = (id: string | null) => !!id && marks.get(alias.get(id) ?? id)?.internal === true;
  const include = (id: string) => marks.has(alias.get(id) ?? id) && (includeMarked || !internal(id));
  // 第一周需要的最早一天；漏斗往前 60 天，比 12 周短
  const work = readWork(beijingMidnight(addDays(today, -7 * WEEKS))).filter(w => include(w.who));
  const members: Member[] = users.filter(u => !u.deletedAt && include(u.id)).map(u => ({ id: u.id, registered: beijingDay(u.createdAt) }));
  const suggested = suggestedAccounts(users, marks);
  const inGroup = accountGroups();
  const groups = [...new Set(inGroup.values())].map(name => ({ name, funnel: funnels(members.filter(m => inGroup.get(m.id) === name), work, today) }))
    .filter(g => g.funnel.now.registered + g.funnel.before.registered > 0);
  const requestsAvailable = hasTable('account_request');
  return {
    site: SITE_ID,
    computedAt: new Date(nowMs).toISOString(),
    today,
    includeMarked,
    marked: {
      accounts: users.filter(u => !u.deletedAt && internal(u.id)).length,
      installs: [...installMarks().values()].filter(m => m.internal).length,
    },
    weeks: weekly(work, today),
    unsure: [...activeThisWeek(work, today)].filter(id => suggested.has(id)).length,
    funnel: funnels(members, work, today),
    groups,
    uses: uses(work, today),
    money: readMoney(today.slice(0, 7), internal, includeMarked),
    todo: readTodo(nowMs, include, requestsAvailable),
    feedback: await openFeedback(),
    requestsAvailable,
  };
}
