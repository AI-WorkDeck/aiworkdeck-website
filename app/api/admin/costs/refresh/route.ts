import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, isAdminRequest } from '@/lib/admin';
import { listCostAccounts, refreshAutoBalances, maybeSendCostAlert, maybeSendExpiryAlert } from '@/lib/cost-ledger';
import { checkGeoipAlarm } from '@/lib/platform-ai/geoip-alert';
import { refreshClosedBlockPolicies } from '@/lib/platform-ai/closed-block';

export const dynamic = 'force-dynamic';

/**
 * 成本台账的定时刷新入口：拉自动余额（OpenRouter / 阿里云）落快照，
 * 有账户跌破阈值时给维护者发预警邮件（72 小时内不重发）。
 *
 * 后台页的「立即刷新」按钮与 cron 打的是同一个端点——只有一份取数与预警逻辑。
 * 鉴权沿用 credits/expire 的既有口径：cron 在请求头 X-Awd-Admin-Token 里带口令。
 *
 * crontab（每天早上 8 点半，北京时间上班前把隔夜消耗算进去）：
 *   30 8 * * * printf 'X-Awd-Admin-Token: \%s\n' "$AWD_ADMIN_TOKEN" | curl -fsS -X POST -H @- \
 *     http://127.0.0.1:3000/api/admin/costs/refresh >> /var/log/awd-cost-refresh.log 2>&1
 */
export async function POST(request: NextRequest) {
    if (!isAdminRequest(request)) {
        return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
    }
    const refresh = await refreshAutoBalances();
    const accounts = listCostAccounts();
    const alert = await maybeSendCostAlert(accounts).catch((e) => ({
        sent: false,
        reason: `alert_error:${e instanceof Error ? e.message : String(e)}`,
    }));
    // prepaid servers and disks without auto-renewal: one mail 14 days and one 3 days before the end (item 322)
    const expiry = await maybeSendExpiryAlert().catch((e) => ({
        sent: false,
        reason: `alert_error:${e instanceof Error ? e.message : String(e)}`,
    }));
    // intl GeoIP database older than 35 days / missing (item 302); a no-op unless AI_REGION_COUNTRY_SOURCE=geoip
    const geoip = await checkGeoipAlarm().catch((e) => ({
        status: null, alarm: true, mail: { sent: false, reason: `geoip_error:${e instanceof Error ? e.message : String(e)}` },
    }));
    // item 302: add newly released closed-weight models to the OpenRouter block policies; 'off' unless configured
    const closedBlock = await refreshClosedBlockPolicies().catch((e) => ({
        status: 'failed', reason: e instanceof Error ? e.message : String(e),
    }));
    return NextResponse.json({
        ok: true,
        geoip,
        closedBlock,
        at: new Date().toISOString(),
        ...refresh,
        alert,
        expiry,
        accounts,
    });
}
