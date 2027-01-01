// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { hashApiKey } from '@/lib/api-keys';
import { decryptKeyMaterial, getActiveKeyRow, type OrKeyRow } from '@/lib/openrouter-keys';
import { accountOfRow } from '@/lib/openrouter-account-routing';
import { platformProvider } from '@/lib/platform-ai/config';
import { resolveRuntimeUser } from '@/lib/platform-ai/auth';
import { confirmClosedBlock } from '@/lib/platform-ai/closed-block';
import { personRegion } from '@/lib/platform-ai/person-region';
import { findUserById, isDeletedUser } from '@/lib/users';

export const dynamic = 'force-dynamic';

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Region verdict for the person an app server is working for, with the platform AI key it already holds
 * (doc/desktop-contract.md). Brings the key's settings in line with the verdict, so no new sign-in is needed.
 * The caller proves itself with that key; `accountId` only says which record to compare it with.
 */
export async function POST(request: NextRequest) {
    if (platformProvider() === 'bailian') return reply({ error: 'not_found' }, 404);
    const accountId = await request.json().then(b => b?.accountId, () => null);
    const region = personRegion(request.headers);
    let runtimeUser;
    try { runtimeUser = resolveRuntimeUser(request); } catch { return reply({ error: 'not_configured' }, 503); }
    // the gateway checks every call itself: there is no key setting to change
    if (runtimeUser) return reply({ aiRegion: region });

    const row = typeof accountId === 'string' ? keyRowOfBearer(accountId, request) : null;
    if (!row) return reply({ error: 'unauthorized' }, 401);
    const none = { aiRegion: { ...region, closedWeight: { anthropic: false, openai: false, google: false } } };
    if (accountOfRow(row) === 'retired') return reply(none);
    const status = await confirmClosedBlock(row.orKeyHash, region);
    if (status === 'failed') return reply({ error: 'upstream_failed' }, 502);
    // a key whose settings are not managed here gets no family
    return reply(status === 'in_sync' || status === 'changed' ? { aiRegion: region } : none);
}

/** The account's active key row, if the bearer is exactly that key. */
function keyRowOfBearer(accountId: string, request: Request): OrKeyRow | null {
    const bearer = /^Bearer\s+(\S+)$/i.exec((request.headers.get('authorization') ?? '').trim())?.[1];
    const user = findUserById(accountId);
    if (!bearer || !user || isDeletedUser(user)) return null;
    const row = getActiveKeyRow(user.id);
    if (!row?.encKey) return null;
    try {
        return timingSafeEqual(Buffer.from(hashApiKey(decryptKeyMaterial(row.encKey))), Buffer.from(hashApiKey(bearer))) ? row : null;
    } catch { return null; }
}
