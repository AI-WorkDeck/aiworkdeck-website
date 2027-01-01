import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, isAdminRequest } from '@/lib/admin';
import { GROUP_NAME_MAX, setGroup } from '@/lib/account-marks';

export const dynamic = 'force-dynamic';

/** 把账号放进一个组，或移出分组。body: { ids: string[], name: string }，name 为空即移出 */
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  const { ids, name } = (await request.json().catch(() => null)) ?? {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string') || typeof name !== 'string' || name.trim().length > GROUP_NAME_MAX) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  return setGroup(ids, name.trim()) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
