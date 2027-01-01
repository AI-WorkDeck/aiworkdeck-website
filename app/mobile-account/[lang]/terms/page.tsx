import { type Locale } from '@/i18n-config';
import { privacyNotice, versionLinks } from '@/lib/operator-change.generated';
import { VersionLinks } from '@/components/legal/VersionLinks';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { cnUpdateNote } from '@/lib/changes-cn.generated';
import { SITE_ID } from '@/lib/site-config';
import { loadLegalDoc } from '@/content/legal';
import { mobilePrivacyLinks } from '@/content/legal/mobile-privacy-links';
import { mobileRouteParams } from '@/lib/route-locale';

/** 到发布日和生效日的北京时间 0 点要自己变，不能停在构建那一刻。 */
export const dynamic = 'force-dynamic';

export default async function MobileTermsPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await mobileRouteParams(params);
    const { doc, referenceNotice } = await loadLegalDoc('terms', lang);
    return <LegalDoc doc={doc} notice={cnUpdateNote('terms', lang, `/mobile-account/${lang}`) ?? (SITE_ID === 'intl' ? privacyNotice(lang, `/mobile-account/${lang}`)?.text : undefined)} referenceNotice={referenceNotice} relatedResources={
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white">
            <VersionLinks links={versionLinks('terms', lang, `/mobile-account/${lang}`)} />
            <a className="underline" href={`/mobile-account/${lang}/privacy`}>{mobilePrivacyLinks(lang).mobile}</a>
        </nav>
    } />;
}
