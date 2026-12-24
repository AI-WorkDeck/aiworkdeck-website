'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAdminSite } from '../AdminWorkspace';
import { ConfigStatus, Field, Notice, Panel, SectionHeader, Skeleton } from '../ui';
import { LoadState } from '../LoadState';

interface Overview {
    ai: {
        provider?: string;
        configured: boolean;
        keyMasked: string;
        model: string;
        keySource: string;
        exchangeRate: number;
        marginMultiplier: number;
        fx: FxAdminView;
    };
}

/** 汇率三级裁决的后台视图（dev-board#853），字段见 lib/ai-config.ts getExchangeRateAdminView */
interface FxAdminView {
    rate: number;
    source: 'live' | 'manual' | 'default';
    updatedAt: string | null;
    mode: 'auto' | 'manual';
    provider: string | null;
    asOf: string | null;
    liveEnabled: boolean;
    defaultRate: number;
    manualRate: number | null;
    live: { rate: number; sourceName: string; asOf: string | null; fetchedAt: string } | null;
    lastAttemptAt: string | null;
    lastRejected: { rate: number; source: string; reason: 'out_of_range' | 'jump'; at: string } | null;
}

const FX_SOURCE_LABEL: Record<FxAdminView['source'], string> = { live: '即时', manual: '手动', default: '站点默认值' };

interface AiPool {
    provisioningConfigured: boolean;
    encryptionConfigured: boolean;
    allocatedLimitUsd: number;
    credits: { totalCreditsUsd: number; totalUsageUsd: number; remainingUsd: number } | null;
    creditsError?: boolean;
    accounts?: {
        currentAccount: string | null;
        retiredAccount: string | null;
        activeKeys: { account: string | null; role: string; count: number }[];
        pendingRetiredKeys: number;
    };
}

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

