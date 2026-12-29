'use client';

import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAdminSite } from '../AdminWorkspace';
import { EmptyState, Notice, Panel, SectionHeader, TableSkeleton } from '../ui';
import { useAdminData } from '../useAdminData';
import { LoadState } from '../LoadState';
import { AUTHOR_PERCENT } from '@/lib/features';

interface CommerceData {
    purchases: Array<{
        id: number;
        itemType: string;
        itemId: string;
        itemName: string;
        priceCents: number;
        creatorShareCents: number | null;
        platformShareCents: number | null;
        buyer: string;
        creator: string | null;
        createdAt: string;
    }>;
    earnings: Array<{
        creatorUserId: string;
        username: string;
        displayName: string;
        pendingCents: number;
        pendingCount: number;
        settledCents: number;
    }>;
    products: Array<{ key: string; name: string; priceCents: number; defaultPriceCents: number }>;
}

export function EarningsSection() {
    const { fetch, config, locale } = useAdminSite();
    const fmtYuan = (cents: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: config.currency }).format(cents / 100);
    const { data: commerce, error, reload: loadCommerce } = useAdminData<CommerceData>('/api/admin/commerce');
    const [busy, setBusy] = useState('');
    const [settleNotes, setSettleNotes] = useState<Record<string, string>>({});
    const [settleMsg, setSettleMsg] = useState('');

    // 收益结算：钱相关操作，二次确认 + settleNote 必填（转账凭证说明）
    const settleEarnings = async (creatorUserId: string, displayName: string, pendingCents: number) => {
        const note = (settleNotes[creatorUserId] || '').trim();
        setSettleMsg('');
        if (!note) {
            setSettleMsg('补结算需要填写说明（为什么会有历史欠账），再执行。');
            return;
        }
        if (
            !window.confirm(
                `确认给「${displayName}」补发 ${fmtYuan(pendingCents)} 的 Credits并标记已结算？\n说明：${note}`
            )
        ) {
            return;
        }
        setBusy(`settle-${creatorUserId}`);
        const res = await fetch('/api/admin/commerce', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ creatorUserId, settleNote: note }),
        });
        const d = await res.json().catch(() => ({}));
        setBusy('');
        if (!res.ok) {
            setSettleMsg(d.error === 'nothing_to_settle' ? '该创作者没有待结算收益' : '结算失败，请重试');
            return;
        }
        setSettleMsg(`已补发 ${d.settledCount} 笔，合计 ${fmtYuan(d.settledCents)} Credits`);
        setSettleNotes(prev => ({ ...prev, [creatorUserId]: '' }));
        loadCommerce();
    };

    if (error) return <LoadState error={error} onRetry={loadCommerce} />;

    return (
        <>
            <SectionHeader
                title="收益结算"
                description={`卖出后，作者马上得到 ${AUTHOR_PERCENT}% 的 Credits，不能提现，24 个月有效，不用人工打款。下面只用来对账；万一有以前没发的，会显示「待结算」，可以在这里补发，操作会留记录。`}
            />
            {settleMsg && <Notice>{settleMsg}</Notice>}
            {!commerce ? (
                <Panel padded={false}>
                    <TableSkeleton rows={3} cols={3} />
                </Panel>
            ) : commerce.earnings.length === 0 ? (
                <Panel padded={false}>
                    <EmptyState icon={Wallet} title="还没有创作者收益记录" hint="付费条目产生成交后，创作者分成会在这里聚合。" />
                </Panel>
            ) : (
                commerce.earnings.map(e => (
                    <Panel key={e.creatorUserId}>
                        <div className="flex flex-wrap items-center gap-4">
                            <div className="min-w-0 flex-1">
                                <p className="font-medium text-neutral-dark-bg">
                                    {e.displayName}
                                    <span className="ml-2 font-mono text-xs text-neutral-gray-medium">
                                        @{e.username}
                                    </span>
                                </p>
                                <p className="text-sm text-neutral-gray-medium mt-1">
                                    待结算{' '}
                                    <span className="font-mono tabular-nums font-bold text-king-forest">
                                        {fmtYuan(e.pendingCents)}
                                    </span>
                                    （{e.pendingCount} 笔） · 已结算{' '}
                                    <span className="font-mono tabular-nums">{fmtYuan(e.settledCents)}</span>
                                </p>
                            </div>
                            {e.pendingCents > 0 && (
                                <div className="flex items-center gap-2">
                                    <Input
                                        value={settleNotes[e.creatorUserId] ?? ''}
                                        onChange={ev =>
                                            setSettleNotes(prev => ({
                                                ...prev,
                                                [e.creatorUserId]: ev.target.value,
                                            }))
                                        }
                                        placeholder="为什么要补发"
                                        className="w-56 bg-white text-neutral-gray-dark"
                                    />
                                    <Button
                                        onClick={() =>
                                            settleEarnings(e.creatorUserId, e.displayName, e.pendingCents)
                                        }
                                        disabled={busy === `settle-${e.creatorUserId}`}
                                        className="font-bold"
                                    >
                                        补发
                                    </Button>
                                </div>
                            )}
                        </div>
                    </Panel>
                ))
            )}
        </>
    );
}
