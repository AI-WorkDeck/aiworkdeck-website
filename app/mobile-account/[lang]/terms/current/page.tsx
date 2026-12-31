import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { loadLegalDoc } from '@/content/legal';
import { cnCurrentVersionLabel } from '@/lib/changes-cn.generated';
import { NOINDEX } from '@/lib/page-metadata';
import { mobileRouteParams } from '@/lib/route-locale';

/** 应用内打开的服务条款：国内站新文字生效前的现行版本。国际站和没有新文字的语言没有这一页。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function CurrentInAppTermsPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await mobileRouteParams(params);
    const label = cnCurrentVersionLabel(lang);
    if (!label) notFound();
    const { doc } = await loadLegalDoc('terms', lang, 'current');
    return <LegalDoc doc={doc} referenceNotice={label} relatedResources={
        <a className="text-sm text-king-forest underline" href={`/mobile-account/${lang}/terms`}>{doc.title}</a>
    } />;
}
