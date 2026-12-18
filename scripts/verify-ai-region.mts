// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Closed-weight model region rule (item 302): policy table + route tests with injected country headers.
 * Run in an empty directory: npm run test:ai-region
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
assert.ok(!fs.existsSync('data') && !fs.existsSync('package.json'), 'Use a fresh temporary cwd');
Object.assign(process.env, { NEXT_PUBLIC_AWD_SITE: 'intl', AWD_KEY_ENCRYPTION_SECRET: 'synthetic-region-secret' });
delete process.env.AI_CLOSED_WEIGHT_FAMILIES; delete process.env.AI_REGION_COUNTRY_HEADERS;
fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/users.json', '[]');

const R = await import('@/lib/platform-ai/ai-region');
let passed = 0;
const check = async (name: string, fn: () => unknown) => { await fn(); passed++; console.log('  PASS', name); };
const h = (o: Record<string, string | undefined>) => new Headers(Object.entries(o).filter((e): e is [string, string] => e[1] !== undefined));
const ON = { AI_CLOSED_WEIGHT_FAMILIES: 'anthropic,openai,google', AI_REGION_COUNTRY_HEADERS: 'ali-cdn-real-country,cf-ipcountry' };

// ---------------- policy table ----------------
await check('family detection covers ~ aliases; open-weight ids are not closed-weight', () => {
    assert.equal(R.closedFamilyOf('anthropic/claude-sonnet-5.5'), 'anthropic');
    assert.equal(R.closedFamilyOf('~anthropic/claude-sonnet-latest'), 'anthropic');
    assert.equal(R.closedFamilyOf('~openai/gpt-latest'), 'openai');
    assert.equal(R.closedFamilyOf(' Google/Gemini-3.6-Flash '), 'google');
    assert.equal(R.closedFamilyOf('~moonshotai/kimi-latest'), null);
    assert.equal(R.closedFamilyOf('deepseek/deepseek-v4-pro'), null);
    assert.equal(R.closedFamilyOf(undefined), null);
});
await check('CN, HK and MO are never on any list, whatever the switch', () => {
    for (const f of R.CLOSED_FAMILIES) for (const c of ['CN', 'HK', 'MO']) {
        assert.equal(R.SUPPORTED_COUNTRIES[f].has(c), false, `${f} ${c}`);
        assert.equal(R.aiRegion(h({ 'cf-ipcountry': c }), ON).closedWeight[f], false, `${f} ${c}`);
    }
});
await check('switch off (default): a supported country still gets no closed-weight model', () => {
    const r = R.aiRegion(h({ 'cf-ipcountry': 'US' }), { AI_REGION_COUNTRY_HEADERS: 'cf-ipcountry' });
    assert.equal(r.country, 'US');
    assert.deepEqual(r.closedWeight, { anthropic: false, openai: false, google: false });
    assert.deepEqual(r.familiesEnabled, { anthropic: false, openai: false, google: false });
    assert.equal(R.modelAllowed('anthropic/claude-sonnet-5.5', r), false);
    assert.equal(R.modelAllowed('deepseek/deepseek-v4-pro', r), true);
});
await check('switch on + supported country allows that family only; unsupported country denied', () => {
    const us = R.aiRegion(h({ 'cf-ipcountry': 'us' }), { ...ON, AI_CLOSED_WEIGHT_FAMILIES: 'anthropic' });
    assert.deepEqual(us.closedWeight, { anthropic: true, openai: false, google: false });
    assert.equal(R.modelAllowed('~anthropic/claude-sonnet-latest', us), true);
    assert.equal(R.modelAllowed('openai/gpt-5.6-terra', us), false);
    const ru = R.aiRegion(h({ 'cf-ipcountry': 'RU' }), ON);
    assert.deepEqual(ru.closedWeight, { anthropic: false, openai: false, google: false });
    // Google lists VE; Anthropic and OpenAI do not
    assert.deepEqual(R.aiRegion(h({ 'cf-ipcountry': 'VE' }), ON).closedWeight, { anthropic: false, openai: false, google: true });
});
await check('missing / unknown / garbage header denies; UA (partial support) denies', () => {
    for (const hs of [{}, { 'cf-ipcountry': 'XX' }, { 'cf-ipcountry': 'T1' }, { 'cf-ipcountry': 'USA' }, { 'cf-ipcountry': 'UA' }]) {
        const r = R.aiRegion(h(hs), ON);
        assert.deepEqual(r.closedWeight, { anthropic: false, openai: false, google: false }, JSON.stringify(hs));
    }
    assert.equal(R.aiRegion(h({}), ON).country, null);
});
await check('only headers the deployment names are trusted (default none)', () => {
    assert.equal(R.observedCountry(h({ 'cf-ipcountry': 'US' }), {}), null);
    assert.equal(R.observedCountry(h({ 'cf-ipcountry': 'US' }), { AI_REGION_COUNTRY_HEADERS: 'ali-cdn-real-country' }), null);
    assert.equal(R.observedCountry(h({ 'x-evil': 'US' }), { AI_REGION_COUNTRY_HEADERS: 'x-evil' }), null);
    assert.equal(R.observedCountry(h({ 'ali-cdn-real-country': 'SG', 'cf-ipcountry': 'US' }), ON), 'SG');
});

