'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Locale, LOCALE_META } from '@/i18n-config';
import { Button } from '@/components/ui/button';
import { Wallet } from 'lucide-react';
import { RechargeDialog } from './RechargeDialog';
import { SELLS_TOP_UP } from '@/lib/features';
import { amountMinor } from '@/lib/top-up';
import { formatSiteAmount, siteConfig } from '@/lib/site-config';
import { fillAmounts, shortAmount } from '@/lib/saas-pricing';
import type { ServicePrices } from '@/lib/service-prices';
import type { SubscriptionSnapshot } from '@/lib/subscription';

const PAGE_SIZE = 10;

interface LedgerEntry {
    id: number;
    ts: string;
    kind: 'recharge' | 'ai_alloc' | 'purchase' | 'earning' | 'adjust' | 'gift' | 'expire' | 'service_spend';
    note?: 'searchPriceCorrection' | 'backgroundModelRefund';
    amountCents: number;
    balanceAfterCents: number;
    subscriptionCents?: number;
    debtCents?: number;
    settling?: boolean;
}

interface WalletData {
    balanceCents: number;
    subscription?: SubscriptionSnapshot;
    /** 一个总数，内部分两类：充值来的不过期可退，奖励来的有有效期 */
    breakdown?: {
        totalCents: number;
        topupCents: number;
        rewardCents: number;
        freeCents: number;
        freeGrantedCents: number;
        nextExpiry: { at: string; amountCents: number } | null;
    };
    /** W21-post: sub-cent AI charges carried until they reach a cent (intl, per-request settlement on) */
    aiCarryAmount?: number;
    circleFirm?: {
        code: string;
        country: string;
        name: string;
        suffix: string;
        marginMultiplier: number;
        freeDeepseekCents: number;
        deepseekRemainingCents: number;
    };
    bqtQingtian?: {
        isBqtLawyer: true;
        monthKey: string;
        monthlyCoins: number;
        remainingCoins: number;
        remainingCents: number;
        centsPerCoin: number;
        creditsPerCoin: number;
    };
    billingLine?: 'bqt' | 'circle' | 'standard';
    /** 包晴天律师（积分通道开着）：会员状态与积分折算，契约见 lib/bqt-account.ts */
    bqtMember?: {
        points: string;
        cents: number;
        outstandingCents: number;
        failedCount: number;
        centsPerPoint: number;
        levelCode: 'LIGHT' | 'GROWTH' | null;
        status: 'ACTIVE' | 'EXPIRED';
        aiWorkbench: boolean;
        expireAt: string | null;
        fetchedAt: string;
        rechargeAllowed: false;
    } | null;
    total: number;
    entries: LedgerEntry[];
}

// 金额一律按**本站币种**格式化。formatSiteAmount 自带负号前置处理
// （流水有负数，输出 -$12.00 而不是 $-12.00）。
const formatYuan = formatSiteAmount;

