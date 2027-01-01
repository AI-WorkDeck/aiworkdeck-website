import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { loadLegalDoc } from '@/content/legal';
import { legalShownNote } from '@/content/legal/shown-language';
import { cnCurrentVersionLabel } from '@/lib/changes-cn.generated';
import { NOINDEX } from '@/lib/page-metadata';
import { mobileRouteParams } from '@/lib/route-locale';

/** 到发布日和生效日的北京时间 0 点要自己变，不能停在构建那一刻。 */
export const dynamic = 'force-dynamic';

/** 应用内打开的隐私政策：国内站新文字生效前的现行版本。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function CurrentInAppPrivacyPage({ params, searchParams }: {
    params: Promise<{ lang: Locale }>;
    searchParams: Promise<{ scope?: string }>;
}) {
    const { lang } = await mobileRouteParams(params);
    const general = (await searchParams).scope === 'general';
    const label = cnCurrentVersionLabel(lang, general ? 'privacy' : 'mobile-privacy');
    if (!label) notFound();
    const { doc } = await loadLegalDoc(general ? 'privacy' : 'mobile-privacy', lang, 'current');
    return <LegalDoc doc={doc} referenceNotice={doc.shownIn ? `${label} ${legalShownNote(lang)}` : label} relatedResources={
        <a className="text-sm text-king-forest underline" href={`/mobile-account/${lang}/privacy${general ? '?scope=general' : ''}`}>{doc.title}</a>
    } />;
}
