import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, forAdmin, isAdminRequest } from '@/lib/admin';
import { siteSummary } from '@/lib/admin-summary';

export const dynamic = 'force-dynamic';

/** 后台首屏：本站汇总数。?marked=1 时把内部 / 测试账号也算进来。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  return NextResponse.json(forAdmin(request, await siteSummary(request.nextUrl.searchParams.get('marked') === '1')), { headers: { 'Cache-Control': 'no-store' } });
}
