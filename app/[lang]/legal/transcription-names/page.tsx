// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { Block } from '@/components/legal/LegalDoc';
import { PageHero } from '@/components/layout/PageHero';
import { LEGAL_REFERENCE_NOTICE } from '@/content/legal';
import { TRANSCRIPTION_NAMES_UPDATED, transcriptionNames } from '@/content/legal/transcription-names';
import { isOffered } from '@/lib/features';
import { longDate } from '@/lib/long-date';
import { pageAlternates } from '@/lib/page-metadata';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await params;
    if (!isOffered('/legal/transcription-names')) notFound();
    const [title, description] = transcriptionNames[lang];
    return { title, description, alternates: pageAlternates(lang, '/legal/transcription-names') };
}

export default async function TranscriptionNamesPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await params;
    if (!isOffered('/legal/transcription-names')) notFound();
    const [title, summary, ...body] = transcriptionNames[lang];
    const privacy = (await getDictionary(lang)).common.footer.privacy;
    const notice = LEGAL_REFERENCE_NOTICE[lang];
    return (
        <div className="min-h-screen bg-neutral-gray-pale pb-24">
            <PageHero size="compact" width="6xl" eyebrow={privacy} title={title} subtitle={summary} />
            <div className="container mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-12">
                {notice && (
                    <aside role="note" dir="auto" className="mb-8 max-w-3xl rounded-xl border border-king-forest/20 bg-king-mint-lightest/60 px-5 py-3.5 text-[13.5px] leading-relaxed text-neutral-gray-dark">
                        {notice}
                    </aside>
                )}
                <article className="flex max-w-3xl flex-col gap-5">
                    <time dateTime={TRANSCRIPTION_NAMES_UPDATED} className="text-sm text-neutral-gray-dark">{longDate(TRANSCRIPTION_NAMES_UPDATED, lang)}</time>
                    {body.map(text => <Block key={text} block={{ type: 'p', text }} />)}
                    <a href={`/${lang}/legal/privacy`} className="text-sm text-king-forest underline">{privacy}</a>
                </article>
            </div>
        </div>
    );
}
