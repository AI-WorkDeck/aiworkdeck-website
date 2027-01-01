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

/** 应用内打开的服务条款：国内站新文字生效前的现行版本。国际站和没有新文字的语言没有这一页。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function CurrentInAppTermsPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await mobileRouteParams(params);
    const label = cnCurrentVersionLabel(lang, 'terms');
    if (!label) notFound();
    const { doc } = await loadLegalDoc('terms', lang, 'current');
    return <LegalDoc doc={doc} referenceNotice={doc.shownIn ? `${label} ${legalShownNote(lang)}` : label} relatedResources={
        <a className="text-sm text-king-forest underline" href={`/mobile-account/${lang}/terms`}>{doc.title}</a>
    } />;
}
