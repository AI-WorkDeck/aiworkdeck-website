// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { NextResponse } from 'next/server';
import { getDb, withTransaction } from './db';
import { closingTime, findUserByAccount, findUserByEmail, findUsersByIds, isDeletedUser, type User } from './users';
import { CLEARED_REQUEST, DETAILS_MAX, REQUEST_KINDS, REQUEST_STATUSES, THROTTLE_PREFIX, type OwnRequest, type RequestKind, type RequestStatus } from './account-request-policy';

/** Refund, data export and other personal-data requests made on the website (table account_request). */
export const SCENE_ACCOUNT_REQUEST = 'account_request';
export const throttleKey = (email: string) => THROTTLE_PREFIX + email;
export const NOTE_MAX = 2000;
/** Per account or address within 24 hours. */
export const MAX_PER_DAY = 10;
const LIST_LIMIT = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Row extends OwnRequest { userId: string | null; email: string | null; emailVerified: 0 | 1; details: string | null; note: string | null; doneAt: string | null }
export type Sender = { userId: string } | { email: string };

export class AccountRequestError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
export function requestError(e: unknown) {
  if (e instanceof AccountRequestError) return NextResponse.json({ error: e.code }, { status: e.status });
  console.error('[account-requests]', e instanceof Error ? e.message : e);
  return NextResponse.json({ error: 'internal_error' }, { status: 500 });
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try { return (await request.json()) ?? {}; } catch { throw new AccountRequestError('bad_request'); }
}

export function parseRequest(body: Record<string, unknown>): { kind: RequestKind; details: string | null } {
  const kind = REQUEST_KINDS.find(k => k === body.kind);
  if (!kind) throw new AccountRequestError('invalid_kind');
  if (body.details !== undefined && typeof body.details !== 'string') throw new AccountRequestError('invalid_details');
  const details = (body.details ?? '').trim();
  if (details.length > DETAILS_MAX) throw new AccountRequestError('details_too_long');
  return { kind, details: details || null };
}

