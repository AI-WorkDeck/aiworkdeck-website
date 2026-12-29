// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locale } from '@/i18n-config';
import { brandCopy } from '@/lib/brand-copy';
import { SELLS_BOTH_UNLOCKS, SELLS_TOP_UP } from '@/lib/features';
import { PRO_INTRO_MONTHS, SITE_PRICING, SITE_SAAS_PRICING } from '@/lib/saas-pricing';

/** The intro price, the standard price and the number of months in a text of the dictionary. */
export const introText = (text: string): string => text
    .replace('{months}', String(PRO_INTRO_MONTHS))
    .replace('{intro}', SITE_SAAS_PRICING.proIntroMonthly)
    .replace('{standard}', SITE_SAAS_PRICING.proMonthly);

/**
 * The head of the pricing page for a brand of its own: its edition, its plan and the price. The default brand's
 * sentences say that the software is free and open source, which is not for us to say for another brand.
 */
export function offerHero(/** dict.pricingPage */ t: any, lang: Locale): { eyebrow: string; title: string; subtitle: string } {
    const eyebrow = brandCopy(lang).edition || t.eyebrow;
    const { pro } = SITE_PRICING;
    if (!pro) return { eyebrow, title: t.title, subtitle: SELLS_TOP_UP && SELLS_BOTH_UNLOCKS ? t.openSource.desc : '' };
    const price = pro.intro === undefined ? SITE_SAAS_PRICING.proMonthly : SITE_SAAS_PRICING.proIntroMonthly;
    return { eyebrow, title: `${t.pro.title}: ${t.pro.price.replace('{monthly}', price)}`, subtitle: pro.intro === undefined ? t.pro.trial : introText(t.pro.introNote) };
}
