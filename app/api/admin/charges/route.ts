import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, adminRole, forAdmin, isAdminRequest } from '@/lib/admin';
import { recentFailures, stuckCharges } from '@/lib/admin-summary';

export const dynamic = 'force-dynamic';

/** 超过一小时没结清的 AI 扣费，与最近 24 小时的失败数。只有条数，不含账号。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  // 界面开头先问这个接口：只读登录多带一个标记，页面据此显示「只读登录」
  const readonly = adminRole(request) === 'readonly' ? { readonly: true } : {};
  return NextResponse.json(forAdmin(request, { ...stuckCharges(), failures: recentFailures(), ...readonly }), { headers: { 'Cache-Control': 'no-store' } });
}
