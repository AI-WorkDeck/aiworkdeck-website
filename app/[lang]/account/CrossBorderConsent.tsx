'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Locale } from '@/i18n-config';
import type { Dictionary } from '@/get-dictionary';
import { Button } from '@/components/ui/button';
import { FormNotice } from '@/components/ui/notice';
import { crossBorderPath } from '@/content/legal/cross-border-intl';
import { legalShownIn } from '@/content/legal/shown-language';

/** 单独同意过出境的账户：查看告知，撤回同意；撤回后一直显示之后怎么办。 */
export function CrossBorderConsent({ lang, copy, withdrawnOn }: {
    lang: Locale;
    copy: Dictionary['accountPage']['termsConsent'];
    /** 已经撤回时的日期。 */
    withdrawnOn?: string;
}) {
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const shownIn = legalShownIn(lang) ? 'en' : undefined;
    const after = copy.afterWithdrawal.split('**').map((part, i) => i % 2 ? <strong key={i}>{part}</strong> : part);

    const withdraw = async () => {
        setBusy(true); setError(false);
        const res = await fetch('/api/account/terms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'withdraw', lang }),
        }).catch(() => null);
        if (res?.ok) window.location.assign(`/${lang}/account`);
        else { setError(true); setBusy(false); }
    };

    const notice = <Link href={crossBorderPath(lang)} target="_blank" className="text-king-forest underline underline-offset-4">{copy.transferNoticeLink}</Link>;
    if (withdrawnOn) {
        return (
            <div lang={shownIn} dir={shownIn && 'ltr'} className="mb-6 rounded-xl border border-king-forest/25 bg-white p-5 text-sm leading-relaxed text-neutral-gray-dark">
                <p className="font-medium text-neutral-dark-bg">{copy.withdrawnOn.replace('{date}', withdrawnOn)}</p>
                <p className="mt-2 max-w-3xl">{after}</p>
                <p className="mt-2">{notice}</p>
            </div>
        );
    }
    return (
        <div lang={shownIn} dir={shownIn && 'ltr'} className="mb-4 text-sm text-neutral-gray-medium">
            <p>{notice}{' · '}<button type="button" aria-expanded={asking} onClick={() => setAsking(!asking)} className="text-king-forest underline underline-offset-4">{copy.withdraw}</button></p>
            {asking && <div className="mt-3 max-w-3xl rounded-xl border border-king-forest/25 bg-white p-5 leading-relaxed text-neutral-gray-dark">
                <p>{after}</p>
                {error && <FormNotice variant="error" className="mt-3">{copy.error}</FormNotice>}
                <div className="mt-4 flex flex-wrap gap-3">
                    <Button type="button" variant="outline" disabled={busy} onClick={withdraw}>{copy.withdraw}</Button>
                    <Button type="button" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>{copy.keep}</Button>
                </div>
            </div>}
        </div>
    );
}
