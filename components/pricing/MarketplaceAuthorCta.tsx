import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { Button } from '@/components/ui/button';
import { siteConfig } from '@/lib/site-config';
import { interpolate } from '@/components/ui/interpolate';

/**
 * Marketplace author CTA. The share quotes the published Terms of Service §6 (CEO, 2026-11-29): cn states
 * 70% as Credits (not withdrawable); intl says paid submissions are not open yet.
 */
export function MarketplaceAuthorCta({
    lang,
    p,
}: {
    lang: Locale;
    /** dict.pricingPage.marketplaceAuthor */
    p: any;
}) {
    const termsHref = `/${lang}/legal/terms#marketplace`;
    const body = interpolate(siteConfig.allowPaidSubmissions ? p.body : p.bodyIntl, {
        terms: <Link href={termsHref} className="underline underline-offset-2 hover:text-king-forest">{p.termsLink}</Link>,
    });

    return (
        <section className="rounded-2xl border border-king-forest/25 bg-king-mint-lightest/65 px-6 py-8 text-neutral-dark-bg md:px-10 md:py-10">
            <div className="flex flex-col gap-6 md:flex-row md:items-center">
                <div className="flex-1">
                    <h2 className="text-xl font-semibold md:text-2xl">{siteConfig.allowPaidSubmissions ? p.title : p.titleIntl}</h2>
                    <p className="mt-3 max-w-2xl text-sm leading-relaxed text-neutral-gray-dark">{body}</p>
                </div>
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
                    <Link href={termsHref} data-analytics="pricing_marketplace_terms">
                        <Button className="w-full gap-2 bg-king-forest text-white hover:bg-king-forest/90">
                            {p.ctaTerms}
                            <ArrowUpRight className="h-4 w-4" />
                        </Button>
                    </Link>
                    <Link href={`/${lang}/skills/submit`} data-analytics="pricing_marketplace_submit">
                        <Button
                            variant="outline"
                            className="w-full border-king-forest/30 bg-transparent text-king-forest hover:bg-white/60"
                        >
                            {p.ctaSubmit}
                        </Button>
                    </Link>
                </div>
            </div>
        </section>
    );
}
