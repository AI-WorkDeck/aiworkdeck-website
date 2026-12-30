// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server';
import { CloudRefused, CloudUnavailable, isId, openCloud } from '@/lib/cloud-closure';
import { WebError } from '@/lib/web-ai/contract';
import { authorize, json, readBody } from '@/lib/web-ai/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * The person's cloud projects, for the page that closes the account (dev-board#3098). It sits next to that route for the
 * same reason: /api/account/ is open to plugins of other origins.
 *
 * POST { action: 'list', page? }                                      → { items, hasMore }, items as in the cloud's closure-preview
 * POST { action: 'invite', projectId, targetUserId, ownerRevision }   → {}
 * POST { action: 'cancel', projectId, invitationId }                  → {}
 * 400 invalid_request, 401 unauthorized, 403 forbidden_origin, 409 { error: 'refused', message }, 503 unavailable
 */
export async function POST(request: NextRequest) {
  try {
    const user = authorize(request, true);
    const { action, page = 0, projectId, targetUserId, ownerRevision, invitationId } = (await readBody(request)) ?? {};
    let path: string, body: object | undefined;
    if (action === 'list' && (page === 0 || isId(page))) path = `account/closure-preview?page=${page}`;
    else if (action === 'invite' && isId(projectId) && isId(targetUserId) && (ownerRevision === 0 || isId(ownerRevision))) {
      path = `projects/${projectId}/handover-invitations`;
      body = { targetUserId, expectedOwnerRevision: ownerRevision };
    } else if (action === 'cancel' && isId(projectId) && isId(invitationId)) {
      path = `projects/${projectId}/handover-invitations/${invitationId}/cancel`;
      body = {};
    } else throw new WebError('invalid_request');
    const cloud = await openCloud(user, request);
    if (!cloud) return json({ items: [], hasMore: false });
    const data = await cloud.call(path, body);
    // An answer without a list is not "no projects": the person would close the account without being told of them.
    if (action === 'list' && !(Array.isArray(data.items) && typeof data.hasMore === 'boolean')) throw new CloudUnavailable();
    return cloud.keep(json(action === 'list' ? { items: data.items, hasMore: data.hasMore } : {}));
  } catch (e) {
    if (e instanceof WebError) return json({ error: e.code }, e.status);
    if (e instanceof CloudRefused) return json({ error: 'refused', message: e.message }, 409);
    if (e instanceof CloudUnavailable) return json({ error: 'unavailable' }, 503);
    throw e;
  }
}
