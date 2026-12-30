// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The amounts of a top-up, in whole minor units (fen or US cents) from the price list to the order. No fractions of numbers. */
import { SITE_PRICING } from '@/lib/saas-pricing';

export const TOP_UP_AMOUNTS: number[] = SITE_PRICING.topUp?.amounts ?? [];
/** The one that is selected at first */
export const TOP_UP_DEFAULT: number | undefined = TOP_UP_AMOUNTS[Math.floor(TOP_UP_AMOUNTS.length / 2)];

/** 10000 -> "100", 1050 -> "10.50": what stands in the field. */
export function amountText(minor: number | undefined): string {
    if (minor === undefined) return '';
    const rest = minor % 100;
    return rest ? `${(minor - rest) / 100}.${String(rest).padStart(2, '0')}` : String(minor / 100);
}

/** What was typed, in minor units, or null. Whole units, or one of the offered amounts. */
export function amountMinor(text: string): number | null {
    const [, whole, cents = ''] = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim()) ?? [];
    if (whole === undefined) return null;
    const minor = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
    return minor > 0 && (minor % 100 === 0 || TOP_UP_AMOUNTS.includes(minor)) ? minor : null;
}
