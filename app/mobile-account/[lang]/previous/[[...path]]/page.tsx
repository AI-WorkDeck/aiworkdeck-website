import type { Metadata } from 'next';
import type { Locale } from '@/i18n-config';
import { PreviousText } from '@/components/legal/PreviousText';
import { NOINDEX } from '@/lib/page-metadata';
import { mobileRouteParams } from '@/lib/route-locale';

export const metadata: Metadata = { robots: NOINDEX };

export default async function PreviousTextsPage({ params }: { params: Promise<{ lang: Locale; path?: string[] }> }) {
    const { lang, path } = await mobileRouteParams(params);
    return <PreviousText path={path} lang={lang} base={`/mobile-account/${lang}`} privacyHref={`/mobile-account/${lang}/privacy?scope=general`} />;
}