/** Someone who proved an address by a code: the account that proved the same address before, otherwise the address. */
export function senderForEmail(email: string): Sender {
  const user = findUserByEmail(email);
  return user ? { userId: user.id } : { email };
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newId = () => 'REQ-' + Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const publicView = ({ id, kind, status, createdAt }: OwnRequest): OwnRequest => ({ id, kind, status, createdAt });

/** The same request sent twice while the first is still open keeps its number. */
export function submitRequest(sender: Sender, input: { kind: RequestKind; details: string | null }): OwnRequest {
  const [mine, value] = 'userId' in sender ? ['userId = ?', sender.userId] : ['email = ? AND emailVerified = 1', sender.email];
  return withTransaction(db => {
    const open = db.prepare(`SELECT * FROM account_request WHERE ${mine} AND kind = ? AND details IS ? AND status <> 'done' LIMIT 1`)
      .get(value, input.kind, input.details) as Row | undefined;
    if (open) return publicView(open);
    const now = Date.now();
    const { n } = db.prepare(`SELECT COUNT(*) AS n FROM account_request WHERE ${mine} AND createdAt > ?`)
      .get(value, new Date(now - DAY_MS).toISOString()) as { n: number };
    if (n >= MAX_PER_DAY) throw new AccountRequestError('too_many_today', 429);
    const created: OwnRequest = { id: newId(), kind: input.kind, status: 'received', createdAt: new Date(now).toISOString() };
    const [userId, email] = 'userId' in sender ? [sender.userId, null] : [null, sender.email];
    db.prepare('INSERT INTO account_request (id, userId, email, emailVerified, kind, details, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(created.id, userId, email, email ? 1 : 0, created.kind, input.details, created.status, created.createdAt);
    return created;
  });
}

/** Requests sent by email code are included only when this account has proven that address. */
export function listOwnRequests(user: User): OwnRequest[] {
  return getDb().prepare('SELECT id, kind, status, createdAt FROM account_request WHERE userId = ? OR (email = ? AND emailVerified = 1) ORDER BY createdAt DESC, rowid DESC')
    .all(user.id, user.emailVerifiedAt && user.email ? user.email : null) as OwnRequest[];
}

/** The line in the closing dialog; empty without an open request. An account without an address is not promised an email. */
export function openRequestNotice(user: User, t: { dangerOpenRequest: string; dangerOpenRequestNoEmail: string }): string {
  if (!listOwnRequests(user).some(r => r.status !== 'done')) return '';
  return user.email ? t.dangerOpenRequest : t.dangerOpenRequestNoEmail;
}

/** Called while an account closes: its address goes into its open requests, so that they can be handled and answered. Cleared on completion. */
export function keepReplyAddress(db: Database.Database, user: User): void {
  if (!user.email) return;
  db.prepare("UPDATE account_request SET email = ?, emailVerified = ? WHERE userId = ? AND email IS NULL AND status <> 'done'")
    .run(user.email, user.emailVerifiedAt ? 1 : 0, user.id);
}

// ---- Admin ----

/** The version of the terms an account agreed to, for accounts that have one. */
const termsVersion = (user: User): string | null => (user as User & { termsVersion?: string }).termsVersion ?? null;

/** none: sent by email code, no account has proven that address. closed: the account no longer exists. */
interface AccountFacts { account: 'open' | 'closed' | 'none'; registeredAt: string | null; termsVersion: string | null }
function accountFacts(userId: string | null, users: Map<string, User>): AccountFacts {
  if (!userId) return { account: 'none', registeredAt: null, termsVersion: null };
  const user = users.get(userId);
  if (!user || isDeletedUser(user)) return { account: 'closed', registeredAt: user?.createdAt ?? null, termsVersion: null };
  return { account: 'open', registeredAt: user.createdAt, termsVersion: termsVersion(user) };
}

export function adminListRequests() {
  const db = getDb();
  const counts: Record<RequestStatus, number> = { received: 0, processing: 0, done: 0 };
  for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM account_request GROUP BY status').all() as { status: RequestStatus; n: number }[]) counts[r.status] = r.n;
  const rows = db.prepare('SELECT id, kind, status, createdAt, userId FROM account_request ORDER BY createdAt DESC, rowid DESC LIMIT ?')
    .all(LIST_LIMIT) as (OwnRequest & { userId: string | null })[];
  const users = findUsersByIds(rows.flatMap(r => r.userId ?? []));
  return { counts, requests: rows.map(r => ({ ...r, ...accountFacts(r.userId, users) })) };
}

/** The admin console has one shared password, so a record says what happened and when, not who did it. Never the text itself. */
function record(action: string, detail: { id: string } & Record<string, unknown>) {
  getDb().prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(new Date().toISOString(), action, JSON.stringify(detail));
}

function rowOrThrow(id: string): Row {
  const row = getDb().prepare('SELECT * FROM account_request WHERE id = ?').get(id) as Row | undefined;
  if (!row) throw new AccountRequestError('not_found', 404);
  return row;
}

function detailView(row: Row) {
  const same = row.email ? findUserByAccount(row.email) : undefined;
  const log = getDb().prepare(`SELECT ts, action, detail FROM admin_audit WHERE action IN ('account_request_opened','account_request_updated')
    AND json_extract(detail, '$.id') = ? ORDER BY id DESC LIMIT 50`).all(row.id) as { ts: string; action: string; detail: string }[];
  return {
    ...row, ...accountFacts(row.userId, findUsersByIds(row.userId ? [row.userId] : [])),
    /** An account registered with the same address that never proved it. */
    sameEmailAccount: !row.userId && same && same.email === row.email ? { userId: same.id, registeredAt: same.createdAt, termsVersion: termsVersion(same) } : null,
    log: log.map(l => ({ at: l.ts, action: l.action, ...JSON.parse(l.detail) as { from?: RequestStatus; to?: RequestStatus; noteChanged?: boolean } })),
  };
}

export function adminOpenRequest(id: string) {
  return withTransaction(() => {
    const row = rowOrThrow(id);
    record('account_request_opened', { id });
    return detailView(row);
  });
}

export function adminUpdateRequest(id: string, body: Record<string, unknown>) {
  const status = REQUEST_STATUSES.find(s => s === body.status);
  if ((body.status !== undefined && !status) || (body.note !== undefined && typeof body.note !== 'string') || (body.status === undefined && body.note === undefined)) {
    throw new AccountRequestError('bad_request');
  }
  const note = typeof body.note === 'string' ? body.note.trim() || null : undefined;
  if (note && note.length > NOTE_MAX) throw new AccountRequestError('note_too_long');
  return withTransaction(db => {
    const row = rowOrThrow(id);
    const next: Row = { ...row, status: status ?? row.status, note: note === undefined ? row.note : note };
    if (next.status !== row.status) next.doneAt = next.status === 'done' ? new Date().toISOString() : null;
    if (next.status !== row.status || next.note !== row.note) {
      db.prepare('UPDATE account_request SET status = ?, note = ?, doneAt = ? WHERE id = ?').run(next.status, next.note, next.doneAt, id);
      record('account_request_updated', { id, from: row.status, to: next.status, noteChanged: next.note !== row.note });
      // The closing itself left an open request alone (lib/account-leftovers.ts); completing it is the moment to clear it.
      if (next.status === 'done' && next.userId && accountFacts(next.userId, findUsersByIds([next.userId])).account === 'closed') {
        db.prepare(`UPDATE account_request SET ${CLEARED_REQUEST} WHERE id = ?`).run(id);
      }
    }
    return detailView(rowOrThrow(id));
  });
}

/** ACCOUNT_REQUEST_RETENTION_YEARS: how long a completed request is kept. Not set: 3. Null for a value that is not a positive whole number. */
export function keepYears(env: Record<string, string | undefined> = process.env): number | null {
  const raw = (env.ACCOUNT_REQUEST_RETENTION_YEARS ?? '').trim();
  if (!raw) return 3;
  return /^[1-9]\d?$/.test(raw) ? Number(raw) : null;
}

let warned = false;
/** Called every minute by the site process. Completed on 29 February counts as over on 1 March. Without a readable period or time nothing is removed. */
export function purgeFinishedRequests(now = new Date(), env: Record<string, string | undefined> = process.env): number {
  const years = keepYears(env);
  if (years === null) {
    if (!warned) console.error('[account-requests] ACCOUNT_REQUEST_RETENTION_YEARS is not a positive whole number: nothing is removed');
    warned = true;
    return 0;
  }
  return withTransaction(db => {
    const remove = db.prepare('DELETE FROM account_request WHERE id = ?');
    let removed = 0;
    for (const r of db.prepare("SELECT id, doneAt FROM account_request WHERE status = 'done'").all() as { id: string; doneAt: string }[]) {
      const due = closingTime(r.doneAt);
      due?.setUTCFullYear(due.getUTCFullYear() + years);
      if (due && due <= now) removed += remove.run(r.id).changes;
    }
    return removed;
  });
}
