import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, isAdminRequest } from '@/lib/admin';
import { markTargetExists, setMark } from '@/lib/account-marks';

export const dynamic = 'force-dynamic';

/** 标记或取消「内部 / 测试」。body: { kind: 'account' | 'install', id, internal } */
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  const body = await request.json().catch(() => null);
  const { kind, id, internal } = body ?? {};
  if ((kind !== 'account' && kind !== 'install') || typeof id !== 'string' || typeof internal !== 'boolean') {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  if (!markTargetExists(kind, id)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  setMark(kind, id, internal);
  return NextResponse.json({ ok: true });
}
