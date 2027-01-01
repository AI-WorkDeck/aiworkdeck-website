// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { labelTermsVersion } from '@/lib/changes-cn.generated';
import { parseLabelRequest, recordLabelRequest } from '@/lib/label-request';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** The version of the labelling terms now in force; null: no visible label may be left out. Asked without a key. Contract: doc/desktop-contract.md. */
export function GET() {
  return NextResponse.json({ termsVersion: labelTermsVersion() });
}

/** The desktop app records one request not to add the visible AI label, or its withdrawal (dev-board#3062). */
export async function POST(request: NextRequest) {
  const user = resolveKeyUser(request);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { body = null; }
  const record = parseLabelRequest(body);
  if (!record) return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  const result = recordLabelRequest(user.id, record);
  if (result === 'closed') return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (result === 'unknown_version') {
    console.warn('[label] unknown_terms_version', record.termsVersion, record.answer); // the app drops it; nothing about the person
    return NextResponse.json({ error: 'unknown_terms_version' }, { status: 400 });
  }
  if (result === 'conflict') return NextResponse.json({ error: 'id_conflict' }, { status: 409 });
  if (result === 'too_many') return NextResponse.json({ error: 'too_many' }, { status: 429 });
  return NextResponse.json({ recorded: result === 'recorded', duplicate: result === 'duplicate' });
}
