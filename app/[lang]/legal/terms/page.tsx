import type { Metadata } from 'next';
import { Locale } from '@/i18n-config';
import { privacyNotice, versionLinks } from '@/lib/operator-change.generated';
import { VersionLinks } from '@/components/legal/VersionLinks';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { cnUpdateNote } from '@/lib/changes-cn.generated';
import { SITE_ID } from '@/lib/site-config';
import { loadLegalDoc } from '@/content/legal';
import { pageAlternates } from '@/lib/page-metadata';
import { routeParams } from '@/lib/route-locale';

/** 到发布日和生效日的北京时间 0 点要自己变，不能停在构建那一刻。 */
export const dynamic = 'force-dynamic';

/**
 * 先按站点、再按语言。两站的缔约主体、适用法与争议解决机构都不同，
 * 不是同一份文本的翻译问题——`generateMetadata` 与页面本体必须走同一个出口。
 */
export async function generateMetadata({
    params,
}: {
    params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
    const { lang } = await routeParams(params);
    const { doc } = await loadLegalDoc('terms', lang);
    return {
        title: doc.title,
        description: doc.intro.slice(0, 160),
        // 不发跨站 hreflang：两站的条款是不同缔约主体、不同适用法的两份文书，
        // 互指等于告诉搜索引擎它们是同一份合同的翻译版本
        alternates: pageAlternates(lang, '/legal/terms'),
    };
}

export default async function TermsPage({
    params,
}: {
    params: Promise<{ lang: Locale }>;
}) {
    const { lang } = await routeParams(params);
    const { doc, referenceNotice } = await loadLegalDoc('terms', lang);
    const links = versionLinks('terms', lang);
    return <LegalDoc doc={doc} notice={cnUpdateNote('terms', lang) ?? (SITE_ID === 'intl' ? privacyNotice(lang)?.text : undefined)} referenceNotice={referenceNotice} relatedResources={links.length > 0
        ? <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-king-forest"><VersionLinks links={links} /></nav>
        : undefined} />;
}
