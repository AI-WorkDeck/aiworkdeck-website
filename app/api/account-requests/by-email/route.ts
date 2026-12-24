// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { accountRequestsEnabled } from '@/lib/account-request-policy';
import { AccountRequestError, parseRequest, readBody, requestError, SCENE_ACCOUNT_REQUEST, senderForEmail, submitRequest, throttleKey } from '@/lib/account-requests';
import { clientIp, loginAllowed, recordLoginFailure } from '@/lib/login-throttle';
import { normalizeEmail, verifyCode } from '@/lib/mail-auth';
import { emailIsAccount } from '@/lib/mail-policy';

/** Submission with an email code. Creates no account and no session; known and unknown addresses get the same answer. */
export async function POST(request: NextRequest) {
  try {
    if (!accountRequestsEnabled() || !emailIsAccount()) throw new AccountRequestError('not_available', 404);
    const body = await readBody(request);
    const input = parseRequest(body); // before the code, which works only once
    let email: string;
    try { email = normalizeEmail(typeof body.email === 'string' ? body.email : ''); } catch { throw new AccountRequestError('invalid_email'); }
    const bucket = throttleKey(email);
    const ip = clientIp(request);
    if (!loginAllowed(bucket, ip)) throw new AccountRequestError('too_many_attempts', 429);
    try { verifyCode(SCENE_ACCOUNT_REQUEST, email, typeof body.code === 'string' ? body.code : ''); }
    catch { recordLoginFailure(bucket, ip); throw new AccountRequestError('invalid_code', 401); }
    return NextResponse.json({ request: submitRequest(senderForEmail(email), input) });
  } catch (e) { return requestError(e); }
}