export function WalletSection({ lang, dict, prices, paymentClosed }: {
    lang: Locale;
    dict: any;
    prices: ServicePrices;
    /** 不能在网页上付款的账户：代替充值按钮和金额的一句 */
    paymentClosed?: ReactNode;
}) {
    const t = dict.accountPage;
    const router = useRouter();
    const [data, setData] = useState<WalletData | null>(null);
    const [page, setPage] = useState(0);
    const [error, setError] = useState(false);
    const [rechargeOpen, setRechargeOpen] = useState(false);
    const [rechargeUnits, setRechargeUnits] = useState<string>();
    const [redeemCode, setRedeemCode] = useState('');
    const [redeemMsg, setRedeemMsg] = useState('');
    const [redeeming, setRedeeming] = useState(false);
    const [savingSubscription, setSavingSubscription] = useState(false);
    const [subscriptionError, setSubscriptionError] = useState('');

    const load = useCallback(async (pageIndex: number) => {
        try {
            const res = await fetch(
                `/api/account/wallet?limit=${PAGE_SIZE}&offset=${pageIndex * PAGE_SIZE}`
            );
            if (!res.ok) throw new Error('load failed');
            setData(await res.json());
            setError(false);
        } catch {
            setError(true);
        }
    }, []);

    useEffect(() => {
        load(page);
    }, [load, page]);

    // Support ?recharge=1 deep links from client/CTA banners without keeping the flag in URL history.
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('recharge') !== '1') return;
        params.delete('recharge');
        // 点「同意」后接着充值时带着原来的金额
        const amount = params.get('amount') ?? '';
        params.delete('amount');
        if (amountMinor(amount) !== null) setRechargeUnits(amount);
        const qs = params.toString();
        window.history.replaceState(
            null,
            '',
            window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash
        );
        if (SELLS_TOP_UP) setRechargeOpen(true);
    }, []);

    // 兄弟卡片扣款后广播此事件，钱包余额与流水随之刷新
    useEffect(() => {
        const onChanged = () => {
            setPage(0);
            load(0);
        };
        window.addEventListener('awd:wallet-changed', onChanged);
        return () => window.removeEventListener('awd:wallet-changed', onChanged);
    }, [load]);

    // 兑换码：成功后刷新余额与流水（recharge 类会新增一行 kind=recharge）
    const redeem = async () => {
        setRedeemMsg('');
        setRedeeming(true);
        try {
            const res = await fetch('/api/account/redeem', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: redeemCode.trim() }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
                setRedeemMsg(t.redeemErrors[d.error] ?? t.redeemFailed);
                return;
            }
            setRedeemCode('');
            if (d.kind === 'circle_firm') {
                setRedeemMsg(
                    t.circleFirmBound
                        .replace('{firm}', d.firmName ?? '')
                        .replace('{suffix}', d.suffix ?? '')
                        .replace('{amount}', formatYuan(d.amountCents ?? 0))
                );
                router.refresh();
            } else {
                setRedeemMsg(
                    d.kind === 'recharge'
                        ? `${t.redeemSuccess} ${formatYuan(d.amountCents)}`
                        : `${t.redeemSuccessFeature} ${d.feature}`
                );
            }
            setPage(0);
            load(0);
        } catch {
            // 网络失败不清空输入框：兑换可能已成功，让用户刷新页面确认后再重试
            setRedeemMsg(t.redeemFailed);
        } finally {
            setRedeeming(false);
        }
    };

    const setFallback = async (enabled: boolean) => {
        setSavingSubscription(true);
        setSubscriptionError('');
        try {
            const response = await fetch('/api/account/subscription', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ walletFallbackEnabled: enabled }),
            });
            if (!response.ok) throw new Error('sync failed');
        } catch {
            setSubscriptionError(t.quotaSyncFailed);
        } finally {
            await load(page);
            setSavingSubscription(false);
        }
    };
    const dateLocale = LOCALE_META[lang].bcp47;

    const totalPages = data ? Math.max(Math.ceil(data.total / PAGE_SIZE), 1) : 1;
    const tb = t.bqtMember;
    const bqt = data?.bqtMember;

    return (
        <div className="bg-white border border-neutral-gray-light rounded-xl p-6 md:p-8 shadow-sm mb-10">
            <div className="flex flex-col md:flex-row md:items-center gap-4 mb-6">
                <div className="flex items-center gap-3 flex-1">
                    <Wallet className="w-5 h-5 text-king-forest" strokeWidth={1.75} />
                    <h2 className="text-xl font-semibold text-neutral-dark-bg">{t.walletTitle}</h2>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-4 md:flex-col md:flex-nowrap md:items-end md:gap-3">
                    <div className="min-w-0 grow basis-44 text-start md:basis-auto md:text-end">
                        <p className="text-xs text-neutral-gray-medium">{t.balanceLabel}</p>
                        <p className="break-words [overflow-wrap:anywhere] text-2xl font-bold text-king-forest">
                            <bdi dir="ltr">{data ? formatYuan(data.balanceCents) : '—'}</bdi>
                        </p>
                        {/* 新用户先看到送的那笔：送了多少、还剩多少、先用哪笔；用完整块消失 */}
                        {!!data?.breakdown?.freeCents && (
                            <>
                                <p className="mt-1 text-sm font-medium text-king-forest">{fillAmounts(t.freeLeft, { total: shortAmount(data.breakdown.freeGrantedCents), left: shortAmount(data.breakdown.freeCents) })}</p>
                                <p className="mt-0.5 text-xs text-neutral-gray-dark">{t.freeFirst}</p>
                            </>
                        )}
                        {data?.breakdown?.nextExpiry && (
                            <details className="mt-1 text-[11px] leading-relaxed text-neutral-gray-medium">
                                <summary className="cursor-pointer">{t.creditExpiry}</summary>
                                {t.rewardPortion.replace('{amount}', formatYuan(data.breakdown.rewardCents))}
                                {' · '}
                                {t.nextExpiry
                                    .replace('{amount}', formatYuan(data.breakdown.nextExpiry.amountCents))
                                    .replace('{date}', new Date(data.breakdown.nextExpiry.at).toLocaleDateString(dateLocale))}
                            </details>
                        )}
                    </div>
                    {paymentClosed ? <div className="max-w-xs md:text-end">{paymentClosed}</div> : SELLS_TOP_UP && <Button
                        onClick={() => setRechargeOpen(true)}
                        className="bg-king-forest hover:bg-king-forest/90 font-bold"
                    >
                        {t.recharge}
                    </Button>}
                </div>
            </div>

            {bqt && (
                <section className="mb-6 rounded-xl border border-king-mint bg-king-mint/10 p-5" aria-label={tb.title}>
                    <h3 className="font-semibold text-king-forest">{tb.title}</h3>
                        <>
                            <p className="mt-1.5 text-sm text-neutral-dark-bg">
                                {tb.levelLabel}: {bqt.levelCode ? tb.levels[bqt.levelCode] : tb.levels.none}
                                {' · '}
                                {tb.statusLabel}: {tb.statuses[bqt.status]}
                                {' · '}
                                {bqt.expireAt
                                    ? tb.expires.replace('{date}', new Date(bqt.expireAt).toLocaleDateString(dateLocale, { timeZone: 'Asia/Shanghai' }))
                                    : tb.noExpiry}
                            </p>
                            <p className="mt-2 text-base font-bold text-neutral-dark-bg">
                                {tb.points.replace('{points}', bqt.points)}
                                {' ≈ '}
                                {tb.credits.replace('{amount}', formatYuan(bqt.cents))}
                            </p>
                            {bqt.outstandingCents > 0 && (
                                <p className="mt-1 text-sm text-neutral-gray-dark">{tb.outstanding.replace('{amount}', formatYuan(bqt.outstandingCents))}</p>
                            )}
                            {bqt.failedCount > 0 && (
                                <p role="alert" className="mt-1 text-sm text-red-700">{tb.failed.replace('{count}', String(bqt.failedCount))}</p>
                            )}
                            {data?.subscription?.source === 'bqt' && (
                                <p className="mt-1 text-sm text-king-forest">{tb.proRights}</p>
                            )}
                            {/* 会员有效且开了 AI 工作台才扣积分；否则：有积分 → 引导去包晴天开会员，没积分 → 引导本站充值 */}
                            {bqt.status === 'ACTIVE' && bqt.aiWorkbench ? (
                                <p className="mt-1 text-sm text-neutral-gray-dark">{tb.priorityHint}</p>
                            ) : Number(bqt.points) > 0 ? (
                                <p role="note" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{tb.renewHint.replace('{points}', bqt.points)}</p>
                            ) : (
                                <p className="mt-1 text-sm text-neutral-gray-dark">{tb.walletHint}</p>
                            )}
                            <p className="mt-2 text-xs text-neutral-gray-medium">
                                {tb.fetchedAt.replace('{time}', new Date(bqt.fetchedAt).toLocaleString(dateLocale))}
                            </p>
                        </>
                </section>
            )}

            {data?.circleFirm && (
                <section className="mb-6 rounded-xl border border-king-forest/20 bg-king-forest/5 p-5" aria-label={t.circleFirmBadge}>
                    <h3 className="font-semibold text-king-forest">{t.circleFirmBadge}</h3>
                    <p className="mt-1.5 text-sm text-neutral-dark-bg">
                        {t.circleFirmDesc
                            .replace('{firm}', data.circleFirm.name)
                            .replace('{suffix}', data.circleFirm.suffix)
                            .replace('{deepseekBalance}', formatYuan(data.circleFirm.deepseekRemainingCents))}
                    </p>
                </section>
            )}

            {data?.bqtQingtian?.isBqtLawyer && (
                <section className="mb-6 rounded-xl border border-king-mint bg-king-mint/10 p-5" aria-label={t.qingtianTitle}>
                    <h3 className="font-semibold text-king-forest">{t.qingtianTitle}</h3>
                    <p className="mt-1.5 text-base font-bold text-neutral-dark-bg">
                        {t.qingtianBalance
                            .replace('{remaining}', String(data.bqtQingtian.remainingCoins))
                            .replace('{monthly}', String(data.bqtQingtian.monthlyCoins))}
                    </p>
                    <p className="mt-1 text-xs text-neutral-gray-medium">
                        {t.qingtianRatioHint.replace('{creditsPerCoin}', String(data.bqtQingtian.creditsPerCoin))}
                    </p>
                </section>
            )}

            {data?.subscription?.active && data.subscription.source !== 'bqt' && (
                <section className="mb-6 rounded-xl border border-king-forest/20 bg-king-forest/5 p-5" aria-label={t.proAllowanceTitle}>
                    <h3 className="font-semibold text-king-forest">{t.proAllowanceTitle}</h3>
                    <p className="mt-2 text-sm">{t.proPeriodUsedLabel.replace('{cap}', formatYuan(data.subscription.monthlyLimitCents))}: {formatYuan(data.subscription.monthlyUsedCents)}</p>
                    <p className="mt-1 text-sm">{t.proWeekUsedLabel.replace('{cap}', formatYuan(data.subscription.weeklyLimitCents))}: {formatYuan(data.subscription.weeklyUsedCents)}</p>
                    <p className="mt-1 text-sm">{t.proAvailableNowLabel.replace('{avail}', formatYuan(data.subscription.availableCents))}</p>
                    <p className="mt-2 text-xs text-neutral-gray-medium">{t.proNextWeeklyResetLabel.replace('{date}', data.subscription.weeklyEnd ? new Date(data.subscription.weeklyEnd).toLocaleString(dateLocale) : '—')} · {t.proPeriodEndsLabel.replace('{date}', data.subscription.periodEnd ? new Date(data.subscription.periodEnd).toLocaleString(dateLocale) : '—')}</p>
                    <p className="mt-2 text-xs text-neutral-gray-medium">{t.proAllowanceNote}</p>

                </section>
            )}

            {/* 没有 Pro 时这个开关没有意义：不显示，已存的设置不动 */}
            {data?.subscription?.active && data.subscription.source !== 'bqt' && <div className="mb-6">
                    <label className="mt-4 flex items-start gap-2 text-sm">
                        <input type="checkbox" checked={data.subscription.walletFallbackEnabled} disabled={savingSubscription} onChange={e => setFallback(e.target.checked)} className="mt-1" />
                        <span>{t.proFallbackToggleLabel}</span>
                    </label>
                    {subscriptionError && <p role="alert" className="mt-2 text-sm text-red-700">{subscriptionError}</p>}
            </div>}

            {/* 兑换码：与充值同属「余额来源」，放在流水之上；先收起，让新用户先看到余额、赠额和充值 */}
            <details className="mb-6 border-b border-neutral-gray-light pb-6">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm text-king-forest underline underline-offset-4 [&::-webkit-details-marker]:hidden">{t.redeemAsk}</summary>
                <div className="flex flex-wrap items-center gap-3 mt-2">
                    <input
                        aria-label={t.redeemTitle}
                        value={redeemCode}
                        onChange={e => setRedeemCode(e.target.value)}
                        placeholder={t.redeemPlaceholder}
                        className="h-11 min-w-0 w-full sm:w-64 max-w-full rounded-lg border border-neutral-gray-light bg-white px-3 text-sm font-mono text-neutral-gray-dark"
                    />
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!redeemCode.trim() || redeeming}
                        onClick={redeem}
                        className="border-king-forest text-king-forest"
                    >
                        {t.redeem}
                    </Button>
                    {redeemMsg && <span className="text-sm text-neutral-gray-dark">{redeemMsg}</span>}
                </div>
            </details>

            <h3 className="text-sm font-semibold text-neutral-gray-dark mb-3">{t.ledgerTitle}</h3>
            {typeof data?.aiCarryAmount === 'number' && (
                <p className="text-xs text-neutral-gray-medium mb-3">
                    {t.aiCarryLine.replaceAll('{unit}', formatSiteAmount(1)).replace('{amount}', data.aiCarryAmount.toLocaleString(dateLocale, { style: 'currency', currency: siteConfig.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 4, maximumFractionDigits: 4 }))}
                </p>
            )}
            {error ? (
                <p className="text-sm text-neutral-gray-medium py-6 text-center">{t.loadFailed}</p>
            ) : !data || data.entries.length === 0 ? (
                <p className="text-sm text-neutral-gray-medium py-6 text-center">{t.ledgerEmpty}</p>
            ) : (
                <>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b-2 border-neutral-gray-light text-neutral-gray-medium">
                                    {/* 手机上只有两列：时间放在类型下面，余额放在金额下面 */}
                                    <th className="hidden py-2 pe-4 text-start font-medium sm:table-cell">{t.colTime}</th>
                                    <th className="py-2 pe-3 text-start font-medium sm:pe-4">{t.colKind}</th>
                                    <th className="py-2 text-end font-medium sm:pe-4">{t.colAmount}<span className="block text-xs font-normal sm:hidden">{t.colBalance}</span></th>
                                    <th className="hidden py-2 text-end font-medium sm:table-cell">{t.colBalance}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.entries.map(entry => (
                                    <tr key={entry.id} className="border-b border-neutral-gray-light/60">
                                        <td className="hidden py-2.5 pe-4 text-neutral-gray-dark whitespace-nowrap sm:table-cell">
                                            {new Date(entry.ts).toLocaleString(dateLocale)}
                                        </td>
                                        <td className="py-2.5 pe-3 text-neutral-gray-dark [overflow-wrap:anywhere] sm:pe-4">
                                            <span className={entry.settling ? 'me-2' : undefined}>{entry.note ? t[entry.note] : t.kinds[entry.kind] ?? entry.kind}</span>
                                            {entry.settling && (
                                                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                                                    {t.ledgerSettling}
                                                </span>
                                            )}
                                            {!!entry.subscriptionCents && <span className="block text-xs text-neutral-gray-medium">{t.subscriptionAllowanceEntryLabel}: {formatYuan(entry.subscriptionCents)}</span>}
                                            {!!entry.debtCents && <span className="block text-xs text-neutral-gray-medium">{t.ledgerRecordedAsDebt.replace('{amount}', formatYuan(entry.debtCents))}</span>}
                                            <span className="block text-xs text-neutral-gray-medium sm:hidden">{new Date(entry.ts).toLocaleString(dateLocale)}</span>
                                        </td>
                                        <td
                                            className={`py-2.5 text-end font-mono whitespace-nowrap sm:pe-4 ${
                                                entry.amountCents > 0 ? 'text-king-forest' : 'text-neutral-dark-bg'
                                            }`}
                                        >
                                            {/* 阿拉伯语页面里正负号也要在金额前面 */}
                                            <bdi dir="ltr">{entry.amountCents > 0 ? '+' : ''}{formatYuan(entry.amountCents)}</bdi>
                                            <span className="block text-xs text-neutral-gray-medium sm:hidden"><bdi dir="ltr">{formatYuan(entry.balanceAfterCents)}</bdi></span>
                                        </td>
                                        <td className="hidden py-2.5 text-end font-mono whitespace-nowrap text-neutral-gray-medium sm:table-cell">
                                            <bdi dir="ltr">{formatYuan(entry.balanceAfterCents)}</bdi>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {totalPages > 1 && (
                        <div className="flex flex-wrap items-center justify-end gap-3 mt-4">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page === 0}
                                onClick={() => setPage(p => Math.max(p - 1, 0))}
                            >
                                {t.prevPage}
                            </Button>
                            <span className="text-xs text-neutral-gray-medium font-mono">
                                {page + 1} / {totalPages}
                            </span>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page + 1 >= totalPages}
                                onClick={() => setPage(p => p + 1)}
                            >
                                {t.nextPage}
                            </Button>
                        </div>
                    )}
                </>
            )}

            <RechargeDialog lang={lang} prices={prices}
                open={rechargeOpen}
                initialUnits={rechargeUnits}
                paymentClosed={paymentClosed}
                onOpenChange={setRechargeOpen}
                dict={dict}
                onPaid={() => {
                    setPage(0);
                    load(0);
                }}
            />
        </div>
    );
}
