import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { PerkList } from '@/components/pricing/PerkList';
import { hasWeeklyLimit, PRO_INTRO_MONTHS, SITE_SAAS_PRICING, SUBSCRIPTION_LIMITS } from '@/lib/saas-pricing';
import { ProCheckout } from '@/components/pricing/ProCheckout';
import { isProPurchaseEnabled } from '@/lib/pro-purchase-flag';
import { siteConfig } from '@/lib/site-config';
import { brand } from '@/lib/brand';
import { SELLS_BOTH_UNLOCKS } from '@/lib/features';

/**
 * 个人 Pro 主推卡。
 * 两站都突出首 3 月体验价 + 正价划线：国内站 ¥9.9 / ¥149（微信），国际站 $1.99 / $19.99（Stripe）。
 */
export function ProCard({ lang, p }: { lang: Locale; /** dict.pricingPage.pro */ p: any }) {
    const isWxpay = siteConfig.paymentChannel === 'wxpay';
    const allowance = (hasWeeklyLimit(SUBSCRIPTION_LIMITS) ? p.perk1 : p.perk1NoWeek).replace('{monthlyCredits}', String(SUBSCRIPTION_LIMITS.monthlyCents / 100))
        .replace('{weeklyCredits}', String(SUBSCRIPTION_LIMITS.weeklyCents / 100));
    const intro = !!SITE_SAAS_PRICING.proIntroMonthly;
    const standardPriceLine = p.price.replace('{monthly}', SITE_SAAS_PRICING.proMonthly);
    const introPriceLine = intro ? p.price.replace('{monthly}', SITE_SAAS_PRICING.proIntroMonthly) : standardPriceLine;
    const introNote = intro && p.introNote
        ?.replace('{months}', String(PRO_INTRO_MONTHS))
        .replace('{intro}', SITE_SAAS_PRICING.proIntroMonthly)
        .replace('{standard}', SITE_SAAS_PRICING.proMonthly);
    // zh introBadge spells out the CNY intro price, so the USD site keeps the generic badge.
    const badgeLabel = isWxpay && intro && p.introBadge ? p.introBadge : p.badge;
    const ctaLabel = intro && p.ctaIntro
        ? p.ctaIntro.replace('{price}', SITE_SAAS_PRICING.proIntroMonthly)
        : p.ctaSecondary;

    return (
        <Card className="relative flex flex-col overflow-hidden rounded-2xl border-2 border-king-forest bg-white shadow-[0_24px_52px_-20px_rgba(32,63,56,0.3)]">
            <span className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-king-forest via-king-mint to-king-forest" />
            {badgeLabel && (
                <div className="absolute right-0 top-1.5 rounded-bl-lg bg-king-forest px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
                    {badgeLabel}
                </div>
            )}
            <CardHeader className="border-b border-neutral-gray-light/70 pb-5">
                <CardTitle className="text-lg font-bold text-king-forest">{p.title}</CardTitle>
                <div className="mt-2.5 flex flex-wrap items-baseline gap-2.5">
                    <span className="font-display text-3xl font-bold tracking-tight text-neutral-dark-bg">
                        {introPriceLine}
                    </span>
                    {intro && <span className="text-base font-medium text-neutral-gray-medium line-through">
                        {standardPriceLine}
                    </span>}
                </div>
                {introNote && (
                    <p className="mt-1.5 text-xs font-medium text-king-forest">{introNote}</p>
                )}
                {/* data-legal-pending: 试用协议措辞待创始人/counsel */}
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-neutral-gray-medium" data-legal-pending="founder-counsel">
                    {p.trial}
                </p>
            </CardHeader>
            <CardContent className="flex-1 space-y-4 pt-6">
                <PerkList perks={[allowance, ...(SELLS_BOTH_UNLOCKS ? [p.perk2] : []), p.perk3, p.perk4]} />
                {brand.isDefault && <p className="border-t border-neutral-gray-light/60 pt-4 text-xs leading-relaxed text-neutral-gray-medium">{p.excludes}</p>}
            </CardContent>
            <CardFooter className="flex flex-col gap-2.5 pt-2">
                <ProCheckout
                    lang={lang}
                    ctaLabel={ctaLabel}
                    labels={{ ...p.checkout, introNote: p.introNote }}
                    purchaseEnabled={isProPurchaseEnabled()}
                />
                <Link href={`/${lang}/start`} className="w-full" data-analytics="pricing_pro_trial">
                    <Button variant="outline" className="w-full gap-2 border-king-forest/40 font-semibold text-king-forest hover:bg-king-mint-lightest/50">
                        <Sparkles className="h-4 w-4" /> {p.ctaPrimary}
                    </Button>
                </Link>
                <p className="text-center text-[11px] leading-relaxed text-neutral-gray-medium">{p.footnote}</p>
            </CardFooter>
        </Card>
    );
}
