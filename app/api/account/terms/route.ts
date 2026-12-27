// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { NextRequest, NextResponse } from 'next/server';
import { getUserByToken, SESSION_COOKIE } from '@/lib/sessions';
import { acceptTerms, hideTermsCard, TERMS_VERSION, withdrawCrossBorder } from '@/lib/terms-consent';

/**
 * 国际站老账户的同意卡片。
 * POST { action: 'agree', version, crossBorder } 记录同意的版本与时间；`crossBorder` 是单独勾选的出境告知版本，北京公富的账户没有它就拒绝；
 * POST { action: 'withdraw' } 撤回出境同意；
 * POST { action: 'later' } 只在本次登录内收起卡片，不记录任何同意。
 */
export async function POST(request: NextRequest) {
  if (TERMS_VERSION === null) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = getUserByToken(token);
  if (!token || !user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: { action?: unknown; version?: unknown; lang?: unknown; crossBorder?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  if (body?.action === 'later') {
    hideTermsCard(token);
    return NextResponse.json({ ok: true });
  }
  if (body?.action === 'withdraw') {
    return withdrawCrossBorder(user.id, body.lang) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'nothing_to_withdraw' }, { status: 409 });
  }
  if (body?.action === 'agree') {
    const result = acceptTerms(user.id, body.version, 'account_card', body.lang, body.crossBorder);
    if (result === 'ok') return NextResponse.json({ ok: true });
    if (result !== 'refused') return NextResponse.json({ error: result }, { status: 409 });
  }
  return NextResponse.json({ error: 'bad_request' }, { status: 400 });
}
