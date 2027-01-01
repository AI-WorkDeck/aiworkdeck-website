import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { allowanceAnswer, COMMERCIAL_LICENSE_URL, proRenewal, proText, SITE_SAAS_PRICING } from '@/lib/saas-pricing';
import { LICENSE_URL } from '@/lib/structured-data';
import { signupGrantDisplay, signupGrantLine } from '@/lib/signup-grant-display';
import { SITE_ID, siteConfig, US_SITE_ORIGIN } from '@/lib/site-config';
import { brand, REPO_URL } from '@/lib/brand';
import { isOffered, MARKETING, SELLS_ITEMS, SELLS_PRO, SELLS_TOP_UP } from '@/lib/features';
import { offerHero } from '@/components/pricing/offer';
import { ArrowUpRight } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { PriceFold, PricePanes } from '@/components/pricing/PricePanes';
import { SentenceSpans } from '@/components/pricing/PaneText';
import { servicePrices } from '@/lib/service-prices';
import { TeamCard } from '@/components/pricing/TeamCard';
import { CommercialBrief } from '@/components/pricing/CommercialBrief';
import { MarketplaceAuthorCta } from '@/components/pricing/MarketplaceAuthorCta';
import { PricingFaq, type PricingFaqItem } from '@/components/pricing/PricingFaq';
import { PricingClickTracker } from '@/components/pricing/PricingClickTracker';

/**
 * 独立定价页编排（定稿结构）：
 * 标题 → 两块玻璃（充值、Pro）→ 按次价格 → 商业授权简述 → 市场作者 CTA → FAQ5 → Credits 互链脚注
 */
export function PricingPageView({
    lang,
    t,
    grantLabels,
    unlocks,
    paymentClosed,
}: {
    lang: Locale;
    /** dict.pricingPage */
    t: any;
    grantLabels?: any;
    /** 插件页上功能解锁那一段的标题 */
    unlocks: string;
    /** 不能在网页上付款的账户：代替充值和 Pro 两个按钮的一句 */
    paymentClosed?: ReactNode;
}) {
    // Personal Pro is sold on both sites (CNY via WeChat Pay, USD via Stripe Checkout) at the site's prices.
    // The FAQ entry on seats stays mainland-only.
    const isIntl = SITE_ID === 'intl';
    const prices = servicePrices(t, lang);
    const grant = signupGrantDisplay(lang);
    // 我们的标题说软件免费、开源，不能替其他品牌说：它们用自己的版本名、套餐名和价格
    const hero = brand.isDefault ? null : offerHero(t, lang);
    // 两句话各占一段：窄屏各起一行，宽屏接着排
    const titleParts: string[] = hero ? [hero.title] : t.heroTitle.match(/[^.。।]+[.。।]?/g) ?? [t.heroTitle];
    const faqItems: PricingFaqItem[] = [
        ...(SITE_SAAS_PRICING.proIntroMonthly ? [{ id: 'intro', q: t.saasFaq.intro.q, a: `${proText(t.pro.introNote)} ${proRenewal(t.pro)}` }] : []),
        ...(SELLS_PRO && SELLS_TOP_UP ? [{ id: 'allowance', q: t.saasFaq.allowance.q, a: brand.isDefault ? `${allowanceAnswer(t.saasFaq.allowance)} ${t.pro.excludes}` : allowanceAnswer(t.saasFaq.allowance) }] : []),
        ...(SELLS_PRO ? [{ id: 'storage', q: t.saasFaq.storage.q, a: t.saasFaq.storage.a }] : []),
        ...(isIntl || !brand.isDefault ? [] : [{ id: 'seats', q: t.saasFaq.seats.q, a: t.saasFaq.seats.a }]),
        ...(MARKETING ? [{ id: 'agpl', q: t.saasFaq.agpl.q, a: t.saasFaq.agpl.a, legalPending: true }] : []),
        { id: 'refund', q: t.saasFaq.refund.q, a: t.saasFaq.refund.a.replace('{email}', siteConfig.legalEntity.contactEmail), legalPending: true },
        ...(siteConfig.otherSite && US_SITE_ORIGIN ? [{ id: 'regions', q: t.saasFaq.regions.q, a: t.saasFaq.regions.a }] : []),
    ];

    return (
        <div className="min-h-screen bg-neutral-gray-pale pb-20">
            <PricingClickTracker lang={lang} />
            <div className="gs-aurora gp-aurora" aria-hidden><i /><i /><i /></div>
            <div className="gp-wrap">
                <header>
                    {hero && <p className="gp-gift gp-rise">{hero.eyebrow}</p>}
                    <h1 className="gp-title gp-rise">{titleParts.map(part => <Fragment key={part}>{part.startsWith(' ') && ' '}<span>{part.trim()}</span></Fragment>)}</h1>
                    {hero?.subtitle && <p className="gp-gift gp-rise">{hero.subtitle}</p>}
                    {grant && grantLabels && <p className="gp-gift gp-rise"><SentenceSpans text={signupGrantLine(grant, grantLabels)} /></p>}
                </header>
                <PricePanes lang={lang} t={t} prices={prices} unlocks={unlocks} paymentClosed={paymentClosed} />
                {SELLS_TOP_UP && <PriceFold prices={prices} />}

                <div className="mt-24 space-y-6">
                    {/* Our own offer: installation for law firms */}
                    {brand.isDefault && <TeamCard lang={lang} p={t.team} />}
                    {MARKETING && <CommercialBrief p={t.commercialBrief} />}
                    {isOffered('/deployment') && <Link href={`/${lang}/deployment`} className="group flex min-h-14 items-center justify-between gap-4 rounded-2xl border border-king-forest/25 bg-king-mint-lightest/65 px-6 py-4.5 text-sm font-semibold text-king-forest transition-all duration-200 hover:-translate-y-0.5 hover:border-king-forest hover:bg-king-mint-lightest hover:shadow-[0_12px_28px_-14px_rgba(32,63,56,0.2)]">
                        <span>{typeof t.deploymentBanner === 'string' ? t.deploymentBanner : t.deploymentBanner?.title}</span>
                        <ArrowUpRight className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                    </Link>}
                    {SELLS_ITEMS && <MarketplaceAuthorCta lang={lang} p={t.marketplaceAuthor} />}
                    <div className="pt-4">
                        <PricingFaq title={t.saasFaq.title} items={faqItems} />
                    </div>
                </div>

                {t.heroAside && !isIntl && SELLS_PRO && SELLS_TOP_UP && (
                    <p
                        className="mt-10 max-w-3xl text-sm leading-relaxed text-neutral-gray-medium"
                        data-legal-pending="founder-counsel"
                    >
                        {t.heroAside}
                    </p>
                )}
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-neutral-gray-medium">
                    {isOffered('/faq') && <>{t.creditsCrossLink.before}{' '}
                    <Link
                        href={`/${lang}/faq#pricing`}
                        className="inline-flex items-center gap-1 font-medium text-king-forest underline underline-offset-4"
                    >
                        {t.creditsCrossLink.label}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link></>}
                    {REPO_URL && <>{isOffered('/faq') && ' · '}<a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">AGPL-3.0</a></>}
                    {brand.isDefault && <>{' · '}<a href={COMMERCIAL_LICENSE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">COMMERCIAL-LICENSE</a></>}
                </p>
            </div>
        </div>
    );
}
