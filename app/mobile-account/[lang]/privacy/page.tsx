import { type Locale } from '@/i18n-config';
import { privacyNotice, versionLinks } from '@/lib/operator-change.generated';
import { VersionLinks } from '@/components/legal/VersionLinks';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { inAppLinks } from '@/content/legal/previous-link';
import { legalShownNote } from '@/content/legal/shown-language';
import { cnUpdateNote } from '@/lib/changes-cn.generated';
import { hasLegalDoc, loadLegalDoc } from '@/content/legal';
import { mobilePrivacyLinks } from '@/content/legal/mobile-privacy-links';
import { crossSiteUrl, siteConfig } from '@/lib/site-config';
import { mobileRouteParams } from '@/lib/route-locale';

/** 到发布日和生效日的北京时间 0 点要自己变，不能停在构建那一刻。 */
export const dynamic = 'force-dynamic';

export default async function MobilePrivacyPage({ params, searchParams }: {
    params: Promise<{ lang: Locale }>;
    searchParams: Promise<{ scope?: string }>;
}) {
    const { lang } = await mobileRouteParams(params);
    const { scope } = await searchParams;
    // A brand without a text for the phone app shows its general privacy text.
    const general = scope === 'general' || !hasLegalDoc('mobile-privacy');
    const { doc, referenceNotice } = general
        ? await loadLegalDoc('privacy', lang)
        : { doc: (await loadLegalDoc('mobile-privacy', lang)).doc, referenceNotice: legalShownNote(lang) };
    const links = mobilePrivacyLinks(lang);
    return <LegalDoc doc={inAppLinks(doc, lang)} notice={cnUpdateNote(scope === 'general' ? 'privacy' : 'mobile-privacy', lang, `/mobile-account/${lang}`) ?? privacyNotice(lang, `/mobile-account/${lang}`)?.text} referenceNotice={referenceNotice} relatedResources={
        <nav aria-label={links.related} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white">
            <VersionLinks links={versionLinks(scope === 'general' ? 'privacy' : 'mobile-privacy', lang, `/mobile-account/${lang}`)} />
            <a className="underline" href={`/mobile-account/${lang}/deletion`}>{links.deletion}</a>
            {hasLegalDoc('mobile-privacy') && <a className="underline" href={`/mobile-account/${lang}/privacy${scope === 'general' ? '' : '?scope=general'}`}>{scope === 'general' ? links.mobile : links.general}</a>}
            {siteConfig.otherSite && <a className="underline" href={crossSiteUrl(siteConfig.otherSite.id, `/mobile-account/${lang}/privacy`)}>{links.other}</a>}
        </nav>
    } />;
}
