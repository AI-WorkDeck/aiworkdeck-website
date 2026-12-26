import Link from 'next/link';
import { aiUseLine, PRO_INTRO_MONTHS, SITE_SAAS_PRICING } from '@/lib/saas-pricing';
import { SITE_ID, siteConfig } from '@/lib/site-config';
import { ArrowUpRight } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { PageHero } from '@/components/layout/PageHero';
import { OpenSourceCard } from '@/components/pricing/OpenSourceCard';
import { ProCard } from '@/components/pricing/ProCard';
import { ServicePriceList } from '@/components/pricing/ServicePriceList';
import { servicePrices } from '@/lib/service-prices';
import { TeamCard } from '@/components/pricing/TeamCard';
import { CommercialBrief } from '@/components/pricing/CommercialBrief';
import { MarketplaceAuthorCta } from '@/components/pricing/MarketplaceAuthorCta';
import { PricingFaq, type PricingFaqItem } from '@/components/pricing/PricingFaq';
import { PricingClickTracker } from '@/components/pricing/PricingClickTracker';

/**
 * 独立定价页编排（定稿结构）：
 * Hero → 三卡 → 商业授权简述 → 市场作者 CTA → FAQ5 → Credits 互链脚注
 */
export function PricingPageView({
    lang,
    t,
    download,
    grantLabels,
}: {
    lang: Locale;
    /** dict.pricingPage */
    t: any;
    /** 全站统一的下载按钮文字 */
    download: string;
    grantLabels?: any;
}) {
    // Personal Pro is sold on both sites (CNY via WeChat Pay, USD via Stripe Checkout) at the site's prices.
    // FAQ entries whose copy is mainland-specific (WeChat intro wording, CNY allowance, trial, seats) stay mainland-only;
    // the Pro card's intro note already states the USD intro terms.
    const isIntl = SITE_ID === 'intl';
    const prices = servicePrices(t);
    const formatIntro = (text: string) => text
        .replace('{months}', String(PRO_INTRO_MONTHS))
        .replace('{intro}', SITE_SAAS_PRICING.proIntroMonthly)
        .replace('{standard}', SITE_SAAS_PRICING.proMonthly);
    const faqItems: PricingFaqItem[] = [
        ...(t.saasFaq.intro && !isIntl ? [{ id: 'intro', q: formatIntro(t.saasFaq.intro.q), a: formatIntro(t.saasFaq.intro.a) }] : []),
        ...(isIntl ? [] : [{ id: 'allowance', q: t.saasFaq.allowance.q, a: aiUseLine(t.saasFaq.allowance.a) }]),
        { id: 'storage', q: t.saasFaq.storage.q, a: t.saasFaq.storage.a },
        ...(isIntl ? [] : [{ id: 'seats', q: t.saasFaq.seats.q, a: t.saasFaq.seats.a }]),
        { id: 'agpl', q: t.saasFaq.agpl.q, a: t.saasFaq.agpl.a, legalPending: true },
        { id: 'refund', q: t.saasFaq.refund.q, a: t.saasFaq.refund.a.replace('{email}', siteConfig.legalEntity.contactEmail), legalPending: true },
        { id: 'regions', q: t.saasFaq.regions.q, a: t.saasFaq.regions.a },
    ];

    return (
        <div className="min-h-screen bg-neutral-gray-pale pb-20">
            <PricingClickTracker lang={lang} />
            <PageHero
                eyebrow={t.eyebrow}
                title={t.heroTitle}
                subtitle={formatIntro(t.heroSubtitleIntro)}
                size="compact"
                width="6xl"
            />

            <div className="container mx-auto max-w-6xl px-4 md:px-8">
                <section className="mt-9 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2" aria-label={t.cardsAria}>
                    <div className="flex [&>*]:w-full"><OpenSourceCard lang={lang} p={t.openSource} download={download} grantLabels={grantLabels} prices={prices} /></div>
                    <div className="flex [&>*]:w-full"><ProCard lang={lang} p={t.pro} /></div>
                </section>
                <div className="mt-8 max-w-2xl"><ServicePriceList prices={prices} /></div>

                <div className="mt-10 space-y-6">
                    <TeamCard lang={lang} p={t.team} />
                    <CommercialBrief p={t.commercialBrief} />
                    <Link href={`/${lang}/deployment`} className="group flex min-h-14 items-center justify-between gap-4 rounded-2xl border border-king-forest/25 bg-king-mint-lightest/65 px-6 py-4.5 text-sm font-semibold text-king-forest transition-all duration-200 hover:-translate-y-0.5 hover:border-king-forest hover:bg-king-mint-lightest hover:shadow-[0_12px_28px_-14px_rgba(32,63,56,0.2)]">
                        <span>{typeof t.deploymentBanner === 'string' ? t.deploymentBanner : t.deploymentBanner?.title}</span>
                        <ArrowUpRight className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                    </Link>
                    <MarketplaceAuthorCta lang={lang} p={t.marketplaceAuthor} />
                    <div className="pt-4">
                        <PricingFaq title={t.saasFaq.title} items={faqItems} />
                    </div>
                </div>

                {t.heroAside && !isIntl && (
                    <p
                        className="mt-10 max-w-3xl text-sm leading-relaxed text-neutral-gray-medium"
                        data-legal-pending="founder-counsel"
                    >
                        {t.heroAside}
                    </p>
                )}
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-neutral-gray-medium">
                    {t.creditsCrossLink.before}{' '}
                    <Link
                        href={`/${lang}/faq#pricing`}
                        className="inline-flex items-center gap-1 font-medium text-king-forest underline underline-offset-4"
                    >
                        {t.creditsCrossLink.label}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                </p>
            </div>
        </div>
    );
}
