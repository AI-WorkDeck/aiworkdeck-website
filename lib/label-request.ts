// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Requests not to add the visible label "AI生成内容", and their withdrawals (dev-board#3062), per account. China site only.
 * The desktop app decides on its own whether to add the label; the rows here are the record the law asks for and nothing else.
 * What is kept and for how long is stated in the privacy policy (content/legal/label-choice-cn.ts).
 */
import { labelTermsVersions } from './changes-cn.generated';
import { getDb, withTransaction } from './db';
import { closingTime, findUsersByIds, isAccountClosed } from './users';
import { heldBack, isIsoTime } from './web-ai/consent';

/** off: asked for no label; on: withdrew that request, with the terms version the request was made under. */
export interface LabelRequest { id: string; answer: 'off' | 'on'; answeredAt: string; termsVersion: string }

const FIELDS = ['answer', 'answeredAt', 'id', 'termsVersion'];
/** Exactly these four; anything else in the request is refused, so nothing more can be stored. */
export function parseLabelRequest(body: unknown): LabelRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const v = body as Record<string, string>;
  if (Object.keys(v).sort().join() !== FIELDS.join() || !FIELDS.every(f => typeof v[f] === 'string')) return null;
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.id) && ['off', 'on'].includes(v.answer) && isIsoTime(v.answeredAt) && isIsoTime(`${v.termsVersion}T00:00:00.000Z`)
    ? v as unknown as LabelRequest : null;
}

const DAY = 86_400_000, PER_DAY = 200;
/** The same record sent again is stored once. Only versions of the terms that have been in force are accepted, earlier ones included; a withdrawal is always accepted when we hold a request of that person under the same version. */
export function recordLabelRequest(userId: string, r: LabelRequest, now = new Date().toISOString()): 'recorded' | 'duplicate' | 'not_applicable' | 'unknown_version' | 'conflict' | 'too_many' | 'closed' {
  const versions = labelTermsVersions();
  return withTransaction(() => {
    if (isAccountClosed(userId)) return 'closed';
    const db = getDb();
    const same = db.prepare('SELECT userId,answer,answeredAt,termsVersion FROM visible_label_request WHERE id=?').get(r.id) as (LabelRequest & { userId: string }) | undefined;
    if (same) return same.userId === userId && same.answer === r.answer && same.answeredAt === r.answeredAt && same.termsVersion === r.termsVersion ? 'duplicate' : 'conflict';
    const withdraws = r.answer === 'on' && !!db.prepare("SELECT 1 FROM visible_label_request WHERE userId=? AND termsVersion=? AND answer='off' LIMIT 1").get(userId, r.termsVersion);
    if (!withdraws && !versions.length) return 'not_applicable'; // the terms have never been in force here; always so on the international site
    if (!withdraws && !versions.includes(r.termsVersion)) return 'unknown_version';
    const { n } = db.prepare('SELECT COUNT(*) n FROM visible_label_request WHERE userId=? AND receivedAt>?').get(userId, new Date(Date.parse(now) - DAY).toISOString()) as { n: number };
    if (n >= PER_DAY) return 'too_many';
    db.prepare('INSERT INTO visible_label_request(id,userId,answer,answeredAt,receivedAt,termsVersion) VALUES (?,?,?,?,?,?)').run(r.id, userId, r.answer, r.answeredAt, now, r.termsVersion);
    return 'recorded';
  });
}

/** 撤回或注销之后再留的天数。 */
export const LABEL_REQUEST_KEEP_DAYS = 184;

/** The line in the closing dialog about these records; empty while there can be none. */
export const labelRequestNotice = (t: { dangerFactLabelRequest: string }): string => labelTermsVersions().length ? t.dangerFactLabelRequest : '';

/**
 * 定期清理：申请在有效期间一直留着，撤回或账户注销满 184 天后，申请和撤回一起删。从我们收到撤回时起算，用户电脑的时钟可能不准。
 * 每台电脑各有自己的申请，所以一次撤回只结束一条：同一账户、同一条款版本里最近一条还没结束的。
 * 先不删的账户同 lib/web-ai/consent.ts 的 data/consent-hold.txt；读不到就抛错，这一轮什么都不删。返回删掉的条数。
 */
export function purgeLabelRequests(now = new Date()): number {
  const db = getDb(), cutoff = now.getTime() - LABEL_REQUEST_KEEP_DAYS * DAY;
  // Nothing ends before it was received
  if (!db.prepare('SELECT 1 FROM visible_label_request WHERE receivedAt <= ? LIMIT 1').get(new Date(cutoff).toISOString())) return 0;
  const held = heldBack();
  if (held.has('*')) return 0;
  return withTransaction(() => {
    const rows = db.prepare('SELECT id,userId,answer,receivedAt,termsVersion FROM visible_label_request ORDER BY rowid').all() as (LabelRequest & { userId: string; receivedAt: string })[];
    const users = findUsersByIds(rows.map(r => r.userId));
    const open = new Map<string, string[]>(), ended = new Map<string, number>();
    for (const r of rows) {
      const key = `${r.userId} ${r.termsVersion}`, mine = open.get(key) ?? [];
      open.set(key, mine);
      if (r.answer === 'off') mine.push(r.id);
      else {
        const request = mine.pop(), at = Date.parse(r.receivedAt);
        ended.set(r.id, at);
        if (request) ended.set(request, at);
      }
    }
    const remove = db.prepare('DELETE FROM visible_label_request WHERE id=?');
    return rows.reduce((n, r) => {
      const at = Math.min(ended.get(r.id) ?? Infinity, closingTime(users.get(r.userId)?.deletedAt)?.getTime() ?? Infinity);
      return at <= cutoff && !held.has(r.userId.toLowerCase()) ? n + remove.run(r.id).changes : n;
    }, 0);
  });
}
