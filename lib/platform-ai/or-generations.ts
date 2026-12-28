// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * W21-post: intl per-request settlement (readiness/specs/W21-post-intl-per-request.md).
 *
 * The desktop reports the OpenRouter generation ids of a turn. The site prices each id from OpenRouter's own record
 * (looked up with that user's runtime key; a client-sent cost is never trusted) and charges it once. The aggregate
 * sync in lib/ai-quota.ts stays as the backstop. Exactly-once rule, per key:
 *   - settledUsageUsd (W) is the usage already charged; usageReadAt is when the remote read behind it returned.
 *   - A generation created at or before usageReadAt + SKEW may already be inside W: it is `covered` (price recorded,
 *     0 charged here); the backstop charges it now or at the next sync, because W never moves past unread usage.
 *   - A later generation is charged here and W += its cost, so the next aggregate delta excludes it.
 *   - Guard (OpenRouter lets any key of the workspace read any id): new per-request claims may never exceed the key's
 *     unbilled usage (remote usage − W). Ids failing it are `rejected` and stay on the backstop.
 * Both routes add their exact charge to the account's remainder (lib/ai-carry.ts) and deduct whole cents only.
 * Postpaid accounts keep their own budget path: their ids are recorded as `covered` (display only) in this phase.
 */
import { getDb, withTransaction } from '../db';
import { SITE_ID } from '../site-config';
import { platformProvider } from './config';
import { getExchangeRateInfo } from '../ai-config';
import { getSpendableBalance, spendCredits } from '../credits';
import { captureServiceFunding, type ServiceFunding } from '../subscription';
import { CIRCLE_DEEPSEEK_SOURCE_KIND, getCircleDeepseekBalanceCents, getUserMarginMultiplier } from '../circle-firms';
import { isAccountClosed } from '../users';
import { openReview } from '../closed-account-review';
import { tombstoneUserId } from '../tombstone';
import { decryptKeyMaterial, getActiveKeyRow, type OrKeyRow } from '../openrouter-keys';
import * as mgmt from '../openrouter-mgmt';
import { add, addAiCharge, exactCents, sub, toNumber, totalAiCarryAmount } from '../ai-carry';
import { postpaidPolicy, POSTPAID_VERSION } from '../postpaid';

export const GEN_ID = /^gen-[A-Za-z0-9_-]{1,128}$/;
export const TURN_TAG = /^[0-9a-f]{32}$/;
export const MAX_IDS = 50;
/** Unsettled ids per account; beyond it reports are refused (429) so junk ids cannot stall the user's syncs. */
export const MAX_PENDING = 200;
const LOOKUP_CONCURRENCY = 5;
// OpenRouter created_at vs our clock (spike: < 1 s). A generation created at or before usageReadAt + SKEW may be in W.
const SKEW_MS = 30_000;
// Delays between background retries: reads at ~5 / 15 / 30 / 60 s after a report
const RETRY_MS = [5_000, 10_000, 15_000, 30_000, 60_000, 120_000, 240_000]; // ... then 2 / 4 / 8 min (OpenRouter lag seen up to ~4 min)

export function perRequestSettleEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return SITE_ID === 'intl' && platformProvider() === 'openrouter' && env.INTL_PER_REQUEST_SETTLE === '1';
}

type KeyRow = OrKeyRow & { usageReadAt: string | null };

let backstopLagMs = 10 * 60_000;
/** Tests only. */
export function __setBackstopLagForTests(ms: number) { backstopLagMs = ms; }

/**
 * Record a remote usage read and return the newest read at least BACKSTOP_LAG old (null if none yet). The aggregate
 * backstop charges only up to that read, so it never absorbs usage whose ids the desktop is about to report. Reads
 * older than the one returned are pruned.
 */
export function laggedUsage(keyId: number, usageUsd: number, readAt: string): { usageUsd: number; readAt: string } | null {
  return withTransaction(db => {
    db.prepare('INSERT OR REPLACE INTO or_usage_snapshot(keyId, readAt, usageUsd) VALUES (?,?,?)').run(keyId, readAt, usageUsd);
    const cutoff = new Date(Date.parse(readAt) - backstopLagMs).toISOString();
    const lag = db.prepare('SELECT readAt, usageUsd FROM or_usage_snapshot WHERE keyId=? AND readAt<=? ORDER BY readAt DESC LIMIT 1').get(keyId, cutoff) as { readAt: string; usageUsd: number } | undefined;
    if (lag) db.prepare('DELETE FROM or_usage_snapshot WHERE keyId=? AND readAt<?').run(keyId, lag.readAt);
    return lag ?? null;
  });
}
interface GenRow { genId: string; userId: string; orKeyId: number; turnTag: string; state: string; costUsd: number | null; createdAtProvider: string | null; chargedMicros: number | null; attempts: number; reportedAt: string }

