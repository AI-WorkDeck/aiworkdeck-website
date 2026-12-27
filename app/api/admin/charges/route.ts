import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/admin';
import { recentFailures, stuckCharges } from '@/lib/admin-summary';

export const dynamic = 'force-dynamic';

/** 超过一小时没结清的 AI 扣费，与最近 24 小时的失败数。只有条数，不含账号。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ ...stuckCharges(), failures: recentFailures() }, { headers: { 'Cache-Control': 'no-store' } });
}
