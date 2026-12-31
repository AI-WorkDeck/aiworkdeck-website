// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Closed-weight model region rule (item 302): policy table + route tests. The country comes from the client IP
 * (nginx X-Real-IP) looked up in a local mmdb; the tests write a synthetic one (scripts/fixtures/mmdb-country-fixture).
 * Run in an empty directory: npm run test:ai-region
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { countryMmdb, FIXTURE_NETWORKS, fixtureIp } from './fixtures/mmdb-country-fixture';
assert.ok(!fs.existsSync('data') && !fs.existsSync('package.json'), 'Use a fresh temporary cwd');
Object.assign(process.env, { NEXT_PUBLIC_AWD_SITE: 'intl', AWD_KEY_ENCRYPTION_SECRET: 'synthetic-region-secret' });
for (const k of ['AI_CLOSED_WEIGHT_FAMILIES', 'AI_REGION_COUNTRY_SOURCE', 'AI_REGION_GEOIP_DB', 'AI_REGION_COUNTRY_HEADERS']) delete process.env[k];
fs.mkdirSync('data/geoip', { recursive: true }); fs.writeFileSync('data/users.json', '[]');
const DAY = 86_400_000;
// the default database path (<cwd>/data/geoip/dbip-country-lite.mmdb), built ten days ago
fs.writeFileSync('data/geoip/dbip-country-lite.mmdb', countryMmdb(FIXTURE_NETWORKS, new Date(Date.now() - 10 * DAY)));

