import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { Block } from '@/components/legal/LegalDoc';
import { PageHero } from '@/components/layout/PageHero';
import { aiModels } from '@/content/legal/ai-models-cn';
import { pageAlternates } from '@/lib/page-metadata';
import { SITE_ID } from '@/lib/site-config';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await params;
    return { title: aiModels(lang).title, alternates: pageAlternates(lang, '/legal/ai-models') };
}

/** 国内站平台 AI 的模型与接收方名单，不登录也能看；国际站没有这一页。 */
export default async function AiModelsPage({ params }: { params: Promise<{ lang: Locale }> }) {
    if (SITE_ID !== 'cn') notFound();
    const { lang } = await params;
    const { title, updated, textLang, blocks } = aiModels(lang);
    return (
        <div lang={textLang} dir="ltr" className="min-h-screen bg-neutral-gray-pale pb-24">
            <PageHero size="compact" width="6xl" eyebrow="AI WorkDeck" title={title} subtitle={updated} />
            <div className="container mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-12">
                <article className="flex max-w-3xl flex-col gap-5 [overflow-wrap:anywhere]">{blocks.map((block, i) => <Block key={i} block={block} />)}</article>
            </div>
        </div>
    );
}
