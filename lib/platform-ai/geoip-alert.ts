// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Stale GeoIP database alarm (item 302). Runs from the existing daily cost-ledger cron
 * (POST /api/admin/costs/refresh, DEPLOY.md 9.5) and uses the same maintainer email channel as the cost alerts
 * (Resend; AWD_COST_ALERT_EMAIL / AWD_MAIL_RESEND_KEY / AWD_MAIL_FROM), throttled to one mail per 72 hours.
 *
 * Only when the lookup is switched on (`AI_REGION_COUNTRY_SOURCE=geoip`). The result is also in the cron's JSON
 * response, which the cron appends to /var/log/awd-cost-refresh.log, and the app logs a warning once a day per file.
 */
import { getDb } from '@/lib/db';
import { geoipStatus, GEOIP_ALARM_AGE_DAYS, GEOIP_MAX_AGE_DAYS, type GeoipStatus } from '@/lib/platform-ai/geoip';
import { brandName } from '@/lib/brand';

type Env = Record<string, string | undefined>;

const THROTTLE_MS = 72 * 3_600_000;

export interface GeoipAlarm { status: GeoipStatus | null; alarm: boolean; mail: { sent: boolean; reason: string } }

export async function checkGeoipAlarm(env: Env = process.env, nowMs = Date.now(), send: typeof fetch = fetch): Promise<GeoipAlarm> {
    if ((env.AI_REGION_COUNTRY_SOURCE ?? '').trim().toLowerCase() !== 'geoip') {
        return { status: null, alarm: false, mail: { sent: false, reason: 'source_off' } };
    }
    const status = geoipStatus(env, new Date(nowMs));
    if (status.state === 'ok') return { status, alarm: false, mail: { sent: false, reason: 'ok' } };

    const to = env.AWD_COST_ALERT_EMAIL || '';
    const apiKey = env.AWD_MAIL_RESEND_KEY || '';
    const from = env.AWD_MAIL_FROM || '';
    if (!to || !apiKey || !from) return { status, alarm: true, mail: { sent: false, reason: 'not_configured' } };

    const d = getDb();
    const last = d.prepare("SELECT ts FROM admin_audit WHERE action = 'geoip_alert_emailed' ORDER BY ts DESC LIMIT 1")
        .get() as { ts: string } | undefined;
    if (last && nowMs - Date.parse(last.ts) < THROTTLE_MS) return { status, alarm: true, mail: { sent: false, reason: 'throttled' } };

    const what = status.state === 'missing'
        ? `GeoIP 数据库文件不存在或无法读取：${status.path}`
        : `GeoIP 数据库已 ${status.ageDays} 天未更新（构建于 ${status.builtAt?.slice(0, 10)}）：${status.path}`;
    const effect = status.state === 'stale'
        ? `超过 ${GEOIP_MAX_AGE_DAYS} 天后将停用，届时所有人都看不到闭源模型。`
        : '当前已停用：所有人都看不到闭源模型（Anthropic / OpenAI / Google）。';
    const subject = `[${brandName('zh')}] 国际站 GeoIP 数据库需要更新（超过 ${GEOIP_ALARM_AGE_DAYS} 天）`;
    const text = `${what}\n${effect}\n\n处理：在站点目录运行 node scripts/update-geoip-db.mjs，并检查每月更新的 cron（DEPLOY.md 9.4.1）。\n`;
    const res = await send('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(10_000),
    });
    if (res.status < 200 || res.status >= 300) return { status, alarm: true, mail: { sent: false, reason: `send_failed_${res.status}` } };
    d.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)')
        .run(new Date(nowMs).toISOString(), 'geoip_alert_emailed', JSON.stringify({ to, state: status.state, ageDays: status.ageDays }));
    return { status, alarm: true, mail: { sent: true, reason: 'sent' } };
}
