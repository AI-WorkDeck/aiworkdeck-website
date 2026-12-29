// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { platformProvider } from '@/lib/platform-ai/config';
import { offeredModels } from '@/lib/platform-ai/zero-retention';
export const dynamic = 'force-dynamic';

/**
 * International site: the models the platform offers, by the same check as this site's own menus, for desktops that talk to
 * OpenRouter directly. Public and the same for everyone; the region rule stays with the caller. 503 while the list was never
 * read: the caller then keeps the last list it got.
 */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  if (platformProvider() === 'bailian') return Response.json({ error: 'not_found' }, { status: 404, headers });
  const models = await offeredModels();
  return models ? Response.json({ models }, { headers }) : Response.json({ error: 'catalog_unavailable' }, { status: 503, headers });
}
