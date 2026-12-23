import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Locale } from '@/i18n-config';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { hasLegalDoc, loadLegalDoc } from '@/content/legal';
import { mobilePrivacyLinks } from '@/content/legal/mobile-privacy-links';
import { pageAlternates } from '@/lib/page-metadata';
import { crossSiteUrl, siteConfig } from '@/lib/site-config';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await params;
    if (!hasLegalDoc('mobile-privacy')) notFound();
    const { doc } = await loadLegalDoc('mobile-privacy', lang);
    return { title: doc.title, description: doc.intro.slice(0, 160), alternates: pageAlternates(lang, '/legal/mobile-privacy') };
}

export default async function MobilePrivacyPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await params;
    if (!hasLegalDoc('mobile-privacy')) notFound();
    const { doc } = await loadLegalDoc('mobile-privacy', lang);
    const links = mobilePrivacyLinks(lang);
    return <LegalDoc doc={doc} relatedResources={
        <nav aria-label={links.related} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white">
            <a className="underline" href={`/${lang}/legal/mobile-account-deletion`}>{links.deletion}</a>
            <a className="underline" href={`/${lang}/legal/privacy`}>{links.general}</a>
            {siteConfig.otherSite && <a className="underline" href={crossSiteUrl(siteConfig.otherSite.id, `/${lang}/legal/mobile-privacy`)}>{links.other}</a>}
        </nav>
    } />;
}
