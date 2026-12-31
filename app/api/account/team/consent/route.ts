// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server';
import { recordMemberConsent } from '@/lib/team';
import { readJsonBody, withTeamAuth } from '@/lib/team-http';

export const dynamic = 'force-dynamic';

/**
 * 成员确认同意当前团队/律所归属纪元（dev-board#1890 复核第 3 条）。
 * 团队并入或更换律所后，桌面端开启共享时调用本端点（或上报时带 consentEpoch）落库确认。
 */
export async function POST(request: NextRequest) {
    return withTeamAuth(request, async user => {
        const body = (await readJsonBody(request)) as { consentEpoch?: unknown };
        return recordMemberConsent(user.id, body.consentEpoch);
    });
}
