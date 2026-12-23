// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Separate consent to possible processing outside mainland China for the web client (dev-board#2650), per account.
 * China site only. A consent given in the desktop app or in the Office add-in does not count here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { getDb, withTransaction } from '@/lib/db';
import { SITE_ID } from '@/lib/site-config';
import { idsClosedBy } from '@/lib/users';
import { WebError } from './contract';

/** Same version and same published text as the app's sign-in window (CrossBorderConsentService.NOTICE_VERSION). */
export const NOTICE_VERSION = '2026-10-29';
const applies = () => SITE_ID === 'cn';

/** When the valid consent was given; null when there is none, it was withdrawn, or it was for another notice. */
function givenAt(userId: string): string | null {
  const row = getDb().prepare('SELECT consentAt FROM web_ai_consent WHERE userId=? AND noticeVersion=? AND withdrawnAt IS NULL').get(userId, NOTICE_VERSION) as { consentAt: string } | undefined;
  return row?.consentAt ?? null;
}
/** null on a site that does not ask. */
export function consentState(userId: string) {
  if (!applies()) return null;
  const consentAt = givenAt(userId);
  return { required: !consentAt, consentAt, noticeVersion: NOTICE_VERSION };
}
export function requireConsent(userId: string) {
  if (applies() && !givenAt(userId)) throw new WebError('consent_required', 403);
}
/** A second click keeps the first date. */
export function giveConsent(userId: string, now = new Date().toISOString()) {
  if (!applies() || givenAt(userId)) return;
  getDb().prepare(`INSERT INTO web_ai_consent(userId,noticeVersion,consentAt) VALUES (?,?,?)
    ON CONFLICT(userId) DO UPDATE SET noticeVersion=excluded.noticeVersion,consentAt=excluded.consentAt,withdrawnAt=NULL`).run(userId, NOTICE_VERSION, now);
}
export function withdrawConsent(userId: string, now = new Date().toISOString()) {
  getDb().prepare('UPDATE web_ai_consent SET withdrawnAt=? WHERE userId=? AND withdrawnAt IS NULL').run(now, userId);
}

/** 注销之后，同意记录再留多久作为证明。 */
export const CONSENT_KEEP_YEARS = 3;

/**
 * 先不删的账户编号：有投诉、监管问询或争议时，写进 data/consent-hold.txt，一行一个，`#` 开头是说明，`*` 是全部先不删。
 * 没有这个文件就是没有；读不到就抛错，这一轮什么都不删。
 */
function heldBack(): Set<string> {
  let text = '';
  try {
    text = fs.readFileSync(path.join(process.cwd(), 'data', 'consent-hold.txt'), 'utf-8');
  } catch (e) {
    if ((e as { code?: string }).code !== 'ENOENT') throw e;
  }
  return new Set(text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')));
}

/** 定期清理：删掉注销已满 3 年的同意记录，只从账户注销那一刻起算，与同意、撤回的时间无关。没注销的、没有注销时间的都不动。返回删掉的条数。 */
export function purgeOldConsents(now = new Date()): number {
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM web_ai_consent LIMIT 1').get()) return 0;
  const held = heldBack();
  if (held.has('*')) return 0;
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - CONSENT_KEEP_YEARS);
  const due = idsClosedBy(cutoff.toISOString()).filter(id => !held.has(id));
  if (!due.length) return 0;
  const remove = db.prepare('DELETE FROM web_ai_consent WHERE userId = ?');
  return withTransaction(() => due.reduce((n, id) => n + remove.run(id).changes, 0));
}
