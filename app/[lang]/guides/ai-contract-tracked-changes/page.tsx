import type { Metadata } from 'next';
import type { Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { pageAlternates } from '@/lib/page-metadata';
import { GUIDE_PATHS, GuidePage } from '@/components/guides/GuidePage';
import { routeParams } from '@/lib/route-locale';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await routeParams(params);
    const t = (await getDictionary(lang)).guidesPage.trackedChanges;
    return {
        title: t.metaTitle,
        description: t.metaDescription,
        alternates: pageAlternates(lang, GUIDE_PATHS.trackedChanges, { crossSite: true }),
    };
}

export default async function TrackedChangesGuide({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    return <GuidePage lang={lang} guide="trackedChanges" />;
}
