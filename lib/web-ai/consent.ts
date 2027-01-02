// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Separate consent to possible processing outside mainland China (dev-board#2650), per account. China site only.
 * Every answer is a row of its own in web_ai_consent and is never changed; the last one from the web client counts here.
 * The desktop app sends its answers as proof only: a consent given there, or in the Office add-in, does not count here.
 */
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { getDb, withTransaction } from '@/lib/db';
import { SITE_ID } from '@/lib/site-config';
import { bailianMainlandModels } from '@/lib/platform-ai/config';
import { idsClosedForYears, isAccountClosed } from '@/lib/users';
import { WebError, WEB_MODEL } from './contract';

/** Same version and same published text as the app's sign-in window (CrossBorderConsentService.NOTICE_VERSION). */
export const NOTICE_VERSION = '2026-10-29';
/** Not asked while the web client's model is confirmed to stay in mainland China; a consent already given stays on record. */
const applies = () => SITE_ID === 'cn' && !bailianMainlandModels().has(WEB_MODEL);

type Answer = { answer: 'yes' | 'no'; answeredAt: string; noticeVersion: string };
/** rowid, not the time: a clock that was set back must not bring an older answer to the front. */
const lastAnswer = (userId: string) => getDb().prepare("SELECT answer,answeredAt,noticeVersion FROM web_ai_consent WHERE userId=? AND source='web' ORDER BY rowid DESC LIMIT 1").get(userId) as Answer | undefined;
const add = (userId: string, answer: Answer['answer'], noticeVersion: string, now: string) => getDb().prepare("INSERT INTO web_ai_consent(id,userId,answer,answeredAt,receivedAt,noticeVersion,source,kind) VALUES (?,?,?,?,?,?,'web','live')").run(randomUUID(), userId, answer, now, now, noticeVersion);

/** When the valid consent was given; null when there is none, it was withdrawn, or it was for another notice. */
function givenAt(userId: string): string | null {
  const last = lastAnswer(userId);
  return last?.answer === 'yes' && last.noticeVersion === NOTICE_VERSION ? last.answeredAt : null;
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
  if (!applies()) return;
  withTransaction(() => { if (!givenAt(userId)) add(userId, 'yes', NOTICE_VERSION, now); });
}
/** Recorded with the notice version that the consent was for. */
export function withdrawConsent(userId: string, now = new Date().toISOString()) {
  withTransaction(() => { const last = lastAnswer(userId); if (last?.answer === 'yes') add(userId, 'no', last.noticeVersion, now); });
}

/** What the desktop app sends about one answer given there; anything else in the request is refused, so nothing more can be stored. */
export type DesktopAnswer = Answer & { id: string; kind: 'live' | 'retry' | 'backfill' };
/** Written back the same way, or it is not a real date: Date turns February 30 into March 2 */
export const isIsoTime = (iso: string) => { const d = new Date(iso); return !Number.isNaN(d.getTime()) && d.toISOString() === iso; };
const FIELDS = ['answer', 'answeredAt', 'id', 'kind', 'noticeVersion'];
export function parseDesktopAnswer(body: unknown): DesktopAnswer | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (Object.keys(b).sort().join() !== FIELDS.join() || !FIELDS.every(f => typeof b[f] === 'string')) return null;
  const v = b as Record<string, string>;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.id) || !['yes', 'no'].includes(v.answer) || !['live', 'retry', 'backfill'].includes(v.kind)
    || !isIsoTime(v.answeredAt) || !isIsoTime(`${v.noticeVersion}T00:00:00.000Z`)) return null;
  // The computer's clock may be wrong; the time is kept as sent, and receivedAt shows ours.
  return v as DesktopAnswer;
}
const PER_DAY = 200;
/** The same record sent again is stored once. Never touches what counts for the web client. */
export function recordDesktopAnswer(userId: string, a: DesktopAnswer, now = new Date().toISOString()): 'recorded' | 'duplicate' | 'not_applicable' | 'conflict' | 'too_many' | 'closed' {
  // The site alone decides: whether the web client asks at the moment says nothing about an answer given in the desktop app
  if (SITE_ID !== 'cn') return 'not_applicable';
  return withTransaction(() => {
    // Nothing is added to an account that was closed while the request was on its way, as with a request that comes later.
    if (isAccountClosed(userId)) return 'closed';
    const db = getDb();
    const same = db.prepare('SELECT userId,answer,answeredAt,noticeVersion,source FROM web_ai_consent WHERE id=?').get(a.id) as (Answer & { userId: string; source: string }) | undefined;
    if (same) return same.userId === userId && same.source === 'desktop' && same.answer === a.answer && same.answeredAt === a.answeredAt && same.noticeVersion === a.noticeVersion ? 'duplicate' : 'conflict';
    const { n } = db.prepare("SELECT COUNT(*) n FROM web_ai_consent WHERE userId=? AND source='desktop' AND receivedAt>?").get(userId, new Date(Date.parse(now) - 86_400_000).toISOString()) as { n: number };
    if (n >= PER_DAY) return 'too_many';
    db.prepare("INSERT INTO web_ai_consent(id,userId,answer,answeredAt,receivedAt,noticeVersion,source,kind) VALUES (?,?,?,?,?,?,'desktop',?)").run(a.id, userId, a.answer, a.answeredAt, now, a.noticeVersion, a.kind);
    return 'recorded';
  });
}

/** 注销之后，同意记录再留多久作为证明。 */
export const CONSENT_KEEP_YEARS = 3;

/**
 * 先不删的账户编号：有投诉、监管问询或争议时，写进 data/consent-hold.txt，一行一个，`#` 之后是说明，`*` 是全部先不删。
 * 不加可见标识的申请记录（lib/label-request.ts）用同一个文件。没有这个文件就是没有；读不到、或有一行看不懂，就抛错，这一轮什么都不删。
 */
export function heldBack(): Set<string> {
  let text = '';
  try {
    text = fs.readFileSync(path.join(process.cwd(), 'data', 'consent-hold.txt'), 'utf-8');
  } catch (e) {
    if ((e as { code?: string }).code !== 'ENOENT') throw e;
  }
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map(l => l.replace(/#.*/, '').trim().toLowerCase()).filter(Boolean);
  // One id per line: a comma, a full-width sign or a note without # must not silently leave an account unprotected
  if (lines.some(l => l !== '*' && !/^[a-z0-9_-]+$/.test(l))) throw Object.assign(new Error('data/consent-hold.txt has a line that is not an account id'), { code: 'CONSENT_HOLD_UNREADABLE' });
  return new Set(lines);
}

/** 定期清理：删掉注销已满 3 年的同意记录，只从账户注销那一刻起算，与同意、撤回的时间无关。没注销的、没有注销时间的都不动。返回删掉的条数。 */
export function purgeOldConsents(now = new Date()): number {
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM web_ai_consent LIMIT 1').get()) return 0;
  const held = heldBack();
  if (held.has('*')) return 0;
  const due = idsClosedForYears(CONSENT_KEEP_YEARS, now).filter(id => !held.has(id.toLowerCase()));
  if (!due.length) return 0;
  const remove = db.prepare('DELETE FROM web_ai_consent WHERE userId = ?');
  return withTransaction(() => due.reduce((n, id) => n + remove.run(id).changes, 0));
}
