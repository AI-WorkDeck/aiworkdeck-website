'use client';

import { useCallback, useEffect, useState } from 'react';
import { Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAdminSite } from './AdminWorkspace';
import { EmptyState, Notice, StatusDot, TableShell, TableSkeleton, Thead, TD, TH, TR } from './ui';

interface Item {
    id: number;
    ref: string;
    kind: 'payment' | 'usage';
    detail: Record<string, string | number | null>;
    createdAt: string;
    handledAt: string | null;
    note: string | null;
}

/** 账户注销之后又收到的付款、没能扣费的用量。钱没有入账到任何账户，要人工退款或核对。 */
export function ClosedPayments() {
    const { fetch, locale } = useAdminSite();
    const [items, setItems] = useState<Item[] | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(0);

    const load = useCallback(async () => {
        setError('');
        try {
            const res = await fetch('/api/admin/closed-payments');
            if (!res.ok) throw new Error();
            setItems((await res.json()).items ?? []);
        } catch {
            setItems([]);
            setError('清单暂时读不到，稍后重试');
        }
    }, [fetch]);

    useEffect(() => { void load(); }, [load]);

    const handle = async (item: Item) => {
        const note = window.prompt('怎么处理的？（例如：已原路退款，退款单号）', '');
        if (note === null) return;
        setBusy(item.id);
        try {
            const res = await fetch('/api/admin/closed-payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, note }) });
            if (!res.ok) setError('没有标记成功，刷新后再试');
        } catch {
            setError('没有标记成功，刷新后再试');
        }
        setBusy(0);
        void load();
    };

    return (
        <div className="space-y-4">
            <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => void load()} className="gap-1.5">
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />刷新
                </Button>
            </div>
            {error && <Notice tone="danger">{error}</Notice>}
            {items === null ? <TableSkeleton /> : items.length === 0 ? <EmptyState icon={Inbox} title="没有要处理的" /> : (
                <TableShell>
                    <Thead><tr><th className={TH}>时间</th><th className={TH}>类型</th><th className={TH}>编号与详情</th><th className={TH}>状态</th></tr></Thead>
                    <tbody>
                        {items.map(item => (
                            <tr key={item.id} className={TR}>
                                <td className={`${TD} whitespace-nowrap`}>{new Date(item.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                                <td className={`${TD} whitespace-nowrap`}>{item.kind === 'payment' ? '注销后付款' : '用量没扣费'}</td>
                                <td className={TD}>
                                    <p className="font-mono text-xs text-neutral-dark-bg">{item.ref}</p>
                                    <p className="mt-1 break-all text-xs text-neutral-gray-medium">
                                        {Object.entries(item.detail).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                                    </p>
                                </td>
                                <td className={TD}>
                                    {item.handledAt ? <StatusDot tone="ok">{item.note || '已处理'}</StatusDot> : (
                                        <Button size="sm" disabled={busy === item.id} onClick={() => void handle(item)}>标为已处理</Button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </TableShell>
            )}
        </div>
    );
}
