// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { NextResponse } from 'next/server';
import { publicEntityForRequest } from '@/lib/request-entity';
import { siteConfig, US_SITE_ORIGIN } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

/**
 * RFC 9116 /.well-known/security.txt (served via the rewrite in next.config.ts).
 * Uses the active site/host legal contact email and origin without hardcoding brand values.
 */
export async function GET() {
    const { entity, isUs } = await publicEntityForRequest();
    const origin = (isUs && US_SITE_ORIGIN) || siteConfig.origin;
    const body = [
        `Contact: mailto:${entity.contactEmail}`,
        'Expires: 2027-12-31T23:59:59.000Z',
        'Preferred-Languages: zh, en',
        `Canonical: ${origin}/.well-known/security.txt`,
        '',
    ].join('\n');

    return new NextResponse(body, {
        status: 200,
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
        },
    });
}
