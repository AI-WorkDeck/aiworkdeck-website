'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { PRO_VALUES, proName, proPerks, proRenewal, proText, sentences, SITE_PRO_PRICE_MINOR, SITE_SAAS_PRICING } from '@/lib/saas-pricing';
import { PaneText } from '@/components/pricing/PaneText';
import { proCheckoutMode } from '@/lib/pro-purchase-flag';
import { goToTermsCard } from '@/lib/terms-required';
import { SERVICE_UNAVAILABLE } from '@/lib/api-result';
import { askPayment, latestOnly, watchPayment } from '@/lib/watch-payment';

/**
 * 个人 Pro 一键扫码下单（定价页 PricePanes 与账户页 SubscriptionSection 共用）。
 *
 * - 国内站（wxpay + PRO_PURCHASE_ENABLED）：点击后直接建单出微信 Native 二维码（一步直达）。
 * - 国际站（stripe + PRO_PURCHASE_ENABLED）：建单后跳转 Stripe Checkout，付完回到账户页确认（同一次性 30 天，非自动续费）。
 * - 默认优先请求 pro_monthly_intro（首 3 月特惠限次）；若服务端返回 409 intro_quota_exhausted，自动回落为 pro_monthly（正价）。
 * - 未登录（401）跳转 /[lang]/account?next=<currentPath>?checkout=pro，注册/登录后自动回跳并弹出扫码窗。
 * - PRO_PURCHASE_ENABLED=false 时按钮禁用并显示 comingSoon，不触发任何建单请求。
 */

export interface ProIntroOfferState {
    eligible: boolean;
    priceCents: number;
    standardPriceCents: number;
    totalMonths: number;
    usedMonths: number;
    remainingMonths: number;
}

/** dict.pricingPage.pro */
export interface ProTexts {
    title: string;
    perk2: string;
    trial: string;
    iphone: string;
    footnote: string;
    /** why the full price applies once the introductory months are used */
    introNote: string;
    checkout: {
        pay: string;
        creating: string;
        scan: string;
        qrHint: string;
        timeout: string;
        expired: string;
        expiredTitle: string;
        newCode: string;
        failed: string;
        serviceUnavailable: string;
        retry: string;
        close: string;
        terms: string;
        comingSoon?: string;
        /** 包晴天律师：Pro 权益随包晴天会员，到包晴天 App 续费 */
        bqtRenewHint?: string;
    };
}

/** dict.pricingPage.panes: the same lines as on the pricing page */
export type ProPaneTexts = Record<'days' | 'after' | 'aiUse' | 'weekly' | 'storage', string>;

/** offer: price and content, no order yet. The order is made by the pay button. */
type Step = 'offer' | 'creating' | 'pending' | 'error';
type ProSkuId = 'pro_monthly_intro' | 'pro_monthly';

export const OPEN_PRO_CHECKOUT_EVENT = 'awd:open-pro-checkout';

export function ProCheckout({
    lang,
    ctaLabel,
    pro,
    panes,
    buttonClassName,
    purchaseEnabled = false,
    bqtMember = false,
    introOffer,
}: {
    lang: string;
    ctaLabel: string;
    pro: ProTexts;
    panes: ProPaneTexts;
    /** 换掉触发按钮的外观（定价页的玻璃按钮）；不给就是全宽主按钮 */
    buttonClassName?: string;
    /** 服务端读 PRO_PURCHASE_ENABLED 后传入；缺省 false 以防漏传时误建单 */
    purchaseEnabled?: boolean;
    /** 包晴天律师（积分通道开着）：本站不卖 Pro，改为提示去包晴天 App 续费会员 */
    bqtMember?: boolean;
    /** 当前账号首 3 月 ¥9.9 资格；未传时默认按可选体验价发起，由服务端校验并按需回落正价 */
    introOffer?: ProIntroOfferState;
}) {
    const mode = proCheckoutMode(purchaseEnabled);
    const labels = pro.checkout;

    if (bqtMember) {
        return <p className="text-sm leading-relaxed text-neutral-gray-medium" data-pro-purchase="bqt">{labels.bqtRenewHint}</p>;
    }

    if (mode === 'coming-soon') {
        return buttonClassName ? (
            <button type="button" className={buttonClassName} disabled aria-disabled="true" data-pro-purchase="disabled">{labels.comingSoon ?? 'Coming soon'}</button>
        ) : (
            <Button
                variant="outline"
                className="w-full"
                disabled
                aria-disabled="true"
                data-pro-purchase="disabled"
            >
                {labels.comingSoon ?? 'Coming soon'}
            </Button>
        );
    }

    return <ProCheckoutModal lang={lang} ctaLabel={ctaLabel} pro={pro} panes={panes} buttonClassName={buttonClassName} introOffer={introOffer} />;
}