const R = await import('@/lib/platform-ai/ai-region');
const G = await import('@/lib/platform-ai/geoip');
let passed = 0;
const check = async (name: string, fn: () => unknown) => { await fn(); passed++; console.log('  PASS', name); };
const h = (o: Record<string, string | undefined>) => new Headers(Object.entries(o).filter((e): e is [string, string] => e[1] !== undefined));
/** Request headers as nginx sets them for a client in `country` (see fixtureIp). */
const at = (country: string): Record<string, string> => ({ 'x-real-ip': fixtureIp(country) });
const ON = { AI_CLOSED_WEIGHT_FAMILIES: 'anthropic,openai,google', AI_REGION_COUNTRY_SOURCE: 'geoip' };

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
        const r = R.aiRegion(h(at(c)), ON);
        assert.equal(r.country, c);
        assert.equal(r.closedWeight[f], false, `${f} ${c}`);
    }
});
await check('switch off (default): a US address still gets no closed-weight model', () => {
    const r = R.aiRegion(h(at('US')), { AI_REGION_COUNTRY_SOURCE: 'geoip' });
    assert.equal(r.country, 'US');
    assert.deepEqual(r.closedWeight, { anthropic: false, openai: false, google: false });
    assert.deepEqual(r.familiesEnabled, { anthropic: false, openai: false, google: false });
    assert.equal(R.modelAllowed('anthropic/claude-sonnet-5.5', r), false);
    assert.equal(R.modelAllowed('deepseek/deepseek-v4-pro', r), true);
});
await check('switch on + US allows that family only; unsupported country denied', () => {
    const us = R.aiRegion(h(at('US')), { ...ON, AI_CLOSED_WEIGHT_FAMILIES: 'anthropic' });
    assert.deepEqual(us.closedWeight, { anthropic: true, openai: false, google: false });
    assert.equal(R.modelAllowed('~anthropic/claude-sonnet-latest', us), true);
    assert.equal(R.modelAllowed('openai/gpt-5.6-terra', us), false);
    assert.deepEqual(R.aiRegion(h(at('RU')), ON).closedWeight, { anthropic: false, openai: false, google: false });
    // Google lists VE; Anthropic and OpenAI do not
    assert.deepEqual(R.aiRegion(h(at('VE')), ON).closedWeight, { anthropic: false, openai: false, google: true });
});
await check('unknown address, no address, non-IP and UA (partial support) deny', () => {
    for (const hs of [at('XX'), {}, { 'x-real-ip': 'not-an-ip' }, { 'x-real-ip': '2001:db8::1' }, at('UA')]) {
        const r = R.aiRegion(h(hs), ON);
        assert.deepEqual(r.closedWeight, { anthropic: false, openai: false, google: false }, JSON.stringify(hs));
    }
    assert.equal(R.aiRegion(h({}), ON).country, null);
});
await check('source off by default; no request header is ever trusted as a country', () => {
    assert.equal(R.observedCountry(h(at('US')), {}), null);
    assert.equal(R.observedCountry(h(at('US')), { AI_REGION_COUNTRY_SOURCE: 'header' }), null);
    for (const name of ['cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'ali-cdn-real-country', 'x-geo-country']) {
        assert.equal(R.observedCountry(h({ [name]: 'US' }), { ...ON, AI_REGION_COUNTRY_HEADERS: name }), null, name);
        assert.equal(R.observedCountry(h({ ...at('CN'), [name]: 'US' }), { ...ON, AI_REGION_COUNTRY_HEADERS: name }), 'CN', name);
    }
    // the client-written first X-Forwarded-For segment is ignored; nginx's X-Real-IP wins
    assert.equal(R.observedCountry(h({ 'x-forwarded-for': `${fixtureIp('US')}, ${fixtureIp('CN')}` }), ON), 'CN');
    assert.equal(R.observedCountry(h({ 'x-real-ip': `::ffff:${fixtureIp('US')}` }), ON), 'US');
});
await check('fail closed: missing, unreadable or >45-day-old database denies; 36-45 days still used but flagged', () => {
    const file = (name: string) => path.resolve('data/geoip', name);
    const env = (name: string) => ({ ...ON, AI_REGION_GEOIP_DB: file(name) });
    assert.equal(R.aiRegion(h(at('US')), env('nope.mmdb')).country, null);
    assert.equal(G.geoipStatus(env('nope.mmdb')).state, 'missing');
    fs.writeFileSync(file('garbage.mmdb'), 'not a database');
    assert.equal(R.aiRegion(h(at('US')), env('garbage.mmdb')).country, null);
    fs.writeFileSync(file('old.mmdb'), countryMmdb(FIXTURE_NETWORKS, new Date(Date.now() - 46 * DAY)));
    const old = R.aiRegion(h(at('US')), env('old.mmdb'));
    assert.equal(old.country, null);
    assert.deepEqual(old.closedWeight, { anthropic: false, openai: false, google: false });
    assert.equal(G.geoipStatus(env('old.mmdb')).state, 'expired');
    fs.writeFileSync(file('aging.mmdb'), countryMmdb(FIXTURE_NETWORKS, new Date(Date.now() - 40 * DAY)));
    assert.equal(R.aiRegion(h(at('US')), env('aging.mmdb')).country, 'US');
    assert.equal(G.geoipStatus(env('aging.mmdb')).state, 'stale');
    assert.equal(G.geoipStatus(ON).state, 'ok');
    // the 45-day limit is measured from the database build date, not the file time
    const now = new Date(Date.now() + 36 * DAY);
    assert.equal(R.aiRegion(h(at('US')), ON, now).country, null, 'built 10 days ago, checked 46 days after build');
});
await check('the IP address is never logged (also on the failure paths)', () => {
    const lines: string[] = [];
    const saved = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
    for (const k of Object.keys(saved) as (keyof typeof saved)[]) console[k] = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try {
        G.__resetGeoipForTests();
        const ips = FIXTURE_NETWORKS.map(([, c]) => fixtureIp(c)).concat(fixtureIp('XX'));
        for (const ip of ips) {
            R.aiRegion(h({ 'x-real-ip': ip }), ON);
            R.aiRegion(h({ 'x-real-ip': ip }), { ...ON, AI_REGION_GEOIP_DB: path.resolve('data/geoip/nope.mmdb') });
            R.aiRegion(h({ 'x-real-ip': ip }), { ...ON, AI_REGION_GEOIP_DB: path.resolve('data/geoip/old.mmdb') });
            R.aiRegion(h({ 'x-real-ip': ip }), { ...ON, AI_REGION_GEOIP_DB: path.resolve('data/geoip/aging.mmdb') });
        }
        assert.ok(lines.length > 0, 'the failure paths do log something about the database');
        for (const ip of ips) assert.ok(!lines.some(l => l.includes(ip)), `logged ${ip}`);
        assert.ok(!lines.some(l => /\b(US|CN|HK|JP)\b/.test(l)), 'no country in the log');
    } finally {
        Object.assign(console, saved);
        G.__resetGeoipForTests();
    }
});

// ---------------- routes ----------------
const { withTransaction, getDb } = await import('@/lib/db');
const { grantCredits } = await import('@/lib/credits');
const { generateApiKey } = await import('@/lib/api-keys');
const { encryptKeyMaterial } = await import('@/lib/openrouter-keys');
const mgmt = await import('@/lib/openrouter-mgmt');
const { clearCatalogCache: clearCatalog, intlDefaultModel } = await import('@/lib/platform-ai/catalog');
const { clearZeroRetentionCache } = await import('@/lib/platform-ai/zero-retention');
const clearCatalogCache = () => { clearCatalog(); clearZeroRetentionCache(); };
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
const sentModels: string[] = [];
globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://openrouter.ai/api/v1/endpoints/zdr') return Response.json({ data: catalogue.map(id => ({ model_id: id, provider_name: id.startsWith('anthropic/claude-opus') ? opusHost : 'Azure', pricing: { prompt: '0.000001', completion: '0.000002' } })) });
    if (String(url) === 'https://openrouter.ai/api/v1/chat/completions') { sentModels.push(JSON.parse(String(init?.body)).model); return Response.json({ error: { code: 400, message: 'synthetic' } }, { status: 400 }); }
    assert.equal(String(url), 'https://openrouter.ai/api/v1/models', 'unexpected network');
    return Response.json({ data: catalogue.map(row) });
};
let opusHost = 'Google';
let catalogue = ['deepseek/deepseek-v4-pro', 'anthropic/claude-sonnet-5.5', '~anthropic/claude-sonnet-latest', 'openai/gpt-5.6-terra', 'google/gemini-3.6-flash'];
const call = (headers: Record<string, string>) => new NextRequest('http://localhost/api/account/ai/v1/models', { headers: { authorization: `Bearer ${awdk}`, ...headers } });
const ids = async (headers: Record<string, string>) => (await (await modelsGET(call(headers))).json()).models.map((m: { id: string }) => m.id);

