import { NextRequest, NextResponse } from 'next/server';
import { requireLegacyEmailUser, completeLegacyEmail, legacyEmailError } from '@/lib/legacy-email-migration';
import { reserveAttempt, clientIp } from '@/lib/login-throttle';

export async function POST(request: NextRequest) {
  try {
    const user = requireLegacyEmailUser(request);
    const bucket = `legacy-email:${user.id}`;
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
    const attempt = reserveAttempt(bucket, clientIp(request));
    if (!attempt) return NextResponse.json({ error: 'too_many_attempts' }, { status: 429 });
    try {
      completeLegacyEmail(request, body?.email, body?.code);
      attempt.succeed();
      return NextResponse.json({ ok: true });
    } catch (e) { attempt.fail(); return legacyEmailError(e); }
  } catch (e) { return legacyEmailError(e); }
}
