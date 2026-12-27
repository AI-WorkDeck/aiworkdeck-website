import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/admin';
import { listAdminUsers } from '@/lib/admin-users';

export const dynamic = 'force-dynamic';

/** 用户列表：手机号与邮箱已打码，完整的逐个从 /api/admin/users/[id] 取。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json(listAdminUsers(), { headers: { 'Cache-Control': 'no-store' } });
}
