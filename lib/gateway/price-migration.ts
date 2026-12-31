// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Prices of the fixed-price services applied once by migration 64, speech again by 66 (owner's decision of 2026-12-23): vendor price × 1.2,
 * exact, the fraction carried. A row changes only while it still holds the recorded old value; any other row was edited
 * by a person and is left alone. Both cases are written to admin_audit. Imports nothing that opens the database.
 *
 * International site: its table was a copy of the China table, so fen were charged as US cents. Costs are converted at
 * one fixed rate, stored on each row and shown in the admin page.
 */
import type Database from 'better-sqlite3';

export const INTL_RATE = { cnyPerUsd: 6.706, asOf: '2026-12-22' } as const; // CFETS central parity rate

type Old = [cost: number, margin: number, credits: number];
interface Change { service: string; op: string; old: Old; /** vendor price per unit in fen */ fen: number; why: string }

// Speech was too low here: 0.60 CNY per hour is the transcription alone. SPEECH_CORRECTION below adds the AI features.
export const PRICE_CHANGES: Record<'cn' | 'intl', Change[]> = {
  cn: [
    { service: 'search', op: 'web', old: [3.6, 1.2, 5], fen: 3.6, why: 'docs.bocha.cn/pricing, 2026-12-23' },
    { service: 'asr', op: 'transcribe', old: [2, 1.2, 3], fen: 1, why: 'Alibaba Cloud list price of the transcription alone: 0.60 CNY per hour' },
    { service: 'qichacha', op: 'eci_info', old: [100, 1.2, 120], fen: 200, why: 'openapi.qcc.com/dataApi/735, 2026-12-23: 2.00 CNY per call, the same in both packages' },
  ],
  intl: [
    { service: 'search', op: 'web', old: [3.6, 1.2, 5], fen: 3.6, why: 'docs.bocha.cn/pricing, 2026-12-23' },
    { service: 'asr', op: 'transcribe', old: [2, 1.2, 3], fen: 1, why: 'Alibaba Cloud list price of the transcription alone: 0.60 CNY per hour' },
    { service: 'ocr', op: 'recognize', old: [8.25, 1.2, 10], fen: 22.5, why: 'Alibaba Cloud OCR price page, high tier, 2026-12-23' },
    { service: 'transfer', op: 'relay', old: [50, 1.2, 60], fen: 50, why: 'Alibaba Cloud OSS outbound traffic by day, bills of 2026-11 and 2026-12' },
    { service: 'qichacha', op: 'eci_info', old: [100, 1.2, 120], fen: 200, why: 'openapi.qcc.com/dataApi/735, 2026-12-23: 2.00 CNY per call, the same in both packages' },
    // What we pay is not established: the present China price, converted (its price / 1.2 as the cost).
    { service: 'qichacha', op: '*', old: [50, 1.2, 60], fen: 50, why: 'present China price 0.60 CNY' },
    { service: 'pkulaw', op: '*', old: [50, 1.2, 60], fen: 50, why: 'present China price 0.60 CNY' },
    { service: 'tushare', op: 'query', old: [2, 1.2, 3], fen: 2.5, why: 'present China price 0.03 CNY' },
  ],
};

const SPEECH_SOURCE = 'help.aliyun.com/zh/tingwu/pricing-and-billing-rules: 0.60 CNY per hour + 6 AI features at 0.064 CNY per hour; the same lines on the bill of 2026-12-23';

/**
 * Migration 66. Alibaba Cloud bills every AI feature of a recording as its own line, 0.064 CNY per hour each, besides the
 * 0.60 CNY per hour of the transcription. We switch on six (buildCreateTaskRequest in asr.ts): 0.984 CNY per hour,
 * 1.64 fen per minute. Changes the row only while it holds what migration 64 wrote.
 */
export const SPEECH_CORRECTION: Record<'cn' | 'intl', Change[]> = {
  cn: [{ service: 'asr', op: 'transcribe', old: [1, 1.2, 2], fen: 1.64, why: SPEECH_SOURCE }],
  intl: [{ service: 'asr', op: 'transcribe', old: [0.14912, 1.2, 1], fen: 1.64, why: SPEECH_SOURCE }],
};