/** Record reported ids (idempotent). An id already claimed by another account is ignored, never moved. */
export function reportGenerations(userId: string, turnTag: string, ids: string[], now = new Date().toISOString()) {
  const key = getActiveKeyRow(userId);
  if (!key) return { accepted: 0, duplicate: 0, ignored: ids.length, noKey: true, full: false };
  const open = (getDb().prepare("SELECT COUNT(*) n FROM or_generation WHERE userId=? AND state='pending'").get(userId) as { n: number }).n;
  if (open + ids.length > MAX_PENDING) return { accepted: 0, duplicate: 0, ignored: 0, noKey: false, full: true };
  let accepted = 0, duplicate = 0, ignored = 0;
  withTransaction(db => {
    for (const id of new Set(ids)) {
      const r = db.prepare("INSERT OR IGNORE INTO or_generation(genId,userId,orKeyId,turnTag,state,reportedAt) VALUES (?,?,?,?,'pending',?)").run(id, userId, key.id, turnTag, now);
      if (r.changes) { accepted++; continue; }
      const owner = db.prepare('SELECT userId FROM or_generation WHERE genId=?').get(id) as { userId: string };
      if (owner.userId === userId) duplicate++; else ignored++;
    }
  });
  return { accepted, duplicate, ignored, noKey: false, full: false };
}

let fetchImpl: typeof fetch = (...a) => fetch(...a);
/** Tests only. */
export function __setGenerationFetchForTests(f: typeof fetch | null) { fetchImpl = f ?? ((...a) => fetch(...a)); }

/** OpenRouter's record for one id, read with the owning user's runtime key. null = not ready / unknown yet. */
async function lookup(runtimeKey: string, id: string): Promise<{ costUsd: number; createdAt: string } | null> {
  const res = await fetchImpl(`${mgmt.OPENROUTER_BASE}/generation?id=${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${runtimeKey}` }, signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`generation_lookup_${res.status}`);
  const d = (await res.json())?.data;
  const costUsd = Number(d?.total_cost), createdAt = new Date(d?.created_at);
  if (!Number.isFinite(costUsd) || costUsd < 0 || Number.isNaN(createdAt.getTime())) throw new Error('generation_lookup_malformed');
  return { costUsd, createdAt: createdAt.toISOString() };
}

/** Per-call price for display (turn footer). The wallet is charged from the watermark, not from this. */
const micros = (costUsd: number, fx: number, margin: number) => Math.ceil(costUsd * margin * fx * 1e6 - 1e-6);

