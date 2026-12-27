// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 后台首屏的全部数字只在这里算（纯函数，不碰数据库，浏览器与服务端共用）。
 * 取数在 lib/admin-summary.ts；测试在 scripts/verify-admin-metrics.mts。
 *
 * 口径：
 * - 「干活」= 当天至少一次成功的 AI 请求或文字识别、转写、检索。打开、登录不算。
 * - 一个账号一天有多少次、用几台设备，都只算一个人、一天。
 * - 日期一律北京时间；「一周」是到昨天为止的 7 个完整自然日。今天还没过完，
 *   算进来每天早上都会显得在下跌。
 */
import type { SiteId } from './site-config';

const DAY_MS = 86_400_000;
const BEIJING_MS = 8 * 3_600_000;

export function beijingDay(at: string | number): string {
  return new Date((typeof at === 'number' ? at : Date.parse(at)) + BEIJING_MS).toISOString().slice(0, 10);
}
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
/** 北京时间某天零点对应的 UTC 时间戳，用来和库里的 ISO 时间比较。 */
export function beijingMidnight(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - BEIJING_MS).toISOString();
}

/** 用途，顺序即同人数时的显示顺序。 */
export const USES = ['ai', 'webAi', 'ocr', 'asr', 'law', 'company', 'search', 'securities', 'skill', 'transfer', 'team'] as const;
export type Use = (typeof USES)[number];
/** 传文件、存团队资料说明有人在用这个功能，但不算「干了活」，不进在用人数。 */
const NOT_WORK: ReadonlySet<Use> = new Set<Use>(['transfer', 'team']);
export const isWork = (use: Use) => !NOT_WORK.has(use);

export interface Work { who: string; day: string; use: Use }
export interface Member { id: string; registered: string }

export interface WeekPoint { from: string; to: string; people: number; regular: number }
/** done / due：已到期的人里做到的；waiting：还没到期，不进百分比。 */
export interface Step { done: number; due: number; waiting: number }
export interface Funnel { from: string; to: string; registered: number; firstUse: Step; secondWeek: Step }
export interface UseCount { use: Use; people: number }

export const WEEKS = 12;
export const REGULAR_DAYS = 3;
/** 少于这么多人时，页面以人数为主、百分比为辅。 */
export const SMALL_GROUP = 20;

function daysByPerson(work: Work[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const w of work) {
    if (!isWork(w.use)) continue;
    const days = out.get(w.who);
    if (days) days.add(w.day); else out.set(w.who, new Set([w.day]));
  }
  return out;
}

/** 最近 12 个「7 天」，由远到近，最后一个到昨天为止。 */
export function weekly(work: Work[], today: string): WeekPoint[] {
  const people = [...daysByPerson(work).values()];
  return Array.from({ length: WEEKS }, (_, i) => {
    const back = (WEEKS - 1 - i) * 7;
    const from = addDays(today, -7 - back);
    const to = addDays(today, -1 - back);
    const counts = people.map(days => [...days].filter(d => d >= from && d <= to).length);
    return { from, to, people: counts.filter(n => n > 0).length, regular: counts.filter(n => n >= REGULAR_DAYS).length };
  });
}

/** 最近一周在用的人。 */
export function activeThisWeek(work: Work[], today: string): Set<string> {
  return new Set(work.filter(w => isWork(w.use) && w.day >= addDays(today, -7) && w.day < today).map(w => w.who));
}

/**
 * 注册 → 7 天内第一次用起来 → 第二周还回来。
 * 第二周 = 第一次用起来之后的第 8 到 14 天。没到期的人单独计数，不当作流失。
 */
