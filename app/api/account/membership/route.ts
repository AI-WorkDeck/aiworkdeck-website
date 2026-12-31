import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { getSessionUser } from '@/lib/sessions';
import { getDb } from '@/lib/db';
import { hasLevels, membershipSnapshot } from '@/lib/membership';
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
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    // New accounts have no levels. The released desktop apps then leave the levels out of the wallet card.
    if (!hasLevels(user.createdAt)) return NextResponse.json({ error: 'no_membership' }, { status: 404 });
    return NextResponse.json(membershipSnapshot(getDb(), user.id));
}
