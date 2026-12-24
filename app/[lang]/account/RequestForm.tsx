'use client';

// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Locale } from '@/i18n-config';
import type { Dictionary } from '@/get-dictionary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FormNotice } from '@/components/ui/notice';
import { Captcha, type CaptchaConfig, type CaptchaHandle } from '@/components/captcha/Captcha';
import { DETAILS_MAX, REQUEST_KINDS, type OwnRequest, type RequestKind } from '@/lib/account-request-policy';
import { readApiJson } from '@/lib/api-result';

/**
 * The two-field request form. Signed in: the session says who is asking. With byEmail: the address is proven by a
 * code first, and every message is the same whether or not an account has that address.
 */
export function RequestForm({ lang, dict, byEmail }: {
    lang: Locale;
    dict: Pick<Dictionary, 'accountRequest' | 'authPage'>;
    byEmail?: { mailReady: boolean; captcha: CaptchaConfig | null };
}) {
    const t = dict.accountRequest;
    const a = dict.authPage;
    const errors: Record<string, string> = {
        ...a.errors,
        details_too_long: t.tooLong.replace('{n}', String(DETAILS_MAX)),
        too_many_today: t.tooManyToday,
    };
    const router = useRouter();
    const [kind, setKind] = useState<RequestKind>('refund');
    const [details, setDetails] = useState('');
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState<'' | 'sending' | 'submitting' | 'challenge'>('');
    const [cooldown, setCooldown] = useState(0);
    const [codeSent, setCodeSent] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState<OwnRequest | null>(null);
    // Image check for visitors whose browser cannot load the usual one, as on the sign-in form.
    const [compat, setCompat] = useState(false);
    const [challenge, setChallenge] = useState<{ id: string; image: string } | null>(null);
    const [answer, setAnswer] = useState('');
    const captchaRef = useRef<CaptchaHandle | null>(null);
    useEffect(() => {
        if (!cooldown) return;
        const timer = setTimeout(() => setCooldown(v => Math.max(0, v - 1)), 1000);
        return () => clearTimeout(timer);
    }, [cooldown]);

    async function post(url: string, body: object) {
        const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await readApiJson(response);
        if (!response.ok) throw new Error((data?.error === 'code_send_failed' && data.message) || errors[data?.error] || a.errors.generic);
        return data;
    }
    async function run(what: typeof busy, work: () => Promise<void>) {
        setBusy(what); setError('');
        try { await work(); }
        catch (e) { setError(e instanceof TypeError ? a.errors.account_network_failed : e instanceof Error ? e.message : a.errors.generic); }
        finally { setBusy(''); }
    }
    const loadChallenge = () => run('challenge', async () => {
        if (!email.trim()) throw new Error(a.compatContactFirst);
        setCompat(true); setChallenge(null); setAnswer('');
        setChallenge(await post('/api/auth/captcha-challenge', { email, purpose: 'login' }));
    });
    const sendCode = () => run('sending', async () => {
        setCodeSent(false);
        if (compat && (!challenge || !/^[a-z0-9]{6}$/i.test(answer.trim()))) throw new Error(a.compatAnswerFirst);
        const captchaToken = compat ? `local:${challenge!.id}:${answer.trim()}` : byEmail?.captcha ? await captchaRef.current?.getToken() ?? '' : '';
        if (!compat && byEmail?.captcha && !captchaToken) throw new Error(a.errors.captcha_failed);
        if (compat) { setChallenge(null); setAnswer(''); } // works once
        await post('/api/account-requests/send-code', { email, captchaToken });
        setCodeSent(true); setCooldown(60);
    });
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        void run('submitting', async () => {
            const data = await post(byEmail ? '/api/account-requests/by-email' : '/api/account-requests', { kind, details, ...(byEmail ? { email, code } : {}) });
            setDone(data.request); setDetails(''); setCode(''); setCodeSent(false);
            if (!byEmail) router.refresh();
        });
    };

    if (done) return (
        <div>
            <div role="status" className="rounded-xl border border-neutral-gray-light bg-king-forest-lightest px-4 py-4 text-king-forest">
                <p className="font-semibold">{t.statusReceived}</p>
                <p className="mt-1 text-sm">{t.doneNumber.replace('{id}', done.id)}</p>
                {byEmail && <p className="mt-1 text-[13px]">{t.doneKeep}</p>}
            </div>
            <button type="button" className="mt-4 text-sm font-medium text-king-forest underline underline-offset-4" onClick={() => setDone(null)}>{t.another}</button>
        </div>
    );

    return (
        <form onSubmit={submit} className="flex flex-col gap-5">
            {byEmail && <>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="request-email">{a.email}</Label>
                    <Input id="request-email" type="email" autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setChallenge(null); setAnswer(''); }} required disabled={!!busy} />
                </div>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="request-code">{a.mailCode}</Label>
                    <div className="flex gap-2">
                        <Input id="request-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} required disabled={!!busy} />
                        <Button type="button" variant="outline" className="shrink-0 whitespace-nowrap" onClick={sendCode} disabled={!!busy || cooldown > 0 || !email || !byEmail.mailReady}>
                            {cooldown ? a.resendIn.replace('{n}', String(cooldown)) : a.sendCode}
                        </Button>
                    </div>
                </div>
                <div className="flex flex-col gap-2">
                    <button type="button" className="text-start text-sm text-king-forest underline" disabled={!!busy} onClick={loadChallenge}>
                        {busy === 'challenge' ? a.compatLoading : compat ? a.compatRefresh : a.compatUse}
                    </button>
                    {compat && <p className="text-xs text-neutral-gray-medium">{a.compatHint}</p>}
                    {compat && challenge && <>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a one-time data: image */}
                        <img src={challenge.image} width={210} height={70} alt={a.compatImage} />
                        <Input aria-label={a.compatAnswer} placeholder={a.compatAnswer} value={answer} maxLength={6} autoComplete="off" onChange={e => setAnswer(e.target.value)} disabled={!!busy} />
                    </>}
                    {!compat && byEmail.captcha && <Captcha config={byEmail.captcha} handleRef={captchaRef} />}
                </div>
                {!byEmail.mailReady && <FormNotice variant="error">{a.errors.service_unavailable}</FormNotice>}
                {codeSent && <FormNotice variant="success">{a.codeSentSimple}</FormNotice>}
            </>}
            <div className="flex flex-col gap-2">
                <Label htmlFor="request-kind">{t.kindLabel}</Label>
                <select id="request-kind" value={kind} onChange={e => setKind(e.target.value as RequestKind)} disabled={!!busy}
                    className="h-10 w-full rounded-lg border border-neutral-gray-light bg-white px-3 text-sm text-ink focus-visible:border-king-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-king-forest/20 disabled:opacity-50">
                    {REQUEST_KINDS.map(k => <option key={k} value={k}>{{ refund: t.kindRefund, export: t.kindExport, other: t.kindOther }[k]}</option>)}
                </select>
            </div>
            <div className="flex flex-col gap-2">
                <Label htmlFor="request-details">{t.detailsLabel}</Label>
                <Textarea id="request-details" value={details} onChange={e => setDetails(e.target.value)} maxLength={DETAILS_MAX} rows={4} aria-describedby="request-details-hint" disabled={!!busy} className="rounded-lg" />
                <p id="request-details-hint" className="text-xs text-neutral-gray-medium">{t.detailsHint.replace('{n}', String(DETAILS_MAX))}</p>
            </div>
            {error && <FormNotice variant="error">{error}</FormNotice>}
            <Button type="submit" className={byEmail ? '' : 'sm:self-start'} disabled={!!busy || (byEmail && !byEmail.mailReady)}>{busy === 'submitting' ? a.submitting : t.submit}</Button>
            <p className="text-[13px] text-neutral-gray-medium">
                {t.deletePrompt}{' '}
                <Link href={`/${lang}/account#delete-account`} className="text-king-forest underline underline-offset-2">{t.deleteLink}</Link>
            </p>
        </form>
    );
}
