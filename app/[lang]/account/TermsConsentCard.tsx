'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Locale } from '@/i18n-config';
import type { Dictionary } from '@/get-dictionary';
import { Button } from '@/components/ui/button';
import { FormNotice } from '@/components/ui/notice';
import { interpolate } from '@/components/ui/interpolate';
import { readApiJson } from '@/lib/api-result';
import { crossBorderPath } from '@/content/legal/cross-border-intl';
import { previousTextsPath } from '@/content/legal/previous-link';
import { legalShownIn } from '@/content/legal/shown-language';
import { siteConfig } from '@/lib/site-config';
import { samePagePath } from '@/lib/terms-required';

/** 国际站老账户的同意卡片：不挡页面，只有点「同意」才算同意。 */
export function TermsConsentCard({ lang, copy, update, version, required, back, original, crossBorder }: {
    lang: Locale;
    copy: Dictionary['accountPage']['termsConsent'];
    /** 已和美国公司签约、同意过旧版本的账户：只说这次更新了什么，不说换约。 */
    update?: Dictionary['accountPage']['termsUpdate'];
    version: string;
    /** 因为充值或购买被带到这里。 */
    required: boolean;
    /** 点「同意」后回去继续下单的站内地址。 */
    back?: string;
    /** 这个账户的原签约方。 */
    original: string;
    /** 原签约方是北京公富时要单独同意的出境告知版本；其他账户没有这一项。 */
    crossBorder?: string;
}) {
    const [hidden, setHidden] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [ticked, setTicked] = useState(false);
    const [tickNeeded, setTickNeeded] = useState(false);

    const send = async (action: 'agree' | 'later') => {
        if (action === 'agree' && crossBorder && !ticked) { setTickNeeded(true); return; }
        setBusy(true); setError(false);
        try {
            const res = await fetch('/api/account/terms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(action === 'agree' ? { action, version, lang, ...(crossBorder && ticked ? { crossBorder } : {}) } : { action }),
            });
            await readApiJson(res);
            const next = action === 'agree' ? samePagePath(back) : null;
            if (res.ok && next) window.location.assign(next);
            else if (res.ok) setHidden(true);
            else setError(true);
        } catch {
            setError(true);
        }
        setBusy(false);
    };

    if (hidden) return null;
    const entity = siteConfig.legalEntity;
    const gap = lang === 'zh' ? '' : ' '; // 中文标点后不空格
    // 换约卡片的译文还没有核对，和条款页一样先显示英文；更新说明用页面自己的语言
    const shownIn = !update && legalShownIn(lang) ? 'en' : undefined;
    const words = update ?? copy;
    const link = 'font-medium text-king-forest underline underline-offset-4';
    const to = (href: string, label: string) => <Link href={href} target="_blank" className={link}>{label}</Link>;
    const transferNotice = to(crossBorderPath(lang), copy.transferNoticeLink);
    return (
        <section lang={shownIn} dir={shownIn && 'ltr'} aria-labelledby="terms-consent-title" className="mb-6 rounded-xl border border-king-forest/25 bg-white p-5 sm:p-6">
            <h2 id="terms-consent-title" className="text-xl font-semibold text-neutral-dark-bg">{words.title}</h2>
            {required && <FormNotice variant="info" className="mt-3">{words.required}</FormNotice>}
            {update ? <div className="mt-3 max-w-3xl space-y-2 text-sm leading-relaxed text-neutral-gray-dark">
                <p>{update.change}</p>
                <p>{interpolate(update.agreeBody, { terms: to(`/${lang}/legal/terms`, update.termsLink), privacy: to(`/${lang}/legal/privacy`, update.privacyLink) })}</p>
                {!required && <p>{update.declineBody}</p>}
            </div> : <div className="mt-3 max-w-3xl space-y-2 text-sm leading-relaxed text-neutral-gray-dark">
                <p>{interpolate(copy.operator, { company: entity.nameEn, address: entity.registeredAddress.en, email: entity.contactEmail })}</p>
                <p><strong>{copy.agreeLead}</strong>{gap}{interpolate(copy.agreeBody, {
                    terms: to(`/${lang}/legal/terms`, copy.termsLink),
                    privacy: to(`/${lang}/legal/privacy`, copy.privacyLink),
                    mobilePrivacy: to(`/${lang}/legal/mobile-privacy`, copy.mobilePrivacyLink),
                    original,
                })}</p>
                <p><strong>{copy.declineLead}</strong>{gap}{interpolate(copy.declineBody, { previousTexts: to(previousTextsPath(lang), copy.previousLink) })}</p>
                {crossBorder && <p>{interpolate(copy.crossBorder, { transferNotice })}</p>}
            </div>}
            {crossBorder && <div className="mt-4 max-w-3xl">
                <label className="flex items-start gap-2.5 text-sm leading-relaxed text-neutral-dark-bg">
                    <input type="checkbox" checked={ticked} onChange={e => { setTicked(e.target.checked); setTickNeeded(false); }}
                        aria-required aria-invalid={tickNeeded} aria-describedby={tickNeeded ? 'cross-border-needed' : undefined} className="mt-1 h-4 w-4 shrink-0 accent-king-forest" />
                    <span>{copy.crossBorderBox}{gap}{interpolate(copy.crossBorderSee, { transferNotice })}</span>
                </label>
                {tickNeeded && <p id="cross-border-needed" role="alert" className="mt-2 text-sm text-red-600">{copy.crossBorderNeeded}</p>}
            </div>}
            {error && <FormNotice variant="error" className="mt-4">{words.error}</FormNotice>}
            <div className="mt-5 flex flex-wrap gap-3">
                <Button type="button" disabled={busy} aria-disabled={!!crossBorder && !ticked} className={crossBorder && !ticked ? 'opacity-50' : undefined} onClick={() => send('agree')}>{words.agree}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => send('later')}>{words.later}</Button>
            </div>
        </section>
    );
}