/** Owner approval, Item 777 (2026-12-28). The wildcard serves only the seven registered IPR tools;
 * eci_info has its own row. Fresh databases replay this migration after the historical seeds too.
 * Keep the existing six-decimal USD-cent conversion and carry; no historical refunds.
 */
export const OCR_IPR_PRICES: Record<'cn' | 'intl', Change[]> = {
  cn: [
    { service: 'ocr', op: 'recognize', old: [8.25, 1.2, 10], fen: 22.5, why: 'Owner Item 777: Alibaba Advanced OCR list price CNY 0.225/page, 2026-12-28' },
    { service: 'qichacha', op: '*', old: [50, 1.2, 60], fen: 10, why: 'Owner Item 777: agent.qcc.com/api/tool-config/short-descriptions, seven IPR tools at 1 point; CNY 1 buys 10 points, 2026-12-28' },
  ],
  intl: [
    { service: 'ocr', op: 'recognize', old: [3.355204, 1.2, 5], fen: 22.5, why: 'Owner Item 777: confirm existing USD Advanced OCR price, 2026-12-28' },
    { service: 'qichacha', op: '*', old: [7.45601, 1.2, 9], fen: 10, why: 'Owner Item 777: seven IPR tools at CNY 0.10/call, converted to USD, 2026-12-28' },
  ],
};

/** Migration 88, dev-board#3189: file transfer on the China site at its present rate, exact, the fraction carried, instead of
 * every file rounded up to a whole fen. International has been exact since 64. No past charge changes.
 */
export const TRANSFER_EXACT: Record<'cn' | 'intl', Change[]> = {
  cn: [{ service: 'transfer', op: 'relay', old: [50, 1.2, 60], fen: 50, why: 'rate unchanged; the fraction below one fen is carried instead of rounded up per file' }],
  intl: [],
};

/** Item 777: first paid PKULaw tier, CNY18/6000 points; Tushare basic access included in Pro. */
export const PKULAW_KEYWORD_OPS = ['get_article', 'get_law_item_content', 'get_law_list'] as const;
export function applyLegalDataPrices(d: Database.Database, site: 'cn' | 'intl'): void {
  // Clone before changing the wildcard: an admin override also remains effective for keyword tools.
  for (const op of PKULAW_KEYWORD_OPS) {
    d.prepare(`INSERT OR IGNORE INTO service_pricing
      (service,op,unit,costCentsPerUnit,marginMultiplier,creditsPerUnit,maxUnitsPerCall,enabled,updatedAt,exactPrice,vendorFenPerUnit,fxCnyPerUsd,fxAsOf)
      SELECT service,?,unit,costCentsPerUnit,marginMultiplier,creditsPerUnit,maxUnitsPerCall,enabled,updatedAt,exactPrice,vendorFenPerUnit,fxCnyPerUsd,fxAsOf
      FROM service_pricing WHERE service='pkulaw' AND op='*'`).run(op);
  }
  const old: Old = site === 'cn' ? [50, 1.2, 60] : [7.45601, 1.2, 9];
  applyServicePrices(d, site, [
    ...PKULAW_KEYWORD_OPS.map(op => ({ service: 'pkulaw', op, old, fen: 7.5, why: 'Item777: PKULaw 25 points at CNY0.003/point, 2026-12-28' })),
    { service: 'pkulaw', op: '*', old, fen: 37.5, why: 'Item777: PKULaw 125 points at CNY0.003/point, 2026-12-28' },
    { service: 'tushare', op: 'query', old: site === 'cn' ? [2, 1.2, 3] : [0.3728, 1.2, 1], fen: 0, why: 'Item777: no paid renewal; free basic endpoints included in Pro, 2026-12-28' },
  ], 81);
}