export function funnel(members: Member[], work: Work[], today: string, from: string, to: string): Funnel {
  const days = daysByPerson(work);
  const joined = members.filter(m => m.registered >= from && m.registered <= to);
  const firstUse: Step = { done: 0, due: 0, waiting: 0 };
  const secondWeek: Step = { done: 0, due: 0, waiting: 0 };
  for (const m of joined) {
    if (addDays(m.registered, 6) >= today) { firstUse.waiting++; continue; }
    firstUse.due++;
    const used = [...(days.get(m.id) ?? [])].filter(d => d >= m.registered).sort();
    const first = used[0];
    if (!first || first > addDays(m.registered, 6)) continue;
    firstUse.done++;
    if (addDays(first, 13) >= today) { secondWeek.waiting++; continue; }
    secondWeek.due++;
    if (used.some(d => d >= addDays(first, 7) && d <= addDays(first, 13))) secondWeek.done++;
  }
  return { from, to, registered: joined.length, firstUse, secondWeek };
}

export function funnels(members: Member[], work: Work[], today: string) {
  return {
    now: funnel(members, work, today, addDays(today, -30), addDays(today, -1)),
    before: funnel(members, work, today, addDays(today, -60), addDays(today, -31)),
  };
}

const byPeople = (a: UseCount, b: UseCount) => b.people - a.people || USES.indexOf(a.use) - USES.indexOf(b.use);

/** 最近 30 个完整自然日，每种用途有多少人用过（不是次数）。没人用的也列出来。 */
export function uses(work: Work[], today: string): UseCount[] {
  const from = addDays(today, -30);
  const who = new Map<Use, Set<string>>(USES.map(u => [u, new Set()]));
  for (const w of work) if (w.day >= from && w.day < today) who.get(w.use)!.add(w.who);
  return USES.map(use => ({ use, people: who.get(use)!.size })).sort(byPeople);
}

/** 失败是否比平时多：最近 24 小时至少 5 次、占比过 5%，并且是前 14 天的两倍以上。 */
export interface Failures { recentFailed: number; recentTotal: number; usualFailed: number; usualTotal: number }
export function failingMoreThanUsual(f: Failures): boolean {
  if (f.recentFailed < 5 || !f.recentTotal) return false;
  const rate = f.recentFailed / f.recentTotal;
  const usual = f.usualTotal ? f.usualFailed / f.usualTotal : 0;
  return rate > 0.05 && rate > usual * 2;
}

export interface Money {
  month: string;
  currency: 'CNY' | 'USD';
  incomeCents: number;
  refundCents: number;
  aiCostCents: number;
  serviceCostCents: number;
  /** 上面两项成本里，我们自己和测试账号用掉的。钱确实花了，所以计入成本，但单独写明。 */
  internalCostCents: number;
  /** 苹果订阅只记了起止日期，没有记金额。 */
  appleSubscriptions: number;
}
export function balanceOf(m: Money): number {
  return m.incomeCents - m.refundCents - m.aiCostCents - m.serviceCostCents;
}

type Funnels = { now: Funnel; before: Funnel };
/** 去掉某一组人之后的漏斗：组内的人单独算过一遍，逐项减掉。 */
export function without(total: Funnels, group: Funnels): Funnels {
  const step = (a: Step, b: Step): Step => ({ done: a.done - b.done, due: a.due - b.due, waiting: a.waiting - b.waiting });
  const one = (a: Funnel, b: Funnel): Funnel => ({ ...a, registered: a.registered - b.registered, firstUse: step(a.firstUse, b.firstUse), secondWeek: step(a.secondWeek, b.secondWeek) });
  return { now: one(total.now, group.now), before: one(total.before, group.before) };
}

export type TodoKind = 'plugins' | 'developers' | 'packs' | 'reports' | 'feedback' | 'requests' | 'closedPayments' | 'charges' | 'balance' | 'failures' | 'pluginSync';
export interface Todo { kind: TodoKind; count: number; names?: string[] }

