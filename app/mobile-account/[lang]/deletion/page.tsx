import { type Locale } from '@/i18n-config';
import { MobileAccountDeletion } from '@/components/legal/MobileAccountDeletion';
import { mobileRouteParams } from '@/lib/route-locale';

export default async function MobileDeletionPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await mobileRouteParams(params);
    return <MobileAccountDeletion lang={lang} mobileOnly />;
}
