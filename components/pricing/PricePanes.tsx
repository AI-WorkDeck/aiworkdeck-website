import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Locale } from '@/i18n-config';
import { GlassPane } from '@/components/pricing/GlassPane';
import { FoldArrow } from '@/components/pricing/FoldArrow';
import { CountLines, PaneText, SentenceSpans } from '@/components/pricing/PaneText';
import { UnitPrice } from '@/components/pricing/ServicePriceList';
import { ProCheckout } from '@/components/pricing/ProCheckout';
import { isProPurchaseEnabled } from '@/lib/pro-purchase-flag';
import { PRO_VALUES, proName, proPerks, proRenewal, proText, shortAmount, sentences, SITE_SAAS_PRICING, TOP_UP_EXAMPLE_CENTS } from '@/lib/saas-pricing';
import { amountText } from '@/lib/top-up';
import { SELLS_PRO, SELLS_TOP_UP } from '@/lib/features';
import type { ServicePrices } from '@/lib/service-prices';

/**
 * 只卖两样：充值（透明玻璃）和 Pro（深松绿玻璃）。两块的行序相同，方便对着看。`t` = dict.pricingPage
 * 其他品牌只出它卖的那几块；充值和 Pro 都不卖、只卖功能解锁的，出一块通往插件页的（`unlocks` 是那里的标题）。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function PricePanes({ lang, t, prices, unlocks, paymentClosed }: { lang: Locale; t: any; prices: ServicePrices; unlocks: string; paymentClosed?: ReactNode }) {
    const p = t.panes;
    const foot = paymentClosed ? 'gp-foot gp-foot-closed' : 'gp-foot';
    return (
        <div className="gp-panes" role="group" aria-label={t.cardsAria}>
            {SELLS_TOP_UP && <GlassPane labelledBy="pane-top-up">
                <h2 id="pane-top-up">{t.openSource.title}</h2>
                <p className="gp-price"><bdi>{shortAmount(TOP_UP_EXAMPLE_CENTS)}</bdi> <small>{p.orMore}</small></p>
                <p className="gp-sub">{p.never}</p>
                <CountLines lang={lang} counts={prices.counts} />
                <div className={foot}>
                    {paymentClosed || <Link href={`/${lang}/account?recharge=1&amount=${amountText(TOP_UP_EXAMPLE_CENTS)}`} className="gp-btn">{t.openSource.title}</Link>}
                </div>
            </GlassPane>}
            {SELLS_PRO && <GlassPane className="gp-pro" labelledBy="pane-pro">
                <h2 id="pane-pro">{proName(t.pro)}</h2>
                <p className="gp-price"><bdi>{SITE_SAAS_PRICING.proIntroMonthly || SITE_SAAS_PRICING.proMonthly}</bdi> <small>{p.days}</small></p>
                {SITE_SAAS_PRICING.proIntroMonthly && <p className="gp-sub">{proText(p.after)}</p>}
                <ul className="gp-lines">
                    {proPerks(t.pro, p).map(text => <li key={text}><PaneText text={text} values={PRO_VALUES} /></li>)}
                </ul>
                <div className={foot}>
                    {paymentClosed || <ProCheckout lang={lang} ctaLabel={t.pro.ctaSecondary} pro={t.pro} panes={p} purchaseEnabled={isProPurchaseEnabled()} buttonClassName="gp-btn gp-btn-light" />}
                    <p><SentenceSpans text={proRenewal(t.pro)} /></p>
                </div>
            </GlassPane>}
            {!SELLS_TOP_UP && !SELLS_PRO && <GlassPane labelledBy="pane-unlocks">
                <h2 id="pane-unlocks">{unlocks}</h2>
                <div className={foot}>
                    {paymentClosed || <Link href={`/${lang}/marketplace/plugins`} className="gp-btn">{unlocks}</Link>}
                </div>
            </GlassPane>}
        </div>
    );
}

/** 「按次价格」：收起的一行，点开是每一项的价格。 */
export function PriceFold({ prices }: { prices: ServicePrices }) {
    return (
        <details className="gp-fold gp-rise">
            <summary>{prices.title}
                <FoldArrow />
            </summary>
            <dl className="gp-prices">{prices.rows.map(row => <div key={row.label}><dt>{row.label}</dt><dd><UnitPrice row={row} /></dd></div>)}</dl>
            <p>{sentences(prices.note, prices.gift)}</p>
        </details>
    );
}
