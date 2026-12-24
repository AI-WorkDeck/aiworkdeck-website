import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { getSessionUser } from '@/lib/sessions';
import { getDb } from '@/lib/db';
import { membershipSnapshot } from '@/lib/membership';
import { MEMBERSHIP_TIERS } from '@/lib/features';

export const dynamic = 'force-dynamic';

/**
 * 会员等级与成长值（Bearer 或 Cookie）。
 * 响应字段集是契约面（doc/desktop-contract.md），两站逐字相同。
 */
export async function GET(request: NextRequest) {
    if (!MEMBERSHIP_TIERS) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    const user = resolveKeyUser(request) ?? (await getSessionUser());
    if (!user) {
        // The public /membership page asks with ?optional=1: a signed-out visitor is a normal state there,
        // not an error (browsers log every 4xx in the console). Other callers keep the 401 contract.
        if (request.nextUrl.searchParams.get('optional') === '1') return NextResponse.json({ signedIn: false });
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    return NextResponse.json(membershipSnapshot(getDb(), user.id));
}
