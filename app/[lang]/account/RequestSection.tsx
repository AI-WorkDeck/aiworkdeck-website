// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Dictionary } from '@/get-dictionary';
import { LOCALE_META, type Locale } from '@/i18n-config';
import type { OwnRequest } from '@/lib/account-request-policy';
import { RequestForm } from './RequestForm';

/** The form and what this account has sent so far. */
export function RequestSection({ lang, dict, requests }: { lang: Locale; dict: Dictionary; requests: OwnRequest[] }) {
    const t = dict.accountRequest;
    const kinds = { refund: t.kindRefund, export: t.kindExport, other: t.kindOther };
    const statuses = { received: t.statusReceived, processing: t.statusProcessing, done: t.statusDone };
    const date = (iso: string) => new Date(iso).toLocaleDateString(LOCALE_META[lang].bcp47, { year: 'numeric', month: 'short', day: 'numeric' });
    return (
        <section id="request" className="scroll-mt-28 rounded-xl border border-neutral-gray-light bg-white p-6 shadow-sm md:p-8">
            <h2 className="text-xl font-semibold text-neutral-dark-bg">{t.title}</h2>
            <p className="mt-1.5 mb-6 text-sm leading-relaxed text-neutral-gray-medium">{t.desc}</p>
            <div className="max-w-xl"><RequestForm lang={lang} dict={{ accountRequest: dict.accountRequest, authPage: dict.authPage }} /></div>
            {requests.length > 0 && (
                <div className="mt-8 border-t border-neutral-gray-light pt-6">
                    <h3 className="text-sm font-semibold text-neutral-dark-bg">{t.listTitle}</h3>
                    <ul className="mt-2 divide-y divide-neutral-gray-light">
                        {requests.map(r => (
                            <li key={r.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                                <div className="min-w-0">
                                    <p className="text-neutral-gray-dark">{kinds[r.kind]}</p>
                                    <p className="mt-0.5 text-xs text-neutral-gray-medium"><bdi className="font-mono">{r.id}</bdi> · {date(r.createdAt)}</p>
                                </div>
                                <span className="shrink-0 font-medium text-king-forest">{statuses[r.status]}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}