// ---------------- routes ----------------
const { withTransaction, getDb } = await import('@/lib/db');
const { grantCredits } = await import('@/lib/credits');
const { generateApiKey } = await import('@/lib/api-keys');
const { encryptKeyMaterial } = await import('@/lib/openrouter-keys');
const mgmt = await import('@/lib/openrouter-mgmt');
const { clearCatalogCache, intlDefaultModel } = await import('@/lib/platform-ai/catalog');
const { NextRequest } = await import('next/server');
const { GET: modelsGET } = await import('@/app/api/account/ai/v1/models/route');
const { POST: aiKeyPOST } = await import('@/app/api/account/ai-key/route');
const { POST: chatPOST } = await import('@/app/api/account/ai/v1/chat/completions/route');
const { issueRuntimeToken } = await import('@/lib/platform-ai/auth');
(await import('@/lib/ai-quota')).__setQuotaReadDefaultsForTests({ maxAgeMs: 0, waitMs: 60_000 });

const userId = randomUUID();
fs.writeFileSync('data/users.json', JSON.stringify([{ id: userId, username: 'region', email: 'r@test.local', passwordHash: 'x:y', displayName: 'R', createdAt: new Date().toISOString() }]));
withTransaction(db => grantCredits(db, { userId, pool: 'topup', amountCents: 10_000, ledgerKind: 'recharge' }));
const awdk = generateApiKey(userId).key!.plaintextKey;
const row = (id: string) => ({ id, name: id, context_length: 32000, pricing: { prompt: '0.000001', completion: '0.000002' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, supported_parameters: ['tools'] });
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
    assert.equal(String(url), 'https://openrouter.ai/api/v1/models', 'unexpected network');
    return Response.json({ data: catalogue.map(row) });
};
let catalogue = ['deepseek/deepseek-v4-pro', 'anthropic/claude-sonnet-5.5', '~anthropic/claude-sonnet-latest', 'openai/gpt-5.6-terra', 'google/gemini-3.6-flash'];
const call = (headers: Record<string, string>) => new NextRequest('http://localhost/api/account/ai/v1/models', { headers: { authorization: `Bearer ${awdk}`, ...headers } });
const ids = async (headers: Record<string, string>) => (await (await modelsGET(call(headers))).json()).models.map((m: { id: string }) => m.id);

