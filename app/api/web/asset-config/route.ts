// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextResponse } from 'next/server';
import { getWebAssetOrigin } from '@/lib/web-asset-origin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Lightweight runtime asset-origin discovery for the static /web workbench bundle.
 * Clearing WEB_ASSET_ORIGIN in .env.local + restarting PM2 reverts new sessions to same-origin
 * immediately without rebuilding public/web/.
 */
export async function GET() {
  return NextResponse.json(
    { assetOrigin: getWebAssetOrigin() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
