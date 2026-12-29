import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n-config';
import { Block, LegalDoc } from '@/components/legal/LegalDoc';
import { PageHero } from '@/components/layout/PageHero';
import { loadLegalDoc } from '@/content/legal';
import {
    loadPreviousTexts, PREVIOUS_COMPANY, PREVIOUS_VERSIONS, previousNote, previousTitle, correctionsBlocks, correctionsTitle, type PreviousVersion,
} from '@/lib/operator-change.generated';
import { brandName } from '@/lib/brand';
import { previousTextsPath } from '@/content/legal/previous-link';
import { TERMS_CHANGED } from '@/lib/site-config';

const DOCS = ['terms', 'privacy', 'mobile-privacy'] as const;
type Doc = (typeof DOCS)[number];

/** 国际站两版原文本和更正说明，网站与应用内两个地址共用：入口页、`/{版本}/{文本}`、`/corrections`。国内站没有。 */
export async function PreviousText({ path = [], lang, base, privacyHref }: { path?: string[]; lang: Locale; base: string; privacyHref: string }) {
    if (!TERMS_CHANGED) notFound();
    const root = previousTextsPath(lang, base);
    const [first, second] = path;

    if (path.length === 2 && PREVIOUS_VERSIONS.includes(first as PreviousVersion) && DOCS.includes(second as Doc)) {
        const texts = await loadPreviousTexts(first as PreviousVersion, lang);
        // 手机隐私政策页原来就不显示译文说明
        const referenceNotice = second === 'mobile-privacy' ? undefined : (await loadLegalDoc(second as 'terms' | 'privacy', lang)).referenceNotice;
        return <LegalDoc doc={texts[second as Doc]} notice={previousNote(lang, first as PreviousVersion)} referenceNotice={referenceNotice}
            relatedResources={<nav className="flex flex-wrap gap-x-6 gap-y-2">
                <a className="text-sm text-king-forest underline" href={root}>{previousTitle(lang)}</a>
                <a className="text-sm text-king-forest underline" href={`${root}/${first}/corrections`}>{correctionsTitle(lang)}</a>
            </nav>} />;
    }

    if (path.length === 2 && PREVIOUS_VERSIONS.includes(first as PreviousVersion) && second === 'corrections') {
        return <Page lang={lang} title={correctionsTitle(lang)} nav={<nav className="flex flex-wrap gap-x-6 gap-y-2">
            <a className="text-sm text-king-forest underline" href={root}>{previousTitle(lang)}</a>
            <span className="text-sm">{PREVIOUS_COMPANY[first as PreviousVersion][lang === 'zh' ? 'zh' : 'en']}</span>
        </nav>}>{correctionsBlocks(first as PreviousVersion, lang).map((block, i) => <Block key={i} block={block} />)}</Page>;
    }
    if (path.length > 0) notFound();
    const privacy = <a className="text-sm text-king-forest underline" href={privacyHref}>{(await loadLegalDoc('privacy', lang)).doc.title}</a>;

    const versions = await Promise.all(PREVIOUS_VERSIONS.map(async v => ({ version: v, texts: await loadPreviousTexts(v, lang) })));
    return (
        <Page lang={lang} title={previousTitle(lang)} nav={privacy}>
            <p className="text-[15px] leading-[1.95] text-neutral-gray-dark">{previousNote(lang)}</p>
            {versions.map(({ version, texts }) => (
                <section key={version} className="border-b border-neutral-gray-light pb-8">
                    <h2 className="text-lg font-bold text-neutral-dark-bg">{PREVIOUS_COMPANY[version][lang === 'zh' ? 'zh' : 'en']}</h2>
                    <ul className="mt-4 flex flex-col gap-2">
                        {DOCS.map(d => <li key={d}><a className="text-[15px] text-king-forest underline" href={`${root}/${version}/${d}`}>{texts[d].title}</a></li>)}
                        <li><a className="text-[15px] text-king-forest underline" href={`${root}/${version}/corrections`}>{correctionsTitle(lang)}</a></li>
                    </ul>
                </section>
            ))}
        </Page>
    );
}

function Page({ lang, title, nav, children }: { lang: Locale; title: string; nav: ReactNode; children: ReactNode }) {
    return (
        <div className="min-h-screen bg-neutral-gray-pale pb-24">
            <PageHero size="compact" width="6xl" eyebrow={brandName(lang)} title={title}>{nav}</PageHero>
            <div className="container mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-12">
                <article className="flex max-w-3xl flex-col gap-5">{children}</article>
            </div>
        </div>
    );
}
