'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import {
    balanceOf, combine, SMALL_GROUP, todoList,
    without, type Funnel, type SiteSummary, type Step, type TodoKind, type UseCount,
} from '@/lib/admin-metrics';
import type { SiteId } from '@/lib/site-config';
import type { SiteClient } from './AdminWorkspace';
import { Explain } from './Explain';
import type { Tab } from './nav';
import { T } from './text';
import { TrendLine } from './TrendLine';
import { Notice, Skeleton } from './ui';
import type { Scope } from './view';

const TODO_TAB: Record<TodoKind, Tab> = {
    plugins: 'plugins', developers: 'developers', packs: 'packs', reports: 'community', feedback: 'feedback',
    requests: 'users', charges: 'costs', balance: 'costs', failures: 'costs', pluginSync: 'plugins',
};

const day = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日`;
const clock = (iso: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const percent = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;

type Open = (tab: Tab, scope?: Scope, toCheck?: boolean) => void;
type Loaded = Partial<Record<SiteId, SiteSummary>>;

export function Overview({ scope, clients, open }: { scope: Scope; clients: Record<SiteId, SiteClient>; open: Open }) {
    const [marked, setMarked] = useState(false);
    const [data, setData] = useState<Loaded | null>(null);
    const [failed, setFailed] = useState<SiteId[]>([]);
    const [busy, setBusy] = useState(false);

    const seq = useRef(0);

    const load = useCallback(async (includeMarked: boolean) => {
        const mine = ++seq.current;
        setBusy(true);
        const next: Loaded = {};
        const down: SiteId[] = [];
        await Promise.all((['cn', 'intl'] as const).map(async site => {
            try {
                const res = await clients[site].fetch(`/api/admin/summary${includeMarked ? '?marked=1' : ''}`);
                if (res.status === 401) return clients[site].needLogin();
                if (!res.ok) throw new Error();
                next[site] = await res.json();
            } catch {
                down.push(site);
            }
        }));
        // 连点开关时，晚到的旧结果不能盖掉新的
        if (mine !== seq.current) return;
        setData(next);
        setFailed(down);
        setBusy(false);
    }, [clients]);
    useEffect(() => { load(marked); }, [load, marked]);

    const sites = useMemo(() => (['cn', 'intl'] as const)
        .filter(s => scope === 'all' || scope === s).map(s => data?.[s]).filter((s): s is SiteSummary => !!s), [data, scope]);
    const sum = useMemo(() => combine(sites), [sites]);
    const down = failed.filter(s => scope === 'all' || scope === s);

    if (!data) return <Loading />;
    const notices = down.map(s => <Notice key={s} tone="warn">{T.missing(T.sites[s])}</Notice>);
    if (!sites.length) return <div className="flex flex-col gap-4">{notices}<Refresh busy={busy} onClick={() => load(marked)} /></div>;

    const hidden = sites.reduce((n, s) => n + s.marked.accounts, 0);
    const note = sum ? T.computed(clock(sum.computedAt)) : undefined;
    return (
        <div className={`flex flex-col gap-14 transition-opacity ${busy ? 'opacity-60' : ''}`} aria-busy={busy}>
            {notices.length > 0 && <div className="flex flex-col gap-3">{notices}</div>}
            {sum ? (
                <div className="grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_17rem]">
                    <NorthStar weeks={sum.weeks} sites={sites} note={note!} open={open} />
                    <TodoList sites={sites} open={open} showSite={scope === 'all'} />
                </div>
            ) : <Notice>{T.daysApart}</Notice>}
            {sum && (
                <div className="grid gap-x-14 gap-y-14 xl:grid-cols-2">
                    <Steps total={sum.funnel} groups={sum.groups} note={note!} />
                    <Uses uses={sum.uses} note={note!} />
                </div>
            )}
            <MoneyBlock sites={sites} note={note} />
            <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-neutral-gray-light pt-5 text-sm text-neutral-gray-medium">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
                    <input type="checkbox" checked={marked} onChange={e => setMarked(e.target.checked)} className="h-4 w-4 accent-king-forest" />
                    {marked ? T.showInternal : <>{T.hidden(hidden)}，{T.showInternal}</>}
                </label>
                <span className="flex items-center gap-4">{note}<Refresh busy={busy} onClick={() => load(marked)} /></span>
            </footer>
        </div>
    );
}

function Refresh({ busy, onClick }: { busy: boolean; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} disabled={busy} className="flex h-11 items-center gap-1.5 text-sm font-medium text-king-forest hover:underline disabled:opacity-50">
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`} strokeWidth={2} />{T.refresh}
        </button>
    );
}

