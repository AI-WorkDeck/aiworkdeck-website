// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Missing end-to-end properties. Fresh cwd, synthetic accounts, no network; run on both sites. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fork } from 'node:child_process';

const child = process.argv.includes('--settler');
assert.ok(!fs.existsSync('package.json'), 'Run outside the checkout');
globalThis.fetch = async () => { throw new Error('network is off'); };
if (!child) {
  assert.ok(!fs.existsSync('data'), 'Use a fresh cwd');
  fs.mkdirSync('data');
  // Do not override the margin: changing the production default must fail this check.
  fs.writeFileSync('data/ai-config.json', JSON.stringify({ exchangeRateMode: 'manual', exchangeRate: 7.0521 }));
}
const { getDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { findPricing } = await import('@/lib/gateway/pricing');
const { chargeAfterSuccess, refundCharge, openHold, settleHold, releaseHold } = await import('@/lib/gateway/spend');
const { reserve, submitted, settle, release, requestRow } = await import('@/lib/platform-ai/billing');
const { parseBailianModel } = await import('@/lib/platform-ai/catalog');
const { SITE_ID } = await import('@/lib/site-config');
const { getExchangeRateInfo, getAiConfig } = await import('@/lib/ai-config');
const db = getDb();

// Same request, independent processes and connections, released by an IPC barrier.
if (child) {
  process.send!('ready');
  process.once('message', () => {
    try {
      const pricing = findPricing('asr', 'transcribe')!;
      for (const taskId of process.argv.slice(process.argv.indexOf('--settler') + 1)) settleHold(taskId, 0.37, pricing);
      process.exit(0);
    } catch (error) { console.error(error); process.exit(1); }
  });
} else {
  assert.equal(getAiConfig().marginMultiplier, 1.2, 'default markup is exactly 20 percent');
  assert.equal(getExchangeRateInfo().rate, SITE_ID === 'intl' ? 1 : 7.0521, 'wallet USD never silently uses the CNY rate');
  const SCALE = BigInt(10) ** BigInt(12); // picocents, independent of lib/ai-carry
  function integer(value: string | number): bigint {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value));
    assert.ok(match, `plain decimal required: ${value}`);
    assert.ok((match[3]?.length ?? 0) <= 12, 'oracle precision');
    return BigInt(match[1] + match[2] + (match[3] ?? '').padEnd(12, '0'));
  }
  const carried = (u: string) => integer((db.prepare("SELECT carryCents c FROM ai_charge_carry WHERE userId=? AND payer='wallet'").get(u) as { c: string } | undefined)?.c ?? '0');
  const charged = (u: string) => BigInt((db.prepare("SELECT COALESCE(SUM(-amountCents),0) n FROM wallet_ledger WHERE userId=? AND kind!='recharge'").get(u) as { n: number }).n) * SCALE;
  const user = (id: string, cents = 100000) => {
    withTransaction(d => grantCredits(d, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
    return id;
  };
  const holds = (u: string, expected: bigint, label: string) => assert.equal(charged(u) + carried(u), expected, label);
  const due = (costMinor: number, thousandths: number) => integer(costMinor) * BigInt(thousandths) * BigInt(12) / BigInt(10000);
  let seed = 669;
  const random = (max: number) => { seed = seed * 48271 % 2147483647; return seed % max; };
  const services = ['search/web', 'asr/transcribe', 'qichacha/eci_info'];
  // Every current intl row is exact; unresolved CN rows are explicitly inventoried by verify-charge-sources.
  if (SITE_ID === 'intl') services.push('ocr/recognize', 'pkulaw/*', 'qichacha/*', 'transfer/relay', 'tushare/query');
  const prices = services.map(key => { const [service, op] = key.split('/'); const p = findPricing(service, op)!; assert.equal(p.exactPrice, true, key); return p; });

  const model = parseBailianModel({ model: 'synthetic', capabilities: ['TG'], inference_metadata: { response_modality: ['Text'] },
    model_info: { context_window: 100000, max_output_tokens: 1000 }, prices: [{ range_name: 'Default', prices: [
      { type: 'input_token', price: '0.8', price_unit: '每百万tokens' },
      { type: 'output_token', price: '2.7', price_unit: '每百万tokens' },
      { type: 'input_token_cache', price: '0.1', price_unit: '每百万tokens' },
    ] }] })!;
  const u = user('mixed'); let expected = BigInt(0);
  for (let i = 0; i < 1500; i++) {
    const pricing = prices[random(prices.length)], units = 1 + random(1000), amount = due(pricing.costCentsPerUnit, units);
    const taskId = `hold-${i}`;
    if (i % 3 === 0) {
      const before = [getBalance(u), carried(u)];
      openHold({ userId: u, taskId, pricing, estimatedUnits: 1, nowMs: Date.now() });
      assert.equal(carried(u), before[1], 'pre-hold does not consume a fraction');
      if (i % 9 === 0) {
        releaseHold(taskId, 'synthetic cancellation'); releaseHold(taskId, 'repeat');
        settleHold(taskId, units / 1000, pricing);
        assert.deepEqual([getBalance(u), carried(u)], before, 'cancel then late completion changes nothing');
      } else {
        settleHold(taskId, units / 1000, pricing); expected += amount;
        settleHold(taskId, units / 1000, pricing); // same callback twice
      }
    } else {
      const result = chargeAfterSuccess({ userId: u, pricing, actualUnits: units / 1000 }); expected += amount;
      if (i % 7 === 0) {
        refundCharge(u, result.ledgerId!); refundCharge(u, result.ledgerId!); expected -= amount;
      }
    }
    holds(u, expected, `service sequence prefix ${i}`);
    if (i % 10 === 0 && SITE_ID === 'cn') {
      const prompt = 1 + random(1000), cached = random(prompt), output = random(100), id = `tokens-${i}`;
      reserve(u, id, { id }, model, 1000, 100, false); submitted(u, id);
      if (i % 40 === 0) { release(u, id, true); release(u, id, true); }
      else {
        const usage = { prompt_tokens: prompt, completion_tokens: output, prompt_tokens_details: { cached_tokens: cached } };
        settle(u, id, usage); settle(u, id, usage);
        // Rates are tenths CNY/million tokens; convert to picofen and multiply by 12/10.
        expected += BigInt((prompt - cached) * 8 + cached + output * 27) * BigInt(12000000);
        assert.equal(requestRow(u, id)!.state, 'settled');
      }
      holds(u, expected, `mixed token/service sequence prefix ${i}`);
    }
  }
  console.log(`PASS ${SITE_ID}: 1500 mixed settlement prefixes against independent integer cost x 1.2`);

  if (SITE_ID === 'intl') {
    const { settleUsage } = await import('@/lib/ai-quota');
    db.prepare('INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,100,?,0)').run(u, 'synthetic-key', new Date().toISOString());
    let nanoUsd = 0;
    for (let i = 0; i < 500; i++) {
      const increment = 1 + random(100000); nanoUsd += increment;
      const row = db.prepare('SELECT * FROM openrouter_keys WHERE userId=?').get(u) as Parameters<typeof settleUsage>[0];
      settleUsage(row, nanoUsd / 1e9, getExchangeRateInfo().rate, getAiConfig().marginMultiplier);
      settleUsage(row, nanoUsd / 1e9, getExchangeRateInfo().rate, getAiConfig().marginMultiplier);
      expected += BigInt(increment) * BigInt(120000);
      holds(u, expected, `USD cumulative receipt mixed with services ${i}`);
    }
    console.log('PASS intl: 500 cumulative USD receipts and stale duplicate snapshots');
  }

  // Fresh account: exhaust exactly, preserve its tail, then reject the next hold atomically.
  const poor = user('almost-empty', 1), speech = { ...findPricing('asr', 'transcribe')!, costCentsPerUnit: 1, exactPrice: true };
  for (let i = 0; i < 5; i++) {
    openHold({ userId: poor, taskId: `poor-${i}`, pricing: speech, estimatedUnits: 0.2, nowMs: Date.now() });
    settleHold(`poor-${i}`, 0.2, speech);
    holds(poor, integer('0.24') * BigInt(i + 1), `balance exhaustion prefix ${i}`);
  }
  assert.equal(getBalance(poor), 0);
  assert.throws(() => openHold({ userId: poor, taskId: 'poor-last', pricing: speech, estimatedUnits: 0.2, nowMs: Date.now() }));
  holds(poor, integer('1.2'), 'rejected hold retains existing fractional debt');

  // Current policy absorbs an underestimated call's unpaid whole cents, with an explicit audit record.
  // This is intentionally NOT claimed to satisfy charged + carried == all supplier cost.
  const short = user('shortfall', 3);
  openHold({ userId: short, taskId: 'shortfall', pricing: speech, estimatedUnits: 1, nowMs: Date.now() });
  assert.equal(settleHold('shortfall', 10, speech).shortfallCents, 9);
  const beforeRetry = [getBalance(short), charged(short), carried(short)];
  settleHold('shortfall', 10, speech);
  assert.deepEqual([getBalance(short), charged(short), carried(short)], beforeRetry, 'shortfall replay charges nothing');
  assert.deepEqual(beforeRetry, [0, integer(3), BigInt(0)], 'balance never negative; unpaid whole cents are not carried');
  const audit = db.prepare("SELECT detail FROM admin_audit WHERE action='gateway_spend_shortfall' AND json_extract(detail,'$.userId')=?").all(short) as { detail: string }[];
  assert.equal(audit.length, 1, 'shortfall recorded once');
  assert.equal(JSON.parse(audit[0].detail).shortfallCents, 9);
  console.log('PASS shortfall policy: due 12, paid 3, carried 0, absorbed 9 minor units (one audit; no replay debit)');

  const concurrent = user('concurrent'), asr = findPricing('asr', 'transcribe')!;
  const tasks = Array.from({ length: 40 }, (_, i) => `simultaneous-${i}`);
  for (const taskId of tasks) openHold({ userId: concurrent, taskId, pricing: asr, estimatedUnits: 1, nowMs: Date.now() });
  // Each request is sent to both processes, in opposite order. No timing sleeps.
  const children = [tasks, [...tasks].reverse()].map(ids => fork(new URL(import.meta.url), ['--settler', ...ids], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }));
  const timer = setTimeout(() => { for (const c of children) c.kill(); }, 15000);
  try {
    const exits = children.map(c => new Promise<void>((resolve, reject) => {
      c.once('error', reject); c.once('exit', code => code === 0 ? resolve() : reject(new Error(`settler exited ${code}`)));
    }));
    await Promise.race([
      Promise.all(children.map(c => new Promise<void>(resolve => c.once('message', () => resolve())))).then(() => { for (const c of children) c.send('go'); }),
      Promise.all(exits),
    ]);
    await Promise.all(exits);
    holds(concurrent, due(asr.costCentsPerUnit, 370) * BigInt(tasks.length), 'simultaneous distinct and duplicate charges');
    assert.equal((db.prepare("SELECT COUNT(*) n FROM gateway_hold WHERE userId=? AND status='settled'").get(concurrent) as { n: number }).n, tasks.length);
  } finally { clearTimeout(timer); for (const c of children) if (c.exitCode === null) c.kill(); }
  console.log(`PASS ${SITE_ID}: balance exhaustion and two-process duplicate settlement`);
  process.exit(0);
}
