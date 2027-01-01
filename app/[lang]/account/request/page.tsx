// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDictionary } from '@/get-dictionary';
import type { Locale } from '@/i18n-config';
import { accountRequestsEnabled } from '@/lib/account-request-policy';
import { captchaClientConfig } from '@/lib/captcha';
import { mailEnabled } from '@/lib/mail-auth';
import { emailIsAccount } from '@/lib/mail-policy';
import { NOINDEX } from '@/lib/page-metadata';
import { getSessionUser } from '@/lib/sessions';
import { RequestForm } from '../RequestForm';
import { SiteNotice } from '../SiteNotice';
import { routeParams } from '@/lib/route-locale';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
    return { title: (await getDictionary((await routeParams(params)).lang)).accountRequest.title, robots: NOINDEX };
}

/** For people who cannot sign in: the address is confirmed by a code. Below /account so that every visitor of this site can reach it. */
export default async function RequestPage({ params }: { params: Promise<{ lang: Locale }> }) {
    const { lang } = await routeParams(params);
    if (!accountRequestsEnabled() || !emailIsAccount()) notFound();
    if (await getSessionUser()) redirect(`/${lang}/account#request`);
    const dict = await getDictionary(lang);
    const t = dict.accountRequest;
    return (
        <div className="min-h-screen bg-neutral-gray-pale pt-32 pb-24">
            <div className="gs-glass-stage container mx-auto px-4 max-w-md">
                <SiteNotice lang={lang} dict={dict} />
                <div className="gs-glass rounded-xl border border-neutral-gray-light bg-white p-8 shadow-sm">
                    <h1 className="text-xl font-bold text-king-forest">{t.title}</h1>
                    <p className="mt-3 text-sm text-neutral-gray-medium">{t.desc}</p>
                    <p className="mt-2 mb-6 text-sm text-neutral-gray-medium">{t.signedOutDesc}</p>
                    <RequestForm lang={lang} dict={{ accountRequest: dict.accountRequest, authPage: dict.authPage }} byEmail={{ mailReady: mailEnabled(), captcha: captchaClientConfig() }} />
                </div>
                <p className="mt-6 text-center text-sm">
                    <Link href={`/${lang}/account`} className="font-medium text-king-forest hover:underline">{t.backToSignIn}</Link>
                </p>
            </div>
        </div>
    );
}
