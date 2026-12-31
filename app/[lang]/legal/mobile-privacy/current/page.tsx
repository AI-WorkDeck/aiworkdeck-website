import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { loadLegalDoc } from '@/content/legal';
import { cnCurrentVersionLabel } from '@/lib/changes-cn.generated';
import { NOINDEX } from '@/lib/page-metadata';
import { routeParams } from '@/lib/route-locale';

/** 国内站：新文字生效前的现行版本。国际站和没有新文字的语言没有这一页。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function CurrentMobilePrivacyPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    const label = cnCurrentVersionLabel(lang);
    if (!label) notFound();
    const { doc } = await loadLegalDoc('mobile-privacy', lang, 'current');
    return <LegalDoc doc={doc} referenceNotice={label} relatedResources={
        <a className="text-sm text-king-forest underline" href={`/${lang}/legal/mobile-privacy`}>{doc.title}</a>
    } />;
}
