import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, forAdmin, isAdminRequest } from '@/lib/admin';
import { listAdminUsers } from '@/lib/admin-users';
import { clientVersionsOn } from '@/lib/client-version';
import { getLatestVersion } from '@/lib/latest-release';

export const dynamic = 'force-dynamic';

/** 用户列表：手机号与邮箱已打码，完整的逐个从 /api/admin/users/[id] 取。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  return NextResponse.json(forAdmin(request, listAdminUsers(Date.now(), clientVersionsOn ? await getLatestVersion() : null)), { headers: { 'Cache-Control': 'no-store' } });
}
