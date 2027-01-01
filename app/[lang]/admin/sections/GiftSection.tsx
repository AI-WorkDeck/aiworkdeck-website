'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loadFailure } from '../adminApi';
import { useAdminSite } from '../AdminWorkspace';
import { LoadState } from '../LoadState';
import { EmptyState, Field, Notice, Panel, SectionHeader, Skeleton, StatusDot, TableShell, TableSkeleton, Thead, TD, TH, TH_RIGHT, TR, type Tone } from '../ui';

interface GiftCodeView {
    code: string;
    kind: 'recharge' | 'entitlement';
    amountCents: number | null;
    feature: string | null;
    note: string | null;
    createdAt: string;
    status: 'available' | 'redeemed' | 'revoked';
    redeemedBy: string | null;
    redeemedAt: string | null;
}

interface GiftData {
    codes: GiftCodeView[];
    stats: { total: number; available: number; redeemed: number; revoked: number };
    /** codes 只有最新这么多行；stats 是全表口径 */
    pageLimit: number;
    features: Array<{ key: string; name: string }>;
}

const GIFT_STATUS: Record<GiftCodeView['status'], { tone: Tone; label: string }> = {
    available: { tone: 'ok', label: '未核销' },
    redeemed: { tone: 'muted', label: '已核销' },
    revoked: { tone: 'danger', label: '已撤销' },
};

