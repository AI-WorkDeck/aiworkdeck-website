import type { Metadata } from 'next';
import { Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { pageAlternates } from '@/lib/page-metadata';
import { PricingPageView } from '@/components/pricing/PricingPageView';
import { JsonLd } from '@/components/seo/JsonLd';
import { faqPageJsonLd } from '@/lib/structured-data';
import { PRO_INTRO_MONTHS, SITE_SAAS_PRICING } from '@/lib/saas-pricing';
import { SITE_ID, siteConfig, US_SITE_ORIGIN } from '@/lib/site-config';
import { brand } from '@/lib/brand';
import { MARKETING } from '@/lib/features';
import { offerHero } from '@/components/pricing/offer';
import { SITE_PRICING } from '@/lib/saas-pricing';

/**
 * 独立订阅定价页（定稿 v2）。
 * 取消 → faq#pricing 的 permanentRedirect；Credits 用量说明仍在 /faq#pricing。
 */
export async function generateMetadata({
    params,
}: {
    params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
    const { lang } = await params;
    const dict = await getDictionary(lang);
    const t = dict.pricingPage;
    const intl = SITE_ID === 'intl';
    if (!brand.isDefault) {
        const hero = offerHero(t, lang);
        return { title: hero.title, description: hero.subtitle || undefined, alternates: pageAlternates(lang, '/pricing', { crossSite: true }) };
    }
    return {
        title: t.heroTitle.replace('{price}', SITE_SAAS_PRICING.proIntroMonthly),
        description: intl ? t.metaDescriptionIntl : t.metaDescription,
        alternates: pageAlternates(lang, '/pricing', { crossSite: true }),
    };
}

export default async function PricingPage({
    params,
}: {
    params: Promise<{ lang: Locale }>;
}) {
    const { lang } = await params;
    const dict = await getDictionary(lang);
    const t = dict.pricingPage;
    const formatIntro = (text: string) => text
        .replace('{months}', String(PRO_INTRO_MONTHS))
        .replace('{intro}', SITE_SAAS_PRICING.proIntroMonthly)
        .replace('{standard}', SITE_SAAS_PRICING.proMonthly);

    const intl = SITE_ID === 'intl';
    const faqLd = [
        ...(t.saasFaq.intro && !intl && SITE_PRICING.pro?.intro !== undefined ? [{ q: formatIntro(t.saasFaq.intro.q), a: formatIntro(t.saasFaq.intro.a) }] : []),
        ...(intl || !SITE_PRICING.pro ? [] : [{ q: t.saasFaq.trial.q, a: t.saasFaq.trial.a }]),
        ...(intl || !brand.isDefault ? [] : [{ q: t.saasFaq.seats.q, a: t.saasFaq.seats.a }]),
        ...(MARKETING ? [{ q: t.saasFaq.agpl.q, a: t.saasFaq.agpl.a }] : []),
        { q: t.saasFaq.refund.q, a: t.saasFaq.refund.a.replace('{email}', siteConfig.legalEntity.contactEmail) },
        ...(siteConfig.otherSite && US_SITE_ORIGIN ? [{ q: t.saasFaq.regions.q, a: t.saasFaq.regions.a }] : []),
    ];

    return (
        <>
            <JsonLd data={faqPageJsonLd(faqLd)} />
            <PricingPageView lang={lang} t={t} download={dict.common.webWorkbench.download} grantLabels={dict.common?.grant} shop={{ topUp: dict.accountPage.recharge, unlocks: dict.pluginsPage.featureTitle }} />
        </>
    );
}
