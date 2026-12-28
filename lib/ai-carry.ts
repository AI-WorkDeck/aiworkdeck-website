// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Platform AI is charged at exactly cost × margin, in whole cents (fen on the China site). What is left below one
 * cent stays on the account and counts towards the next AI charge, whatever the model or route.
 *
 * Amounts are exact decimals (BigInt + scale), never floating point: a double is read through its shortest decimal
 * form, so a price of 1.2 or a provider cost of 0.00228551 is exactly that number.
 *
 * Call addAiCharge in the same transaction as the wallet debit and the state change of the request it settles.
 */
import { assertAccountOpen } from './users';
import type Database from 'better-sqlite3';
import { getDb } from './db';

// BigInt(...) instead of 10n: tsconfig targets ES2017
const ZERO = BigInt(0), TEN = BigInt(10);

export interface Dec { n: bigint; s: number }

function norm(n: bigint, s: number): Dec {
  while (s > 0 && n % TEN === ZERO) { n /= TEN; s--; }
  return { n, s };
}
export function dec(v: number | string | Dec): Dec {
  if (typeof v === 'object') return v;
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/i.exec(String(v));
  if (!m) throw new Error(`not a decimal: ${v}`);
  const frac = m[3] ?? '', s = frac.length - Number(m[4] ?? 0);
  const n = BigInt(m[1] + m[2] + frac);
  return s >= 0 ? norm(n, s) : { n: n * TEN ** BigInt(-s), s: 0 };
}
function align(a: Dec, b: Dec): [bigint, bigint, number] {
  const s = Math.max(a.s, b.s);
  return [a.n * TEN ** BigInt(s - a.s), b.n * TEN ** BigInt(s - b.s), s];
}
export function add(...xs: (number | string | Dec)[]): Dec {
  return xs.map(dec).reduce((a, b) => { const [x, y, s] = align(a, b); return norm(x + y, s); });
}
export function sub(a: number | string | Dec, b: number | string | Dec): Dec {
  const [x, y, s] = align(dec(a), dec(b));
  return norm(x - y, s);
}
export function mul(...xs: (number | string | Dec)[]): Dec {
  return xs.map(dec).reduce((a, b) => norm(a.n * b.n, a.s + b.s));
}
/** Whole part of a non-negative amount. */
function floor(d: Dec): bigint { return d.n / TEN ** BigInt(d.s); }
export function toNumber(d: Dec): number { return Number(decString(d)); }
export function decString(d: Dec): string {
  const neg = d.n < ZERO, digits = (neg ? -d.n : d.n).toString().padStart(d.s + 1, '0');
  const at = digits.length - d.s;
  return (neg ? '-' : '') + digits.slice(0, at) + (d.s ? `.${digits.slice(at)}` : '');
}
/** Smallest whole number of cents that covers the amount: the most a single call can take. */
export function ceilCents(d: Dec): number { return Number(floor(d)) + (d.s > 0 ? 1 : 0); }
/** One amount for display in whole cents: nearest cent, and never 0 for something that did cost. */
export function displayCents(d: Dec): number {
  return d.n <= ZERO ? 0 : Math.max(1, Number(floor(add(d, '0.5'))));
}
/** cost (major unit) × factors, in exact cents. */
export function exactCents(cost: number | string | Dec, ...factors: number[]): Dec {
  return mul(cost, 100, ...factors);
}

/** Who pays: Credits (including a subscription allowance), or Baoqingtian points. Their remainders never mix. */
export type AiPayer = 'wallet' | 'bqt';

/** Remainder kept per key before v63; a rolled-back server may still write it. */
function legacyCarry(db: Database.Database, userId: string): Dec {
  const r = db.prepare('SELECT COALESCE(SUM(carryMicros),0) m FROM openrouter_keys WHERE userId=?').get(userId) as { m: number };
  return mul(r.m, '0.0001');
}
function carryOf(db: Database.Database, userId: string, payer: AiPayer): Dec {
  const row = db.prepare('SELECT carryCents FROM ai_charge_carry WHERE userId=? AND payer=?').get(userId, payer) as { carryCents: string } | undefined;
  return add(row?.carryCents ?? 0, payer === 'wallet' ? legacyCarry(db, userId) : 0);
}

/**
 * Add one exact charge to the account and return the whole cents due now. The rest is stored.
 * Never more than ceilCents(exact), so a hold or limit that covers the call also covers what is taken.
 * The whole cent is paid by the source of the call that completes it, which is never charged more than its own call
 * rounded up. Remainders of several old keys (>= 1 cent together) drain with later fractional calls.
 */
export function addAiCharge(db: Database.Database, userId: string, exact: Dec, payer: AiPayer = 'wallet'): number {
  if (!db.inTransaction) throw new Error('addAiCharge must run inside withTransaction');
  if (exact.n < ZERO) throw new Error('negative AI charge');
  if (exact.n === ZERO) return 0;
  assertAccountOpen(userId);
  const total = add(carryOf(db, userId, payer), exact);
  const due = Math.max(0, Math.min(Number(floor(total)), ceilCents(exact)));
  db.prepare(`INSERT INTO ai_charge_carry(userId,payer,carryCents,updatedAt) VALUES (?,?,?,?)
    ON CONFLICT(userId,payer) DO UPDATE SET carryCents=excluded.carryCents, updatedAt=excluded.updatedAt`)
    .run(userId, payer, decString(sub(total, due)), new Date().toISOString());
  if (payer === 'wallet') db.prepare('UPDATE openrouter_keys SET carryMicros=0 WHERE userId=? AND carryMicros<>0').run(userId);
  return due;
}

/**
 * Undo one addAiCharge after the `due` cents it returned are given back: the remainder becomes what it was without that
 * charge. If later charges already used it up, it goes below zero and the next charges are that much smaller.
 */
export function reverseAiCharge(db: Database.Database, userId: string, exact: Dec, due: number, payer: AiPayer = 'wallet'): void {
  if (!db.inTransaction) throw new Error('reverseAiCharge must run inside withTransaction');
  const total = sub(add(carryOf(db, userId, payer), due), exact);
  db.prepare(`INSERT INTO ai_charge_carry(userId,payer,carryCents,updatedAt) VALUES (?,?,?,?)
    ON CONFLICT(userId,payer) DO UPDATE SET carryCents=excluded.carryCents, updatedAt=excluded.updatedAt`)
    .run(userId, payer, decString(total), new Date().toISOString());
  if (payer === 'wallet') db.prepare('UPDATE openrouter_keys SET carryMicros=0 WHERE userId=? AND carryMicros<>0').run(userId);
}

/** Account page: AI charges not yet deducted from Credits, in the site currency (major unit). */
export function aiCarryAmount(userId: string): number {
  return Math.max(0, toNumber(mul(carryOf(getDb(), userId, 'wallet'), '0.01')));
}
/** Admin: the same, for all accounts. */
export function totalAiCarryAmount(): number {
  const db = getDb();
  const rows = db.prepare("SELECT carryCents FROM ai_charge_carry WHERE payer='wallet'").all() as { carryCents: string }[];
  const legacy = db.prepare('SELECT COALESCE(SUM(carryMicros),0) m FROM openrouter_keys').get() as { m: number };
  return toNumber(mul(add(mul(legacy.m, '0.0001'), ...rows.map(r => r.carryCents)), '0.01'));
}
