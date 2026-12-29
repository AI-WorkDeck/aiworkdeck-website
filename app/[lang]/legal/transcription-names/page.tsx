// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Metadata } from 'next';
import type { Locale } from '@/i18n-config';
import { getDictionary } from '@/get-dictionary';
import { Block } from '@/components/legal/LegalDoc';
import { PageHero } from '@/components/layout/PageHero';
import { transcriptionNames } from '@/content/legal/transcription-names';
import { pageAlternates } from '@/lib/page-metadata';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    const { lang } = await params;
    const [title, description] = transcriptionNames[lang];
    return { title, description, alternates: pageAlternates(lang, '/legal/transcription-names') };
}

export default async function TranscriptionNamesPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await params;
    const [title, summary, ...body] = transcriptionNames[lang];
    const privacy = (await getDictionary(lang)).common.footer.privacy;
    return (
        <div className="min-h-screen bg-neutral-gray-pale pb-24">
            <PageHero size="compact" width="6xl" eyebrow={privacy} title={title} subtitle={summary} />
            <div className="container mx-auto max-w-6xl px-4 pt-10 md:px-8 md:pt-12">
                <article className="flex max-w-3xl flex-col gap-5">
                    {body.map(text => <Block key={text} block={{ type: 'p', text }} />)}
                    <a href={`/${lang}/legal/privacy`} className="text-sm text-king-forest underline">{privacy}</a>
                </article>
            </div>
        </div>
    );
}
