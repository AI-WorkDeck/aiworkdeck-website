// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { accountRequestsEnabled } from '@/lib/account-request-policy';
import { AccountRequestError, parseRequest, readBody, requestError, submitRequest } from '@/lib/account-requests';
import { getUserByToken, SESSION_COOKIE } from '@/lib/sessions';

/** Signed-in submission. Outside /api/account/, whose routes other origins may be allowed to call (middleware.ts). */
export async function POST(request: NextRequest) {
  try {
    if (!accountRequestsEnabled()) throw new AccountRequestError('not_available', 404);
    // Any live session is enough: neither accepted terms nor paused features play a part here.
    const user = getUserByToken(request.cookies.get(SESSION_COOKIE)?.value);
    if (!user) throw new AccountRequestError('unauthorized', 401);
    return NextResponse.json({ request: submitRequest({ userId: user.id }, parseRequest(await readBody(request))) });
  } catch (e) { return requestError(e); }
}
