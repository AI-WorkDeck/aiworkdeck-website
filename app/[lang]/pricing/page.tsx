import type { Metadata } from 'next';
import { Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { pageAlternates } from '@/lib/page-metadata';
import { paymentClosedNote } from '@/components/pricing/PaymentClosedNote';
import { PricingPageView } from '@/components/pricing/PricingPageView';
import { JsonLd } from '@/components/seo/JsonLd';
import { faqPageJsonLd } from '@/lib/structured-data';
import { proRenewal, proText } from '@/lib/saas-pricing';
import { getSessionUser } from '@/lib/sessions';
import { SITE_ID, siteConfig } from '@/lib/site-config';

/** 注册赠额取自服务器上的设置；构建时预渲染会写成缺省金额（国内站曾显示 ¥19.90，实际送 ¥20）。 */
export const dynamic = 'force-dynamic';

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
    return {
        title: t.heroTitle,
        description: `${t.heroTitle} Pro: ${proText(t.pro.introNote)}`,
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

    const intl = SITE_ID === 'intl';
    const faqLd = [
        { q: t.saasFaq.intro.q, a: `${proText(t.pro.introNote)} ${proRenewal(t.pro)}` },
        ...(intl ? [] : [{ q: t.saasFaq.seats.q, a: t.saasFaq.seats.a }]),
        { q: t.saasFaq.agpl.q, a: t.saasFaq.agpl.a },
        { q: t.saasFaq.refund.q, a: t.saasFaq.refund.a.replace('{email}', siteConfig.legalEntity.contactEmail) },
        { q: t.saasFaq.regions.q, a: t.saasFaq.regions.a },
    ];

    return (
        <>
            <JsonLd data={faqPageJsonLd(faqLd)} />
            <PricingPageView lang={lang} t={t} grantLabels={dict.common?.grant} paymentClosed={paymentClosedNote(await getSessionUser(), lang, dict.accountPage.paymentClosed)} />
        </>
    );
}
