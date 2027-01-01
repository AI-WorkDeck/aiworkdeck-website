import { NextRequest, NextResponse } from 'next/server';
import { codeSource } from '@/lib/relay-source';
import { resetPassword, passwordError } from '@/lib/password-flow';
import { reserveAttempt } from '@/lib/login-throttle';
import { PasswordCheckBusy } from '@/lib/users';
export async function POST(request: NextRequest) {
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const account = typeof body?.phone === 'string' ? body.phone : typeof body?.email === 'string' ? body.email : '';
  const { ip, relayed } = codeSource(request, body?.phone || body?.email);
  const attempt = reserveAttempt(account, ip, relayed);
  if (!attempt) return NextResponse.json({ error: 'too_many_attempts' }, { status: 429 });
  try { await resetPassword(body ?? {}, ip, relayed); attempt.succeed(); return NextResponse.json({ ok: true }); }
  catch (e) {
    if (e instanceof PasswordCheckBusy) attempt.release(); else attempt.fail();
    return passwordError(e);
  }
}
