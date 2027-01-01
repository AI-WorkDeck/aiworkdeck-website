import type { Metadata } from 'next';
import Image from 'next/image';
import { toBaseLocale, type Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { pageAlternates } from '@/lib/page-metadata';
import {
    EPISODES,
    EPISODE_SERIES,
    PROMO_DURATION_SEC,
    formatDuration,
    promoVideoId,
    videoSrc,
} from '@/lib/videos';
import { VideoPoster } from '@/components/home/VideoPoster';
import { VideoBrowser } from '@/components/videos/VideoBrowser';
import { heroImageFor, videoCopyFor } from '@/components/home/IdeHome';
import { plural } from '@/lib/plural';
import { routeParams } from '@/lib/route-locale';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await routeParams(params);
    const dict = await getDictionary(lang);
    return {
        title: dict.videosPage.metaTitle,
        description: dict.videosPage.metaDescription,
        alternates: pageAlternates(lang, '/videos', { crossSite: true }),
    };
}

/** 视频教程：全部操作教程，按系列分组、可搜索；宣传片（按语种配音）放在最后。视频经 /api/video 点播时现签 CDN 链接。 */
export default async function VideosPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    const dict = await getDictionary(lang);
    const t = dict.videosPage;
    const videoCopy = videoCopyFor(dict);
    const heroImage = heroImageFor(lang);
    const searchWords: Record<string, string> = t.searchWords;
    const groups = EPISODE_SERIES.map(series => {
        const eps = EPISODES.filter(e => e.series === series);
        return {
            series,
            name: t.series[series],
            count: plural(lang, eps.length, t.episodeCount),
            note: series === 'nonlit' ? t.nonlitLangNote : null,
            videos: eps.map(ep => ({
                id: ep.id,
                title: t.episodes[ep.id as keyof typeof t.episodes],
                words: `${searchWords[ep.id] ?? ''} ${t.series[series]}`,
                meta: `${t.series[series]} ${ep.id.slice(-2)} · ${formatDuration(ep.durationSec)}`,
                duration: formatDuration(ep.durationSec),
            })),
        };
    });

    return (
        <div className="ide-home">
            <VideoBrowser
                lang={lang}
                groups={groups}
                copy={{ title: t.title, play: t.play, placeholder: t.searchPlaceholder, empty: t.searchEmpty, clear: t.searchClear, poster: videoCopy }}
                after={
                    <section className="ide-section ide-series">
                        <div className="ide-wrap">
                            <h2 className="ide-display ide-h3">{t.promoTitle}</h2>
                            <p className="ide-note ide-series-note">{t.promoBody}</p>
                            <div className="ide-window">
                                <VideoPoster src={videoSrc(promoVideoId(lang))} label={dict.home.ide.hero.watch} duration={formatDuration(PROMO_DURATION_SEC)} videoLabel={dict.home.ide.hero.videoAria} copy={videoCopy}>
                                    <Image src={heroImage.src} alt={dict.home.ide.hero.imageAlt} width={heroImage.w} height={heroImage.h} sizes="(min-width: 1160px) 1080px, 100vw" className="ide-window-img" />
                                </VideoPoster>
                            </div>
                        </div>
                    </section>
                }
            >
                <p className="ide-eyebrow">{t.eyebrow}</p>
                <h1 className="ide-display ide-h2">{t.title}</h1>
                <p className="ide-body">{t.lead}</p>
                {toBaseLocale(lang) !== 'zh' && <p className="ide-video-language">{t.langNote}</p>}
            </VideoBrowser>
        </div>
    );
}