/** Migration 82, dev-board#2934: Qichacha tender search and detail, 3 points per call at CNY 0.10 per point. */
export const TENDER_OPS = ['search_tenders', 'get_tender_detail'] as const;
export function applyQichachaTenderPrices(d: Database.Database, site: 'cn' | 'intl'): void {
  const fen = 30, margin = 1.2, now = new Date().toISOString();
  const cost = newCost(site, fen), whole = Math.ceil(Number((cost * margin).toFixed(9)));
  // Off on the international site: the data covers mainland China tenders only.
  // To open it there, only `enabled` has to become 1 (admin page, or a later migration); the USD price below is ready.
  const enabled = site === 'cn' ? 1 : 0;
  const audit = d.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)');
  for (const op of TENDER_OPS) {
    const added = d.prepare(`INSERT OR IGNORE INTO service_pricing
      (service,op,unit,costCentsPerUnit,marginMultiplier,creditsPerUnit,maxUnitsPerCall,enabled,updatedAt,exactPrice,vendorFenPerUnit,fxCnyPerUsd,fxAsOf)
      VALUES ('qichacha',?,'call',?,?,?,1,?,?,1,?,?,?)`)
      .run(op, cost, margin, whole, enabled, now, site === 'intl' ? fen : null, site === 'intl' ? INTL_RATE.cnyPerUsd : null, site === 'intl' ? INTL_RATE.asOf : null).changes;
    const row = d.prepare("SELECT costCentsPerUnit, marginMultiplier, creditsPerUnit, enabled FROM service_pricing WHERE service='qichacha' AND op=?").get(op);
    audit.run(now, 'service_pricing_update', JSON.stringify({ migration: 82, service: 'qichacha', op,
      ...(added ? { before: null, after: row } : { skipped: true, found: row }), source: 'agent.qcc.com/credits: 3 points per call, CNY 1 buys 10 points, 2026-12-28', ...(site === 'intl' ? { rate: INTL_RATE } : {}) }));
  }
}

/** The new cost per unit in the site's own minor currency unit (fen, or US cents to 6 decimals). */
export function newCost(site: 'cn' | 'intl', fen: number): number {
  return site === 'cn' ? fen : Number((fen / INTL_RATE.cnyPerUsd).toFixed(6));
}

export function applyServicePrices(d: Database.Database, site: 'cn' | 'intl', changes = PRICE_CHANGES[site], migration = 64): void {
  const now = new Date().toISOString();
  const audit = d.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)');
  for (const c of changes) {
    const row = d.prepare('SELECT costCentsPerUnit, marginMultiplier, creditsPerUnit FROM service_pricing WHERE service = ? AND op = ?')
      .get(c.service, c.op) as { costCentsPerUnit: number; marginMultiplier: number; creditsPerUnit: number } | undefined;
    const [cost, margin, credits] = c.old;
    if (!row || row.costCentsPerUnit !== cost || row.marginMultiplier !== margin || row.creditsPerUnit !== credits) {
      console.warn(`[pricing] ${c.service}/${c.op} does not hold the recorded value, left unchanged`);
      audit.run(now, 'service_pricing_update', JSON.stringify({ migration, service: c.service, op: c.op, skipped: true, found: row ?? null, expected: c.old }));
      continue;
    }
    const next = newCost(site, c.fen);
    // creditsPerUnit: the whole-cent price an older build would charge after a rollback
    const whole = Math.ceil(Number((next * margin).toFixed(9)));
    d.prepare(`UPDATE service_pricing SET costCentsPerUnit = ?, creditsPerUnit = ?, exactPrice = 1, vendorFenPerUnit = ?, fxCnyPerUsd = ?, fxAsOf = ?, updatedAt = ?
                WHERE service = ? AND op = ?`)
      .run(next, whole, site === 'intl' ? c.fen : null, site === 'intl' ? INTL_RATE.cnyPerUsd : null, site === 'intl' ? INTL_RATE.asOf : null, now, c.service, c.op);
    audit.run(now, 'service_pricing_update', JSON.stringify({ migration, service: c.service, op: c.op, before: row,
      after: { costCentsPerUnit: next, marginMultiplier: margin, creditsPerUnit: whole, exactPrice: true }, source: c.why, ...(site === 'intl' ? { rate: INTL_RATE } : {}) }));
  }
}
