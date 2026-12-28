// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * China site, once: background AI calls meant for a cheap model ran on qwen3.8-max from 2026-11-04 on (dev-board#2837).
 * The server cannot tell them from chat, so every qwen3.8-max call up to the cutoff counts (owner's decision of 2026-12-27):
 * each account gets what was charged minus what the same tokens cost on qwen3.8-flash, rounded up to a whole fen.
 *   npx tsx scripts/refund-background-model.mts [--skip id,id]                       shows counts and totals, changes nothing
 *   ... --wallet-only                                                                only calls paid from the wallet, not from a plan's weekly allowance
 *   ... --apply --approved "<ref>" --expect <accounts>:<fen>                         credits all accounts, or none if the totals differ
 *   ... --trial <account id> --apply --approved "<ref>"                              credits 1 fen to that one account
 * Ids may be shortened if they stay unique. One entry per account, never expiring, not refundable as cash, not a top-up.
 * Safe to run twice: an account that has its entry is left alone. No message is sent. Prints no account data.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { SITE_ID } = require('../lib/site-config') as typeof import('../lib/site-config');
const { getDb, withTransaction } = require('../lib/db') as typeof import('../lib/db');
const { grantCredits, PRICE_CORRECTION_SOURCE_KIND } = require('../lib/credits') as typeof import('../lib/credits');
const { add, ceilCents, dec, decString, mul, sub } = require('../lib/ai-carry') as typeof import('../lib/ai-carry');
type Dec = import('../lib/ai-carry').Dec;

const ID = 'background-model-2026-12', SINCE = '2026-11-04T00:00:00.000Z', UNTIL = '2026-12-27T00:09:58.975Z';
const args = process.argv.slice(2), apply = args.includes('--apply');
const value = (name: string) => { const v = args.includes(name) ? args[args.indexOf(name) + 1] : undefined; return v?.startsWith('--') ? undefined : v; };
const approved = value('--approved'), expect = value('--expect'), trial = value('--trial');
if (SITE_ID !== 'cn') throw new Error('China site only');
if (apply && !approved) throw new Error('--apply needs --approved "<reference to the approval>"');
if (apply && !trial && !expect) throw new Error('--apply needs --expect <accounts>:<fen> from the checked list');
if (args.includes('--trial') && !trial) throw new Error('--trial needs an account id');

const db = getDb();
const account = (id: string) => {
  const found = db.prepare('SELECT DISTINCT userId FROM wallet_ledger WHERE substr(userId,1,length(?))=?').all(id, id) as { userId: string }[];
  if (found.length !== 1) throw new Error(`Account id matches ${found.length} accounts`);
  return found[0].userId;
};
const has = (userId: string, id: string) => !!db.prepare("SELECT 1 FROM wallet_ledger WHERE userId=? AND json_extract(meta,'$.correctionId')=?").get(userId, id);
const give = (d: ReturnType<typeof getDb>, userId: string, amountCents: number, correctionId: string, meta: object) =>
  grantCredits(d, { userId, pool: 'topup', amountCents, ledgerKind: 'adjust', sourceKind: PRICE_CORRECTION_SOURCE_KIND,
    meta: { reason: 'background_model_refund', note: '后台处理用了较贵的模型，差额退回', correctionId, approved, ...meta } });

if (trial) {
  const userId = account(trial), id = `${ID}-trial`;
  const done = apply && withTransaction(d => !has(userId, id) && !!give(d, userId, 1, id, {}));
  console.log(JSON.stringify({ mode: apply ? 'trial applied' : 'trial dry run, nothing changed', creditedFen: done ? 1 : 0 }));
} else {
  const skip = (value('--skip') ?? '').split(',').filter(Boolean).map(account);
  const result = withTransaction(d => {
    const rows = d.prepare(`SELECT userId, usageJson, COALESCE(chargeExact, chargedCents) charged FROM platform_ai_request
      WHERE model='qwen3.8-max' AND state='settled' AND createdAt>=? AND createdAt<=? AND userId NOT LIKE 'deleted:%'
        AND (?=0 OR json_extract(fundingJson,'$.walletAllowed')=1)`)
      .all(SINCE, UNTIL, args.includes('--wallet-only') ? 1 : 0) as { userId: string; usageJson: string; charged: string | number }[];
    const by = new Map<string, { calls: number; charged: Dec; due: Dec }>();
    for (const r of rows) {
      if (skip.includes(r.userId)) continue;
      const u = JSON.parse(r.usageJson), cached = u.prompt_tokens_details?.cached_tokens ?? 0;
      // qwen3.8-flash, CNY per million tokens: input 0.8, cached input 0.1, output 2.7; × 1.2 margin; yuan per million -> fen = 0.0001
      const flash = mul(add(mul(u.prompt_tokens - cached, 0.8), mul(cached, 0.1), mul(u.completion_tokens, 2.7)), 1.2, '0.0001');
      const a = by.get(r.userId) ?? { calls: 0, charged: dec(0), due: dec(0) };
      by.set(r.userId, { calls: a.calls + 1, charged: add(a.charged, r.charged), due: add(a.due, sub(r.charged, flash)) });
    }
    const list = [...by].map(([userId, a]) => ({ userId, ...a, fen: ceilCents(a.due) })).filter(a => a.fen > 0);
    const fen = list.reduce((n, a) => n + a.fen, 0);
    if (apply && expect !== `${list.length}:${fen}`) throw new Error(`Expected ${expect}, found ${list.length}:${fen}; nothing changed`);
    let accounts = 0, credited = 0;
    if (apply) for (const a of list) if (!has(a.userId, ID)) {
      give(d, a.userId, a.fen, ID, { calls: a.calls, chargedCents: decString(a.charged) });
      accounts++; credited += a.fen;
    }
    return { calls: list.reduce((n, a) => n + a.calls, 0), accounts: list.length, fen, creditedAccounts: accounts, creditedFen: credited };
  });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'dry run, nothing changed', ...result }));
}
