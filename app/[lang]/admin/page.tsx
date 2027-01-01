import { getDictionary } from '@/get-dictionary';
import { isLocale, i18n } from '@/i18n-config';
import { AdminWorkspace } from './AdminWorkspace';
import { readView } from './view';
import type { Metadata } from 'next';
import { NOINDEX } from '@/lib/page-metadata';
import { routeParams } from '@/lib/route-locale';

export const dynamic = 'force-dynamic';

/** 不进索引：后台无导航入口，而 robots.txt 是 `Allow: /`，拦截只能落在页面自己的 meta 上。 */
export const metadata: Metadata = { robots: NOINDEX };

/** 维护者后台（无导航入口，直接访问 /zh/admin；鉴权在 API 层与面板内完成） */
export default async function AdminPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const { lang: requestedLang } = await routeParams(params);
    const lang = isLocale(requestedLang) ? requestedLang : i18n.defaultLocale;
    const { adminSites, authPage } = await getDictionary(lang);
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) if (typeof value === 'string') query.set(key, value);
    return (
        <div className="min-h-screen bg-white pb-24 pt-28">
            <div className="mx-auto max-w-[1160px] px-5 lg:px-10">
                <AdminWorkspace initial={readView(query)} copy={adminSites} tooMany={authPage.errors.too_many_attempts} lang={lang} />
            </div>
        </div>
    );
}
