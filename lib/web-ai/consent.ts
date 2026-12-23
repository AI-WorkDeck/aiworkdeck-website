// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Separate consent to possible processing outside mainland China for the web client (dev-board#2650), per account.
 * China site only. A consent given in the desktop app or in the Office add-in does not count here.
 */
import { getDb } from '@/lib/db';
import { SITE_ID } from '@/lib/site-config';
import { bailianMainlandModels } from '@/lib/platform-ai/config';
import { WebError, WEB_MODEL } from './contract';

/** Same version and same published text as the app's sign-in window (CrossBorderConsentService.NOTICE_VERSION). */
export const NOTICE_VERSION = '2026-10-29';
/** Not asked while the web client's model is confirmed to stay in mainland China; a consent already given stays on record. */
const applies = () => SITE_ID === 'cn' && !bailianMainlandModels().has(WEB_MODEL);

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
