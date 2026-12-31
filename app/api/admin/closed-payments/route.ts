import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, forAdmin, isAdminRequest } from '@/lib/admin';
import { listReviews, markReviewHandled } from '@/lib/closed-account-review';

export const dynamic = 'force-dynamic';

/** 账户注销之后收到的付款与没能扣费的用量：GET 列表，POST { id, note? } 标为已处理。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  return NextResponse.json(forAdmin(request, { items: listReviews() }), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  const body = (await request.json().catch(() => null)) as { id?: unknown; note?: unknown } | null;
  if (!Number.isSafeInteger(body?.id)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (!markReviewHandled(body!.id as number, typeof body!.note === 'string' ? body!.note.trim() : '')) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
