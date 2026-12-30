import Link from 'next/link';
import { Download, Wallet } from 'lucide-react';
import { Locale } from '@/i18n-config';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { PerkList } from '@/components/pricing/PerkList';
import { LICENSE_URL } from '@/lib/structured-data';
import { COMMERCIAL_LICENSE_URL } from '@/lib/saas-pricing';
import { formatSiteAmount } from '@/lib/site-config';
import { signupGrantDisplay, signupGrantLine } from '@/lib/signup-grant-display';
import { brand, REPO_URL } from '@/lib/brand';
import { SELLS_BOTH_UNLOCKS, SELLS_TOP_UP } from '@/lib/features';

/** 按需使用方案：本地免费起步、充值和功能解锁，保留开源许可入口。 */
export function OpenSourceCard({ lang, p, download, grantLabels, shop }: { lang: Locale; /** dict.pricingPage.openSource */ p: any; download: string; grantLabels?: any; /** The words for a top-up, and for the shop of unlocks */ shop: { topUp: string; unlocks: string } }) {
    const grant = signupGrantDisplay(lang);
    const grantLine = grant && grantLabels ? signupGrantLine(grant, grantLabels) : null;

    // The sentences about both ways to pay fit only a brand that has both.
    const sellsAll = SELLS_TOP_UP && SELLS_BOTH_UNLOCKS;
    const shopLink = SELLS_TOP_UP ? { href: '/account', label: sellsAll ? p.ctaSecondary : shop.topUp } : { href: '/marketplace/plugins', label: shop.unlocks };

    return (
        <Card className="flex flex-col rounded-2xl border border-neutral-gray-light bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-king-forest/35 hover:shadow-[0_20px_44px_-20px_rgba(32,63,56,0.2)]">
            <CardHeader className="border-b border-neutral-gray-light/70 pb-5">
                <CardTitle className="text-lg font-bold text-neutral-dark-bg">{p.title}</CardTitle>
                <div className="mt-2.5 font-display awd-num text-3xl font-bold tracking-tight text-neutral-dark-bg">{p.price}</div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-neutral-gray-medium">{sellsAll && p.desc}</p>
                {grantLine && <p className="mt-2 text-xs font-medium text-king-forest">{grantLine}</p>}
            </CardHeader>
            <CardContent className="flex-1 space-y-5 pt-6">
                <PerkList perks={[p.perk1, ...(SELLS_TOP_UP ? [p.perk2.replace('{topup}', formatSiteAmount(10000))] : []), ...(SELLS_BOTH_UNLOCKS ? [p.perk3] : []), p.perk4]} />
                {REPO_URL && <p className="border-t border-neutral-gray-light/60 pt-4 text-xs leading-relaxed text-neutral-gray-medium">
                    <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-king-forest hover:underline">AGPL-3.0</a>
                    {brand.isDefault && <>{' · '}<a href={COMMERCIAL_LICENSE_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-king-forest hover:underline">{p.agplLegalLink}</a></>}
                </p>}
            </CardContent>
            <CardFooter className="flex flex-col gap-2.5 pt-2">
                <Link href={`/${lang}/start`} className="w-full">
                    <Button className="w-full gap-2 bg-neutral-dark-bg font-bold text-white shadow-sm hover:bg-neutral-dark-bg/90">
                        <Download className="h-4 w-4" /> {download}
                    </Button>
                </Link>
                <Link href={`/${lang}${shopLink.href}`} className="w-full">
                    <Button variant="outline" className="w-full gap-2 border-neutral-gray-light font-semibold">
                        <Wallet className="h-4 w-4" /> {shopLink.label}
                    </Button>
                </Link>
            </CardFooter>
        </Card>
    );
}
