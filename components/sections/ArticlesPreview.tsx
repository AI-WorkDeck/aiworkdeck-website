import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { Reveal } from '@/components/motion/Reveal';
import { ArticleCard } from '@/components/articles/ArticleCard';
import { getArticles } from '@/lib/articles';

interface ArticlesPreviewProps {
    lang: Locale;
    dict: any;
}

/**
 * 首页文章预览区（服务端组件），替代此前的录屏 Showcase（dev-board#507）。
 * 只取最新 3 篇公众号文章，收口链接到 /articles 看全部。
 */
export function ArticlesPreview({ lang, dict }: ArticlesPreviewProps) {
    const t = dict.common.articlesPreview;
    const latest = getArticles().slice(0, 3);

    return (
        <section className="ide-section ide-articles" id="articles">
            <div className="ide-wrap">
                <div className="ide-section-head">
                    <div>
                        <p className="ide-eyebrow">{t.eyebrow}</p>
                        <h2 className="ide-display ide-h2">{t.title}</h2>
                        <p className="ide-body">{t.desc}</p>
                    </div>
                    <Link href={`/${lang}/articles`} className="ide-text-link">
                        {t.browseAll}<ArrowRight aria-hidden size={15} className="rtl:-scale-x-100" />
                    </Link>
                </div>
                <div className="ide-article-grid">
                    {latest.map((article, i) => (
                        <Reveal key={article.slug} delay={i * 70} className="h-full">
                            <ArticleCard lang={lang} article={article} readLabel={t.readOnWechat} size="compact" />
                        </Reveal>
                    ))}
                </div>
            </div>
        </section>
    );
}
