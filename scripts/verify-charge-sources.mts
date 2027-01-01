// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Inventory guard, not proof of today's vendor prices. No network or production configuration. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Use a fresh cwd');
globalThis.fetch = async () => { throw new Error('network is off'); };
const { listPricing, findPricing, requireEnabledPricing } = await import('@/lib/gateway/pricing');
const { registeredServices, findAdapter } = await import('@/lib/gateway/adapters');
const { getDb } = await import('@/lib/db');
const { SITE_ID } = await import('@/lib/site-config');
const { BAILIAN_CHAT_MODELS, BAILIAN_HELPER_MODELS } = await import('@/lib/platform-ai/config');
const { IMAGE_MODEL, parseImagePrices } = await import('@/lib/platform-ai/images-billing');
const { parseBailianModel, usageCostCnyExact, platformModels, clearCatalogCache } = await import('@/lib/platform-ai/catalog');

// Price sources already recorded in migration 64. Unestablished costs are named, never certified as real cost.
// Owner Item 777 (2026-12-28) approved OCR Advanced and seven Qichacha IPR list prices. Changing this list needs a source and a price review.
assert.ok(getDb().prepare('SELECT 1 FROM schema_version WHERE version=66').get(), 'speech correction migration 66 is required');
const sources: Record<string, { source: string; cn: number; intl: number; vendorFen: number }> = {
  'search/web': { source: 'https://docs.bocha.cn/pricing (2026-12-23)', cn: 3.6, intl: 0.536833, vendorFen: 3.6 },
  'asr/transcribe': { source: 'PR #269 / migration 66: Alibaba transcription + six AI features, CNY 0.984/hour; migration 64 omitted features', cn: 1.64, intl: 0.244557, vendorFen: 1.64 },
  'qichacha/eci_info': { source: 'https://openapi.qcc.com/dataApi/735 (2026-12-23)', cn: 200, intl: 29.824038, vendorFen: 200 },
  'ocr/recognize': { source: 'Owner Item 777: help.aliyun.com/zh/ocr/product-overview/pay-as-you-go Advanced tier, 2026-12-28', cn: 22.5, intl: 3.355204, vendorFen: 22.5 },
  'pkulaw/get_article': { source: 'Item777: PKULaw 25 points at CNY18/6000 points, 2026-12-28', cn: 7.5, intl: 1.118401, vendorFen: 7.5 },
  'pkulaw/get_law_item_content': { source: 'Item777: PKULaw 25 points at CNY18/6000 points, 2026-12-28', cn: 7.5, intl: 1.118401, vendorFen: 7.5 },
  'pkulaw/get_law_list': { source: 'Item777: PKULaw 25 points at CNY18/6000 points, 2026-12-28', cn: 7.5, intl: 1.118401, vendorFen: 7.5 },
  'pkulaw/*': { source: 'Item777: PKULaw 125 points at CNY18/6000 points, 2026-12-28', cn: 37.5, intl: 5.592007, vendorFen: 37.5 },
  'qichacha/*': { source: 'Owner Item 777: agent.qcc.com/api/tool-config/short-descriptions, seven IPR tools, 2026-12-28', cn: 10, intl: 1.491202, vendorFen: 10 },
  'qichacha/search_tenders': { source: 'https://agent.qcc.com/credits: 3 points per call = CNY 0.30 (2026-12-28)', cn: 30, intl: 4.473606, vendorFen: 30 },
  'qichacha/get_tender_detail': { source: 'https://agent.qcc.com/credits: 3 points per call = CNY 0.30 (2026-12-28)', cn: 30, intl: 4.473606, vendorFen: 30 },
  'tushare/query': { source: 'Item777: free basic endpoints included in Pro; no paid renewal', cn: 0, intl: 0, vendorFen: 0 },
  'transfer/relay': { source: 'UNRESOLVED: migration 64 historical assumption; actual relay is OSS internal then server egress, pending direct links', cn: 50, intl: 7.45601, vendorFen: 50 },
};
// One explicit exception list, authorized by coordinator item 537 on 2026-12-27.
// Service values: configured cost, whole-unit compatibility price, exact flag; cloud values: retail rate only.
// Neither is proof of vendor cost.
const exceptions: Record<string, { values: [number, number, boolean] | [number]; reason: string }> = {
  'cn/cloud_storage': { values: [20], reason: 'OFF pending 28-day full-backup refactor; local disk and OSS have different costs' },
  'intl/cloud_storage': { values: [3], reason: 'OFF pending 28-day full-backup refactor; shared disk/OSS costs not allocated' },
  'cn/cloud_egress': { values: [60], reason: 'OFF pending OSS presigned direct links; current CN ECS egress CNY 0.80/GB, GB/GiB basis unresolved' },
  'intl/cloud_egress': { values: [15], reason: 'OFF pending OSS presigned direct links; intl shared server is monthly, no per-GB cost' },
  'intl/transfer/relay': { values: [7.45601, 9, true], reason: 'Legacy converted retail rate; shared monthly server, OSS internal; presigned direct link refactor pending' },
  'cn/transfer/relay': { values: [50, 60, false], reason: 'Legacy rate, not real cost: OSS internal to CN ECS CNY 0.80/GB; presigned direct link refactor pending' },
};
const { acceptPostpaid, registerCreditGrant, POSTPAID_VERSION } = await import('@/lib/postpaid');
const { recordStorage } = await import('@/lib/postpaid-meter');
const { egressQuote } = await import('@/lib/postpaid-egress');
const { withTransaction } = await import('@/lib/db');
process.env.AWD_POSTPAID_ENABLED = 'true';
const from = '2026-01-01T00:00:00.000Z', to = '2026-01-31T00:00:00.000Z';
acceptPostpaid('synthetic-storage', POSTPAID_VERSION, from);
withTransaction(d => registerCreditGrant(d, 'synthetic-storage', 'test', 1000, from, to));
recordStorage('synthetic-storage', { eventId: 'one-gib-month', epoch: 1, from, to, storedBytes: '1073741824' }, to);
const storage = (getDb().prepare('SELECT amountCents FROM postpaid_usage WHERE userId=?').get('synthetic-storage') as { amountCents: number }).amountCents;
for (const [key, price] of [['cloud_storage', storage], ['cloud_egress', egressQuote('1073741824').quoteCents]] as const) {
  const exception = exceptions[`${SITE_ID}/${key}`];
  assert.deepEqual([price], exception.values, `${key}: exception price changed; owner review required`);
  console.log(`NOT VERIFIED ${SITE_ID} ${key}: ${exception.reason}`);
}
const operations: Record<string, string[]> = {
  search: ['web'], ocr: ['recognize'], tushare: ['query'],
  qichacha: ['eci_info', 'get_trademark_info', 'get_patent_info', 'get_international_patent', 'get_software_copyright_info', 'get_copyright_work_info', 'get_internet_service_info', 'get_ipr_pledge', 'search_tenders', 'get_tender_detail'],
  pkulaw: ['search_article', 'get_article', 'get_law_item_content', 'get_law_list', 'law_recognition', 'search_case', 'anhao_recognition', 'adjust_provisions'],
};
assert.deepEqual(registeredServices(), Object.keys(operations).sort(), 'new service requires a price source');
for (const service of registeredServices()) {
  assert.deepEqual(Object.keys(findAdapter(service)!.ops).sort(), operations[service].sort(), `${service}: new operation requires a price source`);
  for (const op of operations[service]) {
    const price = findPricing(service, op);
    assert.ok(price && sources[`${price.service}/${price.op}`], `${service}/${op}: missing price source`);
  }
}
assert.throws(() => requireEnabledPricing('unpriced-synthetic', 'new'), /配置/);
for (const op of operations.pkulaw) {
  const keyword = ['get_article', 'get_law_item_content', 'get_law_list'].includes(op);
  assert.equal(findPricing('pkulaw', op)!.costCentsPerUnit, SITE_ID === 'cn' ? (keyword ? 7.5 : 37.5) : (keyword ? 1.118401 : 5.592007), `PKULaw tier: ${op}`);
}
assert.equal(findPricing('tushare', 'query')!.creditsPerUnit, 0);
const rows = listPricing();
assert.deepEqual(rows.map(r => `${r.service}/${r.op}`).sort(), Object.keys(sources).sort(), 'new pricing row requires a source');
for (const row of rows) {
  const key = `${row.service}/${row.op}`, recorded = sources[key];
  assert.ok(recorded.source.length > 20);
  assert.equal(row.marginMultiplier, 1.2, `${key}: exact 20 percent markup`);
  assert.equal(row.costCentsPerUnit, recorded[SITE_ID], `${key}: price changed; review its source`);
  const exception = exceptions[`${SITE_ID}/${key}`];
  if (exception) {
    assert.deepEqual([row.costCentsPerUnit, row.creditsPerUnit, row.exactPrice], exception.values, `${key}: exception price changed; owner review required`);
    console.log(`NOT VERIFIED ${SITE_ID} ${key}: ${exception.reason}`);
  } else assert.equal(row.exactPrice, true, `${key}: neither exact nor an explicit exception`);
  if (SITE_ID === 'intl') {
    assert.equal(row.vendorFenPerUnit, recorded.vendorFen, `${key}: independent vendor CNY source`);
    assert.equal(row.costCentsPerUnit, Number((recorded.vendorFen / 6.706).toFixed(6)), `${key}: vendor CNY converted to wallet USD`);
    assert.equal(row.fxCnyPerUsd, 6.706, `${key}: explicit currency conversion rate`);
    assert.equal(row.fxAsOf, '2026-12-22', `${key}: conversion date`);
  }
}

