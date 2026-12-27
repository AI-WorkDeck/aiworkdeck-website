// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { accountRequestsEnabled } from '@/lib/account-request-policy';
import { AccountRequestError, readBody, requestError, SCENE_ACCOUNT_REQUEST } from '@/lib/account-requests';
import { CaptchaRejected, verifyCaptcha } from '@/lib/captcha';
import { CodeSendBlocked } from '@/lib/code-send-guard';
import { clientIp } from '@/lib/login-throttle';
import { MailCooldownError, MailError, mailEnabled, normalizeEmail, sendCode } from '@/lib/mail-auth';
import { emailIsAccount } from '@/lib/mail-policy';

/** Code for someone who cannot sign in. Sent to any address, so the answer never tells whether an account exists. */
export async function POST(request: NextRequest) {
  try {
    if (!accountRequestsEnabled() || !emailIsAccount()) throw new AccountRequestError('not_available', 404);
    if (!mailEnabled()) throw new AccountRequestError('mail_not_configured', 503);
    const body = await readBody(request);
    let email: string;
    try { email = normalizeEmail(typeof body.email === 'string' ? body.email : ''); } catch { throw new AccountRequestError('invalid_email'); }
    const ip = clientIp(request);
    await verifyCaptcha(typeof body.captchaToken === 'string' ? body.captchaToken : '', ip, { account: email, purpose: 'login' });
    await sendCode(SCENE_ACCOUNT_REQUEST, email, ip);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof CaptchaRejected) return NextResponse.json({ error: 'captcha_failed' }, { status: 403 });
    if (e instanceof CodeSendBlocked) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
    // The page has these in its own language; the text of the error is English only.
    if (e instanceof MailCooldownError) return NextResponse.json({ error: 'code_cooldown' }, { status: 429 });
    if (e instanceof MailError) return NextResponse.json({ error: 'code_send_failed' }, { status: 400 });
    return requestError(e);
  }
}
