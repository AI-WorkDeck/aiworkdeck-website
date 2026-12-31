// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { notFound } from 'next/navigation';
import { isLocale, type Locale } from '@/i18n-config';

/**
 * The params of a page under `app/[lang]`, or the site's 404 when `lang` is not a language the site offers.
 *
 * Paths the middleware skips (`/foo.png`, `/api`, `/apix/...`) reach `[lang]` with any first segment. The layout
 * checks it too, but Next renders a page beside its layout, not after it, so a page that indexes `LOCALE_META[lang]`
 * could throw a TypeError first and turn the 404 into a 500. Every page and generateMetadata reads params through
 * this (scripts/verify-unknown-lang.mts holds them to it).
 */
export async function routeParams<P extends { lang: string }>(params: Promise<P>): Promise<P & { lang: Locale }> {
    const resolved = await params;
    if (!isLocale(resolved.lang)) notFound();
    return resolved as P & { lang: Locale };
}
