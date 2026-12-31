'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loadFailure } from '../adminApi';
import { useAdminSite } from '../AdminWorkspace';
import { LoadState } from '../LoadState';
import { ConfigStatus, Notice, Panel, SectionHeader, StatusDot, TableShell, TableSkeleton, Thead, TD, TD_NUM, TH, TH_RIGHT, TR } from '../ui';

interface PricingRowView {
    service: string;
    op: string;
    unit: string;
    costCentsPerUnit: number;
    marginMultiplier: number;
    creditsPerUnit: number;
    maxUnitsPerCall: number;
    enabled: boolean;
    exactPrice: boolean;
    vendorFenPerUnit: number | null;
    fxCnyPerUsd: number | null;
    fxAsOf: string | null;
    updatedAt: string;
}

interface PricingData {
    pricing: PricingRowView[];
    signupGrant: {
        amountCents: number;
        startAt: string | null;
        endAt: string | null;
        active: boolean;
        granted: { count: number; totalCents: number };
    };
}

/** 表单里一行的可改字段（全存字符串：输入框允许中间态，如刚删空的 "" 或 "1."） */
interface PricingDraft {
    cost: string;
    margin: string;
    maxUnits: string;
    enabled: boolean;
    exactPrice: boolean;
}

const SERVICE_NAME: Record<string, string> = {
    asr: '录音转文字', ocr: '文字识别', pkulaw: '查法规和案例', qichacha: '查企业', search: '联网搜索', tushare: '查证券数据', transfer: '手机和电脑互传',
};

const UNIT_LABEL: Record<string, string> = {
    minute: '分钟',
    page: '页',
    call: '次',
    kchar: '千字符',
    gb: 'GB',
};

/**
 * 派生单价：与服务端 `lib/gateway/pricing.ts` 的 `deriveCreditsPerUnit` **必须一致**。
 *
 * 不能直接 import 那个函数：它所在的模块连着 better-sqlite3，进不了浏览器包。
 * 这里抄一份的代价是可能漂移，所以 verify-gateway 有一条静态护栏钉住「这里也得是
 * Math.ceil」——改回 Math.round 会让后台显示的单价比实际扣的少一分，
 * 而调价的人只会相信自己屏幕上那个数。
 */
function derivedCredits(cost: number, margin: number, exact = false): number {
    // 精确单价不取整，累计到整分再扣；toFixed 只去掉浮点尾巴
    if (exact) return Number((cost * margin).toFixed(6));
    return Math.max(0, Math.ceil(cost * margin));
}

/** 毛利率 = (单价 − 成本) / 单价。单价为 0（如列音色）时无意义，回 null。 */
function grossMarginRate(cost: number, credits: number): number | null {
    if (credits <= 0) return null;
    return (credits - cost) / credits;
}

