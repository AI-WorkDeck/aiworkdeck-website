// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PageHero } from '@/components/layout/PageHero';
import type { getDictionary } from '@/get-dictionary';
import type { Locale } from '@/i18n-config';
import { brandCopy } from '@/lib/brand-copy';

/** The home page of a brand without the default brand's marketing pages; every sentence comes from its copy.json. */
export function BrandHome({ lang, dict }: { lang: Locale; dict: Awaited<ReturnType<typeof getDictionary>> }) {
    const copy = brandCopy(lang);
    return (
        <div className="min-h-screen pb-24">
            <PageHero title={copy.tagline} subtitle={copy.lead} eyebrow={copy.edition}>
                <div className="flex flex-wrap gap-3">
                    <Button asChild><Link href={`/${lang}/start`}>{dict.common.webWorkbench.download}</Link></Button>
                    <Button asChild variant="outline"><Link href={`/${lang}/marketplace`}>{dict.common.nav.marketplace}</Link></Button>
                </div>
            </PageHero>
            <section className="container mx-auto max-w-6xl px-4 pt-12 md:px-8">
                {copy.sourcesCaption && <h2 className="text-2xl font-semibold tracking-tight text-neutral-dark-bg">{copy.sourcesCaption}</h2>}
                <ul className="mt-6 flex flex-wrap gap-3">
                    {copy.sources.map(source => (
                        <li key={source} className="rounded-xl border border-neutral-gray-light bg-white px-5 py-3 text-[15px] text-neutral-gray-dark">{source}</li>
                    ))}
                </ul>
                {copy.valueStatement && <p className="mt-12 text-xl leading-relaxed text-neutral-gray-dark">{copy.valueStatement}</p>}
            </section>
        </div>
    );
}