/** The intro price while the account may still have it and the brand has one. */
const firstSku = (offer?: ProIntroOfferState): ProSkuId =>
    (offer ? offer.eligible : SITE_PRO_PRICE_MINOR.proIntroMonthly !== undefined) ? 'pro_monthly_intro' : 'pro_monthly';

function ProCheckoutModal({
    lang,
    ctaLabel,
    pro,
    panes,
    buttonClassName,
    introOffer,
}: {
    lang: string;
    ctaLabel: string;
    pro: ProTexts;
    panes: ProPaneTexts;
    buttonClassName?: string;
    introOffer?: ProIntroOfferState;
}) {
    const router = useRouter();
    const labels = pro.checkout;
    const [open, setOpen] = useState(false);
    const [step, setStep] = useState<Step>('offer');
    const [activeSku, setActiveSku] = useState<ProSkuId>(
        firstSku(introOffer)
    );
    const [qrCode, setQrCode] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const nonce = useRef('');
    const [unconfirmed, setUnconfirmed] = useState(false);
    const [expired, setExpired] = useState(false);
    const stopWatching = useRef<(() => void) | null>(null);
    const [orders] = useState(latestOnly);

    const stopPolling = () => {
        stopWatching.current?.();
        stopWatching.current = null;
    };
    useEffect(() => {
        orders.enter();
        return () => { orders.leave(); stopPolling(); };
    }, [orders]);

    const skuAmount = (sku: ProSkuId) =>
        (sku === 'pro_monthly_intro' ? SITE_PRO_PRICE_MINOR.proIntroMonthly : SITE_PRO_PRICE_MINOR.proMonthly) ?? 0;

    const successUrl = (orderNo: string) =>
        `/${lang}/pricing/pro/success?order=${encodeURIComponent(orderNo)}`;

    const watch = (orderNo: string) => {
        stopPolling();
        stopWatching.current = watchPayment(async () => (await askPayment(orderNo)).status === 'paid', {
            quickTries: 90, keepWatching: true,
            onPaid: () => router.push(successUrl(orderNo)),
            onUnconfirmed: () => setUnconfirmed(true),
            onExpired: () => setExpired(true),
        });
    };

    const requestOrder = useCallback(async (skuId: ProSkuId) => {
        const amount = skuAmount(skuId);
        setActiveSku(skuId);
        const res = await fetch('/api/payment/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                amount,
                kind: 'subscription',
                skuId,
                idempotencyKey: `${skuId}:${amount}:${nonce.current}`,
            }),
        });
        if (res.status === 401) {
            const currentPath = typeof window !== 'undefined' ? window.location.pathname : `/${lang}/pricing`;
            window.location.href = `/${lang}/account?next=${encodeURIComponent(`${currentPath}?checkout=pro`)}`;
            return { redirected: true as const, res, data: null };
        }
        const data = await res.json().catch(() => ({ error: SERVICE_UNAVAILABLE }));
        return { redirected: false as const, res, data };
    }, [lang]);

    const createOrder = useCallback(async (initialSku?: ProSkuId) => {
        const wanted = orders.begin();
        setStep('creating');
        setErrorMsg('');
        setQrCode('');
        setUnconfirmed(false);
        setExpired(false);
        const targetSku: ProSkuId = initialSku ?? firstSku(introOffer);
        try {
            const result = await requestOrder(targetSku);
            if (result.redirected || !wanted()) return;
            if (!result.res.ok && targetSku === 'pro_monthly_intro' && result.data?.code === 'intro_quota_exhausted') {
                // Another price than the one on the button: show it and let the person decide again
                setActiveSku('pro_monthly');
                setErrorMsg(proText(pro.introNote));
                setStep('offer');
                return;
            }
            const data = result.data;
            if (goToTermsCard(data, `${window.location.pathname}?checkout=pro`)) return;
            if (!data?.success) {
                setStep('error');
                setErrorMsg(data?.error === SERVICE_UNAVAILABLE ? labels.serviceUnavailable : data?.error || labels.failed);
                return;
            }
            if (data.status === 'paid') {
                router.push(successUrl(data.outTradeNo));
                return;
            }
            // 国际站：去 Stripe 托管收银台；回跳账户页后由账户页按订单号确认，回跳参数不是付款凭据。
            if (data.present === 'redirect' && data.redirectUrl) {
                window.location.assign(data.redirectUrl);
                return;
            }
            if (!data.qrCode) {
                setStep('error');
                setErrorMsg(labels.failed);
                return;
            }
            setQrCode(data.qrCode);
            setStep('pending');
            watch(data.outTradeNo);
        } catch {
            if (!wanted()) return;
            setStep('error');
            setErrorMsg(labels.failed);
        }
    }, [introOffer, labels.failed, labels.serviceUnavailable, pro.introNote, orders, requestOrder, router]);

    const handleOpen = useCallback(() => {
        nonce.current = crypto.randomUUID();
        setActiveSku(firstSku(introOffer));
        setErrorMsg('');
        setStep('offer');
        setOpen(true);
    }, [introOffer]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onEvent = () => handleOpen();
        window.addEventListener(OPEN_PRO_CHECKOUT_EVENT, onEvent);
        const url = new URL(window.location.href);
        const auto = url.searchParams.get('checkout') === 'pro' || url.searchParams.get('subscribe') === '1';
        if (auto) {
            url.searchParams.delete('checkout');
            url.searchParams.delete('subscribe');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            handleOpen();
        }
        return () => window.removeEventListener(OPEN_PRO_CHECKOUT_EVENT, onEvent);
    }, [handleOpen]);

    const handleClose = () => {
        orders.cancel();
        stopPolling();
        setOpen(false);
    };

    const isIntroActive = activeSku === 'pro_monthly_intro';
    const currentPrice = isIntroActive ? SITE_SAAS_PRICING.proIntroMonthly : SITE_SAAS_PRICING.proMonthly;

    const price = (
        <>
            <p className="gp-price"><bdi>{currentPrice}</bdi> <small>{panes.days}</small></p>
            {isIntroActive && <p className="gp-sub">{proText(panes.after)}</p>}
        </>
    );

    return (
        <>
            {buttonClassName ? (
                <button type="button" className={buttonClassName} onClick={handleOpen} data-analytics="pricing_pro_upgrade">{ctaLabel}</button>
            ) : (
                <Button className="w-full bg-king-forest hover:bg-king-forest/90" onClick={handleOpen} data-analytics="pricing_pro_upgrade">{ctaLabel}</Button>
            )}

            <Dialog open={open} onOpenChange={(v) => (v ? setOpen(true) : handleClose())}>
                <DialogContent closeLabel={labels.close} sheet>
                    <DialogTitle className="gp-sheet-title">
                        {step !== 'pending' ? proName(pro) : expired ? labels.expiredTitle : labels.scan}
                    </DialogTitle>

                    {step === 'offer' && (
                        <>
                            {price}
                            {errorMsg && <p role="status" className="mt-3 text-sm text-ink">{errorMsg}</p>}
                            <ul className="gp-lines">
                                {proPerks(pro, panes).map(text => <li key={text}><PaneText text={text} values={PRO_VALUES} /></li>)}
                            </ul>
                            <button type="button" className="gp-btn gp-btn-main" onClick={() => void createOrder(activeSku)}>
                                {labels.pay} <bdi>{currentPrice}</bdi>
                            </button>
                            <p className="gp-note">{proRenewal(pro)}</p>
                            <p className="gp-small">{sentences(pro.footnote, labels.terms)}</p>
                        </>
                    )}

                    {step === 'creating' && (
                        <div className="flex flex-col items-center gap-3 py-10">
                            <Loader2 className="h-6 w-6 animate-spin text-king-forest" />
                            <p className="text-sm text-neutral-gray-medium">{labels.creating}</p>
                        </div>
                    )}

                    {step === 'pending' && expired && (
                        <div className="space-y-6 py-8 text-center">
                            <p role="status" className="text-sm text-neutral-gray-medium">{labels.expired}</p>
                            <Button onClick={() => void createOrder(activeSku)} className="bg-king-forest hover:bg-king-forest/90">{labels.newCode}</Button>
                        </div>
                    )}

                    {step === 'pending' && qrCode && !expired && (
                        <div className="space-y-4">
                            <div>{price}</div>
                            <div className="flex justify-center">
                                <div className="rounded-lg border-2 border-king-forest/20 bg-white p-4">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={qrCode} alt={labels.scan} className="h-48 w-48" />
                                </div>
                            </div>
                            <p role="status" className="text-center text-sm text-neutral-gray-medium">{unconfirmed ? labels.timeout : labels.qrHint}</p>
                            <p className="text-center text-xs text-neutral-gray-medium" data-legal-pending="founder-counsel">
                                {proRenewal(pro)} {labels.terms}
                            </p>
                            {!unconfirmed && (
                                <div className="flex justify-center">
                                    <Loader2 className="h-5 w-5 animate-spin text-king-forest" />
                                </div>
                            )}
                        </div>
                    )}

                    {step === 'error' && (
                        <div className="space-y-6 py-8 text-center">
                            <XCircle className="mx-auto h-16 w-16 text-red-500" />
                            <div>
                                <p className="text-lg font-medium">{labels.failed}</p>
                                <p className="mt-2 text-sm text-neutral-gray-medium">{errorMsg}</p>
                            </div>
                            <div className="flex justify-center gap-2">
                                <Button variant="outline" onClick={handleClose}>
                                    {labels.close}
                                </Button>
                                <Button className="bg-king-forest hover:bg-king-forest/90" onClick={() => void createOrder(activeSku)}>
                                    {labels.retry}
                                </Button>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