/** Caller must hold withQuotaLock(userId) (lib/ai-quota.ts). Safe to call with nothing pending. */
export async function settlePendingGenerationsLocked(userId: string): Promise<{ settled: number; covered: number; rejected: number; pending: number }> {
  const out = { settled: 0, covered: 0, rejected: 0, pending: 0 };
  const db = getDb();
  const pending = db.prepare("SELECT * FROM or_generation WHERE userId=? AND state='pending' ORDER BY reportedAt").all(userId) as GenRow[];
  if (!pending.length) return out;
  const fx = getExchangeRateInfo().rate, margin = getUserMarginMultiplier(userId);
  const postpaid = postpaidPolicy(userId)?.version === POSTPAID_VERSION;
  const byKey = new Map<number, GenRow[]>();
  for (const g of pending) byKey.set(g.orKeyId, [...(byKey.get(g.orKeyId) ?? []), g]);

  for (const [keyId, gens] of byKey) {
    const key = db.prepare('SELECT * FROM openrouter_keys WHERE id=? AND userId=?').get(keyId, userId) as KeyRow | undefined;
    if (!key?.encKey) { for (const g of gens) finalize(g, 'rejected', null, null, null); out.rejected += gens.length; continue; }
    const runtimeKey = decryptKeyMaterial(key.encKey);
    const ready: (GenRow & { costUsd: number; createdAtProvider: string })[] = [];
    const recs: Awaited<ReturnType<typeof lookup>>[] = [];
    for (let i = 0; i < gens.length; i += LOOKUP_CONCURRENCY) {
      recs.push(...await Promise.all(gens.slice(i, i + LOOKUP_CONCURRENCY).map(g => lookup(runtimeKey, g.genId).catch(() => null))));
    }
    for (const [i, g] of gens.entries()) {
      const rec = recs[i];
      if (rec) ready.push({ ...g, costUsd: rec.costUsd, createdAtProvider: rec.createdAt });
      // Unreadable for longer than the backstop lag (+5 min): the aggregate backstop bills it; stop looking. Not by attempt
      // count: desktops poll often, and OpenRouter can lag minutes, so attempts would reject readable ids.
      else if (Date.now() - Date.parse(g.reportedAt) > backstopLagMs + 5 * 60_000) { finalize(g, 'rejected', null, null, null); out.rejected++; }
      else { db.prepare('UPDATE or_generation SET attempts=attempts+1 WHERE genId=?').run(g.genId); out.pending++; }
    }
    if (!ready.length) continue;
    const remote = await mgmt.getKey(key.orKeyHash);
    withTransaction(tx => {
      const k = tx.prepare('SELECT * FROM openrouter_keys WHERE id=?').get(keyId) as KeyRow;
      // 等外部查询期间账户注销了：不写回旧编号，这次用量由平台承担，登记给人核对
      if (isAccountClosed(userId)) {
        const costUsd = toNumber(add(...ready.map(g => g.costUsd)));
        for (const g of ready) finalize(g, 'rejected', g.costUsd, g.createdAtProvider, null, tx);
        openReview(tx, `usage:${ready[0].genId}`, 'usage', { account: tombstoneUserId(userId), calls: ready.length, providerCostUsd: costUsd });
        out.rejected += ready.length;
        return;
      }
      const readAt = Date.parse(k.usageReadAt ?? k.createdAt);
      const keyBorn = Date.parse(k.createdAt) - SKEW_MS;
      let unbilled = remote.usageUsd - (k.settledUsageUsd ?? remote.usageUsd);
      const charge: typeof ready = [];
      for (const g of ready.sort((a, b) => a.createdAtProvider.localeCompare(b.createdAtProvider))) {
        const at = Date.parse(g.createdAtProvider), price = micros(g.costUsd, fx, margin);
        if (at < keyBorn) { finalize(g, 'rejected', g.costUsd, g.createdAtProvider, null, tx); out.rejected++; continue; }
        if (postpaid || k.settledUsageUsd == null || at <= readAt + SKEW_MS) { finalize(g, 'covered', g.costUsd, g.createdAtProvider, price, tx); out.covered++; continue; }
        if (g.costUsd > unbilled + 1e-9) { finalize(g, 'rejected', g.costUsd, g.createdAtProvider, null, tx); out.rejected++; continue; }
        unbilled -= g.costUsd; charge.push(g);
      }
      if (!charge.length) return;
      const priced = charge.map(g => ({ g, m: micros(g.costUsd, fx, margin) }));
      // Charge exactly what the watermark moves by: then every cent of usage is charged once, whichever route takes it.
      const settledUsd = toNumber(add(k.settledUsageUsd!, ...charge.map(g => g.costUsd)));
      const cents = addAiCharge(tx, userId, exactCents(sub(settledUsd, k.settledUsageUsd!), fx, margin));
      let ledgerId: number | null = null;
      if (cents > 0) {
        const funding: ServiceFunding = k.fundingJson ? JSON.parse(k.fundingJson) : captureServiceFunding(userId);
        const available = Math.max(0, getSpendableBalance(userId, new Date().toISOString(), funding) - getCircleDeepseekBalanceCents(userId));
        const take = Math.min(cents, available);
        if (take > 0) ledgerId = spendCredits(tx, { userId, amountCents: take, funding, ledgerKind: 'ai_alloc', delivered: true,
          excludeSourceKinds: [CIRCLE_DEEPSEEK_SOURCE_KIND],
          meta: { phase: 'per_request', genCount: charge.length, turnTags: [...new Set(charge.map(g => g.turnTag))], orKeyId: keyId, exchangeRate: fx } }).id;
        if (take < cents) tx.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(new Date().toISOString(), 'ai_usage_shortfall',
          JSON.stringify({ userId, owedCents: cents, takenCents: take, shortfallCents: cents - take, phase: 'per_request' }));
      }
      tx.prepare('UPDATE openrouter_keys SET settledUsageUsd = ? WHERE id=?').run(settledUsd, keyId);
      for (const p of priced) finalize(p.g, 'settled', p.g.costUsd, p.g.createdAtProvider, p.m, tx, ledgerId);
      out.settled += charge.length;
    });
  }
  return out;
}

