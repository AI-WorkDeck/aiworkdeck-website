import { redirect } from 'next/navigation';

/** 旧地址：使用统计已经并入后台的「使用与留存」。 */
export default async function TelemetryPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ adminSite?: string }> }) {
    const { lang } = await params;
    const { adminSite } = await searchParams;
    redirect(`/${lang}/admin?tab=telemetry${adminSite === 'cn' || adminSite === 'intl' ? `&adminSite=${adminSite}` : ''}`);
}
