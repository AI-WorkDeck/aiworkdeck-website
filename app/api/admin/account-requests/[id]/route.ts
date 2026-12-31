// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { AccountRequestError, adminOpenRequest, adminUpdateRequest, readBody, requestError } from '@/lib/account-requests';
import { adminDenied, isAdminRequest } from '@/lib/admin';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };
async function answer(request: NextRequest, context: Context, run: (id: string) => unknown) {
  try {
    if (!isAdminRequest(request)) return adminDenied(request, requestError(new AccountRequestError('unauthorized', 401)));
    return NextResponse.json(await run((await context.params).id), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return requestError(e); }
}

/** Opening one request is recorded in admin_audit, and so is every change. */
export const GET = (request: NextRequest, context: Context) => answer(request, context, id => adminOpenRequest(id));
export const PATCH = (request: NextRequest, context: Context) => answer(request, context, async id => adminUpdateRequest(id, await readBody(request)));
