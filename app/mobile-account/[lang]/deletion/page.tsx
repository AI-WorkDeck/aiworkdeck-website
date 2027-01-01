import { type Locale } from '@/i18n-config';
import { MobileAccountDeletion } from '@/components/legal/MobileAccountDeletion';
import { routeParams } from '@/lib/route-locale';

export default async function MobileDeletionPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    return <MobileAccountDeletion lang={lang} mobileOnly />;
}
