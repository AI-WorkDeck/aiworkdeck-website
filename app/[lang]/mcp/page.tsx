// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { permanentRedirect } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import { routeParams } from '@/lib/route-locale';

export default async function McpRedirect({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    permanentRedirect(`/${lang}/marketplace/mcp`);
}
