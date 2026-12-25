import { getDictionary } from '@/get-dictionary';
import { type Locale } from '@/i18n-config';
import { versionLinks } from '@/content/legal/version-links';
import { VersionLinks } from '@/components/legal/VersionLinks';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { inAppLinks } from '@/content/legal/previous-link';
import { mobilePrivacy, mobilePrivacyLinks } from '@/content/legal/mobile-privacy';
import { legalShownNote } from '@/content/legal/shown-language';
import { cnUpdateNote } from '@/content/legal/update-note-cn';
import { privacyNotice } from '@/content/legal/privacy-notice';
import { loadLegalDoc } from '@/content/legal';
import { crossSiteUrl, siteConfig } from '@/lib/site-config';

export default async function MobilePrivacyPage({ params, searchParams }: {
    params: Promise<{ lang: Locale }>;
    searchParams: Promise<{ scope?: string }>;
}) {
    const { lang } = await params;
    const { scope } = await searchParams;
    const { doc, referenceNotice } = scope === 'general'
        ? await loadLegalDoc('privacy', lang)
        : { doc: mobilePrivacy(lang, await getDictionary(lang)), referenceNotice: legalShownNote(lang) };
    const links = mobilePrivacyLinks(lang);
    return <LegalDoc doc={inAppLinks(doc, lang)} notice={cnUpdateNote(scope === 'general' ? 'privacy' : 'mobile-privacy', lang, `/mobile-account/${lang}`) ?? privacyNotice(lang, `/mobile-account/${lang}`)?.text} referenceNotice={referenceNotice} relatedResources={
        <nav aria-label={links.related} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white">
            <VersionLinks links={versionLinks(scope === 'general' ? 'privacy' : 'mobile-privacy', lang, `/mobile-account/${lang}`)} />
            <a className="underline" href={`/mobile-account/${lang}/deletion`}>{links.deletion}</a>
            <a className="underline" href={`/mobile-account/${lang}/privacy${scope === 'general' ? '' : '?scope=general'}`}>{scope === 'general' ? links.mobile : links.general}</a>
            <a className="underline" href={crossSiteUrl(siteConfig.otherSite.id, `/mobile-account/${lang}/privacy`)}>{links.other}</a>
        </nav>
    } />;
}
