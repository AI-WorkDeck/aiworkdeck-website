import Image, { getImageProps } from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, Minus, Star } from 'lucide-react';
import { i18n, LOCALE_META, pickLocale, toBaseLocale, type Locale } from '@/i18n-config';
import type { getDictionary } from '@/get-dictionary';
import { RELEASES } from '@/content/releases';
import { REPO_URL } from '@/lib/structured-data';
import { OPEN_SOURCE_CARDS, WEB_EDITOR } from '@/lib/features';
import { getGithubStars } from '@/lib/github-stars';
import { getLatestVersion } from '@/lib/latest-release';
import { plural } from '@/lib/plural';
import { PRO_INTRO_MONTHS, SAAS_PRICING } from '@/lib/saas-pricing';
import { siteConfig } from '@/lib/site-config';
import { signupGrantDisplay, signupGrantLine } from '@/lib/signup-grant-display';
import {
    EPISODES,
    EPISODE_SERIES,
    FEATURED_EPISODE_IDS,
    PROMO_DURATION_SEC,
    formatDuration,
    posterThumbSrc,
    promoVideoId,
    videoSrc,
    episodePath,
} from '@/lib/videos';
import { ZoomFrame } from '@/components/home/ZoomFrame';
import { VideoPoster, type VideoPosterCopy } from '@/components/home/VideoPoster';
import { GlassMotion } from '@/components/home/GlassMotion';

type Dict = Awaited<ReturnType<typeof getDictionary>>;

/**
 * 首页（官网升级 2026-11，方向 A「纸与墨」，用户批准）。
 * 定位与文案对齐整体介绍视频 T99：对话框是命令行 → 以案为单位 / 答案有出处 / 全程留痕。
 * 设计与取舍见 DESIGN.md「首页 · 纸与墨」与 /Users/Shared/claude-work/官网升级/01-诊断与方案.md。
 */

const PILLAR_IMAGES: Record<'zh' | 'en', { src: string; w: number; h: number; fit?: 'contain' | 'zoom' }[]> = {
    // 教程系列真实界面（虚构案件）：AI 核查结论旁的文书 / 手机现场采集与电脑卷宗 / 插件市场
    zh: [
        { src: '/images/home/pillar-case-zh.webp', w: 1800, h: 1012 },
        { src: '/images/home/pillar-field-zh.webp', w: 1800, h: 1125 },
        { src: '/images/home/pillar-market-zh.webp', w: 1800, h: 1012 },
    ],
    // 英文：首屏同一张干净的诉讼演示图；现场采集与插件市场为英文界面实拍（虚构案件）
    en: [
        { src: '/images/home/hero-en.webp', w: 3200, h: 2000 },
        { src: '/images/home/pillar-field-en.webp', w: 1800, h: 1012 },
        { src: '/images/home/pillar-market-en.webp', w: 1800, h: 1012 },
    ],
};

/** 首屏真实界面：中英文用信息更完整的诉讼演示图，其余语种用该语种原生界面截图（同一三栏布局） */
export function heroImageFor(lang: Locale): { src: string; w: number; h: number } {
    if (lang === 'zh') return { src: '/images/home/hero-zh.webp', w: 3200, h: 2000 };
    if (lang === 'en') return { src: '/images/home/hero-en.webp', w: 3200, h: 2000 };
    return { src: `/images/hero-workspace-${lang}-native.png`, w: 2698, h: 1662 };
}

/** 手机首屏：AI 面板的局部放大图（整张截图缩到手机宽度，字读不出） */
const HERO_PHONE = { w: 722, h: 902 };

export function videoCopyFor(dict: Dict): VideoPosterCopy {
    const h = dict.home.ide.hero;
    return { closeLabel: h.closeVideo, loading: h.videoLoading, error: h.videoError, retry: h.videoRetry };
}

function GithubMark({ size = 16 }: { size?: number }) {
    return (
        <svg aria-hidden width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.23 1.87.87 2.33.67.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
        </svg>
    );
}