export function PricingSection() {
    const { fetch, config, copy, locale, needLogin } = useAdminSite();
    const fmtYuan = (cents: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: config.currency }).format(cents / 100);
    const [loadError, setLoadError] = useState('');
    const [busy, setBusy] = useState('');
    const [pricing, setPricing] = useState<PricingData | null>(null);
    const [pricingDrafts, setPricingDrafts] = useState<Record<string, PricingDraft>>({});
    const [pricingMsg, setPricingMsg] = useState('');

    const loadPricing = useCallback(async () => {
        setLoadError('');
        const res = await fetch('/api/admin/pricing').catch(() => null);
        if (res?.status === 401) return needLogin();
        if (!res?.ok) return setLoadError(res ? await loadFailure(res, copy) : copy.networkError);
        const d: PricingData = await res.json();
        setPricing(d);
        setPricingDrafts(
            Object.fromEntries(
                d.pricing.map(r => [
                    `${r.service}/${r.op}`,
                    {
                        cost: String(r.costCentsPerUnit),
                        margin: String(r.marginMultiplier),
                        maxUnits: String(r.maxUnitsPerCall),
                        enabled: r.enabled,
                        exactPrice: r.exactPrice,
                    },
                ])
            )
        );
    }, []);

    useEffect(() => {
        loadPricing();
    }, [loadPricing]);

    /**
     * 保存一行服务定价。**一行一存**，不做整表批量保存：定价是钱，
     * 一次点击改动八行的话，出错时说不清是哪一行、也没法只回滚那一行。
     */
    const savePricingRow = async (row: PricingRowView) => {
        const id = `${row.service}/${row.op}`;
        const draft = pricingDrafts[id];
        if (!draft) return;
        setPricingMsg('');
        const cost = Number(draft.cost);
        const margin = Number(draft.margin);
        const maxUnits = Number(draft.maxUnits);
        if (!Number.isFinite(cost) || cost < 0) {
            setPricingMsg(`${id}：成本需是不小于 0 的数字`);
            return;
        }
        if (!Number.isFinite(margin) || margin <= 0) {
            setPricingMsg(`${id}：加价率需大于 0`);
            return;
        }
        if (!Number.isInteger(maxUnits) || maxUnits <= 0) {
            setPricingMsg(`${id}：单次上限需是正整数`);
            return;
        }
        setBusy(`pricing-${id}`);
        const res = await fetch('/api/admin/pricing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: row.service,
                op: row.op,
                costCentsPerUnit: cost,
                marginMultiplier: margin,
                maxUnitsPerCall: maxUnits,
                enabled: draft.enabled,
                exactPrice: draft.exactPrice,
            }),
        });
        const d = await res.json().catch(() => ({}));
        setBusy('');
        if (!res.ok) {
            setPricingMsg(`${id} 保存失败${d.field ? `（${d.field} 不合法）` : ''}`);
            return;
        }
        setPricingMsg(`${id} 已保存：${derivedCredits(d.row.costCentsPerUnit, d.row.marginMultiplier, d.row.exactPrice)} 分/${UNIT_LABEL[d.row.unit] ?? d.row.unit}`);
        loadPricing();
    };

    if (loadError && !pricing) return <LoadState error={loadError} onRetry={loadPricing} />;

    return (
        <>
            <SectionHeader
                title="服务定价"
                description="录音转文字、文字识别、搜索、查企业等服务卖给用户的价格。保存后马上生效。"
            />

            {!pricing ? (
                <Panel padded={false}>
                    <TableSkeleton rows={6} cols={6} />
                </Panel>
            ) : (
                <>
                    <Panel
                        title="注册赠额"
                        description="新用户注册就得到的 Credits，24 个月有效，不能退现。金额和时间由技术同事在服务器上改。"
                    >
                        <div className="flex flex-col gap-5">
                            <div className="border-y border-neutral-gray-light/70 py-3">
                                <ConfigStatus
                                    ok={pricing.signupGrant.active}
                                    label="活动状态"
                                    okText="进行中，注册就发"
                                    failText={
                                        pricing.signupGrant.amountCents <= 0
                                            ? '没有开启'
                                            : '现在不在活动时间内，新注册不发'
                                    }
                                    detail={
                                        <>
                                            单笔 {fmtYuan(pricing.signupGrant.amountCents)}；时间{' '}
                                            {pricing.signupGrant.startAt
                                                ? new Date(pricing.signupGrant.startAt).toLocaleString('zh-CN')
                                                : '不限起'}{' '}
                                            至{' '}
                                            {pricing.signupGrant.endAt
                                                ? new Date(pricing.signupGrant.endAt).toLocaleString('zh-CN')
                                                : '不限止'}
                                            。一个账号只发一次。
                                        </>
                                    }
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div className="bg-neutral-gray-pale/70 rounded-lg px-4 py-3.5">
                                    <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-neutral-gray-medium">
                                        单笔金额
                                    </p>
                                    <p className="text-xl font-bold text-neutral-dark-bg font-mono tabular-nums mt-1.5">
                                        {fmtYuan(pricing.signupGrant.amountCents)}
                                    </p>
                                </div>
                                <div className="bg-neutral-gray-pale/70 rounded-lg px-4 py-3.5">
                                    <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-neutral-gray-medium">
                                        本次活动已发放
                                    </p>
                                    <p className="text-xl font-bold text-neutral-dark-bg font-mono tabular-nums mt-1.5">
                                        {pricing.signupGrant.granted.count} 笔
                                    </p>
                                </div>
                                <div className="bg-neutral-gray-pale/70 rounded-lg px-4 py-3.5">
                                    <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-neutral-gray-medium">
                                        已发放金额
                                    </p>
                                    <p className="text-xl font-bold text-neutral-dark-bg font-mono tabular-nums mt-1.5">
                                        {fmtYuan(pricing.signupGrant.granted.totalCents)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </Panel>

                    <Panel padded={false}>
                        <div className="[&_td]:px-3 [&_th]:px-3"><TableShell>
                            <Thead>
                                <tr>
                                    <th className={TH}>服务</th>
                                    <th className={TH_RIGHT}>进价（分）</th>
                                    <th className={TH_RIGHT}>加价率</th>
                                    <th className={TH_RIGHT}>单次上限</th>
                                    <th className={TH_RIGHT}>售价（分）</th>
                                    <th className={TH_RIGHT}>毛利率</th>
                                    <th className={TH}>开放</th>
                                    <th className={`${TH} whitespace-nowrap`}>不足一分</th>
                                    <th className={TH_RIGHT}>操作</th>
                                </tr>
                            </Thead>
                            <tbody>
                                {pricing.pricing.map(r => {
                                    const id = `${r.service}/${r.op}`;
                                    const draft = pricingDrafts[id];
                                    if (!draft) return null;
                                    const cost = Number(draft.cost);
                                    const margin = Number(draft.margin);
                                    const valid = Number.isFinite(cost) && Number.isFinite(margin) && cost >= 0 && margin > 0;
                                    // 派生单价与毛利率跟着输入实时走：调价的人当场看到「这个价我赚多少」，
                                    // 而不是保存完再回头算——按分取整之后，名义加价率和实际毛利常常不是一回事。
                                    const credits = valid ? derivedCredits(cost, margin, draft.exactPrice) : null;
                                    const rate = credits === null ? null : grossMarginRate(cost, credits);
                                    const dirty =
                                        String(r.costCentsPerUnit) !== draft.cost ||
                                        String(r.marginMultiplier) !== draft.margin ||
                                        String(r.maxUnitsPerCall) !== draft.maxUnits ||
                                        r.enabled !== draft.enabled ||
                                        r.exactPrice !== draft.exactPrice;
                                    const patch = (p: Partial<PricingDraft>) =>
                                        setPricingDrafts(prev => ({ ...prev, [id]: { ...prev[id], ...p } }));
                                    return (
                                        <tr key={id} className={TR}>
                                            <td className={TD}>
                                                <span className="font-medium text-neutral-dark-bg">{SERVICE_NAME[r.service] ?? r.service}</span>
                                                <span className="block font-mono text-[11px] text-neutral-gray-medium mt-0.5">
                                                    {r.service} {r.op === '*' ? '其余' : r.op} · 每{UNIT_LABEL[r.unit] ?? r.unit}
                                                </span>
                                                {r.fxCnyPerUsd !== null && (
                                                    <span className="block text-[11px] text-neutral-gray-medium mt-0.5">
                                                        人民币 {r.vendorFenPerUnit} 分 ÷ {r.fxCnyPerUsd}（{r.fxAsOf} 汇率）
                                                    </span>
                                                )}
                                            </td>
                                            <td className={TD_NUM}>
                                                <Input
                                                    value={draft.cost}
                                                    onChange={e => patch({ cost: e.target.value })}
                                                    className="w-24 ml-auto bg-white text-right text-neutral-gray-dark font-mono"
                                                />
                                            </td>
                                            <td className={TD_NUM}>
                                                <Input
                                                    value={draft.margin}
                                                    onChange={e => patch({ margin: e.target.value })}
                                                    className="w-20 ml-auto bg-white text-right text-neutral-gray-dark font-mono"
                                                />
                                            </td>
                                            <td className={TD_NUM}>
                                                <Input
                                                    value={draft.maxUnits}
                                                    onChange={e => patch({ maxUnits: e.target.value })}
                                                    className="w-20 ml-auto bg-white text-right text-neutral-gray-dark font-mono"
                                                />
                                            </td>
                                            <td className={TD_NUM}>
                                                <span className="font-bold text-neutral-dark-bg">
                                                    {credits ?? '—'}
                                                </span>
                                                {credits !== null && !draft.exactPrice && credits !== r.creditsPerUnit && (
                                                    <span className="block text-[11px] text-neutral-gray-medium mt-0.5">
                                                        原 {r.creditsPerUnit}
                                                    </span>
                                                )}
                                            </td>
                                            <td className={TD_NUM}>
                                                {rate === null ? (
                                                    <span className="text-neutral-gray-medium">—</span>
                                                ) : (
                                                    <span className={rate <= 0 ? 'text-red-600' : ''}>
                                                        {(rate * 100).toFixed(1)}%
                                                    </span>
                                                )}
                                            </td>
                                            <td className={TD}>
                                                <button
                                                    onClick={() => patch({ enabled: !draft.enabled })}
                                                    className="whitespace-nowrap text-sm"
                                                >
                                                    <StatusDot tone={draft.enabled ? 'ok' : 'muted'}>
                                                        {draft.enabled ? '开放' : '未开放'}
                                                    </StatusDot>
                                                </button>
                                            </td>
                                            <td className={TD}>
                                                <button
                                                    onClick={() => patch({ exactPrice: !draft.exactPrice })}
                                                    title="攒着算：不足一分的留到下次一起扣；算一分：每次都进到整分"
                                                    className="whitespace-nowrap text-sm"
                                                >
                                                    {draft.exactPrice ? '攒着算' : '算一分'}
                                                </button>
                                            </td>
                                            <td className={`${TD} text-right`}>
                                                <Button
                                                    size="sm"
                                                    onClick={() => savePricingRow(r)}
                                                    disabled={!dirty || !valid || busy === `pricing-${id}`}
                                                    className="font-bold"
                                                >
                                                    保存
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </TableShell></div>
                    </Panel>

                    {pricingMsg && <Notice>{pricingMsg}</Notice>}
                    <Notice tone="warn">
                        售价 = 进价 × 加价率。选「算一分」时每次进到整分，所以便宜的服务实际赚得比加价率多，以「毛利率」一列为准。
                    </Notice>
                </>
            )}
        </>
    );
}
