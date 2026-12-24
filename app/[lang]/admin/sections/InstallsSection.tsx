'use client';

import { useState } from 'react';
import { Monitor } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AdminInstall } from '@/lib/admin-users';
import { useAdminSite } from '../AdminWorkspace';
import { LoadState } from '../LoadState';
import { T } from '../text';
import { EmptyState, Notice, SectionHeader, TableShell, TD, TD_NUM, TH, TH_RIGHT, TR } from '../ui';
import { useAdminData } from '../useAdminData';

const PAGE = 50;
const I = T.installs;

export function InstallsSection() {
    const { fetch, site } = useAdminSite();
    const { data, error, reload } = useAdminData<{ installs: AdminInstall[] }>('/api/admin/installs');
    const [internal, setInternal] = useState(false);
    const [limit, setLimit] = useState(PAGE);
    const [busy, setBusy] = useState('');
    const [failed, setFailed] = useState(false);
    if (!data) return <LoadState error={error} onRetry={reload} />;
    const rows = data.installs.filter(i => i.internal === internal);
    const mark = async (i: AdminInstall) => {
        setBusy(i.id);
        const ok = await fetch('/api/admin/marks', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'install', id: i.id, internal: !i.internal }),
        }).then(r => r.ok, () => false);
        setFailed(!ok);
        if (ok) await reload();
        setBusy('');
    };
    return (
        <>
            <SectionHeader title={I.title} description={I.description} />
            {site === 'intl' && <Notice>{T.stats.intlPaused}</Notice>}
            <div className="flex gap-x-5">
                {[false, true].map(v => (
                    <button key={String(v)} type="button" aria-pressed={internal === v} onClick={() => { setInternal(v); setLimit(PAGE); }}
                        className={`h-11 text-sm ${internal === v ? 'font-semibold text-king-forest' : 'text-neutral-gray-medium hover:text-ink'}`}>
                        {v ? I.internal : I.real} <span className="tabular-nums">{data.installs.filter(i => i.internal === v).length}</span>
                    </button>
                ))}
            </div>
            {failed && <Notice tone="danger">{T.users.markFailed}</Notice>}
            {rows.length === 0 ? <EmptyState icon={Monitor} title={I.none} /> : (
                <TableShell>
                    <thead><tr>
                        <th className={TH}>{I.computer}</th><th className={TH}>{I.version}</th><th className={TH}>{I.first}</th><th className={TH}>{I.last}</th><th className={TH_RIGHT}>{I.days}</th><th className={TH_RIGHT}>{T.users.kind}</th>
                    </tr></thead>
                    <tbody>{rows.slice(0, limit).map(i => (
                        <tr key={i.id} className={TR}>
                            <td className={TD}>{I.platforms.find(([prefix]) => i.platform.startsWith(prefix))?.[1] ?? i.platform}<span className="block font-mono text-xs text-neutral-gray-medium">{i.id.slice(0, 8)}</span></td>
                            <td className={TD}>{i.auto ? T.users.auto[i.auto] : i.version}</td>
                            <td className={`${TD} whitespace-nowrap`}>{i.firstDay}</td><td className={`${TD} whitespace-nowrap`}>{i.lastDay}</td><td className={TD_NUM}>{i.days}</td>
                            <td className={`${TD} text-right`}><Button variant="outline" size="sm" disabled={busy === i.id} onClick={() => mark(i)}>{i.internal ? T.users.unmark : T.users.mark}</Button></td>
                        </tr>
                    ))}</tbody>
                </TableShell>
            )}
            {rows.length > limit && <div><Button variant="outline" onClick={() => setLimit(limit + PAGE)}>{T.users.moreRows(rows.length - limit)}</Button></div>}
        </>
    );
}
