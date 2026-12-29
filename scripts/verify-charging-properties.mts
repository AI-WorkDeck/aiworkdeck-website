// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Missing end-to-end properties. Fresh cwd, synthetic accounts, no network; run on both sites.
 * imageUsageCost already has an independent fixed 0.20 CNY expectation in verify-platform-images.mts,
 * run by the same CI job; review mutation M14 proves that doubling its cost fails that suite.
 */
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
const { chargeAfterSuccess, refundCharge, openHold, settleHold, releaseHold, chargeTransfer } = await import('@/lib/gateway/spend');
const { reserve, submitted, settle, release, requestRow } = await import('@/lib/platform-ai/billing');
const { parseBailianModel } = await import('@/lib/platform-ai/catalog');
const { SITE_ID } = await import('@/lib/site-config');
const { getExchangeRateInfo, getAiConfig } = await import('@/lib/ai-config');
const db = getDb();

// Same request, independent processes and connections, released by an IPC barrier.
if (child) {
  process.on('message', taskId => {
    if (taskId === 'done') process.exit(0);
    try {
      settleHold(String(taskId), 0.37, findPricing('asr', 'transcribe')!);
      process.send!('ready');
    } catch (error) { console.error(error); process.exit(1); }
  });
  process.send!('ready');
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
  const initialBalances = new Map<string, number>();
  const user = (id: string, cents = 100000) => {
    withTransaction(d => grantCredits(d, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
    initialBalances.set(id, cents);
    return id;
  };
  const holds = (u: string, expected: bigint, label: string) => {
    assert.equal(charged(u) + carried(u), expected, label);
    assert.equal(initialBalances.get(u)! - getBalance(u), Number(charged(u) / SCALE), `${label}: lots agree with ledger`);
  };
  const due = (costMinor: number, thousandths: number) => integer(costMinor) * BigInt(thousandths) * BigInt(12) / BigInt(10000);
  let seed = 669;
  const random = (max: number) => { seed = seed * 48271 % 2147483647; return seed % max; };
  const iprTools = ['get_trademark_info', 'get_patent_info', 'get_international_patent', 'get_software_copyright_info', 'get_copyright_work_info', 'get_internet_service_info', 'get_ipr_pledge'];
  const tenderTools = ['search_tenders', 'get_tender_detail'];
  const services = ['search/web', 'asr/transcribe', 'qichacha/eci_info', 'ocr/recognize', ...[...iprTools, ...tenderTools].map(op => `qichacha/${op}`)];
  // Every current intl row is exact; unresolved CN rows are explicitly inventoried by verify-charge-sources.
  if (SITE_ID === 'intl') services.push('transfer/relay');
  assert.equal(findPricing('ocr', 'recognize')!.costCentsPerUnit, SITE_ID === 'cn' ? 22.5 : 3.355204);
  for (const op of iprTools) assert.equal(findPricing('qichacha', op)!.costCentsPerUnit, SITE_ID === 'cn' ? 10 : 1.491202, op);
  for (const op of tenderTools) {
    const p = findPricing('qichacha', op)!;
    assert.deepEqual([p.op, p.costCentsPerUnit, p.marginMultiplier, p.exactPrice], [op, SITE_ID === 'cn' ? 30 : 4.473606, 1.2, true]);
  }
  services.push('tushare/query', ...['get_article', 'get_law_item_content', 'get_law_list', 'search_article', 'law_recognition', 'search_case', 'anhao_recognition', 'adjust_provisions'].map(op => `pkulaw/${op}`));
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
    if (i % 3 === 0 && pricing.costCentsPerUnit > 0) {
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
        releaseHold(taskId, 'late cancellation'); releaseHold(taskId, 'repeat late cancellation');
        // A redundant release guard alone can be masked by refundSpend's priorRefund guard (review M3a).
      }
    } else {
      const result = chargeAfterSuccess({ userId: u, pricing, actualUnits: units / 1000 }); expected += amount;
      if (i % 7 === 0) {
        if (result.ledgerId !== null) { refundCharge(u, result.ledgerId); refundCharge(u, result.ledgerId); }
        else assert.equal(amount, BigInt(0), 'only a zero charge may have no refund ledger');
        expected -= amount;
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

  {
    const { settleUsage } = await import('@/lib/ai-quota');
    db.prepare('INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,100,?,0)').run(u, 'synthetic-key', new Date().toISOString());
    let nanoUsd = 0;
    for (let i = 0; i < 500; i++) {
      const increment = 1 + random(100000); nanoUsd += increment;
      const row = db.prepare('SELECT * FROM openrouter_keys WHERE userId=?').get(u) as Parameters<typeof settleUsage>[0];
      settleUsage(row, nanoUsd / 1e9, getExchangeRateInfo().rate, getAiConfig().marginMultiplier);
      settleUsage(row, nanoUsd / 1e9, getExchangeRateInfo().rate, getAiConfig().marginMultiplier);
      expected += BigInt(increment) * BigInt(120000) * BigInt(SITE_ID === 'cn' ? 70521 : 10000) / BigInt(10000);
      holds(u, expected, `USD cumulative receipt mixed with services ${i}`);
    }
    console.log(`PASS ${SITE_ID}: 500 cumulative USD receipts with explicit FX and stale duplicate snapshots`);
  }

  const { settleAiUsage } = await import('@/lib/ai-usage');
  const web = await import('@/lib/web-ai/store');
  const { giveConsent } = await import('@/lib/web-ai/consent');
  const { dec } = await import('@/lib/ai-carry'); // input construction only, never the expected arithmetic
  const fx = getExchangeRateInfo().rate, fxInteger = BigInt(SITE_ID === 'cn' ? 70521 : 10000);
  const skill = user('skill'), browser = user('web'), transfer = user('transfer');
  giveConsent(browser);
  let skillDue = BigInt(0), webDue = BigInt(0), transferDue = BigInt(0);
  for (let i = 0; i < 30; i++) {
    const micros = 1 + random(900), usd = micros / 1e6;
    const amount = BigInt(micros) * BigInt(120000000) * fxInteger / BigInt(10000);
    settleAiUsage({ userId: skill, costUsd: usd, model: 'synthetic', service: 'skill_chat' });
    skillDue += amount; holds(skill, skillDue, `skill prefix ${i}`);
    const requestId = `web-${i}`, input = { requestId, mode: 'chat', language: 'en', message: 'x', history: [], document: { id: 'd', name: 'd', version: 1, text: 'x' } } as Parameters<typeof web.reserveRequest>[1];
    web.reserveRequest(browser, input, fx, 1.2, new Date(Date.now() - (40 - i) * 61000).toISOString());
    web.markSubmitted(browser, requestId);
    const waive = i % 5 === 0;
    web.settleRequest(browser, requestId, usd, waive); web.settleRequest(browser, requestId, usd, waive);
    if (!waive) webDue += amount;
    holds(browser, webDue, `web prefix ${i}`);
    if (SITE_ID === 'intl') {
      // 0.001 GiB at the pinned 7.45601 cents cost: 0.008947212 cents after markup.
      const input = { userId: transfer, bytes: 1073742, credits: 1, exact: dec('0.008947212'), refId: `t-${i}`, idempotencyKey: `t-${i}` };
      chargeTransfer(input); chargeTransfer(input);
      transferDue += BigInt(8947212000); holds(transfer, transferDue, `transfer prefix ${i}`);
    }
  }
  if (SITE_ID === 'intl') {
    process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-charging-properties-key';
    process.env.OPENROUTER_PROVISIONING_KEY = 'synthetic';
    const { encryptKeyMaterial } = await import('@/lib/openrouter-keys');
    const { __setFetchForTests } = await import('@/lib/openrouter-mgmt');
    const { reportGenerations, settlePendingGenerationsLocked, __setGenerationFetchForTests } = await import('@/lib/platform-ai/or-generations');
    const genUser = user('generation'), born = '2026-01-01T00:00:00.000Z', created = '2026-01-02T00:00:00.000Z';
    db.prepare('INSERT INTO openrouter_keys(userId,orKeyHash,encKey,limitUsd,createdAt,settledUsageUsd) VALUES (?,?,?,100,?,0)').run(genUser, 'synthetic-generation', encryptKeyMaterial('synthetic-runtime'), born);
    __setFetchForTests(async () => Response.json({ data: { hash: 'synthetic-generation', usage: 1, limit: 100 } }));
    __setGenerationFetchForTests(async () => Response.json({ data: { total_cost: 0.0007, created_at: created } }));
    for (let i = 0; i < 30; i++) {
      reportGenerations(genUser, 'a'.repeat(32), [`gen-synthetic-${i}`]);
      assert.equal((await settlePendingGenerationsLocked(genUser)).settled, 1);
      assert.equal((await settlePendingGenerationsLocked(genUser)).settled, 0);
      holds(genUser, BigInt(84000000000) * BigInt(i + 1), `generation prefix ${i}`);
    }
    __setFetchForTests(null); __setGenerationFetchForTests(null);
  }
  console.log(`PASS ${SITE_ID}: independent skill/web expectations${SITE_ID === 'intl' ? ' and transfer/generation expectations' : ''}`);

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
  // Both processes meet on every identical task, not just once at startup. No timing sleeps.
  const children = [0, 1].map(() => fork(new URL(import.meta.url), ['--settler'], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }));
  let finishing = false;
  const failed = new Promise<never>((_, reject) => {
    for (const c of children) {
      c.once('error', reject);
      c.once('exit', code => { if (!finishing || code !== 0) reject(new Error(`settler exited ${code}`)); });
    }
  });
  const exits = children.map(c => new Promise<void>(resolve => c.once('exit', () => resolve())));
  const ready = () => Promise.all(children.map(c => new Promise<void>(resolve => c.once('message', () => resolve()))));
  let timeout: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('settler timeout')), 15000); });
  try {
    await Promise.race([ready(), failed, deadline]);
    for (const taskId of tasks) {
      const barrier = ready(); // install listeners before sending
      for (const c of children) c.send(taskId);
      await Promise.race([barrier, failed, deadline]);
    }
    finishing = true;
    for (const c of children) c.send('done');
    await Promise.race([Promise.all(exits), failed, deadline]);
    holds(concurrent, due(asr.costCentsPerUnit, 370) * BigInt(tasks.length), 'simultaneous distinct and duplicate charges');
    assert.equal((db.prepare("SELECT COUNT(*) n FROM gateway_hold WHERE userId=? AND status='settled'").get(concurrent) as { n: number }).n, tasks.length);
  } finally { clearTimeout(timeout!); for (const c of children) if (c.exitCode === null) c.kill(); }
  console.log(`PASS ${SITE_ID}: balance exhaustion and two-process duplicate settlement`);
  process.exit(0);
}
