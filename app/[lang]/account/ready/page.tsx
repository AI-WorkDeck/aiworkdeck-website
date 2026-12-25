import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDictionary } from '@/get-dictionary';
import { Locale } from '@/i18n-config';
import { getLatestRelease, RELEASES_PAGE_URL } from '@/lib/latest-release';
import { getSessionUser } from '@/lib/sessions';
import { siteConfig } from '@/lib/site-config';
import { maskPhoneForName } from '@/lib/users';
import { NOINDEX } from '@/lib/page-metadata';
import { ReadyStep } from './ReadyStep';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: NOINDEX };

/** Where a new account lands: one next step. Everything else stays on the account page. */
export default async function AccountReadyPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await params;
    const user = await getSessionUser();
    if (!user) redirect(`/${lang}/account`);
    // The start page already has the step for a phone: send the link to the computer, or get the phone app
    if (/iPhone|Android|Mobile/i.test((await headers()).get('user-agent') ?? '')) redirect(`/${lang}/start`);
    const [dict, release] = await Promise.all([getDictionary(lang), getLatestRelease()]);
    const t = dict.accountReady;
    const account = user.email || (user.phone ? maskPhoneForName(user.phone) : '');

    return (
        <div className="min-h-screen bg-neutral-gray-pale px-4 pt-36 pb-24">
            <div className="mx-auto max-w-md">
                <h1 className="text-3xl font-semibold text-neutral-dark-bg">{t.title}</h1>
                {account && <p className="mt-3 break-all text-sm text-neutral-gray-medium">{t.signedInAs.replace('{account}', account)}</p>}
                <ReadyStep t={t} webUrl={`/web/?lang=${lang}`} startUrl={`${siteConfig.host}/${lang}/start`}
                    releasesUrl={RELEASES_PAGE_URL} hasMac={!!release?.mac} hasWin={!!release?.win} />
                <p className="mt-12 text-sm">
                    <Link href={`/${lang}/account`} className="text-neutral-gray-medium underline underline-offset-4 hover:text-king-forest">{t.account}</Link>
                </p>
            </div>
        </div>
    );
}