export function AiSection() {
    const bailianManaged = useAdminSite().copy.bailianManaged;
    const { fetch, config, copy, locale } = useAdminSite();
    const fmtYuan = (cents: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: config.currency }).format(cents / 100);
    const [loadError, setLoadError] = useState('');
    const [data, setData] = useState<Overview | null>(null);
    const [busy, setBusy] = useState('');
    const [aiKey, setAiKey] = useState('');
    const [aiModel, setAiModel] = useState('');
    const [aiRate, setAiRate] = useState('');
    const [aiRateMode, setAiRateMode] = useState<'auto' | 'manual'>('auto');
    const [aiMargin, setAiMargin] = useState('');
    const [aiMsg, setAiMsg] = useState('');
    const [pool, setPool] = useState<AiPool | null>(null);
    const [commerce, setCommerce] = useState<CommerceData | null>(null);
    const [productPrices, setProductPrices] = useState<Record<string, string>>({});
    const [priceMsg, setPriceMsg] = useState('');

    const loadCommerce = useCallback(async () => {
        const res = await fetch('/api/admin/commerce');
        if (!res.ok) {
            setCommerce(null);
            return;
        }
        const d: CommerceData = await res.json();
        setCommerce(d);
        setProductPrices(Object.fromEntries(d.products.map(p => [p.key, (p.priceCents / 100).toFixed(2)])));
    }, []);

    const load = useCallback(async () => {
        setLoadError('');
        try {
            const res = await fetch('/api/admin/overview');
            if (res.status === 401) {
                setData(null);
                return;
            }
            if (!res.ok) {
                setData(null);
                setLoadError(res.status === 503 ? copy.notConnected : copy.unavailable);
                return;
            }
            const d = await res.json();
            setData(d);
            setAiModel(d.ai.model);
            // 输入框只承载「手动值」，不回填生效值：旧后台把生效值回填进来、保存时再原样写回，
            // 这正是线上文件里那个 7.3 的来历（dev-board#853）
            setAiRate(d.ai.fx?.manualRate != null ? String(d.ai.fx.manualRate) : '');
            setAiRateMode(d.ai.fx?.mode === 'manual' ? 'manual' : 'auto');
            setAiMargin(String(d.ai.marginMultiplier ?? ''));
        } catch { setData(null); setLoadError(copy.networkError); }
    }, []);

    // 额度池要外呼 OpenRouter，单独取
    useEffect(() => {
        load();
        loadCommerce();
        fetch('/api/admin/ai')
            .then(res => (res.ok ? res.json() : null))
            .then(setPool)
            .catch(() => setPool(null));
    }, []);

    const saveAi = async () => {
        setAiMsg('');
        setBusy('ai');
        const body: any = data?.ai.provider === 'bailian' ? {} : { model: aiModel };
        if (aiKey.trim()) body.apiKey = aiKey.trim();
        if (data?.ai.fx?.liveEnabled) {
            body.exchangeRateMode = aiRateMode;
            if (aiRateMode === 'manual' && aiRate.trim()) body.exchangeRate = Number(aiRate);
        }
        if (aiMargin.trim()) body.marginMultiplier = Number(aiMargin);
        const res = await fetch('/api/admin/ai', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const d = await res.json().catch(() => ({}));
        setBusy('');
        if (!res.ok) {
            const errMap: Record<string, string> = {
                invalid_key_format: '密钥格式不对（应以 sk-or- 开头）',
                invalid_exchange_rate: '汇率需在 0.5 到 100 之间',
                invalid_exchange_rate_mode: '汇率来源只能是自动或手动',
                manual_rate_required: '切到手动前先填一个手动汇率',
                invalid_margin: '毛利乘数需在 1 到 10 之间（低于 1 是亏本卖）',
            };
            setAiMsg(errMap[d.error] || '保存失败');
            return;
        }
        setAiKey('');
        setAiMsg('已保存');
        load();
    };

    const testAi = async () => {
        setAiMsg('测试中…');
        setBusy('ai');
        const res = await fetch('/api/admin/ai', { method: 'POST' });
        const d = await res.json().catch(() => ({}));
        setBusy('');
        if (!res.ok) {
            setAiMsg(`测试失败：${d.status || ''} ${d.detail || d.error || ''}`);
            return;
        }
        setAiMsg(`连通正常（${d.model} 回复：${d.reply}）`);
    };

    // 商品定价（feature SKU）：走 /api/admin/ai 的 featurePrices，与 AI 配置同一存储
    const saveProductPrices = async () => {
        setPriceMsg('');
        const featurePrices: Record<string, number> = {};
        for (const [key, value] of Object.entries(productPrices)) {
            const cents = Math.round(Number(value) * 100);
            if (!Number.isInteger(cents) || cents < 1 || cents > 199900) {
                setPriceMsg(copy.priceRange.replace('{unit}', config.currency));
                return;
            }
            featurePrices[key] = cents;
        }
        setBusy('product-prices');
        const res = await fetch('/api/admin/ai', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ featurePrices }),
        });
        setBusy('');
        if (!res.ok) {
            setPriceMsg('保存失败');
            return;
        }
        setPriceMsg('已保存');
        loadCommerce();
    };

    if (!data) return <LoadState error={loadError} onRetry={load} />;

    return (
        <>
            <SectionHeader
                title="AI 与定价"
                description="平台 AI 通道的额度池、站内 AI 辅助的模型配置，以及桌面端功能解锁 SKU 的售价。"
            />

            {/* AI 额度池（PR-W2）：主账户 credits 是所有 provisioned key 的共享池 */}
            {data.ai.provider === 'bailian' ? <Notice>{bailianManaged}</Notice> : <Panel
                title="AI 额度池"
                description="用户额度以 OpenRouter 子 Key 的 limit 形式下发，实际消耗都从主账户扣。"
            >
                {!pool ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {[0, 1, 2].map(i => (
                            <Skeleton key={i} className="h-20 rounded-lg" />
                        ))}
                    </div>
                ) : (
                    <div className="flex flex-col gap-5">
                        <div className="divide-y divide-neutral-gray-light/70 border-y border-neutral-gray-light/70">
                            <ConfigStatus
                                ok={pool.provisioningConfigured}
                                label="Management Key（OPENROUTER_PROVISIONING_KEY）"
                                detail={
                                    <>
                                        用来给每个用户签发独立子 Key 的「供应密钥」，
                                        <strong className="font-medium text-neutral-gray-dark">
                                            与下面对话用的 OpenRouter API Key 不是同一把
                                        </strong>
                                        ，需在 OpenRouter 后台的 Provisioning Keys 页单独创建。它只从服务器环境变量读取，
                                        不能在本页面填写：改完 <code className="font-mono">.env.local</code> 后执行{' '}
                                        <code className="font-mono">pm2 restart aiworkdeck-website --update-env</code> 才生效。
                                    </>
                                }
                            />
                            <ConfigStatus
                                ok={pool.encryptionConfigured}
                                label="加密密钥（AWD_KEY_ENCRYPTION_SECRET）"
                                detail="用于加密落库的用户子 Key，缺失时额度签发功能整体不可用。"
                            />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="bg-neutral-gray-pale/70 rounded-lg px-4 py-3.5">
                                <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-neutral-gray-medium">
                                    主账户余额
                                </p>
                                <p className="text-xl font-bold text-neutral-dark-bg font-mono tabular-nums mt-1.5">
                                    {pool.credits
                                        ? `$${pool.credits.remainingUsd.toFixed(2)}`
                                        : pool.creditsError
                                          ? '查询失败'
                                          : '—'}
                                </p>
                            </div>
                            <div className="bg-neutral-gray-pale/70 rounded-lg px-4 py-3.5">
                                <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-neutral-gray-medium">
                                    已分配 limit 总和
                                </p>
                                <p className="text-xl font-bold text-neutral-dark-bg font-mono tabular-nums mt-1.5">
                                    ${pool.allocatedLimitUsd.toFixed(2)}
                                </p>
                            </div>
                            <div className="bg-neutral-gray-pale/70 rounded-lg px-4 py-3.5">
                                <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-neutral-gray-medium">
                                    差值（余额 − 已分配）
                                </p>
                                <p className="text-xl font-bold text-neutral-dark-bg font-mono tabular-nums mt-1.5">
                                    {pool.credits
                                        ? `$${(pool.credits.remainingUsd - pool.allocatedLimitUsd).toFixed(2)}`
                                        : '—'}
                                </p>
                            </div>
                        </div>
                        {pool.accounts && (
                            <p className="text-xs text-neutral-gray-medium font-mono">
                                OpenRouter 账号：当前 {pool.accounts.currentAccount ?? '未配置'}
                                {pool.accounts.retiredAccount ? ` / 旧账号 ${pool.accounts.retiredAccount}` : ''}
                                {' · 有效 key '}
                                {pool.accounts.activeKeys.length
                                    ? pool.accounts.activeKeys.map(k => `${k.role}=${k.count}`).join('，')
                                    : '0'}
                                {` · 待回读的退役 key ${pool.accounts.pendingRetiredKeys}`}
                            </p>
                        )}
                        {pool.credits &&
                            pool.credits.remainingUsd - pool.allocatedLimitUsd <
                                pool.allocatedLimitUsd * 0.2 && (
                                <Notice tone="danger">
                                    分配总额已接近主账户余额：limit 是共享池口径，用户实际消耗时从主账户扣。请尽快在
                                    OpenRouter 充值或开启 Auto Top-Up，避免用户额度未用完但池子先枯。
                                </Notice>
                            )}
                    </div>
                )}
            </Panel>}

            {/* AI 配置 */}
            <Panel
                title="站内 AI 辅助"
                description={data.ai.provider === 'bailian' ? bailianManaged : '提交页「AI 帮写」用的对话通道，与上面的额度签发是两套凭据。'}
            >
                <div className="flex flex-col gap-5">
                    <div className="border-y border-neutral-gray-light/70 py-3">
                        <ConfigStatus
                            ok={data.ai.configured}
                            label={data.ai.provider === 'bailian' ? 'Bailian API Key' : 'OpenRouter API Key'}
                            okText={`已配置（${data.ai.keyMasked}，来源${
                                data.ai.keySource === 'env' ? '环境变量' : '后台保存'
                            }）`}
                            failText="未配置 —— 提交页 AI 辅助不可用"
                            detail={
                                data.ai.provider === 'bailian' ? bailianManaged : data.ai.keySource === 'env'
                                    ? '环境变量 OPENROUTER_API_KEY 优先于此处保存的密钥。'
                                    : undefined
                            }
                        />
                    </div>
                    {data.ai.provider !== 'bailian' && <Field label="OpenRouter API Key">
                        <Input
                            type="password"
                            value={aiKey}
                            onChange={e => setAiKey(e.target.value)}
                            placeholder="sk-or-…（留空则不修改）"
                            className="bg-white text-neutral-gray-dark font-mono"
                        />
                    </Field>}
                    <Field label="模型" hint={data.ai.provider === 'bailian' ? bailianManaged : 'OpenRouter 模型 ID；模型下线会导致 404，换个可用的即可。'}>
                        <Input
                            value={aiModel}
                            readOnly={data.ai.provider === 'bailian'}
                            onChange={e => setAiModel(e.target.value)}
                            placeholder="anthropic/claude-sonnet-4.5"
                            className="bg-white text-neutral-gray-dark font-mono"
                        />
                    </Field>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {data.ai.fx?.liveEnabled ? (
                            <>
                                <div className="sm:col-span-2 border-y border-neutral-gray-light/70 py-3 text-sm text-neutral-gray-dark leading-relaxed">
                                    <p>
                                        当前生效汇率
                                        <span className="ml-2 font-mono font-bold tabular-nums">{data.ai.fx.rate}</span>
                                        <span className="ml-2 text-neutral-gray-medium">
                                            来源：{FX_SOURCE_LABEL[data.ai.fx.source]}
                                            {data.ai.fx.updatedAt
                                                ? ` · 更新于 ${new Date(data.ai.fx.updatedAt).toLocaleString('zh-CN')}`
                                                : ''}
                                        </span>
                                    </p>
                                    <p className="text-xs text-neutral-gray-medium mt-1">
                                        {data.ai.fx.live
                                            ? `即时汇率 ${data.ai.fx.live.rate}，数据源：${data.ai.fx.live.sourceName}${
                                                  data.ai.fx.live.asOf ? `（${data.ai.fx.live.asOf}）` : ''
                                              }，取数于 ${new Date(data.ai.fx.live.fetchedAt).toLocaleString('zh-CN')}`
                                            : `尚未取到即时汇率，自动模式下暂用站点默认值 ${data.ai.fx.defaultRate}（首次读取会在后台去取，稍后刷新本页）`}
                                    </p>
                                    {data.ai.fx.lastRejected && (
                                        <p className="text-xs text-amber-800 mt-1">
                                            最近一次被拒的取数：{data.ai.fx.lastRejected.rate}（{data.ai.fx.lastRejected.source}，
                                            {data.ai.fx.lastRejected.reason === 'jump' ? '较上次有效值变动超过 5%' : '不在 5–10 区间内'}，
                                            {new Date(data.ai.fx.lastRejected.at).toLocaleString('zh-CN')}）。
                                            若真实汇率确已大幅变动，请切到手动。
                                        </p>
                                    )}
                                </div>
                                <Field label="汇率来源">
                                    <select
                                        value={aiRateMode}
                                        onChange={e => setAiRateMode(e.target.value as 'auto' | 'manual')}
                                        className="h-10 rounded-lg border border-neutral-gray-light bg-white px-3 text-sm text-neutral-gray-dark focus:outline-none focus:ring-2 focus:ring-king-mint"
                                    >
                                        <option value="auto">自动（跟随即时汇率，每 12 小时刷新）</option>
                                        <option value="manual">手动（以右侧数值为准）</option>
                                    </select>
                                </Field>
                                <Field label="手动汇率（CNY/USD）">
                                    <Input
                                        value={aiRate}
                                        onChange={e => setAiRate(e.target.value)}
                                        disabled={aiRateMode !== 'manual'}
                                        placeholder={String(data.ai.fx.defaultRate)}
                                        className="bg-white text-neutral-gray-dark font-mono disabled:opacity-60"
                                    />
                                </Field>
                            </>
                        ) : (
                            <p className="sm:col-span-2 text-sm text-neutral-gray-dark">
                                汇率恒为 1：本站本币即美元，不拉取即时汇率，也不接受手动覆盖。
                            </p>
                        )}
                        <Field label="毛利乘数">
                            <Input
                                value={aiMargin}
                                onChange={e => setAiMargin(e.target.value)}
                                placeholder="1.2"
                                className="bg-white text-neutral-gray-dark font-mono"
                            />
                        </Field>
                        <p className="sm:col-span-2 text-xs leading-relaxed text-neutral-gray-medium">
                            {copy.conversion.replace('{currency}', config.currency)}
                        </p>
                    </div>
                    {aiMsg && <Notice>{aiMsg}</Notice>}
                    <div className="flex gap-3">
                        <Button onClick={saveAi} disabled={busy === 'ai'} className="font-bold">
                            保存
                        </Button>
                        <Button
                            onClick={testAi}
                            disabled={busy === 'ai'}
                            variant="outline"
                            className="border-king-forest text-king-forest hover:bg-king-forest-lightest"
                        >
                            测试连通性
                        </Button>
                    </div>
                </div>
            </Panel>

            {/* 商品定价（PR-W3）：feature SKU 的一次性解锁价，存 data/ai-config.json 同机制 */}
            <Panel
                title="商品定价"
                description={copy.productDescription.replace('{unit}', config.currency)}
            >
                {!commerce ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {[0, 1, 2, 3].map(i => (
                            <Skeleton key={i} className="h-16 rounded-lg" />
                        ))}
                    </div>
                ) : (
                    <div className="flex flex-col gap-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {commerce.products.map(p => (
                                <Field
                                    key={p.key}
                                    label={p.name}
                                    suffix={p.key}
                                    hint={`默认 ${fmtYuan(p.defaultPriceCents)}`}
                                >
                                    <Input
                                        value={productPrices[p.key] ?? ''}
                                        onChange={e =>
                                            setProductPrices(prev => ({ ...prev, [p.key]: e.target.value }))
                                        }
                                        placeholder={(p.defaultPriceCents / 100).toFixed(2)}
                                        className="bg-white text-neutral-gray-dark font-mono"
                                    />
                                </Field>
                            ))}
                        </div>
                        {priceMsg && <Notice>{priceMsg}</Notice>}
                        <div>
                            <Button
                                onClick={saveProductPrices}
                                disabled={busy === 'product-prices'}
                                className="font-bold"
                            >
                                保存定价
                            </Button>
                        </div>
                    </div>
                )}
            </Panel>
        </>
    );
}
