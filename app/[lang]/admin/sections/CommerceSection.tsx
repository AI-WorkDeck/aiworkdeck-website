'use client';

import { Receipt } from 'lucide-react';
import { useAdminSite } from '../AdminWorkspace';
import { EmptyState, Panel, SectionHeader, TableShell, TableSkeleton, Thead, TD, TD_NUM, TH, TH_RIGHT, TR } from '../ui';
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

export function CommerceSection() {
    const { config, locale } = useAdminSite();
    const fmtYuan = (cents: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: config.currency }).format(cents / 100);
    const { data: commerce, error } = useAdminData<CommerceData>('/api/admin/commerce');
    if (error) return <LoadState error={error} />;

    return (
        <>
            <SectionHeader
                title="商品与购买"
                description={`最近 50 笔成交流水，含创作者与平台的${AUTHOR_PERCENT === 70 ? '七三' : ''}分成拆账。`}
            />
            <Panel padded={false}>
                {!commerce ? (
                    <TableSkeleton rows={5} cols={5} />
                ) : commerce.purchases.length === 0 ? (
                    <EmptyState icon={Receipt} title="还没有购买记录" hint="用户在广场或桌面端完成付费后，流水会出现在这里。" />
                ) : (
                    <TableShell>
                        <Thead>
                            <tr>
                                <th className={TH}>时间</th>
                                <th className={TH}>商品</th>
                                <th className={TH}>类型</th>
                                <th className={TH}>买家</th>
                                <th className={TH}>创作者</th>
                                <th className={TH_RIGHT}>成交价</th>
                                <th className={TH_RIGHT}>创作者分成</th>
                                <th className={TH_RIGHT}>平台分成</th>
                            </tr>
                        </Thead>
                        <tbody>
                            {commerce.purchases.map(p => (
                                <tr key={p.id} className={TR}>
                                    <td className={`${TD} text-neutral-gray-medium whitespace-nowrap`}>
                                        {new Date(p.createdAt).toLocaleString('zh-CN')}
                                    </td>
                                    <td className={TD}>
                                        <span className="font-medium text-neutral-dark-bg">{p.itemName}</span>
                                        <span className="block font-mono text-[11px] text-neutral-gray-medium mt-0.5">
                                            {p.itemId}
                                        </span>
                                    </td>
                                    <td className={TD}>
                                        {p.itemType === 'skill'
                                            ? 'Skill'
                                            : p.itemType === 'plugin'
                                              ? '插件'
                                              : '功能解锁'}
                                    </td>
                                    <td className={`${TD} font-mono`}>{p.buyer}</td>
                                    <td className={`${TD} font-mono`}>{p.creator ?? '—'}</td>
                                    <td className={`${TD_NUM} text-neutral-dark-bg font-medium`}>
                                        {fmtYuan(p.priceCents)}
                                    </td>
                                    <td className={TD_NUM}>
                                        {p.creatorShareCents ? fmtYuan(p.creatorShareCents) : '—'}
                                    </td>
                                    <td className={TD_NUM}>
                                        {p.platformShareCents != null ? fmtYuan(p.platformShareCents) : '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </TableShell>
                )}
            </Panel>
        </>
    );
}