export async function IdeHome({ lang, dict }: { lang: Locale; dict: Dict }) {
    const t = dict.home.ide;
    const v = dict.videosPage;
    const base = toBaseLocale(lang);
    const stars = getGithubStars();
    const latestVersion = await getLatestVersion();
    const localeCount = i18n.locales.length;
    const dateFmt = new Intl.DateTimeFormat(LOCALE_META[lang].bcp47, { year: 'numeric', month: 'short', day: 'numeric' });
    const changelog = RELEASES.slice(0, 3).map(r => ({
        version: r.version,
        date: dateFmt.format(new Date(`${r.date}T00:00:00`)),
        headline: 'contentKey' in r ? dict.updatesPage[r.contentKey].headline : pickLocale(r.headline, lang),
    }));
    const featured = FEATURED_EPISODE_IDS.map(id => EPISODES.find(e => e.id === id)!);
    const pillarImages = PILLAR_IMAGES[base];
    const heroImage = heroImageFor(lang);
    const videoCopy = videoCopyFor(dict);
    const heroCommon = { alt: t.hero.imageAlt, loading: 'eager', fetchPriority: 'high' } as const;
    const { props: heroWide } = getImageProps({ ...heroCommon, src: heroImage.src, width: heroImage.w, height: heroImage.h, sizes: '(min-width: 1320px) 1240px, 100vw' });
    const { props: heroPhone } = getImageProps({ ...heroCommon, src: `/images/home/hero-phone-${lang}.webp`, width: HERO_PHONE.w, height: HERO_PHONE.h, sizes: '100vw' });
    const zoomCopy = { label: t.zoom.label, labelTouch: t.zoom.labelTouch, zoomIn: t.zoom.zoomIn, zoomOut: t.zoom.zoomOut };

    return (
        <div className="ide-home gx">
            <GlassMotion />
            {/* 空气底：固定的一层柔光渐变，供玻璃层折射；不随滚动重绘 */}
            <div className="gx-air" aria-hidden />

            {/* ── Hero ── */}
            <section className="gx-hero">
                <div className="gx-aurora" aria-hidden data-aurora><i /><i /><i /><i /><i /></div>
                <div className="ide-wrap gx-hero-copy">
                    <div className="gx-badges" data-reveal>
                        <span className="gx-glass gx-chip">{t.hero.openSource}</span>
                        {latestVersion && (
                            <Link href={`/${lang}/updates`} className="gx-chip-link">
                                <span className="gx-glass gx-chip" data-shine>
                                    {t.hero.releaseBadge.replace('{version}', latestVersion)}
                                    <ArrowRight aria-hidden size={13} className="rtl:-scale-x-100" />
                                </span>
                            </Link>
                        )}
                    </div>
                    <h1 className="gx-h1" data-reveal>{t.hero.title}</h1>
                    <p className="gx-tagline" data-reveal>{t.hero.tagline}</p>
                    <p className="gx-lead" data-reveal>{t.hero.lead}</p>
                    <div className="gx-ctas" data-reveal>
                        <Link href={`/${lang}/start`} className="gx-btn gx-btn-primary" data-shine>
                            {dict.common.webWorkbench.download}
                            <ArrowRight aria-hidden size={16} className="rtl:-scale-x-100" />
                        </Link>
                        {OPEN_SOURCE_CARDS && <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="gx-btn gx-glass" data-shine>
                            <GithubMark />
                            {t.hero.star}
                            {stars !== null && stars > 0 && <span className="ide-btn-count">{stars.toLocaleString(LOCALE_META[lang].bcp47)}</span>}
                        </a>}
                    </div>
                    <div className="gx-sublinks" data-reveal>
                        {/* W35: the no-install web version, for locked-down work computers. Plain link: no engine prefetch on the home page. */}
                        {WEB_EDITOR && <a href={`/web/?lang=${lang}`} className="gx-link">{dict.startPage.webFallback.link}</a>}
                        {(siteConfig.paymentChannel === 'wxpay' || signupGrantDisplay(lang)) && (() => {
                            const grant = signupGrantDisplay(lang);
                            const grantLine = grant && dict.common?.grant ? signupGrantLine(grant, dict.common.grant) : null;
                            if (siteConfig.paymentChannel === 'wxpay' && t.hero.introOffer && SAAS_PRICING.proIntroMonthly) {
                                return (
                                    <Link href={`/${lang}/pricing?checkout=pro`} className="gx-link gx-link-quiet">
                                        {t.hero.introOffer
                                            .replace('{intro}', SAAS_PRICING.proIntroMonthly)
                                            .replace('{standard}', SAAS_PRICING.proMonthly)
                                            .replace('{months}', String(PRO_INTRO_MONTHS))}
                                    </Link>
                                );
                            }
                            return grantLine ? <span className="gx-grant">{grantLine}</span> : null;
                        })()}
                        <span className="gx-meta">{t.hero.meta.replace('{count}', String(localeCount))}</span>
                    </div>
                </div>

                <div className="ide-wrap-wide gx-stage-wrap">
                    {/* 滚动时真实界面从倾斜升起到正面（--hp 由 GlassMotion 写入；减少动态时直接正面） */}
                    <div className="gx-stage" data-hero-stage>
                        <div className="gx-window">
                            <div className="gx-window-bar" aria-hidden><span /><span /><span /></div>
                            <VideoPoster
                                src={videoSrc(promoVideoId(lang))}
                                label={t.hero.watch}
                                duration={formatDuration(PROMO_DURATION_SEC)}
                                videoLabel={t.hero.videoAria}
                                copy={videoCopy}
                            >
                                <ZoomFrame hiResSrc={heroImage.src} copy={zoomCopy}>
                                    <picture>
                                        <source media="(max-width: 760px)" srcSet={heroPhone.srcSet} sizes={heroPhone.sizes} width={HERO_PHONE.w} height={HERO_PHONE.h} />
                                        <img {...heroWide} className="ide-window-img" />
                                    </picture>
                                </ZoomFrame>
                            </VideoPoster>
                        </div>
                        {/* 截图本身不镜像，标注位置跟随截图（物理方向），RTL 下也保持 ltr */}
                        <ol className="gx-zones" aria-hidden dir="ltr">
                            <li className="gx-glass" style={{ left: '3%' }}><span>1</span>{t.hero.zoneCase}</li>
                            <li className="gx-glass" style={{ left: '44%' }}><span>2</span>{t.hero.zoneDoc}</li>
                            <li className="gx-glass" style={{ right: '3%' }}><span>3</span>{t.hero.zoneAi}</li>
                        </ol>
                    </div>
                </div>

                <div className="ide-wrap">
                    <dl className="gx-facts" data-reveal>
                        <div><dd>AGPLv3</dd><dt>{t.facts.license}</dt></div>
                        <div><dd>{localeCount}</dd><dt>{t.facts.languages}</dt></div>
                        <div><dd>{t.facts.platformsValue}</dd><dt>{t.facts.platforms}</dt></div>
                        <div><dd>{t.facts.localValue}</dd><dt>{t.facts.local}</dt></div>
                        {stars !== null && stars > 0 && <div><dd>{stars.toLocaleString(LOCALE_META[lang].bcp47)}</dd><dt>{plural(lang, stars, t.facts.stars)}</dt></div>}
                    </dl>
                </div>
            </section>

            {/* ── 为什么是 IDE：真实界面导览（滚动或点分段控件，镜头依次推到卷宗、文书、AI） ── */}
            <section className="gx-why">
                <div className="ide-wrap gx-why-head">
                    <p className="gx-eyebrow" data-reveal>{t.why.eyebrow}</p>
                    <h2 className="gx-h2" data-reveal>{t.why.title}</h2>
                    <p className="gx-body" data-reveal>{t.why.body}</p>
                </div>
                <div className="gx-tour" data-tour data-step="0" data-native={heroImage.src.endsWith('-native.png') || undefined}>
                    <div className="gx-tour-sticky">
                        <div className="gx-tour-inner">
                            <div className="gx-seg gx-glass" role="group" aria-label={t.why.ideTitle}>
                                <span className="gx-seg-thumb" aria-hidden />
                                {[t.hero.zoneCase, t.hero.zoneDoc, t.hero.zoneAi].map((z: string, i: number) => (
                                    <button key={z} type="button" data-tour-go={i} aria-pressed={i === 0}>{z}</button>
                                ))}
                            </div>
                            <div className="gx-tour-frame">
                                <div className="gx-tour-view">
                                    {/* eslint-disable-next-line @next/next/no-img-element -- 同一张首屏图，已由上方 Next Image 预加载；这里要整图做位移缩放 */}
                                    <ZoomFrame copy={zoomCopy} hint={t.zoom.hint} lockable maxScale={2.5}>
                                        <img src={heroImage.src} alt="" width={heroImage.w} height={heroImage.h} className="gx-tour-img" loading="lazy" decoding="async" />
                                    </ZoomFrame>
                                </div>
                                <div className="gx-tour-captions" aria-live="polite">
                                    {t.why.idePoints.map((p: string, i: number) => (
                                        <p key={p} className="gx-tour-caption gx-glass" data-cap={i}>
                                            <span className="gx-tour-num">{[t.hero.zoneCase, t.hero.zoneDoc, t.hero.zoneAi][i]}</span>
                                            <span className="gx-tour-text"><Check aria-hidden size={18} />{p}</span>
                                        </p>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="ide-wrap gx-chat" data-reveal>
                    <p className="gx-chat-title">{t.why.chatTitle}</p>
                    <ul>{t.why.chatPoints.map((p: string) => <li key={p}><Minus aria-hidden size={14} />{p}</li>)}</ul>
                    <p className="gx-note">{t.why.note}</p>
                </div>
            </section>

            {/* ── 三件事 ── */}
            <section className="gx-section gx-pillars">
                <div className="ide-wrap">
                    <p className="gx-eyebrow" data-reveal>{t.pillars.eyebrow}</p>
                    <h2 className="gx-h2" data-reveal>{t.pillars.title}</h2>
                    {t.pillars.items.map((item: { title: string; body: string; alt: string }, i: number) => (
                        <div key={item.title} className={`gx-row${i % 2 ? ' is-reverse' : ''}`}>
                            <div className="gx-row-text" data-reveal>
                                <span className="gx-row-num">{String(i + 1).padStart(2, '0')}</span>
                                <h3 className="gx-h3">{item.title}</h3>
                                <p className="gx-body">{item.body}</p>
                            </div>
                            <div className={`gx-shot${pillarImages[i].fit ? ` is-${pillarImages[i].fit}` : ''}`} data-reveal="zoom">
                                <Image
                                    src={pillarImages[i].src}
                                    alt={item.alt}
                                    width={pillarImages[i].w}
                                    height={pillarImages[i].h}
                                    sizes="(min-width: 1024px) 680px, 100vw"
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── 视频教程 ── */}
            <section className="gx-section gx-videos">
                <div className="ide-wrap">
                    <div className="gx-section-head" data-reveal>
                        <div>
                            <p className="gx-eyebrow">{t.videos.eyebrow}</p>
                            <h2 className="gx-h2">{t.videos.title}</h2>
                            <p className="gx-body">{t.videos.body.replace('{count}', String(EPISODES.length))}</p>
                        </div>
                        <Link href={`/${lang}/videos`} className="gx-btn gx-glass gx-btn-sm" data-shine>
                            {t.videos.all}<ArrowRight aria-hidden size={15} className="rtl:-scale-x-100" />
                        </Link>
                    </div>
                    <nav className="gx-ctas gx-ctas-start gx-series-nav" aria-label={v.title}>
                        {EPISODE_SERIES.map(series => (
                            <Link key={series} href={`/${lang}/videos#${series}`} className="gx-btn gx-glass gx-btn-sm">{v.series[series]}</Link>
                        ))}
                    </nav>
                    <ul className="gx-episodes">
                        {featured.map((ep, i) => (
                            <li key={ep.id} id={`video-${ep.id}`} data-reveal style={{ ['--d' as string]: `${(i % 3) * 70}ms` }}>
                                <VideoPoster
                                    src={videoSrc(ep.id)}
                                    label={`${v.play} · ${v.episodes[ep.id as keyof typeof v.episodes]}`}
                                    duration={formatDuration(ep.durationSec)}
                                    videoLabel={v.episodes[ep.id as keyof typeof v.episodes]}
                                    copy={videoCopy}
                                    variant="card"
                                    className="ide-episode-media"
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element -- 已是压好的小图 */}
                                    <img src={posterThumbSrc(ep.id)} alt="" loading="lazy" width={800} height={450} />
                                </VideoPoster>
                                <p className="gx-episode-meta">{v.series[ep.series]} · {formatDuration(ep.durationSec)}</p>
                                {/* Native navigation preserves this card position even after refreshing the episode. */}
                                <p className="gx-episode-title"><a href={episodePath(lang, ep.id)}>{v.episodes[ep.id as keyof typeof v.episodes]}</a></p>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            {/* ── 开源（深色舞台，玻璃仓库卡浮在光晕上） ── */}
            {OPEN_SOURCE_CARDS && <section className="gx-section gx-open">
                <div className="gx-open-glow" aria-hidden />
                <div className="ide-wrap gx-open-grid">
                    <div data-reveal>
                        <p className="gx-eyebrow">{t.openSource.eyebrow}</p>
                        <h2 className="gx-h2">{t.openSource.title}</h2>
                        <p className="gx-body">{t.openSource.body}</p>
                        <div className="gx-ctas gx-ctas-start">
                            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="gx-btn gx-btn-light">
                                <Star aria-hidden size={16} />{t.openSource.star}
                            </a>
                            <a href={`${REPO_URL}/blob/master/.github/CONTRIBUTING.md`} target="_blank" rel="noopener noreferrer" className="gx-btn gx-glass-dark" data-shine>
                                {t.openSource.contributing}<ArrowUpRight aria-hidden size={15} />
                            </a>
                        </div>
                    </div>
                    <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="gx-repo gx-glass-dark" data-shine data-reveal="zoom">
                        <span className="gx-repo-name"><GithubMark size={18} />{REPO_URL.replace('https://github.com/', '').replace('/', ' / ')}</span>
                        <span className="gx-repo-stats">
                            <span>{t.openSource.license} AGPL-3.0</span>
                            {latestVersion && <span>{t.openSource.latest} v{latestVersion}</span>}
                        </span>
                        <span className="gx-repo-term" dir="ltr">
                            <span className="gx-repo-term-label">{t.openSource.runFromSource}</span>
                            <code>$ git clone {REPO_URL}</code>
                        </span>
                    </a>
                </div>
            </section>}

            {/* ── 更新日志 ── */}
            <section className="gx-section gx-changelog">
                <div className="ide-wrap">
                    <div className="gx-section-head" data-reveal>
                        <div>
                            <p className="gx-eyebrow">{t.changelog.eyebrow}</p>
                            <h2 className="gx-h2">{t.changelog.title}</h2>
                        </div>
                        <Link href={`/${lang}/updates`} className="gx-btn gx-glass gx-btn-sm" data-shine>
                            {t.changelog.all}<ArrowRight aria-hidden size={15} className="rtl:-scale-x-100" />
                        </Link>
                    </div>
                    <ol className="gx-log">
                        {changelog.map((r, i) => (
                            <li key={r.version} data-reveal style={{ ['--d' as string]: `${i * 80}ms` }}>
                                <span className="gx-log-v">v{r.version} · {r.date}</span>
                                <p>{r.headline}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>
        </div>
    );
}

/** 收尾：放在文章与定价之后，作为整页最后一屏 */
export function IdeFinal({ lang, dict }: { lang: Locale; dict: Dict }) {
    const t = dict.home.ide.final;
    return (
        <section className="ide-home gx-final-wrap">
            <div className="ide-wrap">
                <div className="gx-final" data-reveal="zoom">
                    <h2 className="gx-final-title">{t.line1}<br /><em>{t.line2}</em></h2>
                    <div className="gx-ctas">
                        <Link href={`/${lang}/start`} className="gx-btn gx-btn-primary" data-shine>{dict.common.webWorkbench.download}<ArrowRight aria-hidden size={16} className="rtl:-scale-x-100" /></Link>
                        {OPEN_SOURCE_CARDS && <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="gx-btn gx-glass" data-shine><Star aria-hidden size={16} />{t.star}</a>}
                    </div>
                </div>
            </div>
        </section>
    );
}
