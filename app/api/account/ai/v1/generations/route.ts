// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { resolveRuntimeUser } from '@/lib/platform-ai/auth';
import { resolveKeyUser } from '@/lib/account-auth';
import { AiGatewayError, gatewayError } from '@/lib/platform-ai/proxy';
import { withQuotaLock } from '@/lib/ai-quota';
import { GEN_ID, MAX_IDS, TURN_TAG, perRequestSettleEnabled, reportGenerations, scheduleSettle, settlePendingGenerationsLocked } from '@/lib/platform-ai/or-generations';
export const dynamic = 'force-dynamic';

/**
 * W21-post: the desktop reports the OpenRouter generation ids of a turn: { turnTag: <32 hex>, ids: ["gen-…"] } (≤ 50).
 * Same runtime credential as turn-cost. Idempotent. Pricing happens server-side from OpenRouter's own record.
 * Flag off (INTL_PER_REQUEST_SETTLE) or cn: plain 404, and the desktop keeps "View usage".
 */
export async function POST(request: Request) {
  if (!perRequestSettleEnabled()) return new Response(null, { status: 404 });
  try {
    // cn desktops hold the AI runtime credential (awdai_); intl desktops on OpenRouter hold only the account key (awdk_).
    const user = resolveRuntimeUser(request) ?? resolveKeyUser(request);
    if (!user) throw new AiGatewayError('unauthorized', 401);
    let body: { turnTag?: unknown; ids?: unknown };
    try { body = await request.json(); } catch { throw new AiGatewayError('invalid_request', 400); }
    const { turnTag, ids } = body ?? {};
    if (typeof turnTag !== 'string' || !TURN_TAG.test(turnTag) || !Array.isArray(ids) || ids.length < 1 || ids.length > MAX_IDS
      || !ids.every((id): id is string => typeof id === 'string' && GEN_ID.test(id))) throw new AiGatewayError('invalid_request', 400);
    const result = reportGenerations(user.id, turnTag, ids);
    if (result.full) throw new AiGatewayError('busy', 429);
    if (result.accepted) scheduleSettle(user.id, uid => withQuotaLock(uid, () => settlePendingGenerationsLocked(uid)));
    return Response.json({ code: 0, data: { accepted: result.accepted, duplicate: result.duplicate, ignored: result.ignored } },
      { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return gatewayError(e, request); }
}
