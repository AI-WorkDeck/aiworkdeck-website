import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { pickLocale, type Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { isOffered, WEB_EDITOR } from '@/lib/features';
import { PageHero } from '@/components/layout/PageHero';
import { ZoomFrame } from '@/components/home/ZoomFrame';
import { Button } from '@/components/ui/button';

export const GUIDE_PATHS = {
    hideNames: '/guides/hide-names-before-ai',
    trackedChanges: '/guides/ai-contract-tracked-changes',
} as const;

export type GuideKey = keyof typeof GUIDE_PATHS;

/** 真实界面截图，合同是虚构的。中文页用中文界面，其余语言用英文界面（图注写明）。 */
const SHOTS: Record<GuideKey, { zh: Shot; en: Shot }> = {
    hideNames: {
        zh: { src: '/images/guides/hide-names-zh.webp', w: 980, h: 1395 },
        en: { src: '/images/guides/hide-names-en.webp', w: 980, h: 2275 },
    },
    trackedChanges: {
        zh: { src: '/images/guides/tracked-changes-zh.webp', w: 1330, h: 560 },
        en: { src: '/images/guides/tracked-changes-en.webp', w: 1330, h: 660 },
    },
};
interface Shot { src: string; w: number; h: number }

const H2 = 'font-display text-[26px] leading-tight text-ink md:text-[32px]';

export async function GuidePage({ lang, guide }: { lang: Locale; guide: GuideKey }) {
    const dict = await getDictionary(lang);
    const c = dict.guidesPage.common;
    const t = dict.guidesPage[guide];
    const zoom = dict.home.ide.zoom;
    const other: GuideKey = guide === 'hideNames' ? 'trackedChanges' : 'hideNames';
    const shot = pickLocale(SHOTS[guide], lang);
    const tall = shot.h > shot.w;

    const image = (
        <Image src={shot.src} alt={t.imageAlt} width={shot.w} height={shot.h} className="h-auto w-full" sizes={tall ? '(min-width: 1024px) 440px, 100vw' : '(min-width: 1024px) 960px, 100vw'} />
    );
    const figure = (
        <figure className={tall ? 'mx-auto w-full max-w-[440px]' : 'mt-8'}>
            <div className="overflow-hidden rounded-lg border border-neutral-gray-light bg-neutral-white">
                {tall ? image : (
                    <ZoomFrame copy={{ label: zoom.label, labelTouch: zoom.labelTouch, zoomIn: zoom.zoomIn, zoomOut: zoom.zoomOut }}>{image}</ZoomFrame>
                )}
            </div>
            <figcaption className="mt-3 text-sm leading-relaxed text-ink-body">{t.caption}</figcaption>
        </figure>
    );
    const appSteps = (
        <ol className="mt-6 list-decimal space-y-4 ps-6 text-[17px] leading-relaxed text-ink-body marker:font-semibold marker:text-pine">
            {t.appSteps.map((s: string) => <li key={s} className="ps-1">{s}</li>)}
        </ol>
    );
    const limits = (
        <section className="mt-12">
            <h2 className={H2}>{c.limits}</h2>
            <ul className="mt-5 list-disc space-y-3 ps-6 text-[17px] leading-relaxed text-ink-body">
                {t.limits.map((s: string) => <li key={s} className="ps-1">{s}</li>)}
            </ul>
        </section>
    );

    return (
        <>
            <PageHero eyebrow={c.eyebrow} title={t.title} subtitle={t.subtitle} size="compact" width="5xl" />
            <div className="container mx-auto max-w-5xl px-4 py-10 md:px-8 md:py-14">
                <section>
                    <h2 className={H2}>{t.stepsTitle}</h2>
                    <ol className="mt-6 grid gap-x-10 gap-y-7 md:grid-cols-2">
                        {t.steps.map((s: { title: string; body: string }, i: number) => (
                            <li key={s.title}>
                                <h3 className="text-lg font-semibold text-ink"><span className="me-2 text-pine">{i + 1}.</span>{s.title}</h3>
                                <p className="mt-2 text-[17px] leading-relaxed text-ink-body">{s.body}</p>
                            </li>
                        ))}
                    </ol>
                </section>

                <section className="mt-12">
                    <h2 className={H2}>{t.exampleTitle}</h2>
                    <dl className="mt-5 divide-y divide-neutral-gray-light rounded-lg border border-neutral-gray-light bg-neutral-white">
                        {t.example.map((e: { label: string; text: string }) => (
                            <div key={e.label} className="px-5 py-4">
                                <dt className="text-sm font-semibold text-pine">{e.label}</dt>
                                <dd className="mt-1 text-[17px] leading-relaxed text-ink [overflow-wrap:anywhere]">{e.text}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                {tall ? (
                    <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_440px]">
                        <div>
                            <h2 className={H2}>{c.inApp}</h2>
                            {appSteps}
                            <div className="hidden lg:block">{limits}</div>
                        </div>
                        {figure}
                        <div className="-mt-10 lg:hidden">{limits}</div>
                    </div>
                ) : (
                    <>
                        <section className="mt-14">
                            <h2 className={H2}>{c.inApp}</h2>
                            {appSteps}
                            {figure}
                        </section>
                        {limits}
                    </>
                )}

                <p className="mt-12 text-[17px] text-ink-body">
                    {c.next}{' · '}
                    <Link href={`/${lang}${GUIDE_PATHS[other]}`} className="inline-block py-2.5 font-semibold text-king-forest underline decoration-king-gold underline-offset-4 hover:decoration-king-forest">
                        {dict.guidesPage[other].title}
                    </Link>
                </p>

                <section className="mt-8 border-t border-neutral-gray-light pt-10">
                    <h2 className={H2}>{c.endTitle}</h2>
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                        <Button asChild size="lg">
                            <Link href={`/${lang}/start`}>{dict.common.webWorkbench.download}<ArrowRight aria-hidden size={16} className="ms-2 rtl:-scale-x-100" /></Link>
                        </Button>
                        {WEB_EDITOR && (
                            <Button asChild size="lg" variant="outline">
                                {/* 不用 WebVersionLink：它滚进视野就预下载约 100 MB，文章读者不该白耗流量。 */}
                                <a href={`/web?lang=${lang}`}>{c.tryWeb}</a>
                            </Button>
                        )}
                        {isOffered('/pricing') && (
                            <Link href={`/${lang}/pricing`} className="inline-flex min-h-11 items-center px-2 text-king-forest underline underline-offset-4">{c.pricing}</Link>
                        )}
                    </div>
                    {WEB_EDITOR && <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-body">{t.webNote}</p>}
                </section>
            </div>
        </>
    );
}
