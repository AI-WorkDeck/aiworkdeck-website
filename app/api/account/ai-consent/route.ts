// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { parseDesktopAnswer, recordDesktopAnswer } from '@/lib/web-ai/consent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** The desktop app records one consent or withdrawal given there (dev-board#2650). Contract: doc/desktop-contract.md. */
export async function POST(request: NextRequest) {
  const user = resolveKeyUser(request);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { body = null; }
  const answer = parseDesktopAnswer(body);
  if (!answer) return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  const result = recordDesktopAnswer(user.id, answer);
  if (result === 'closed') return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (result === 'conflict') return NextResponse.json({ error: 'id_conflict' }, { status: 409 });
  if (result === 'too_many') return NextResponse.json({ error: 'too_many' }, { status: 429 });
  return NextResponse.json({ recorded: result === 'recorded', duplicate: result === 'duplicate' });
}
