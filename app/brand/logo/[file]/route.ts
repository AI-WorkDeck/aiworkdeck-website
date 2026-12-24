// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { brand } from '@/lib/brand';
import { brandPicture } from '@/lib/brand-picture';

// The logos of single languages, for example /brand/logo/en.png. Read once, while building.
export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = () => brand.logoLocales.map(lang => ({ file: `${lang}.png` }));

export const GET = async (_: Request, { params }: { params: Promise<{ file: string }> }) => {
    const lang = (await params).file.replace(/\.png$/, '');
    return brand.logoLocales.includes(lang) ? brandPicture(`logo/${lang}.png`) : new Response(null, { status: 404 });
};
