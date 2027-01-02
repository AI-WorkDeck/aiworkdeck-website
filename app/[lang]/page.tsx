import type { Metadata } from 'next';
import type { Locale } from '@/i18n-config';
import { CommunityHome } from '@/components/sections/CommunityHome';
import { pageAlternates } from '@/lib/page-metadata';
import { getDictionary } from '@/get-dictionary';
import { MARKETING } from '@/lib/features';
import { brandCopy } from '@/lib/brand-copy';
import { brandName } from '@/lib/brand';
import { routeParams } from '@/lib/route-locale';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
  const { lang } = await routeParams(params);
  const dict = await getDictionary(lang);
  return {
    title: { absolute: MARKETING ? dict.common.seo.homeTitle : `${brandName(lang)} · ${brandCopy(lang).tagline}` },
    alternates: pageAlternates(lang, ''),
  };
}

export default async function Home({ params }: { params: Promise<{ lang: Locale }> }) {
  const { lang } = await routeParams(params);
  return <CommunityHome lang={lang} />;
}
