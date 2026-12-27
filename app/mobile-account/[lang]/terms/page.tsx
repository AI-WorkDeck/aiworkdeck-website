import { type Locale } from '@/i18n-config';
import { versionLinks } from '@/content/legal/version-links';
import { privacyNotice } from '@/content/legal/privacy-notice';
import { SITE_ID } from '@/lib/site-config';
import { VersionLinks } from '@/components/legal/VersionLinks';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { loadLegalDoc } from '@/content/legal';
import { mobilePrivacyLinks } from '@/content/legal/mobile-privacy';

export default async function MobileTermsPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await params;
    const { doc, referenceNotice } = await loadLegalDoc('terms', lang);
    return <LegalDoc doc={doc} notice={SITE_ID === 'intl' ? privacyNotice(lang, `/mobile-account/${lang}`)?.text : undefined} referenceNotice={referenceNotice} relatedResources={
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white">
            <VersionLinks links={versionLinks('terms', lang, `/mobile-account/${lang}`)} />
            <a className="underline" href={`/mobile-account/${lang}/privacy`}>{mobilePrivacyLinks(lang).mobile}</a>
        </nav>
    } />;
}
