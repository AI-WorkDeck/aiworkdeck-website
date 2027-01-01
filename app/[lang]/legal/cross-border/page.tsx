import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { Block } from '@/components/legal/LegalDoc';
import { PageHero } from '@/components/layout/PageHero';
import { crossBorderNotice } from '@/lib/operator-change.generated';
import { brandName } from '@/lib/brand';
import { NOINDEX } from '@/lib/page-metadata';
import { TERMS_CHANGED } from '@/lib/site-config';
import { routeParams } from '@/lib/route-locale';

export const metadata: Metadata = { robots: NOINDEX };

/** 国际站的出境告知，从账户页的同意卡片打开。 */
export default async function CrossBorderPage({ params }: { params: Promise<{ lang: Locale }> }) {
    if (!TERMS_CHANGED) notFound();
    const { lang } = await routeParams(params);
    const { title, textLang, blocks } = crossBorderNotice(lang);
    return (
        <div lang={textLang} dir="ltr" className="min-h-screen bg-neutral-gray-pale pb-24">
            <PageHero size="compact" width="6xl" eyebrow={brandName(lang)} title={title} />
            <div className="container mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-12">
                <article className="flex max-w-3xl flex-col gap-5">{blocks.map((block, i) => <Block key={i} block={block} />)}</article>
            </div>
        </div>
    );
}