export interface SiteSummary {
  site: SiteId;
  computedAt: string;
  today: string;
  includeMarked: boolean;
  marked: { accounts: number; installs: number };
  weeks: WeekPoint[];
  /** 本周在用的人里，像是我们自己但还没有人确认的。 */
  unsure: number;
  funnel: { now: Funnel; before: Funnel };
  /** 每个分组自己的漏斗，只有近 60 天注册过人的组。 */
  groups: { name: string; funnel: { now: Funnel; before: Funnel } }[];
  uses: UseCount[];
  money: Money;
  todo: Todo[];
  /** 两站共用一个反馈收件箱：地址相同时只算一次。读不到为 null。 */
  feedback: { inbox: string; open: number } | null;
  /** 退款与数据请求功能上线前，表还不存在。 */
}

export interface Combined {
  computedAt: string;
  weeks: WeekPoint[];
  funnel: { now: Funnel; before: Funnel };
  groups: SiteSummary['groups'];
  uses: UseCount[];
}

const addStep = (a: Step, b: Step): Step => ({ done: a.done + b.done, due: a.due + b.due, waiting: a.waiting + b.waiting });
const addFunnel = (a: Funnel, b: Funnel): Funnel => ({
  from: a.from, to: a.to, registered: a.registered + b.registered,
  firstUse: addStep(a.firstUse, b.firstUse), secondWeek: addStep(a.secondWeek, b.secondWeek),
});

/** 两站相加。金额不加：币种不同。两站恰好跨零点各算一次时日期会错开，按日期对齐，对不上的周不相加。 */
export function combine(sites: SiteSummary[]): Combined | null {
  if (!sites.length) return null;
  const [first, ...rest] = [...sites].sort((a, b) => (a.today < b.today ? -1 : 1));
  if (rest.some(s => s.today !== first.today)) return null;
  return {
    computedAt: sites.map(s => s.computedAt).sort()[0],
    weeks: first.weeks.map((w, i) => rest.reduce((sum, s) => ({
      ...sum, people: sum.people + s.weeks[i].people, regular: sum.regular + s.weeks[i].regular,
    }), w)),
    funnel: {
      now: rest.reduce((sum, s) => addFunnel(sum, s.funnel.now), first.funnel.now),
      before: rest.reduce((sum, s) => addFunnel(sum, s.funnel.before), first.funnel.before),
    },
    // 两站同名的组算同一组。两站先后部署，另一站是旧版时没有 groups
    groups: [...new Set(sites.flatMap(s => (s.groups ?? []).map(g => g.name)))].map(name => {
      const [g, ...more] = sites.flatMap(s => (s.groups ?? []).filter(x => x.name === name).map(x => x.funnel));
      return { name, funnel: more.reduce((a, b) => ({ now: addFunnel(a.now, b.now), before: addFunnel(a.before, b.before) }), g) };
    }),
    uses: first.uses
      .map(u => ({ use: u.use, people: sites.reduce((n, s) => n + (s.uses.find(x => x.use === u.use)?.people ?? 0), 0) }))
      .sort(byPeople),
  };
}

/** 要处理的事，跨站合并成一张单子；同一个收件箱的反馈、同一个外部账户的余额只列一次。 */
export function todoList(sites: SiteSummary[]): (Todo & { site: SiteId })[] {
  const out: (Todo & { site: SiteId })[] = [];
  const inboxes = new Set<string>();
  const low = new Set<string>();
  for (const s of sites) {
    for (const t of s.todo) {
      const names = t.names?.filter(n => !low.has(n));
      names?.forEach(n => low.add(n));
      const count = names ? names.length : t.count;
      if (count > 0) out.push({ ...t, count, names, site: s.site });
    }
    if (s.feedback?.open && !inboxes.has(s.feedback.inbox)) {
      inboxes.add(s.feedback.inbox);
      out.push({ kind: 'feedback', count: s.feedback.open, site: s.site });
    }
  }
  const order: TodoKind[] = ['charges', 'failures', 'balance', 'requests', 'closedPayments', 'feedback', 'plugins', 'developers', 'packs', 'reports', 'pluginSync'];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
