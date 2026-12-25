import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDictionary } from '@/get-dictionary';
import type { Locale } from '@/i18n-config';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { loadLegalDoc } from '@/content/legal';
import { mobilePrivacy } from '@/content/legal/mobile-privacy';
import { cnCurrentVersionLabel } from '@/content/legal/records-cn';
import { NOINDEX } from '@/lib/page-metadata';

/** 应用内打开的隐私政策：国内站新文字生效前的现行版本。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function CurrentInAppPrivacyPage({ params, searchParams }: {
    params: Promise<{ lang: Locale }>;
    searchParams: Promise<{ scope?: string }>;
}) {
    const { lang } = await params;
    const general = (await searchParams).scope === 'general';
    const label = cnCurrentVersionLabel(lang);
    if (!label) notFound();
    const doc = general ? (await loadLegalDoc('privacy', lang, 'current')).doc : mobilePrivacy(lang, await getDictionary(lang), 'current');
    return <LegalDoc doc={doc} referenceNotice={label} relatedResources={
        <a className="text-sm text-king-forest underline" href={`/mobile-account/${lang}/privacy${general ? '?scope=general' : ''}`}>{doc.title}</a>
    } />;
}