function Loading() {
    return (
        <div className="flex flex-col gap-10" aria-busy="true">
            <Skeleton className="h-24 w-48" />
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-40 w-full" />
        </div>
    );
}

function Heading({ children, aside }: { children: ReactNode; aside?: string }) {
    return (
        <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold text-ink">{children}</h2>
            {aside && <span className="text-sm text-neutral-gray-medium">{aside}</span>}
        </div>
    );
}

function NorthStar({ weeks, sites, note, open }: { weeks: SiteSummary['weeks']; sites: SiteSummary[]; note: string; open: Open }) {
    const [table, setTable] = useState(false);
    const now = weeks[weeks.length - 1];
    const delta = now.people - weeks[weeks.length - 2].people;
    const bySite = (i: number, key: 'people' | 'regular') => sites.length > 1
        ? T.split(sites.map(s => `${T.scopes[s.site]} ${s.weeks[i][key]}`)) : '';
    const last = weeks.length - 1;
    const unsure = sites.filter(s => s.unsure > 0);
    return (
        <section>
            <div className="flex flex-wrap items-end gap-x-16 gap-y-8">
                <div>
                    <h2 className="text-lg font-semibold text-ink"><Explain text={T.def.northStar} note={note}>{T.northStar}</Explain></h2>
                    <p className="mt-3 text-[5.5rem] font-semibold leading-none tracking-tight tabular-nums text-king-forest sm:text-[7rem]">{now.people}</p>
                    <p className="mt-4 text-base text-ink">{delta > 0 ? T.more(delta) : delta < 0 ? T.less(-delta) : T.same}</p>
                    <p className="mt-1 min-h-5 text-sm tabular-nums text-neutral-gray-medium">{bySite(last, 'people') || T.range(day(now.from), day(now.to))}</p>
                </div>
                <div>
                    <h3 className="text-sm font-medium text-ink"><Explain text={T.def.regular} note={note}>{T.regular}</Explain></h3>
                    <p className="mt-2 text-5xl font-semibold leading-none tabular-nums text-ink">{now.regular}</p>
                    <p className="mt-4 text-sm text-neutral-gray-medium">{T.regularNote}</p>
                    <p className="mt-1 min-h-5 text-sm tabular-nums text-neutral-gray-medium">{bySite(last, 'regular')}</p>
                </div>
            </div>
            {unsure.length > 0 && (
                <p className="mt-2 flex flex-wrap gap-x-5">
                    {unsure.map(s => (
                        <button key={s.site} type="button" onClick={() => open('users', s.site, true)} className="min-h-11 text-sm text-king-forest underline-offset-4 hover:underline">
                            {unsure.length > 1 ? T.unsureOf(T.scopes[s.site], s.unsure) : T.unsure(s.unsure)}
                        </button>
                    ))}
                </p>
            )}
            <div className="mt-8">
                <TrendLine
                    title={`${T.northStar}，${T.trend}`}
                    points={weeks.map((w, i) => ({
                        label: T.range(day(w.from), day(w.to)), value: w.people,
                        detail: [T.people(w.people), bySite(i, 'people')].filter(Boolean).join(' · '),
                    }))}
                />
                <button type="button" aria-expanded={table} onClick={() => setTable(!table)} className="mt-1 h-11 text-sm text-king-forest hover:underline">
                    {table ? T.trendHide : T.trendTable}
                </button>
                {table && (
                    <table className="w-full text-sm tabular-nums">
                        <thead><tr className="text-neutral-gray-medium">
                            <th className="py-2 text-start font-normal">{T.week}</th><th className="py-2 text-end font-normal">{T.northStar}</th><th className="py-2 text-end font-normal">{T.regular}</th>
                        </tr></thead>
                        <tbody>{weeks.toReversed().map(w => (
                            <tr key={w.from} className="border-t border-neutral-gray-light/70">
                                <td className="py-2">{T.range(day(w.from), day(w.to))}</td><td className="py-2 text-end">{w.people}</td><td className="py-2 text-end">{w.regular}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                )}
            </div>
        </section>
    );
}

function TodoList({ sites, open, showSite }: { sites: SiteSummary[]; open: Open; showSite: boolean }) {
    const items = todoList(sites);
    const noFeedback = sites.filter(s => s.feedback === null).map(s => T.sites[s.site]);
    return (
        <section>
            <Heading>{T.todo}</Heading>
            {items.length === 0 && <p className="text-[15px] text-neutral-gray-dark">{T.todoEmpty}</p>}
            <ul className="divide-y divide-neutral-gray-light/80 border-y border-neutral-gray-light/80 empty:hidden">
                {items.map(t => (
                    <li key={`${t.site}-${t.kind}`}>
                        <button type="button" onClick={() => open(TODO_TAB[t.kind], t.site)} className="group flex min-h-14 w-full items-center justify-between gap-3 py-3 text-start">
                            <span className="min-w-0">
                                <span className="block text-[15px] leading-snug text-ink group-hover:text-king-forest">{T.todoLines[t.kind](t.count, t.names ?? [])}</span>
                                {showSite && t.kind !== 'feedback' && <span className="text-xs text-neutral-gray-medium">{T.sites[t.site]}</span>}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-gray-medium" strokeWidth={1.75} />
                        </button>
                    </li>
                ))}
            </ul>
            {(noFeedback.length > 0 || sites.some(s => !s.requestsAvailable)) && (
                <p className="mt-3 text-xs leading-relaxed text-neutral-gray-medium">
                    {[noFeedback.length > 0 && T.feedbackDown(noFeedback), sites.some(s => !s.requestsAvailable) && T.requestsMissing].filter(Boolean).join('。')}。
                </p>
            )}
        </section>
    );
}

/** 人少时先说人数，人多了先说比例。 */
function StepFigure({ step }: { step: Step }) {
    if (!step.due) return <><p className="text-xl leading-9 text-neutral-gray-medium">{T.noData}</p><p className="text-sm text-neutral-gray-medium">{T.noneDue}</p></>;
    const share = percent(step.done, step.due);
    const small = step.due < SMALL_GROUP;
    return (
        <>
            <p className="text-3xl font-semibold leading-9 tabular-nums text-ink">{small ? T.people(step.done) : share}</p>
            <p className="text-sm tabular-nums text-neutral-gray-dark">{small ? `${step.due} 人里的 ${share}` : T.of(step.done, step.due)}</p>
        </>
    );
}

function Steps({ total, groups, note }: { total: { now: Funnel; before: Funnel }; groups: SiteSummary['groups']; note: string }) {
    const [left, setLeft] = useState<string[]>([]);
    const { now, before } = groups.filter(g => left.includes(g.name)).reduce((f, g) => without(f, g.funnel), total);
    const past = (s: Step) => `${T.before}：${s.due ? `${s.done}/${s.due}，${percent(s.done, s.due)}` : T.noData}`;
    const rows = [
        { label: T.registered, def: T.def.registered, figure: <><p className="text-3xl font-semibold leading-9 tabular-nums text-ink">{T.people(now.registered)}</p></>, share: 1, waiting: 0, past: `${T.before}：${T.people(before.registered)}` },
        { label: T.firstUse, def: T.def.firstUse, figure: <StepFigure step={now.firstUse} />, share: now.firstUse.due ? now.firstUse.done / now.firstUse.due : 0, waiting: now.firstUse.waiting, past: past(before.firstUse) },
        { label: T.secondWeek, def: T.def.secondWeek, figure: <StepFigure step={now.secondWeek} />, share: now.secondWeek.due ? now.secondWeek.done / now.secondWeek.due : 0, waiting: now.secondWeek.waiting, past: past(before.secondWeek) },
    ];
    return (
        <section>
            <Heading aside={T.funnelRange}>{T.funnel}</Heading>
            {groups.length > 0 && (
                <div className="-mt-3 mb-4 flex flex-wrap gap-x-5">
                    {groups.map(g => (
                        <label key={g.name} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-neutral-gray-dark">
                            <input type="checkbox" className="h-4 w-4 accent-king-forest" checked={left.includes(g.name)}
                                onChange={e => setLeft(e.target.checked ? [...left, g.name] : left.filter(n => n !== g.name))} />
                            {T.withoutGroup(g.name)}
                        </label>
                    ))}
                </div>
            )}
            <ol className="flex flex-col gap-6">
                {rows.map(r => (
                    <li key={r.label} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-5">
                        <span className="pt-1.5 text-[15px] text-neutral-gray-dark"><Explain text={r.def} note={note}>{r.label}</Explain></span>
                        <div>
                            {r.figure}
                            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-neutral-gray-light/60"><div className="h-full rounded-full bg-king-forest" style={{ width: `${r.share * 100}%` }} /></div>
                            <p className="mt-2 text-xs tabular-nums text-neutral-gray-medium">{r.past}{r.waiting > 0 && ` · ${T.waiting(r.waiting)}`}</p>
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}

function Uses({ uses, note }: { uses: UseCount[]; note: string }) {
    const used = uses.filter(u => u.people > 0);
    const unused = uses.filter(u => u.people === 0);
    const top = Math.max(1, ...used.map(u => u.people));
    return (
        <section>
            <Heading aside={T.usesRange}><Explain text={T.def.uses} note={note}>{T.uses}</Explain></Heading>
            <ul className="flex flex-col gap-3.5">
                {used.map(u => (
                    <li key={u.use} className="grid grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-center gap-x-5 text-[15px]">
                        <span className="text-neutral-gray-dark">{T.useNames[u.use]}</span>
                        <span className="h-2.5 rounded-e-[4px] bg-king-forest" style={{ width: `${(u.people / top) * 100}%` }} />
                        <span className="text-end tabular-nums text-ink">{T.people(u.people)}</span>
                    </li>
                ))}
            </ul>
            {unused.length > 0 && <p className="mt-5 text-sm leading-relaxed text-neutral-gray-medium">{T.unused}：{unused.map(u => T.useNames[u.use]).join('、')}</p>}
        </section>
    );
}

function MoneyBlock({ sites, note }: { sites: SiteSummary[]; note?: string }) {
    return (
        <section>
            <Heading aside={sites[0] && `${Number(sites[0].money.month.slice(5))}月`}>{T.money}</Heading>
            <div className="flex flex-col divide-y divide-neutral-gray-light/80">
                {sites.map(({ site, money: m }) => {
                    const fmt = (cents: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: m.currency }).format(Math.round(cents) / 100 || 0);
                    const cost = m.aiCostCents + m.serviceCostCents;
                    const left = balanceOf(m);
                    const cells = [
                        { label: T.income, def: T.def.income, value: fmt(m.incomeCents - m.refundCents), sub: [m.refundCents > 0 && T.refunded(fmt(m.refundCents)), m.appleSubscriptions > 0 && T.apple(m.appleSubscriptions)] },
                        { label: T.cost, def: T.def.cost, value: fmt(cost), sub: [m.internalCostCents > 0 && T.internalCost(fmt(m.internalCostCents))] },
                        { label: T.balance, def: T.def.balance, value: fmt(left), sub: [] },
                    ];
                    return (
                        <div key={site} className="grid grid-cols-3 gap-x-4 gap-y-3 py-6 first:pt-0 sm:grid-cols-[7.5rem_repeat(3,minmax(0,1fr))] sm:gap-x-8">
                            <h3 className="col-span-3 text-[15px] font-medium text-neutral-gray-dark sm:col-span-1 sm:pt-1">{T.sites[site]}</h3>
                            {cells.map(c => (
                                <div key={c.label}>
                                    <p className="text-sm text-neutral-gray-medium"><Explain text={c.def} note={note}>{c.label}</Explain></p>
                                    <p className="mt-1.5 text-lg font-semibold sm:text-2xl tabular-nums text-ink">{c.value}</p>
                                    {c.sub.filter(Boolean).map(t => <p key={String(t)} className="mt-1 text-xs text-neutral-gray-medium">{t}</p>)}
                                </div>
                            ))}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
