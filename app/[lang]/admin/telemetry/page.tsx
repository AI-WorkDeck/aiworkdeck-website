import { redirect } from 'next/navigation';
import { SITE_IDS } from '@/lib/site-config';
import { routeParams } from '@/lib/route-locale';

/** 旧地址：使用统计已经并入后台的「使用与留存」。 */
export default async function TelemetryPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ adminSite?: string }> }) {
    const { lang } = await routeParams(params);
    const { adminSite } = await searchParams;
    redirect(`/${lang}/admin?tab=telemetry${SITE_IDS.some(id => id === adminSite) ? `&adminSite=${adminSite}` : ''}`);
}