// Every fixed model ID has an explicit supplier-price source. No historical embedded price is acceptable.
const models: Record<string, string> = Object.fromEntries([
  'qwen3.8-max', 'qwen4-max', 'deepseek-v4-pro-0813', 'deepseek-v4.1-flash-1017', 'kimi/kimi-k3.1-pro',
  'glm-5.3', 'MiniMax/MiniMax-M3.1-Flash', 'qwen3.8-flash', 'qwen3.8-omni-flash', 'qwen-image-3.0',
].map(id => [id, 'Bailian workspace /api/v1/models: standard live price rows (lib/platform-ai/catalog.ts and images-billing.ts)']));
assert.deepEqual([...BAILIAN_CHAT_MODELS, ...BAILIAN_HELPER_MODELS, IMAGE_MODEL].sort(), Object.keys(models).sort(), 'new model requires a supplier price source');
for (const id of [...BAILIAN_CHAT_MODELS, ...BAILIAN_HELPER_MODELS]) {
  const raw = { model: id, capabilities: ['TG'], inference_metadata: { response_modality: ['Text'] }, model_info: { context_window: 10000, max_output_tokens: 1000 } };
  for (const prices of [undefined, [], [{ range_name: 'Default', prices: [{ type: 'input_token', price: '1', price_unit: '每百万tokens' }] }]]) {
    assert.equal(parseBailianModel({ ...raw, prices }), null, `${id}: missing supplier prices must fail closed`);
  }
  const model = parseBailianModel({ ...raw, prices: [{ range_name: 'Default', prices: ['input_token', 'output_token'].map(type => ({ type, price: '1', price_unit: '每百万tokens' })) }] })!;
  assert.ok(model);
  assert.throws(() => usageCostCnyExact(model, { prompt_tokens: 2, completion_tokens: 1, prompt_tokens_details: { cached_tokens: 1 } }, false), /usage_pending/, `${id}: cached input without its price is unbillable`);
}
assert.throws(() => parseImagePrices({ model: IMAGE_MODEL, capabilities: ['IG'], prices: [] }), /catalog_unavailable/);
if (SITE_ID === 'intl') {
  for (const pricing of [{}, { prompt: '0.000001' }, { prompt: '0.000001', completion: null }]) {
    clearCatalogCache();
    await assert.rejects(platformModels(async () => Response.json({ data: [{ id: 'future/new-model', context_length: 10000, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing }] })), /catalog_unavailable/);
  }
}
// Direct wallet-debit call sites, including prices outside service_pricing.
// NOT COVERED: new callers of existing wrappers, BQT enqueueConsume, raw SQL and dynamic aliases.
// Counts use the existing TypeScript parser (comments do not count); this does not certify raw SQL or runtime admin prices.
const debitSources: Record<string, [number, string]> = {
  'lib/account-deletion.ts': [1, 'Account closure forfeits the remaining non-cash lots; not a vendor service'],
  'lib/ai-quota.ts': [1, 'OpenRouter cumulative USD receipt and account FX/margin'],
  'lib/ai-usage.ts': [1, 'Skill provider cost receipt and account FX/margin'],
  'lib/gateway/spend.ts': [4, 'service_pricing inventory above, including transfer and speech'],
  'lib/platform-ai/billing.ts': [2, 'Bailian catalog snapshot and receipt; separate configurable BQT/Circle margin'],
  'lib/platform-ai/or-generations.ts': [1, 'OpenRouter generation receipt and frozen FX/margin'],
  'lib/postpaid-openrouter.ts': [3, 'OpenRouter cumulative receipt and frozen reservation terms'],
  'lib/postpaid-meter.ts': [1, 'UNRESOLVED vendor cost: fixed storage 20 fen / 3 cents per GiB-month'],
  'lib/postpaid-egress.ts': [2, 'UNRESOLVED vendor cost: fixed egress 60 fen / 15 cents per GiB'],
  'lib/purchases.ts': [1, 'Product/Skill/plugin seller price, not a vendor-cost tariff (verify-payments/plugin-billing)'],
  'lib/web-ai/store.ts': [2, 'Provider receipt, frozen FX and margin'],
};
const root = fileURLToPath(new URL('..', import.meta.url)), found: Record<string, number> = {};
function scan(dir: string) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) scan(file);
    else if (/\.tsx?$/.test(file)) {
      const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && (ts.isIdentifier(node.expression) ? node.expression.text : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : '') === 'spendCredits') found[file] = (found[file] ?? 0) + 1;
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }
}
scan('lib'); scan('app');
assert.deepEqual(found, Object.fromEntries(Object.entries(debitSources).map(([file, [count]]) => [file, count])), 'new debit call needs a price-source inventory entry and billing tests');
console.log(`PASS ${SITE_ID}: service/model source inventory and unpriced-model rejection (unresolved costs above are not certified)`);
process.exit(0);
