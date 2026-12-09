import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { Reveal } from '@/components/motion/Reveal';
import { signupGrantDisplay, signupGrantLine } from '@/lib/signup-grant-display';
import { PRO_INTRO_MONTHS, SITE_SAAS_PRICING } from '@/lib/saas-pricing';

/**
 * 首页定价摘要（dev-board#509）。
 *
 * 2026-10-09：主 CTA 改指独立 `/{lang}/pricing`（不再 faq#pricing）。
 * `id="pricing"` 必须留着：站外与历史链接里的 `/#pricing` 都锚在这里。
 */
export function PricingTeaser({ lang, dict }: { lang: Locale; dict: any }) {
    const p = dict.common.pricing;
    const grant = signupGrantDisplay(lang);
    const grantLine = grant ? signupGrantLine(grant, dict.common.grant) : null;
    // Prices follow the site's currency (POLISH W4): both sites sell Pro with the same intro offer.
    const introOfferLine = p.teaser.introOffer
        ? p.teaser.introOffer
            .replace('{intro}', SITE_SAAS_PRICING.proIntroMonthly)
            .replace('{standard}', SITE_SAAS_PRICING.proMonthly)
            .replace('{months}', String(PRO_INTRO_MONTHS))
        : null;

    return (
        <section id="pricing" className="ide-section ide-pricing scroll-mt-20">
            <div className="ide-wrap">
                <Reveal>
                    <p className="ide-eyebrow">{p.eyebrow}</p>
                    <h2 className="ide-display ide-h2">{p.title}</h2>
                    <p className="ide-body">{p.teaser.line.replace('{price}', SITE_SAAS_PRICING.proMonthly)}</p>
                    {(introOfferLine || grantLine) && (
                        <p className="ide-offer">
                            {introOfferLine && <span>{introOfferLine}</span>}
                            {grantLine && <span>{grantLine}</span>}
                        </p>
                    )}
                    <div className="ide-ctas ide-ctas-start">
                        <Link href={`/${lang}/pricing`} className="ide-btn ide-btn-primary">
                            {p.teaser.primary}
                            <ArrowRight aria-hidden size={16} className="rtl:-scale-x-100" />
                        </Link>
                        <Link href={`/${lang}/start`} className="ide-btn ide-btn-ghost">
                            {p.teaser.secondary}
                        </Link>
                    </div>
                </Reveal>
            </div>
        </section>
    );
}
