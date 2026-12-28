// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server';
import { consentState, giveConsent, withdrawConsent } from '@/lib/web-ai/consent';
import { authorize, failure, json, languageOf } from '@/lib/web-ai/http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
function change(apply: (userId: string) => void) {
  return (request: NextRequest) => {
    try {
      const user = authorize(request, true);
      apply(user.id);
      return json({ consent: consentState(user.id) });
    } catch (e) { return failure(e, languageOf(request)); }
  };
}
export const POST = change(id => giveConsent(id));
export const DELETE = change(id => withdrawConsent(id));
