import Link from 'next/link';
import type { Locale } from '@/i18n-config';
import { GlassPane } from '@/components/pricing/GlassPane';
import { PaneText } from '@/components/pricing/PaneText';
import { ProCheckout } from '@/components/pricing/ProCheckout';
import { isProPurchaseEnabled } from '@/lib/pro-purchase-flag';
import { PRO_VALUES, proRenewal, proText, shortAmount, SITE_SAAS_PRICING, TOP_UP_EXAMPLE_CENTS } from '@/lib/saas-pricing';
import type { ServicePrices } from '@/lib/service-prices';

/** 只卖两样：充值（透明玻璃）和 Pro（深松绿玻璃）。两块的行序相同，方便对着看。`t` = dict.pricingPage */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function PricePanes({ lang, t, prices }: { lang: Locale; t: any; prices: ServicePrices }) {
    const p = t.panes;
    return (
        <div className="gp-panes" role="group" aria-label={t.cardsAria}>
            <GlassPane labelledBy="pane-top-up">
                <h2 id="pane-top-up">{t.openSource.title}</h2>
                <p className="gp-price"><bdi>{shortAmount(TOP_UP_EXAMPLE_CENTS)}</bdi> <small>{p.orMore}</small></p>
                <p className="gp-sub">{p.never}</p>
                <ul className="gp-lines">
                    {prices.counts.map(line => <li key={line.text}><PaneText text={line.text} values={{ count: String(line.count) }} /></li>)}
                </ul>
                <div className="gp-foot">
                    <Link href={`/${lang}/account?recharge=1&amount=${TOP_UP_EXAMPLE_CENTS / 100}`} className="gp-btn">{t.openSource.title}</Link>
                </div>
            </GlassPane>
            <GlassPane className="gp-pro" labelledBy="pane-pro">
                <h2 id="pane-pro">Pro</h2>
                <p className="gp-price"><bdi>{SITE_SAAS_PRICING.proIntroMonthly}</bdi> <small>{p.days}</small></p>
                <p className="gp-sub">{proText(p.after)}</p>
                <ul className="gp-lines">
                    {[p.aiUse, p.weekly, p.storage].map((text: string) => <li key={text}><PaneText text={text} values={PRO_VALUES} /></li>)}
                </ul>
                <div className="gp-foot">
                    <ProCheckout lang={lang} ctaLabel={t.pro.ctaSecondary} pro={t.pro} panes={p} purchaseEnabled={isProPurchaseEnabled()} buttonClassName="gp-btn gp-btn-light" />
                    <p>{proRenewal(t.pro)}</p>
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
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </summary>
            <dl>{prices.rows.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.price}</dd></div>)}</dl>
            <p>{prices.note}{prices.gift && ` ${prices.gift}`}</p>
        </details>
    );
}