try {
    await check('/ai/v1/models: switch off hides every closed-weight model, even for a US header', async () => {
        process.env.AI_REGION_COUNTRY_HEADERS = 'cf-ipcountry';
        clearCatalogCache();
        assert.deepEqual(await ids({ 'cf-ipcountry': 'US' }), ['deepseek/deepseek-v4-pro']);
        const body = await (await modelsGET(call({ 'cf-ipcountry': 'US' }))).json();
        assert.equal(body.aiRegion.country, 'US');
    });
    await check('/ai/v1/models: switch on — US sees the family (incl. ~ alias); HK, CN, no header do not', async () => {
        process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic';
        assert.deepEqual(await ids({ 'cf-ipcountry': 'US' }), ['deepseek/deepseek-v4-pro', 'anthropic/claude-sonnet-5.5', '~anthropic/claude-sonnet-latest']);
        for (const hs of [{ 'cf-ipcountry': 'HK' }, { 'cf-ipcountry': 'CN' }, { 'cf-ipcountry': 'MO' }, {}] as Record<string, string>[]) {
            assert.deepEqual(await ids(hs), ['deepseek/deepseek-v4-pro'], JSON.stringify(hs));
        }
        // a header the deployment does not trust is ignored
        assert.deepEqual(await ids({ 'x-vercel-ip-country': 'US' }), ['deepseek/deepseek-v4-pro']);
    });
    await check('intl default model is DeepSeek V4 Pro even when V4 Flash is listed first; the old rule only when Pro is missing', async () => {
        const m = (id: string, tools = true) => ({ id, supportsTools: tools }) as Parameters<typeof intlDefaultModel>[0][number];
        assert.equal(intlDefaultModel([m('deepseek/deepseek-v4-flash'), m('deepseek/deepseek-v4-pro')]), 'deepseek/deepseek-v4-pro');
        assert.equal(intlDefaultModel([m('moonshotai/kimi-k3'), m('deepseek/deepseek-v4-flash')]), 'deepseek/deepseek-v4-flash');
        assert.equal(intlDefaultModel([m('deepseek/deepseek-v4-pro', false), m('moonshotai/kimi-k3')]), 'moonshotai/kimi-k3');
        const saved = catalogue;
        try {
            catalogue = ['deepseek/deepseek-v4-flash', 'anthropic/claude-sonnet-5.5', 'deepseek/deepseek-v4-pro'];
            clearCatalogCache();
            for (const hs of [{ 'cf-ipcountry': 'US' }, { 'cf-ipcountry': 'CN' }, {}] as Record<string, string>[]) {
                assert.equal((await (await modelsGET(call(hs))).json()).defaultModel, 'deepseek/deepseek-v4-pro', JSON.stringify(hs));
            }
            catalogue = ['deepseek/deepseek-v4-flash', 'anthropic/claude-sonnet-5.5'];
            clearCatalogCache();
            assert.equal((await (await modelsGET(call({}))).json()).defaultModel, 'deepseek/deepseek-v4-flash');
        } finally { catalogue = saved; clearCatalogCache(); }
    });
    await check('gateway chat refuses a closed-weight model the region rule denies (before any upstream call)', async () => {
        process.env.OPENROUTER_API_KEY = 'synthetic-or-key';
        const token = issueRuntimeToken(userId, new NextRequest('http://localhost/x', { headers: { authorization: `Bearer ${awdk}` } }));
        const chat = (model: string, headers: Record<string, string>) => chatPOST(new Request('http://localhost/api/account/ai/v1/chat/completions', { method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-request-id': randomUUID(), ...headers },
            body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 10 }) }));
        for (const [model, hs] of [['openai/gpt-5.6-terra', { 'cf-ipcountry': 'US' }], ['anthropic/claude-sonnet-5.5', { 'cf-ipcountry': 'HK' }], ['anthropic/claude-sonnet-5.5', {}]] as [string, Record<string, string>][]) {
            const res = await chat(model, hs);
            assert.equal(res.status, 404, `${model} ${JSON.stringify(hs)}`);
            assert.equal((await res.json()).error.code, 'model_unavailable');
        }
    });
    await check('/ai-key returns aiRegion with the existing fields unchanged', async () => {
        getDb().prepare('INSERT INTO openrouter_keys (userId, orKeyHash, limitUsd, createdAt, encKey) VALUES (?, ?, ?, ?, ?)')
            .run(userId, 'hash-r', 5, new Date().toISOString(), encryptKeyMaterial('sk-or-v1-region'));
        process.env.OPENROUTER_PROVISIONING_KEY = 'mgmt-region';
        mgmt.__setFetchForTests(async () => Response.json({ data: { hash: 'hash-r', limit: 5, usage: 1, disabled: false } }));
        const res = await aiKeyPOST(new NextRequest('http://localhost/api/account/ai-key', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${awdk}`, 'content-type': 'application/json', 'cf-ipcountry': 'JP' } }));
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual(Object.keys(body).sort(), ['aiRegion', 'baseUrl', 'limitUsd', 'openrouterKey', 'provider', 'syncedAt']);
        assert.equal(body.openrouterKey, 'sk-or-v1-region');
        assert.equal(body.aiRegion.country, 'JP');
        assert.deepEqual(body.aiRegion.closedWeight, { anthropic: true, openai: false, google: false });
        assert.deepEqual(body.aiRegion.familiesEnabled, { anthropic: true, openai: false, google: false });
        assert.ok(!Number.isNaN(Date.parse(body.aiRegion.checkedAt)));
        const hk = await (await aiKeyPOST(new NextRequest('http://localhost/api/account/ai-key', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${awdk}`, 'cf-ipcountry': 'HK' } }))).json();
        assert.equal(hk.openrouterKey, 'sk-or-v1-region', 'HK users still get the intl key (open-weight models)');
        assert.deepEqual(hk.aiRegion.closedWeight, { anthropic: false, openai: false, google: false });
    });
} finally {
    mgmt.__setFetchForTests(null);
    globalThis.fetch = originalFetch;
}
console.log(`PASS ${passed} ai-region checks; synthetic data only`);