try {
    await check('/ai/v1/models: switch off hides every closed-weight model, even for a US address', async () => {
        process.env.AI_REGION_COUNTRY_SOURCE = 'geoip';
        clearCatalogCache();
        assert.deepEqual(await ids(at('US')), ['deepseek/deepseek-v4-pro']);
        const body = await (await modelsGET(call(at('US')))).json();
        assert.equal(body.aiRegion.country, 'US');
    });
    await check('/ai/v1/models: switch on — US sees the family (incl. ~ alias); HK, CN, no header do not', async () => {
        process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic';
        assert.deepEqual(await ids(at('US')), ['deepseek/deepseek-v4-pro', 'anthropic/claude-sonnet-5.5', '~anthropic/claude-sonnet-latest']);
        for (const hs of [at('HK'), at('CN'), at('MO'), {}] as Record<string, string>[]) {
            assert.deepEqual(await ids(hs), ['deepseek/deepseek-v4-pro'], JSON.stringify(hs));
        }
        // a country header is never trusted
        assert.deepEqual(await ids({ 'x-vercel-ip-country': 'US', 'cf-ipcountry': 'US' }), ['deepseek/deepseek-v4-pro']);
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
            for (const hs of [at('US'), at('CN'), {}] as Record<string, string>[]) {
                assert.equal((await (await modelsGET(call(hs))).json()).defaultModel, 'deepseek/deepseek-v4-pro', JSON.stringify(hs));
            }
            catalogue = ['deepseek/deepseek-v4-flash', 'anthropic/claude-sonnet-5.5'];
            clearCatalogCache();
            assert.equal((await (await modelsGET(call({}))).json()).defaultModel, 'deepseek/deepseek-v4-flash');
        } finally { catalogue = saved; clearCatalogCache(); }
    });
    await check('intl main model: Claude Opus where the region rule allows it, DeepSeek V4 Pro everywhere else (dev-board#2989)', async () => {
        const saved = catalogue, OPUS = 'anthropic/claude-opus-5.5', PRO = 'deepseek/deepseek-v4-pro';
        const shown = async (hs: Record<string, string>) => {
            const body = await (await modelsGET(call(hs))).json();
            assert.equal(body.defaultModel, PRO, 'the default never changes: the caller can be a server in another country');
            return body.mainModel ?? PRO;
        };
        try {
            catalogue = [PRO, 'anthropic/claude-sonnet-5.5', OPUS];
            clearCatalogCache();
            assert.equal(await shown(at('US')), OPUS);
            assert.ok((await ids(at('US'))).includes(PRO), 'DeepSeek stays selectable');
            const forged = { 'cf-ipcountry': 'US', 'x-vercel-ip-country': 'US', 'x-geo-country': 'US' };
            for (const hs of [at('CN'), at('HK'), at('MO'), at('XX'), {}, forged, { ...at('CN'), ...forged }] as Record<string, string>[]) assert.equal(await shown(hs), PRO, JSON.stringify(hs));
            process.env.AI_CLOSED_WEIGHT_FAMILIES = '';
            assert.equal(await shown(at('US')), PRO, 'family switched off');
            process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic';
            opusHost = 'Azure'; clearCatalogCache();
            assert.equal(await shown(at('US')), PRO, 'no listed host that keeps nothing');
            opusHost = 'Google'; catalogue = [PRO]; clearCatalogCache();
            assert.equal(await shown(at('US')), PRO, 'not in the catalogue');
        } finally { process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic'; opusHost = 'Google'; catalogue = saved; clearCatalogCache(); }
    });
    await check('gateway chat refuses a closed-weight model the region rule denies (before any upstream call)', async () => {
        process.env.OPENROUTER_API_KEY = 'synthetic-or-key';
        const token = issueRuntimeToken(userId, new NextRequest('http://localhost/x', { headers: { authorization: `Bearer ${awdk}` } }));
        const chat = (model: string, headers: Record<string, string>) => chatPOST(new Request('http://localhost/api/account/ai/v1/chat/completions', { method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-request-id': randomUUID(), ...headers },
            body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 10 }) }));
        for (const [model, hs] of [['openai/gpt-5.6-terra', at('US')], ['anthropic/claude-sonnet-5.5', at('HK')], ['anthropic/claude-sonnet-5.5', {}]] as [string, Record<string, string>][]) {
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
        const res = await aiKeyPOST(new NextRequest('http://localhost/api/account/ai-key', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${awdk}`, 'content-type': 'application/json', ...at('JP') } }));
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual(Object.keys(body).sort(), ['aiRegion', 'baseUrl', 'limitUsd', 'openrouterKey', 'provider', 'syncedAt']);
        assert.equal(body.openrouterKey, 'sk-or-v1-region');
        assert.equal(body.aiRegion.country, 'JP');
        assert.deepEqual(body.aiRegion.closedWeight, { anthropic: true, openai: false, google: false });
        assert.deepEqual(body.aiRegion.familiesEnabled, { anthropic: true, openai: false, google: false });
        assert.ok(!Number.isNaN(Date.parse(body.aiRegion.checkedAt)));
        const hk = await (await aiKeyPOST(new NextRequest('http://localhost/api/account/ai-key', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${awdk}`, ...at('HK') } }))).json();
        assert.equal(hk.openrouterKey, 'sk-or-v1-region', 'HK users still get the intl key (open-weight models)');
        assert.deepEqual(hk.aiRegion.closedWeight, { anthropic: false, openai: false, google: false });
    });
    await check('Skill page: menu, default and the model that answers follow the region; so does the admin connection test', async () => {
        const { createSession, SESSION_COOKIE } = await import('@/lib/sessions');
        const { ADMIN_HEADER } = await import('@/lib/admin');
        const { GET: menuGET } = await import('@/app/api/ai/skill-models/route');
        const { POST: draftPOST } = await import('@/app/api/ai/skill-draft/route');
        const { POST: chatPOST } = await import('@/app/api/ai/skill-chat/route');
        const { POST: adminPOST } = await import('@/app/api/admin/ai/route');
        const PRO = 'deepseek/deepseek-v4-pro', CLAUDE = 'anthropic/claude-sonnet-5.5', OTHER = 'x-ai/grok-4.6';
        const saved = catalogue, savedError = console.error;
        const cookie = `${SESSION_COOKIE}=${createSession(userId).token}`;
        const req = (path: string, hs: Record<string, string>, body?: object) => new NextRequest(`http://localhost${path}`, { method: body ? 'POST' : 'GET', headers: { cookie, [ADMIN_HEADER]: 'synthetic-admin-token', 'content-type': 'application/json', ...hs }, ...(body ? { body: JSON.stringify(body) } : {}) });
        const answeredBy = async (run: () => Promise<Response>) => { sentModels.length = 0; await run(); assert.equal(sentModels.length, 1); return sentModels[0]; };
        const elsewhere = [at('CN'), at('HK'), {}, { 'cf-ipcountry': 'US' }] as Record<string, string>[];
        try {
            console.error = () => {};
            process.env.AWD_ADMIN_TOKEN = 'synthetic-admin-token'; process.env.OPENROUTER_MODEL = OTHER;
            catalogue = [OTHER, CLAUDE, 'openai/gpt-5.6-terra', PRO]; clearCatalogCache();
            const menu = async (hs: Record<string, string>) => { const b = await (await menuGET(req('/api/ai/skill-models', hs))).json(); return [b.models.map((m: { id: string }) => m.id), b.defaultModel]; };
            assert.deepEqual(await menu(at('US')), [[OTHER, CLAUDE, PRO], OTHER]);
            for (const hs of elsewhere) assert.deepEqual(await menu(hs), [[OTHER, PRO], PRO], JSON.stringify(hs));
            process.env.OPENROUTER_MODEL = CLAUDE;
            for (const hs of elsewhere) assert.deepEqual(await menu(hs), [[OTHER, PRO], PRO], JSON.stringify(hs));
            const draft = (hs: Record<string, string>, model?: string) => answeredBy(() => draftPOST(req('/api/ai/skill-draft', hs, { brief: 'x', lang: 'en', model, crossBorderConsent: true })));
            const chat = (hs: Record<string, string>, model?: string) => answeredBy(() => chatPOST(req('/api/ai/skill-chat', hs, { message: 'x', lang: 'en', model, crossBorderConsent: true })));
            for (const ask of [draft, chat]) {
                assert.equal(await ask(at('US'), CLAUDE), CLAUDE);
                for (const hs of elsewhere) assert.equal(await ask(hs, CLAUDE), PRO, JSON.stringify(hs));
                assert.equal(await ask({}), PRO);
            }
            const probe = (hs: Record<string, string>) => answeredBy(() => adminPOST(req('/api/admin/ai', hs, {})));
            assert.equal(await probe(at('US')), CLAUDE);
            for (const hs of elsewhere) assert.equal(await probe(hs), PRO, JSON.stringify(hs));
        } finally { catalogue = saved; console.error = savedError; delete process.env.AWD_ADMIN_TOKEN; delete process.env.OPENROUTER_MODEL; clearCatalogCache(); }
    });
    await check('Skill page: the region rule and the retention rule hold together, in the menu and in the model that answers', async () => {
        const { GET: menuGET } = await import('@/app/api/ai/skill-models/route');
        const { resolveAiModel } = await import('@/lib/ai-models');
        const PRO = 'deepseek/deepseek-v4-pro', CLAUDE = 'anthropic/claude-sonnet-5.5', OPEN = 'z-ai/glm-5.2';
        const CLOSED_NO_HOST = 'anthropic/claude-no-host', OPEN_NO_HOST = 'qwen/no-host';
        // model → its only provider may keep parts for safety review; the two *_NO_HOST models have no provider on the list
        const hosts: Record<string, boolean> = { [PRO]: false, [CLAUDE]: true, [OPEN]: true };
        const saved = catalogue, savedFetch = globalThis.fetch, savedFamilies = process.env.AI_CLOSED_WEIGHT_FAMILIES;
        try {
            process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic';
            globalThis.fetch = async (url, init) => String(url) === 'https://openrouter.ai/api/v1/endpoints/zdr'
                ? Response.json({ data: Object.entries(hosts).map(([id, safety]) => ({ model_id: id, provider_name: id.startsWith('anthropic/claude-opus') ? 'Google' : 'Azure', safety_retention: safety, pricing: { prompt: '0.000001', completion: '0.000002' } })) })
                : savedFetch(url, init);
            catalogue = [CLOSED_NO_HOST, CLAUDE, OPEN_NO_HOST, OPEN, PRO]; clearCatalogCache();
            const menu = async (hs: Record<string, string>) => (await (await menuGET(new NextRequest('http://localhost/api/ai/skill-models', { headers: hs }))).json()).models.map((m: { id: string; safetyRetention: boolean }) => [m.id, m.safetyRetention]);
            const answer = async (hs: Record<string, string>, model: string) => (await resolveAiModel(model, R.aiRegion(new Headers(hs)))).id;
            assert.deepEqual(await menu(at('US')), [[CLAUDE, true], [OPEN, true], [PRO, false]]);
            assert.equal(await answer(at('US'), CLAUDE), CLAUDE);
            for (const hs of [at('CN'), at('HK'), {}] as Record<string, string>[]) {
                assert.deepEqual(await menu(hs), [[OPEN, true], [PRO, false]], JSON.stringify(hs));
                assert.equal(await answer(hs, CLAUDE), PRO, JSON.stringify(hs));
            }
            for (const hs of [at('US'), at('CN')]) for (const id of [CLOSED_NO_HOST, OPEN_NO_HOST]) assert.equal(await answer(hs, id), PRO, `${JSON.stringify(hs)} ${id}`);
            // the account's own list: the main model from master and the note from the retention rule on the same row
            const OPUS = 'anthropic/claude-opus-5.5'; hosts[OPUS] = true; catalogue = [...catalogue, OPUS]; clearCatalogCache();
            const list = async (hs: Record<string, string>) => { const b = await (await modelsGET(call(hs))).json(); return [b.mainModel, b.models.filter((m: { note?: string }) => m.note === 'safety_retention').map((m: { id: string }) => m.id)]; };
            assert.deepEqual(await list(at('US')), [OPUS, [CLAUDE, OPEN, OPUS]]);
            assert.deepEqual(await list(at('CN')), [undefined, [OPEN]]);
        } finally {
            catalogue = saved; globalThis.fetch = savedFetch; clearCatalogCache();
            if (savedFamilies === undefined) delete process.env.AI_CLOSED_WEIGHT_FAMILIES; else process.env.AI_CLOSED_WEIGHT_FAMILIES = savedFamilies;
        }
    });
} finally {
    mgmt.__setFetchForTests(null);
    globalThis.fetch = originalFetch;
}
console.log(`PASS ${passed} ai-region checks; synthetic data only`);
