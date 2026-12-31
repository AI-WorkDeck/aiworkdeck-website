import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, forAdmin, isAdminRequest } from '@/lib/admin';
import { contactOf } from '@/lib/admin-users';

export const dynamic = 'force-dynamic';

/** 某一个用户的完整联系方式，后台点开时才取。 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }
  const contact = contactOf((await params).id);
  return contact
    ? NextResponse.json(forAdmin(request, contact), { headers: { 'Cache-Control': 'no-store' } })
    : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
