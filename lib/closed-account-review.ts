// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type Database from 'better-sqlite3';
import { getDb } from './db';
import { mailMaintainer } from './cost-ledger';
import { brand } from './brand';
import { siteConfig } from './site-config';

/**
 * 账户注销之后还发生的、要人看一眼的事：又收到付款、用量没能扣费。后台「注销后付款」列出来，可以标已处理；
 * 同时发到告警邮箱（AWD_COST_ALERT_EMAIL）。只记编号、金额、交易号，不记姓名与联系方式。
 */
export type ReviewKind = 'payment' | 'usage';
type Detail = Record<string, string | number | null>;
export interface ReviewItem { id: number; ref: string; kind: ReviewKind; detail: Detail; createdAt: string; handledAt: string | null; note: string | null }

/** 登记一件待处理的事，按 ref 去重。已处理过的同一件事再次发生（苹果撤销了退款）会重新打开。 */
export function openReview(db: Database.Database, ref: string, kind: ReviewKind, detail: Detail): void {
  const json = JSON.stringify(detail);
  const changed = db.prepare(`INSERT INTO closed_account_review (ref, kind, detail, createdAt) VALUES (?, ?, ?, ?)
    ON CONFLICT(ref) DO UPDATE SET detail = excluded.detail, createdAt = excluded.createdAt, handledAt = NULL, note = NULL, mailedAt = NULL
    WHERE closed_account_review.handledAt IS NOT NULL`).run(ref, kind, json, new Date().toISOString()).changes;
  if (changed) console.error('[payment] a closed account needs a manual check:', ref, json);
}

export function closeReview(db: Database.Database, ref: string, note: string): void {
  db.prepare('UPDATE closed_account_review SET handledAt = ?, note = ? WHERE ref = ? AND handledAt IS NULL').run(new Date().toISOString(), note, ref);
}

export function listReviews(limit = 200): ReviewItem[] {
  return (getDb().prepare('SELECT id, ref, kind, detail, createdAt, handledAt, note FROM closed_account_review ORDER BY handledAt IS NOT NULL, id DESC LIMIT ?').all(limit) as (Omit<ReviewItem, 'detail'> & { detail: string })[])
    .map(r => ({ ...r, detail: JSON.parse(r.detail) as Detail }));
}

export function markReviewHandled(id: number, note: string): boolean {
  return getDb().prepare('UPDATE closed_account_review SET handledAt = ?, note = ? WHERE id = ? AND handledAt IS NULL').run(new Date().toISOString(), note.slice(0, 200), id).changes === 1;
}

const DAY_MS = 86_400_000;

/** 发告警邮件。发成功才记下，没发出去下一分钟再试；没配邮箱就只有后台清单和日志。 */
export async function sendClosedAccountAlerts(nowMs = Date.now()): Promise<void> {
  const db = getDb(), now = new Date(nowMs).toISOString();
  const due = db.prepare('SELECT id, ref, detail FROM closed_account_review WHERE mailedAt IS NULL AND handledAt IS NULL ORDER BY id LIMIT 50').all() as { id: number; ref: string; detail: string }[];
  if (due.length) {
    const { sent } = await mailMaintainer(`[${brand.name.full}] ${siteConfig.id} 站：已注销账户有 ${due.length} 件事要处理`,
      `下面这些发生在账户注销之后，没有入账，需要人工核对或退款：\n\n${due.map(r => `- ${r.ref}  ${r.detail}`).join('\n')}\n\n处理完在官网后台「注销后付款」标为已处理。\n`,
      'closed_account_review_emailed', { ids: due.map(r => r.id) }, nowMs);
    if (sent) for (const r of due) db.prepare('UPDATE closed_account_review SET mailedAt = ? WHERE id = ?').run(now, r.id);
  }
  const stuck = db.prepare('SELECT userId, attempts, lastError FROM account_closing WHERE startedAt < ? AND (alertedAt IS NULL OR alertedAt < ?)')
    .all(new Date(nowMs - DAY_MS).toISOString(), new Date(nowMs - DAY_MS).toISOString()) as { userId: string; attempts: number; lastError: string | null }[];
  if (stuck.length) {
    const { sent } = await mailMaintainer(`[${brand.name.full}] ${siteConfig.id} 站：${stuck.length} 个注销账户超过 24 小时没清完`,
      `这些账户已经关闭，但剩余资料超过 24 小时还没清完，系统仍在每分钟重试，请查原因：\n\n${stuck.map(r => `- 账户 ${r.userId}，已试 ${r.attempts} 次，卡在 ${r.lastError ?? '未知'}`).join('\n')}\n`,
      'account_closing_stuck_emailed', { count: stuck.length }, nowMs);
    if (sent) for (const r of stuck) db.prepare('UPDATE account_closing SET alertedAt = ? WHERE userId = ?').run(now, r.userId);
  }
}