export function GiftSection() {
    const { fetch, config, copy, locale, needLogin } = useAdminSite();
    const fmtYuan = (cents: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: config.currency }).format(cents / 100);
    const [loadError, setLoadError] = useState('');
    const [busy, setBusy] = useState('');
    const [gift, setGift] = useState<GiftData | null>(null);
    const [giftKind, setGiftKind] = useState<'recharge' | 'entitlement'>('recharge');
    const [giftCount, setGiftCount] = useState('10');
    const [giftAmount, setGiftAmount] = useState('50');
    const [giftFeature, setGiftFeature] = useState('');
    const [giftNote, setGiftNote] = useState('');
    const [giftMsg, setGiftMsg] = useState('');
    const [giftBatch, setGiftBatch] = useState<string[]>([]);

    const loadGift = useCallback(async () => {
        setLoadError('');
        const res = await fetch('/api/admin/gift-codes').catch(() => null);
        if (res?.status === 401) return needLogin();
        if (!res?.ok) return setLoadError(res ? await loadFailure(res, copy) : copy.networkError);
        const d: GiftData = await res.json();
        setGift(d);
        setGiftFeature(prev => prev || d.features[0]?.key || '');
    }, []);

    useEffect(() => {
        loadGift();
    }, [loadGift]);

    // 兑换码生成：recharge 类等于凭空造钱，必须二次确认；生成结果只在本次响应里出现，
    // 列表页之后也能看到码本身（未核销的码没有保密价值上的必要遮挡，运营要能补发）。
    const generateGift = async () => {
        setGiftMsg('');
        setGiftBatch([]);
        const count = Number(giftCount);
        if (!Number.isInteger(count) || count < 1 || count > 200) {
            setGiftMsg('数量需为 1 到 200 之间的整数');
            return;
        }
        const body: Record<string, unknown> = { count, kind: giftKind, note: giftNote.trim() };
        let summary: string;
        if (giftKind === 'recharge') {
            const cents = Math.round(Number(giftAmount) * 100);
            if (!Number.isInteger(cents) || cents < 1 || cents > 1000000) {
                setGiftMsg(copy.giftRange.replace('{unit}', config.currency));
                return;
            }
            body.amountCents = cents;
            summary = `${count} 枚充值码，每枚面额 ${fmtYuan(cents)}`;
        } else {
            if (!giftFeature.trim()) {
                setGiftMsg('请选择或填写权益名');
                return;
            }
            body.feature = giftFeature.trim();
            summary = `${count} 枚权益码，权益 ${giftFeature.trim()}`;
        }
        if (!window.confirm(`确认生成 ${summary}？生成后可单独撤销未核销的码。`)) return;
        setBusy('gift-generate');
        try {
            const res = await fetch('/api/admin/gift-codes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
                setGiftMsg(d.message || '生成失败');
                return;
            }
            setGiftBatch(d.codes);
            setGiftMsg(`已生成 ${d.codes.length} 枚`);
            loadGift();
        } catch {
            // 请求本身失败时码可能已经生成，让运营刷新确认，不要暗示「没生成」
            setGiftMsg('请求失败，请刷新列表确认是否已生成，避免重复生成');
        } finally {
            setBusy('');
        }
    };

    const revokeGift = async (code: string) => {
        if (!window.confirm(`确认撤销 ${code}？撤销后不可再兑换，且无法恢复。`)) return;
        setGiftMsg('');
        setBusy(`gift-${code}`);
        try {
            const res = await fetch('/api/admin/gift-codes', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
                setGiftMsg(d.message || '撤销失败');
                return;
            }
            loadGift();
        } catch {
            setGiftMsg('请求失败，请刷新列表确认撤销是否生效');
        } finally {
            setBusy('');
        }
    };

    // 导出为文本：一行一码，交给运营贴进微信/邮件
    const exportGiftBatch = (codes: string[], filename: string) => {
        const blob = new Blob([codes.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    };

    // 导出未核销码走服务端全量端点：列表本身有分页，按当页过滤会漏发剩下的码
    const exportAvailableGift = async () => {
        setGiftMsg('');
        setBusy('gift-export');
        try {
            const res = await fetch('/api/admin/gift-codes?export=available');
            const d = await res.json().catch(() => ({}));
            if (!res.ok || !Array.isArray(d.codes)) {
                setGiftMsg('导出失败，请重试');
                return;
            }
            exportGiftBatch(d.codes, `gift-codes-available-${Date.now()}.txt`);
            setGiftMsg(`已导出 ${d.codes.length} 枚未核销码`);
        } catch {
            setGiftMsg('导出失败，请检查网络后重试');
        } finally {
            setBusy('');
        }
    };

    if (loadError && !gift) return <LoadState error={loadError} onRetry={loadGift} />;

    return (
        <>
            <SectionHeader
                title="兑换码"
                description="码格式 AWDG-XXXX-XXXX-XXXX，一码一次、核销后不可复用。与试用码（AWD-T- 前缀，离线解锁应用）是两回事，不要混发给用户。"
            />

            <Panel title="批量生成" description="单次最多 200 枚。充值码等于凭空造钱，生成前会二次确认。">
                <div className="flex flex-col gap-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        <Field label="类型">
                            <select
                                value={giftKind}
                                onChange={e => setGiftKind(e.target.value as 'recharge' | 'entitlement')}
                                className="h-10 rounded-lg border border-neutral-gray-light bg-white px-3 text-sm text-neutral-gray-dark focus:outline-none focus:ring-2 focus:ring-king-mint"
                            >
                                <option value="recharge">充值（入钱包余额）</option>
                                <option value="entitlement">权益（直接发功能解锁）</option>
                            </select>
                        </Field>
                        <Field label="数量">
                            <Input
                                value={giftCount}
                                onChange={e => setGiftCount(e.target.value)}
                                placeholder="10"
                                className="bg-white text-neutral-gray-dark font-mono"
                            />
                        </Field>
                        {giftKind === 'recharge' ? (
                            <Field label={copy.giftLabel.replace('{unit}', config.currency)}>
                                <Input
                                    value={giftAmount}
                                    onChange={e => setGiftAmount(e.target.value)}
                                    placeholder="50"
                                    className="bg-white text-neutral-gray-dark font-mono"
                                />
                            </Field>
                        ) : (
                            <Field
                                label="权益"
                                hint="也可填 skill:<id> 或 plugin:<id> 赠送付费条目。赠送不产生购买记录、不给创作者分成，成本由平台承担。"
                            >
                                <Input
                                    value={giftFeature}
                                    onChange={e => setGiftFeature(e.target.value)}
                                    list="gift-feature-options"
                                    placeholder="clipboard.unlimited"
                                    className="bg-white text-neutral-gray-dark font-mono"
                                />
                                <datalist id="gift-feature-options">
                                    {(gift?.features ?? []).map(f => (
                                        <option key={f.key} value={f.key}>
                                            {f.name}
                                        </option>
                                    ))}
                                </datalist>
                            </Field>
                        )}
                        <Field label="备注">
                            <Input
                                value={giftNote}
                                onChange={e => setGiftNote(e.target.value)}
                                placeholder="用途说明，如「2026 春季线下沙龙」"
                                className="bg-white text-neutral-gray-dark"
                            />
                        </Field>
                    </div>
                    {giftMsg && <Notice>{giftMsg}</Notice>}
                    <div className="flex gap-3">
                        <Button onClick={generateGift} disabled={busy === 'gift-generate'} className="font-bold">
                            生成
                        </Button>
                        {giftBatch.length > 0 && (
                            <Button
                                variant="outline"
                                onClick={() => exportGiftBatch(giftBatch, `gift-codes-${Date.now()}.txt`)}
                                className="border-king-forest text-king-forest hover:bg-king-forest-lightest"
                            >
                                导出本批为文本
                            </Button>
                        )}
                    </div>
                    {giftBatch.length > 0 && (
                        <pre className="text-xs font-mono text-neutral-gray-dark bg-neutral-gray-pale rounded-lg p-4 max-h-64 overflow-y-auto">
                            {giftBatch.join('\n')}
                        </pre>
                    )}
                </div>
            </Panel>

            <Panel padded={false}>
                <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-neutral-gray-light/70">
                    <div className="text-sm text-neutral-gray-medium">
                        {gift ? (
                            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                <span className="font-mono tabular-nums text-neutral-gray-dark">
                                    共 {gift.stats.total} 枚
                                </span>
                                <StatusDot tone="ok">未核销 {gift.stats.available}</StatusDot>
                                <StatusDot tone="muted">已核销 {gift.stats.redeemed}</StatusDot>
                                <StatusDot tone="danger">已撤销 {gift.stats.revoked}</StatusDot>
                            </p>
                        ) : (
                            <Skeleton className="h-3.5 w-48" />
                        )}
                        {gift && gift.stats.total > gift.codes.length && (
                            <p className="mt-1.5 text-xs">
                                下表只显示最新 {gift.codes.length} 枚；导出按钮取的是全部未核销码，不受此限制。
                            </p>
                        )}
                    </div>
                    {gift && gift.stats.available > 0 && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={exportAvailableGift}
                            disabled={busy === 'gift-export'}
                            className="border-neutral-gray-light bg-white text-neutral-gray-dark"
                        >
                            导出全部未核销码
                        </Button>
                    )}
                </div>
                {!gift ? (
                    <TableSkeleton rows={4} cols={5} />
                ) : gift.codes.length === 0 ? (
                    <EmptyState icon={Ticket} title="还没有生成过兑换码" hint="用上面的表单批量生成，导出后分发给运营。" />
                ) : (
                    <TableShell>
                        <Thead>
                            <tr>
                                <th className={TH}>兑换码</th>
                                <th className={TH}>内容</th>
                                <th className={TH}>备注</th>
                                <th className={TH}>状态</th>
                                <th className={TH}>核销人</th>
                                <th className={TH}>生成时间</th>
                                <th className={TH_RIGHT}>操作</th>
                            </tr>
                        </Thead>
                        <tbody>
                            {gift.codes.map(c => (
                                <tr key={c.code} className={TR}>
                                    <td className={`${TD} font-mono text-neutral-dark-bg whitespace-nowrap`}>
                                        {c.code}
                                    </td>
                                    <td className={TD}>
                                        {c.kind === 'recharge'
                                            ? `充值 ${c.amountCents != null ? fmtYuan(c.amountCents) : '—'}`
                                            : `权益 ${c.feature ?? '—'}`}
                                    </td>
                                    <td className={`${TD} text-neutral-gray-medium`}>{c.note || '—'}</td>
                                    <td className={TD}>
                                        <StatusDot tone={GIFT_STATUS[c.status].tone}>
                                            {GIFT_STATUS[c.status].label}
                                        </StatusDot>
                                    </td>
                                    <td className={`${TD} font-mono`}>
                                        {c.redeemedBy ?? '—'}
                                        {c.redeemedAt && (
                                            <span className="block text-[11px] text-neutral-gray-medium font-sans mt-0.5">
                                                {new Date(c.redeemedAt).toLocaleString('zh-CN')}
                                            </span>
                                        )}
                                    </td>
                                    <td className={`${TD} text-neutral-gray-medium whitespace-nowrap`}>
                                        {new Date(c.createdAt).toLocaleString('zh-CN')}
                                    </td>
                                    <td className={`${TD} text-right`}>
                                        {c.status === 'available' && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => revokeGift(c.code)}
                                                disabled={busy === `gift-${c.code}`}
                                                className="border-neutral-gray-light bg-white text-neutral-gray-dark hover:text-red-600 hover:border-red-200"
                                            >
                                                撤销
                                            </Button>
                                        )}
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
