// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { accountRequestsEnabled } from '@/lib/account-request-policy';
import { adminListRequests } from '@/lib/account-requests';
import { isAdminRequest } from '@/lib/admin';

export const dynamic = 'force-dynamic';

/** Counts and rows without the text, the address or the note. Not in lib/admin-relay.ts: each site's requests stay on that site. */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({ enabled: accountRequestsEnabled(), ...adminListRequests() }, { headers: { 'Cache-Control': 'no-store' } });
}