function finalize(g: GenRow, state: 'settled' | 'covered' | 'rejected', costUsd: number | null, createdAt: string | null, chargedMicros: number | null,
  tx = getDb(), ledgerId: number | null = null) {
  tx.prepare("UPDATE or_generation SET state=?, costUsd=?, createdAtProvider=?, chargedMicros=?, settleLedgerId=?, settledAt=? WHERE genId=? AND state='pending'")
    .run(state, costUsd, createdAt, chargedMicros, ledgerId, new Date().toISOString(), g.genId);
}

const scheduled = new Set<string>();
/** Background retries after a report (ids are not readable for ~6 s). The aggregate sync picks up anything left. */
export function scheduleSettle(userId: string, run: (userId: string) => Promise<unknown>) {
  if (scheduled.has(userId)) return;
  scheduled.add(userId);
  let i = 0;
  const step = () => {
    setTimeout(async () => {
      let left = 0;
      try { await run(userId); left = (getDb().prepare("SELECT COUNT(*) n FROM or_generation WHERE userId=? AND state='pending'").get(userId) as { n: number }).n; } catch { left = 1; }
      if (left && ++i < RETRY_MS.length) step(); else scheduled.delete(userId);
    }, RETRY_MS[i]).unref?.();
  };
  step();
}

/** Q24 on intl: exact per-turn charge in micro-USD from or_generation (covered rows count at their per-request price). */
export function intlTurnCost(userId: string, tag: string) {
  const rows = getDb().prepare('SELECT state, chargedMicros FROM or_generation WHERE userId=? AND turnTag=?').all(userId, tag) as { state: string; chargedMicros: number | null }[];
  let m = 0, pending = 0, rejected = 0;
  for (const r of rows) {
    if (r.state === 'pending') pending++;
    else if (r.state === 'rejected') rejected++; // billed by the aggregate backstop, so no exact per-turn amount: desktop shows "View usage"
    else m += r.chargedMicros ?? 0;
  }
  return { cents: Math.ceil(m / 10_000), micros: m, currency: 'USD' as const, calls: rows.length, pending, rejected, subscriptionCents: 0, walletCents: 0, bqtCents: 0 };
}

/** Admin CostLedger: per-request vs backstop over the last `days` (W21-post). Aggregates only. */
export function perRequestSettlementSummary(days = 7, nowMs = Date.now()) {
  const db = getDb(), since = new Date(nowMs - days * 86_400_000).toISOString();
  const byState = Object.fromEntries((['settled', 'covered', 'rejected', 'pending'] as const).map(s => {
    const r = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(costUsd),0) costUsd, COALESCE(SUM(chargedMicros),0) micros FROM or_generation WHERE state=? AND reportedAt>=?').get(s, since) as { n: number; costUsd: number; micros: number };
    return [s, { calls: r.n, providerCostUsd: r.costUsd, chargedUsd: r.micros / 1e6 }];
  })) as Record<'settled' | 'covered' | 'rejected' | 'pending', { calls: number; providerCostUsd: number; chargedUsd: number }>;
  const cents = (where: string) => (db.prepare(`SELECT COALESCE(SUM(-amountCents),0) c FROM wallet_ledger WHERE kind='ai_alloc' AND ts>=? AND ${where}`).get(since) as { c: number }).c;
  return {
    enabled: perRequestSettleEnabled(), days,
    byState,
    ledgerCents: { perRequest: cents("json_extract(meta,'$.phase')='per_request'"), backstop: cents("json_extract(meta,'$.aiUsageUsd') IS NOT NULL") },
    carryUsd: totalAiCarryAmount(),
  };
}
