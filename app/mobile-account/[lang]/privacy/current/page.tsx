import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { loadLegalDoc } from '@/content/legal';
import { cnCurrentVersionLabel } from '@/lib/changes-cn.generated';
import { NOINDEX } from '@/lib/page-metadata';
import { mobileRouteParams } from '@/lib/route-locale';

/** 应用内打开的隐私政策：国内站新文字生效前的现行版本。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function CurrentInAppPrivacyPage({ params, searchParams }: {
    params: Promise<{ lang: Locale }>;
    searchParams: Promise<{ scope?: string }>;
}) {
    const { lang } = await mobileRouteParams(params);
    const general = (await searchParams).scope === 'general';
    const label = cnCurrentVersionLabel(lang);
    if (!label) notFound();
    const { doc } = await loadLegalDoc(general ? 'privacy' : 'mobile-privacy', lang, 'current');
    return <LegalDoc doc={doc} referenceNotice={label} relatedResources={
        <a className="text-sm text-king-forest underline" href={`/mobile-account/${lang}/privacy${general ? '?scope=general' : ''}`}>{doc.title}</a>
    } />;
}
