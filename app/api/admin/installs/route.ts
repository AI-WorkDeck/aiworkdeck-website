import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, forAdmin, isAdminRequest } from '@/lib/admin';
import { listAdminInstalls } from '@/lib/admin-users';

export const dynamic = 'force-dynamic';

/** 上报过匿名使用统计的电脑，用来标出我们自己的测试机。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  return NextResponse.json(forAdmin(request, { installs: listAdminInstalls() }), { headers: { 'Cache-Control': 'no-store' } });
}
