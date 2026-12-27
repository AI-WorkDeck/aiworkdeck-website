import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Locale } from '@/i18n-config';
import { GlassPane } from '@/components/pricing/GlassPane';
import { FoldArrow } from '@/components/pricing/FoldArrow';
import { CountLines, PaneText, SentenceSpans } from '@/components/pricing/PaneText';
import { UnitPrice } from '@/components/pricing/ServicePriceList';
import { ProCheckout } from '@/components/pricing/ProCheckout';
import { isProPurchaseEnabled } from '@/lib/pro-purchase-flag';
import { PRO_VALUES, proRenewal, proText, shortAmount, sentences, SITE_SAAS_PRICING, TOP_UP_EXAMPLE_CENTS } from '@/lib/saas-pricing';
import type { ServicePrices } from '@/lib/service-prices';

/** 只卖两样：充值（透明玻璃）和 Pro（深松绿玻璃）。两块的行序相同，方便对着看。`t` = dict.pricingPage */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function PricePanes({ lang, t, prices, paymentClosed }: { lang: Locale; t: any; prices: ServicePrices; paymentClosed?: ReactNode }) {
    const p = t.panes;
    const foot = paymentClosed ? 'gp-foot gp-foot-closed' : 'gp-foot';
    return (
        <div className="gp-panes" role="group" aria-label={t.cardsAria}>
            <GlassPane labelledBy="pane-top-up">
                <h2 id="pane-top-up">{t.openSource.title}</h2>
                <p className="gp-price"><bdi>{shortAmount(TOP_UP_EXAMPLE_CENTS)}</bdi> <small>{p.orMore}</small></p>
                <p className="gp-sub">{p.never}</p>
                <CountLines lang={lang} counts={prices.counts} />
                <div className={foot}>
                    {paymentClosed || <Link href={`/${lang}/account?recharge=1&amount=${TOP_UP_EXAMPLE_CENTS / 100}`} className="gp-btn">{t.openSource.title}</Link>}
                </div>
            </GlassPane>
            <GlassPane className="gp-pro" labelledBy="pane-pro">
                <h2 id="pane-pro">Pro</h2>
                <p className="gp-price"><bdi>{SITE_SAAS_PRICING.proIntroMonthly}</bdi> <small>{p.days}</small></p>
                <p className="gp-sub">{proText(p.after)}</p>
                <ul className="gp-lines">
                    {[p.aiUse, p.weekly, p.storage].map((text: string) => <li key={text}><PaneText text={text} values={PRO_VALUES} /></li>)}
                </ul>
                <div className={foot}>
                    {paymentClosed || <ProCheckout lang={lang} ctaLabel={t.pro.ctaSecondary} pro={t.pro} panes={p} purchaseEnabled={isProPurchaseEnabled()} buttonClassName="gp-btn gp-btn-light" />}
                    <p><SentenceSpans text={proRenewal(t.pro)} /></p>
                </div>
            </GlassPane>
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
