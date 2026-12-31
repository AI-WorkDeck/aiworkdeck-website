// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { platformProvider } from '@/lib/platform-ai/config';
import { offeredModels } from '@/lib/platform-ai/zero-retention';
import { trustedClientIp } from '@/lib/client-ip';
export const dynamic = 'force-dynamic';

/** Per address, per minute. A desktop asks every five minutes; an office behind one address stays far below this. */
const RATE_WINDOW_MS = 60_000, RATE_MAX = 60, RATE_ADDRESSES = 10_000;
const hits = new Map<string, { since: number; count: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now(), entry = hits.get(ip);
  if (entry && now - entry.since < RATE_WINDOW_MS) return ++entry.count > RATE_MAX;
  if (hits.size >= RATE_ADDRESSES) for (const [k, v] of hits) if (now - v.since >= RATE_WINDOW_MS) hits.delete(k);
  if (hits.size >= RATE_ADDRESSES) hits.clear();
  hits.set(ip, { since: now, count: 1 });
  return false;
}

/**
 * International site: the models the platform offers, by the same check as this site's own menus, for desktops that talk to
 * OpenRouter directly. Public and the same for everyone; the region rule stays with the caller. 503 while the list was never
 * read: the caller then keeps the last list it got, as it does on a 429. Only a list may be cached, for a minute.
 */
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (platformProvider() === 'bailian') return Response.json({ error: 'not_found' }, { status: 404, headers });
  if (rateLimited(trustedClientIp(request) || 'unknown')) return Response.json({ error: 'rate_limited' }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
  const models = await offeredModels();
  return models ? Response.json({ models }, { headers: { 'Cache-Control': 'public, max-age=60' } }) : Response.json({ error: 'catalog_unavailable' }, { status: 503, headers });
}
