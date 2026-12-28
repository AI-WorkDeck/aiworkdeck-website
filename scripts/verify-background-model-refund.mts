// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The one-time background model refund: dry run, approval and totals needed, once per account, others untouched, not cash. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { SITE_ID } = require('../lib/site-config') as typeof import('../lib/site-config');
const root = new URL('..', import.meta.url).pathname;
const run = (...a: string[]) => { try { return execFileSync(`${root}node_modules/.bin/tsx`, ['--tsconfig', `${root}tsconfig.json`, `${root}scripts/refund-background-model.mts`, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `FAILED ${(e as { stderr: string }).stderr}`; } };
if (SITE_ID !== 'cn') assert.match(run(), /China site only/);
else {
  const { getDb, withTransaction } = require('../lib/db') as typeof import('../lib/db');
  const { grantCredits, getBalance, getRefundableCents } = require('../lib/credits') as typeof import('../lib/credits');
  const { listLedger } = require('../lib/wallet') as typeof import('../lib/wallet');
  const db = getDb(); let n = 0;
  const user = () => { const id = randomUUID(); withTransaction(d => grantCredits(d, { userId: id, pool: 'topup', amountCents: 500, ledgerKind: 'recharge' })); return id; };
  const A = user(), B = user(), QA = user(), C = user(), users = [A, B, QA, C];
  const hold = listLedger(A).entries[0].id;
  const call = (userId: string, at: string, exact: string | null, cents: number, model = 'qwen3.8-max', state = 'settled', wallet = true) =>
    db.prepare(`INSERT INTO platform_ai_request (userId,requestId,payloadHash,state,model,reserveCents,reserveLedgerId,fundingJson,priceJson,thinking,exchangeRate,margin,createdAt,updatedAt,chargedCents,chargeExact,usageJson)
      VALUES (?,?,'h',?,?,1,?,?,'{}',0,7,1.2,?,?,?,?,?)`).run(userId, `r${n++}`, state, model, hold, JSON.stringify({ periodId: wallet ? null : 1, walletAllowed: wallet }), at, at, cents, exact,
      JSON.stringify({ prompt_tokens: 10000, completion_tokens: 1000, prompt_tokens_details: { cached_tokens: 5000 } }));
  // charged on max: (5000×12 + 5000×1.5 + 1000×36) ×1.2 /10000 = 12.42 fen; on flash (4000 + 500 + 2700) ×1.2 /10000 = 0.864; difference 11.556
  call(A, '2026-11-05T00:00:00.000Z', '12.42', 12); call(A, '2026-12-27T00:09:58.975Z', '12.42', 13, 'qwen3.8-max', 'settled', false); // 23.112 -> 24
  call(B, '2026-11-04T08:19:32.000Z', null, 13); // before exact charges: 13 - 0.864 -> 13
  call(QA, '2026-12-01T00:00:00.000Z', '12.42', 12);
  call(C, '2026-12-27T00:09:58.976Z', '12.42', 12); call(C, '2026-11-03T23:59:59.999Z', '12.42', 12); call(C, '2026-12-01T00:00:00.000Z', '12.42', 12, 'qwen3.8-flash'); call(C, '2026-12-01T00:00:00.000Z', '12.42', 0, 'qwen3.8-max', 'released');
  const balances = () => users.map(u => getBalance(u)), start = [500, 500, 500, 500];
  const { mode, ...dry } = JSON.parse(run('--skip', QA)); assert.match(mode, /nothing changed/);
  assert.deepEqual(dry, { calls: 3, accounts: 2, fen: 37, creditedAccounts: 0, creditedFen: 0 });
  assert.equal(JSON.parse(run('--skip', QA, '--wallet-only')).fen, 25); // the plan-paid call of A left out: 12 + 13
  assert.match(run('--apply', '--skip', QA, '--expect', '2:37'), /needs --approved/);
  assert.match(run('--apply', '--skip', QA, '--approved', 'x'), /needs --expect/);
  assert.match(run('--apply', '--skip', QA, '--approved', 'x', '--expect', '2:36'), /found 2:37; nothing changed/);
  assert.match(run('--skip', 'nobody'), /matches 0 accounts/);
  assert.deepEqual(balances(), start);
  const trial = ['--trial', QA, '--apply', '--approved', 'x'];
  assert.equal(JSON.parse(run(...trial)).creditedFen, 1); assert.equal(JSON.parse(run(...trial)).creditedFen, 0);
  assert.deepEqual(balances(), [500, 500, 501, 500]);
  const go = ['--apply', '--skip', QA, '--approved', 'x', '--expect', '2:37'];
  assert.equal(JSON.parse(run(...go)).creditedFen, 37); assert.equal(JSON.parse(run(...go)).creditedFen, 0);
  assert.deepEqual(balances(), [524, 513, 501, 500]);
  const e = listLedger(A).entries.filter(x => x.kind === 'adjust'); assert.deepEqual(e.map(x => [x.amountCents, x.meta?.reason]), [[24, 'background_model_refund']]);
  assert.equal(getRefundableCents(A), 500, 'not refundable as cash');
}
console.log(`PASS verify-background-model-refund (${SITE_ID})`);
