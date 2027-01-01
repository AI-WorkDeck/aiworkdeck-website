'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AdminUser, AdminVersions } from '@/lib/admin-users';
import { useAdminSite } from '../AdminWorkspace';
import { Explain } from '../Explain';
import { LoadState } from '../LoadState';
import { T } from '../text';
import { EmptyState, Notice, TableShell, TD, TD_NUM, TH, TH_RIGHT, TR } from '../ui';
import { useAdminData } from '../useAdminData';

type SortKey = 'lastWorkDay' | 'activeDays' | 'costCents' | 'registeredAt' | 'version';
type Show = 'real' | 'internal' | 'check' | 'all';
const PAGE = 50;
const DEVICES = 3;
const NO_VERSION = 'none';
const U = T.users;

const hasVersion = (u: AdminUser, version: string) => version === NO_VERSION ? !u.devices.length : u.devices.some(d => d.version === version);

export function UsersSection({ toCheck = false }: { toCheck?: boolean }) {
    const { fetch, readonly } = useAdminSite();
    const { data, error, reload } = useAdminData<{ currency: string; days: number; users: AdminUser[]; versions?: AdminVersions | null }>('/api/admin/users');
    const [query, setQuery] = useState('');
    const [show, setShow] = useState<Show>(toCheck ? 'check' : 'real');
    const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: 'lastWorkDay', down: true });
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [group, setGroup] = useState('');
    const [groupFilter, setGroupFilter] = useState('');
    const [version, setVersion] = useState('');
    const [limit, setLimit] = useState(PAGE);
    const [contacts, setContacts] = useState<Record<string, { email: string; phone: string }>>({});
    const [busy, setBusy] = useState('');
    const [failed, setFailed] = useState('');

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        const value = (u: AdminUser) => (sort.key === 'version' ? u.devices?.[0]?.seenAt : u[sort.key]) ?? '';
        return (data?.users ?? [])
            .filter(u => show === 'all' || (show === 'check' ? u.suggested : show === 'internal' ? u.internal : !u.internal))
            .filter(u => !groupFilter || u.group === groupFilter)
            .filter(u => !version || !data?.versions || hasVersion(u, version))
            .filter(u => !q || [u.username, u.displayName, u.email, u.phone].some(v => v.toLowerCase().includes(q)))
            .sort((a, b) => {
                const [x, y] = [value(a), value(b)];
                return (x === y ? (a.registeredAt < b.registeredAt ? 1 : -1) : x < y ? 1 : -1) * (sort.down ? 1 : -1);
            });
    }, [data, query, show, sort, groupFilter, version]);

    if (!data) return <LoadState error={error} onRetry={reload} />;

    const mark = async (u: AdminUser, internal: boolean) => {
        setBusy(u.id);
        setFailed('');
        const ok = await fetch('/api/admin/marks', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'account', id: u.id, internal }),
        }).then(r => r.ok, () => false);
        if (ok) await reload(); else setFailed(U.markFailed);
        setBusy('');
    };
    const applyGroup = async (name: string) => {
        setBusy('group');
        setFailed('');
        const ok = await fetch('/api/admin/groups', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [...picked], name }),
        }).then(r => r.ok, () => false);
        if (ok) { await reload(); setPicked(new Set()); setGroup(''); } else setFailed(U.groupFailed);
        setBusy('');
    };
    const groups = [...new Set(data.users.flatMap(u => u.group ?? []))].sort();
    // 选中的组没有人了：回到全部账号，否则列表是空的，也没有选择框可以改回来
    if (groupFilter && !groups.includes(groupFilter)) setGroupFilter('');
    // 本站不记录版本，或另一站还没有更新到这一版时没有 versions：不显示版本列、小结和筛选
    const { versions } = data;
    const versionList = versions ? [...new Set(data.users.flatMap(u => u.devices.map(d => d.version)))].sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) : [];
    if (version && version !== NO_VERSION && !versionList.includes(version)) setVersion('');
    const shown = rows.slice(0, limit);
    const allPicked = shown.length > 0 && shown.every(u => picked.has(u.id));
    const reveal = async (u: AdminUser) => {
        setFailed('');
        const res = await fetch(`/api/admin/users/${u.id}`).catch(() => null);
        if (!res?.ok) return setFailed(U.contactFailed);
        const contact = await res.json();
        setContacts(prev => ({ ...prev, [u.id]: contact }));
    };
    const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: data.currency });
    const day = (iso: string) => new Date(iso).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' });
    const count = (s: Show) => data.users.filter(u => s === 'check' ? u.suggested : s === 'internal' ? u.internal : s === 'real' ? !u.internal : true).length;
    const heading = (key: SortKey, label: string, right = false, def?: string) => (
        <th className={right ? TH_RIGHT : TH} aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : 'none'}>
            <button type="button" className="inline-flex min-h-8 whitespace-nowrap items-center gap-1 hover:text-ink" title={def} onClick={() => setSort({ key, down: sort.key === key ? !sort.down : true })}>
                {label}
                {sort.key === key && (sort.down ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
            </button>
        </th>
    );

    return (
        <>
            {versions && (
                <p className="text-sm leading-relaxed tabular-nums text-neutral-gray-dark">
                    <span className="font-medium text-ink">{U.aiPeople(versions.days, versions.people)}</span>
                    {versions.people > 0 && `：${[...versions.by.map(v => U.versionPeople(v.version, v.old, v.people)), ...(versions.unknown ? [`${U.noVersion} ${versions.unknown} 人`] : [])].join('，')}`}
                    {`。${U.published(versions.published)}。`}
                </p>
            )}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={U.search} aria-label={U.search} className="w-full bg-white sm:w-72" />
                <div role="group" aria-label={U.show} className="flex flex-wrap gap-x-5">
                    {(['real', 'check', 'internal', 'all'] as const).map(s => (s !== 'check' || count('check') > 0) && (
                        <button key={s} type="button" aria-pressed={show === s} onClick={() => { setShow(s); setLimit(PAGE); setPicked(new Set()); }}
                            className={`h-11 text-sm ${show === s ? 'font-semibold text-king-forest' : 'text-neutral-gray-medium hover:text-ink'}`}>
                            {U.filters[s]} <span className="tabular-nums">{count(s)}</span>
                        </button>
                    ))}
                </div>
            </div>
            {groups.length > 0 && (
                <select value={groupFilter} onChange={e => { setGroupFilter(e.target.value); setPicked(new Set()); }} aria-label={U.allGroups} className="h-10 self-start rounded-lg border border-neutral-gray-light bg-white px-3 text-sm text-neutral-gray-dark">
                    <option value="">{U.allGroups}</option>
                    {groups.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
            )}
            {versions && (
                <select value={version} onChange={e => { setVersion(e.target.value); setLimit(PAGE); setPicked(new Set()); }} aria-label={U.allVersions} className="h-10 self-start rounded-lg border border-neutral-gray-light bg-white px-3 text-sm text-neutral-gray-dark">
                    <option value="">{U.allVersions}</option>
                    {versionList.map(v => <option key={v} value={v}>{v}</option>)}
                    <option value={NO_VERSION}>{U.noVersion}</option>
                </select>
            )}
            {picked.size > 0 && (
                <form onSubmit={e => { e.preventDefault(); if (group.trim()) applyGroup(group.trim()); }} className="sticky top-20 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-neutral-gray-light bg-white px-4 py-3">
                    <span className="text-sm font-medium tabular-nums text-ink">{U.selected(picked.size)}</span>
                    <Input value={group} onChange={e => setGroup(e.target.value)} maxLength={20} list="account-groups" placeholder={U.groupName} aria-label={U.groupName} className="w-48 bg-white" />
                    <datalist id="account-groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
                    <Button type="submit" size="sm" disabled={busy === 'group' || !group.trim()}>{U.join}</Button>
                    <Button type="button" size="sm" variant="outline" disabled={busy === 'group'} onClick={() => applyGroup('')}>{U.leave}</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(new Set())}>{U.clear}</Button>
                </form>
            )}
            {show === 'check' && <p className="text-sm text-neutral-gray-dark">{U.checkHint}</p>}
            {failed && <Notice tone="danger">{failed}</Notice>}
            {rows.length === 0 ? <EmptyState icon={Users} title={U.none} /> : (
                <TableShell>
                    <thead>
                        <tr>
                            <th className={`${TH} w-10 !pe-0`}><input type="checkbox" aria-label={U.selectAll} className="h-4 w-4 accent-king-forest" checked={allPicked}
                                onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map(u => u.id)))} /></th>
                            <th className={`${TH} min-w-24`}>{U.name}</th>
                            {versions && heading('version', U.version, false, U.versionDef)}
                            <th className={TH}>{U.contact}</th>
                            {heading('lastWorkDay', U.lastWork, false, U.lastWorkDef)}
                            {heading('activeDays', U.activeDays(data.days), true)}
                            {heading('costCents', U.cost, true, U.costDef(data.days))}
                            {heading('registeredAt', U.registered)}
                            <th className={TH_RIGHT}>{U.kind}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {shown.map(u => {
                            const c = contacts[u.id];
                            const reason = u.auto ? U.auto[u.auto] : u.suggested ? U.suggested[u.suggested] : '';
                            return (
                                <tr key={u.id} className={TR}>
                                    <td className={`${TD} w-10 !pe-0`}><input type="checkbox" aria-label={U.select(u.displayName)} className="h-4 w-4 accent-king-forest" checked={picked.has(u.id)}
                                        onChange={() => setPicked(prev => { const next = new Set(prev); if (!next.delete(u.id)) next.add(u.id); return next; })} /></td>
                                    <td className={TD}><span className="font-medium text-ink">{u.displayName}</span><span className="block whitespace-nowrap text-xs text-neutral-gray-medium">{u.username}{u.group && ` · ${u.group}`}</span></td>
                                    {versions && (
                                        <td className={`${TD} whitespace-nowrap`}>
                                            {!u.devices.length && <span className="text-neutral-gray-medium">{U.noVersion}</span>}
                                            {u.devices.slice(0, DEVICES).map((d, i) => (
                                                <span key={i} className="block">
                                                    <span className="font-mono tabular-nums">{d.version}</span>
                                                    {d.old && <span className="ms-1.5 rounded border border-neutral-gray-light px-1 text-xs">{U.old}</span>}
                                                    <span className="ms-2 text-xs text-neutral-gray-medium">{[d.os && (new Map(T.installs.platforms).get(d.os) ?? d.os), day(d.seenAt)].filter(Boolean).join(' · ')}</span>
                                                </span>
                                            ))}
                                            {u.devices.length > DEVICES && <span className="block text-xs text-neutral-gray-medium">{U.moreDevices(u.devices.length - DEVICES)}</span>}
                                        </td>
                                    )}
                                    <td className={`${TD} whitespace-nowrap`}>
                                        {!u.phone && !u.email ? '—' : c
                                            ? [c.phone, c.email].filter(Boolean).map(v => <span key={v} className="block select-all">{v}</span>)
                                            : readonly ? u.phone || u.email
                                            : <button type="button" onClick={() => reveal(u)} title={U.reveal} className="min-h-8 text-start hover:text-king-forest hover:underline">{u.phone || u.email}</button>}
                                    </td>
                                    <td className={`${TD} whitespace-nowrap`}>{u.lastWorkDay ? day(u.lastWorkDay) : <span className="text-neutral-gray-medium">{U.never}</span>}</td>
                                    <td className={TD_NUM}>{u.activeDays}</td>
                                    <td className={TD_NUM}>{money.format(u.costCents / 100)}</td>
                                    <td className={`${TD} whitespace-nowrap`}>{day(u.registeredAt)}<span className="block text-xs text-neutral-gray-medium">{U.lastLogin(u.lastLoginAt && day(u.lastLoginAt))}</span></td>
                                    <td className={`${TD} text-right`}>
                                        {reason && <span className="me-3 text-xs text-neutral-gray-medium">{reason}</span>}
                                        {u.suggested && <Button variant="ghost" size="sm" disabled={busy === u.id} onClick={() => mark(u, false)}>{U.isReal}</Button>}
                                        <Button variant="outline" size="sm" disabled={busy === u.id} onClick={() => mark(u, !u.internal)}>{u.internal ? U.unmark : U.mark}</Button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </TableShell>
            )}
            {rows.length > limit && <div><Button variant="outline" onClick={() => setLimit(limit + PAGE)}>{U.moreRows(rows.length - limit)}</Button></div>}
            <p className="text-sm text-neutral-gray-medium"><Explain text={U.markDef}>{U.markWhat}</Explain></p>
            {versions && <p className="text-sm text-neutral-gray-medium"><Explain text={U.versionNote}>{U.versionWhat}</Explain></p>}
        </>
    );
}
