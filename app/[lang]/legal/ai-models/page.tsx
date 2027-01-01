import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { Block } from '@/components/legal/LegalDoc';
import { PageHero } from '@/components/layout/PageHero';
import { brand } from '@/lib/brand';
import { aiModels } from '@/lib/changes-cn.generated';
import { MODEL_LIST } from '@/lib/features';
import { pageAlternates } from '@/lib/page-metadata';
import { routeParams } from '@/lib/route-locale';

/** 到发布日和生效日的北京时间 0 点要自己变，不能停在构建那一刻。 */
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await routeParams(params);
    const list = aiModels(lang);
    if (!MODEL_LIST || !list) notFound();
    return { title: list.title, alternates: pageAlternates(lang, '/legal/ai-models') };
}

/** 国内站平台 AI 的模型与接收方名单，不登录也能看；国际站和其他品牌没有这一页。 */
export default async function AiModelsPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    const list = aiModels(lang);
    if (!MODEL_LIST || !list) notFound();
    const { title, updated, textLang, blocks } = list;
    return (
        <div lang={textLang} dir="ltr" className="min-h-screen bg-neutral-gray-pale pb-24">
            <PageHero size="compact" width="6xl" eyebrow={brand.name.full} title={title} subtitle={updated} />
            <div className="container mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-12">
                <article className="flex max-w-3xl flex-col gap-5 [overflow-wrap:anywhere]">{blocks.map((block, i) => <Block key={i} block={block} />)}</article>
            </div>
        </div>
    );
}
