// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Item 302: per-key, per-family opt-out of the OpenRouter closed-weight block (lib/platform-ai/closed-block.ts) and the
 * daily refresh of the block policies' model lists. OpenRouter (management API, guardrail endpoints, model catalogue)
 * is a local fake. Synthetic data only; no key is printed.
 * Run in an empty directory: npm run test:openrouter-closed-block
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { countryMmdb, FIXTURE_NETWORKS, fixtureIp } from './fixtures/mmdb-country-fixture';
assert.ok(!fs.existsSync('data') && !fs.existsSync('package.json'), 'Use a fresh temporary cwd');

const WS = '0df9e665-d932-5740-b2c7-b52af166bc11';
const D = '11111111-1111-4111-8111-111111111111'; // combined policy, the workspace default
// subset policies keyed by the sorted, comma-joined BLOCKED set (none of them a workspace default)
const P: Record<string, string> = {
    anthropic: '22222222-2222-4222-8222-222222222222', openai: '33333333-3333-4333-8333-333333333333', google: '44444444-4444-4444-8444-444444444444',
    'anthropic,openai': '55555555-5555-4555-8555-555555555555', 'anthropic,google': '66666666-6666-4666-8666-666666666666', 'google,openai': '77777777-7777-4777-8777-777777777777',
};
const FEATURE_ENV = { OPENROUTER_CLOSED_BLOCK_POLICIES: JSON.stringify(P), OPENROUTER_CLOSED_BLOCK_WORKSPACE_ID: WS, OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID: D };
Object.assign(process.env, {
    NEXT_PUBLIC_AWD_SITE: 'intl', AWD_KEY_ENCRYPTION_SECRET: 'synthetic-closed-block', OPENROUTER_PROVISIONING_KEY: 'mgmt-synthetic',
    AI_REGION_COUNTRY_SOURCE: 'geoip', AI_CLOSED_WEIGHT_FAMILIES: 'anthropic,openai,google', ...FEATURE_ENV,
});
for (const k of ['OPENROUTER_PROVISIONING_KEY_RETIRED', 'OPENROUTER_REGION_GATED_ACCOUNT', 'AI_REGION_GEOIP_DB', 'OPENROUTER_API_BASE']) delete process.env[k];
fs.mkdirSync('data/geoip', { recursive: true }); fs.writeFileSync('data/users.json', '[]');
fs.writeFileSync('data/geoip/dbip-country-lite.mmdb', countryMmdb(FIXTURE_NETWORKS, new Date(Date.now() - 7 * 86_400_000)));
const at = (country: string): Record<string, string> => ({ 'x-real-ip': fixtureIp(country) });

// ---- capture every log line: none may carry a key, a key hash, an IP or a country code ----
const logs: string[] = [];
for (const m of ['log', 'warn', 'error', 'info'] as const) {
    const orig = console[m].bind(console);
    console[m] = (...a: unknown[]) => { const line = a.map(String).join(' '); if (!line.startsWith('  PASS')) logs.push(line); orig(...a); };
}

const { withTransaction } = await import('@/lib/db');
const { grantCredits } = await import('@/lib/credits');
const { generateApiKey, issueLoginKey } = await import('@/lib/api-keys');
const { getActiveKeyRow } = await import('@/lib/openrouter-keys');
const mgmt = await import('@/lib/openrouter-mgmt');
const { NextRequest } = await import('next/server');
const { POST: aiKeyPOST } = await import('@/app/api/account/ai-key/route');
const { GET: aiUsageGET } = await import('@/app/api/account/ai-usage/route');
const { POST: regionPOST } = await import('@/app/api/account/ai-key/region/route');
const { requestRegion } = await import('@/lib/platform-ai/person-region');
const { issueRuntimeToken } = await import('@/lib/platform-ai/auth');
const cb = await import('@/lib/platform-ai/closed-block');
(await import('@/lib/ai-quota')).__setQuotaReadDefaultsForTests({ maxAgeMs: 0, waitMs: 60_000 });
(await import('@/lib/fx-rate')).__setFxFetchForTests(async () => { throw new Error('offline'); });

// ---- fake OpenRouter ----
type Assign = { policy_ids: string[]; workspace_default_policy_ids: string[]; opted_out: boolean };
type Remote = { limit: number; usage: number; disabled: boolean; plaintext: string; a: Assign; optedOutBeforeExplicit: boolean };
const remote = new Map<string, Remote>();
let n = 0;
/** every guardrail call in order: "GET" or "PUT <label> <assigned>" */
let trace: string[] = [];
const label = (id: string) => id === D ? 'default' : (Object.entries(P).find(([, v]) => v === id)?.[0] ?? id);
/** fault injection for the next matching assignment PUT */
let failNext: { policy: string; assigned: boolean; status: number } | null = null;
/** assignment PUTs wait for this */
let hold: Promise<void> | null = null;
// policies for the refresh: config + default status as stored
const policies = new Map<string, { name: string; is_workspace_default: boolean; config: Record<string, unknown> }>();
const policyPuts: { id: string; body: Record<string, unknown> }[] = [];
let catalogue: unknown = { data: [] };
let catalogueCalls = 0;

const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const method = init?.method || 'GET';
    if (u.pathname === '/api/v1/models') {
        catalogueCalls++;
        assert.equal(u.hostname, 'openrouter.ai', 'catalogue only from OpenRouter');
        assert.equal(u.searchParams.get('output_modalities'), 'all');
        return catalogue === 'error' ? new Response('{}', { status: 503 }) : Response.json(catalogue);
    }
    assert.ok((new Headers(init?.headers).get('authorization') || '').includes('mgmt-synthetic'));
    const path = u.pathname.replace(/^\/api\/v1/, '');
    if (method === 'POST' && path === '/keys') {
        const body = JSON.parse(String(init?.body));
        const hash = `h-${++n}-${randomUUID().slice(0, 8)}`, plaintext = `sk-or-v1-synthetic-${n}`;
        remote.set(hash, { limit: body.limit, usage: 0, disabled: false, plaintext, a: { policy_ids: [], workspace_default_policy_ids: [D], opted_out: false }, optedOutBeforeExplicit: false });
        return Response.json({ key: plaintext, data: { hash, limit: body.limit } });
    }
    let m = /^\/guardrails\/policies\/assignments\/api-keys\/(.+)$/.exec(path);
    if (m) {
        const k = remote.get(decodeURIComponent(m[1]));
        if (!k) return new Response('{}', { status: 404 });
        if (method === 'GET') {
            assert.equal(u.searchParams.get('policy_type'), 'model_availability');
            assert.equal(u.searchParams.get('workspace_id'), WS);
            trace.push('GET');
            return Response.json({ data: structuredClone(k.a) });
        }
        const body = JSON.parse(String(init?.body));
        trace.push(`PUT ${label(body.policy_id)} ${body.assigned}`);
        assert.equal(body.policy_type, 'model_availability'); assert.equal(body.workspace_id, WS);
        await hold;
        if (failNext && failNext.policy === body.policy_id && failNext.assigned === body.assigned) {
            const s = failNext.status; failNext = null;
            return new Response(JSON.stringify({ error: { message: 'Policy is not assigned to this subject' } }), { status: s });
        }
        if (JSON.stringify(body.expected_assignment) !== JSON.stringify(k.a)) return new Response('{"error":"stale"}', { status: 409 });
        // live semantics (lead, 2026-12-18): one explicit policy at most; assigning one replaces it and clears opted_out;
        // unassigning it restores the earlier opted_out; default assigned:true clears both; default assigned:false only
        // without an explicit policy
        const a = k.a;
        const notAssigned = () => new Response('{"error":"Policy is not assigned to this subject"}', { status: 409 });
        if (body.policy_id === D) {
            if (body.assigned) { a.policy_ids = []; a.opted_out = false; }
            else if (a.policy_ids.length || a.opted_out) return notAssigned();
            else a.opted_out = true;
        } else if (body.assigned) {
            if (!a.policy_ids.length) k.optedOutBeforeExplicit = a.opted_out;
            a.policy_ids = [body.policy_id]; a.opted_out = false;
        } else {
            if (!a.policy_ids.includes(body.policy_id)) return notAssigned();
            a.policy_ids = []; a.opted_out = k.optedOutBeforeExplicit;
        }
        return Response.json({ data: true });
    }
    m = /^\/guardrails\/policies\/model-availability\/(.+)$/.exec(path);
    if (m) {
        const id = decodeURIComponent(m[1]);
        const p = policies.get(id);
        if (!p) return new Response('{}', { status: 404 });
        if (method === 'GET') { assert.equal(u.searchParams.get('workspace_id'), WS); return Response.json({ data: { id, policy_type: 'model_availability', ...structuredClone(p), api_key_hashes: [], opted_out_api_key_hashes: ['h-x'] } }); }
        const body = JSON.parse(String(init?.body));
        policyPuts.push({ id, body });
        p.config = body.config; p.name = body.name;
        if (typeof body.is_workspace_default === 'boolean') p.is_workspace_default = body.is_workspace_default;
        return Response.json({ data: { id, ...p } });
    }
    m = /^\/keys\/(.+)$/.exec(path);
    assert.ok(m, `unexpected ${method} ${path}`);
    const k = remote.get(decodeURIComponent(m[1]));
    if (!k) return new Response('{}', { status: 404 });
    if (method === 'PATCH') {
        const body = JSON.parse(String(init?.body));
        if (typeof body.limit === 'number') k.limit = body.limit;
        if (typeof body.disabled === 'boolean') k.disabled = body.disabled;
    }
    return Response.json({ data: { hash: m[1], limit: k.limit, usage: k.usage, limit_remaining: k.limit - k.usage, disabled: k.disabled } });
}) as typeof fetch;
mgmt.__setFetchForTests(fakeFetch);

let passed = 0;
const check = async (name: string, fn: () => unknown) => { trace = []; await fn(); passed++; console.log('  PASS', name); };
const users: { id: string; username: string; email: string; passwordHash: string; displayName: string; createdAt: string }[] = [];
function user(cents = 10_000) {
    const id = randomUUID();
    users.push({ id, username: `u-${id}`, email: `${id}@test.local`, passwordHash: 'x:y', displayName: 'S', createdAt: new Date().toISOString() });
    fs.writeFileSync('data/users.json', JSON.stringify(users));
    withTransaction(db => grantCredits(db, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
    return { id, awdk: generateApiKey(id).key!.plaintextKey };
}
async function askKey(u: { awdk: string }, headers: Record<string, string>) {
    const res = await aiKeyPOST(new NextRequest('http://localhost/api/account/ai-key', { method: 'POST', body: '{}',
        headers: { authorization: `Bearer ${u.awdk}`, 'content-type': 'application/json', ...headers } }));
    return { status: res.status, body: await res.json() };
}
const keyOf = (userId: string) => remote.get(getActiveKeyRow(userId)!.orKeyHash)!;
const puts = () => trace.filter(t => t.startsWith('PUT'));
const ALL = ['anthropic', 'openai', 'google'] as const;
/** families the key is effectively blocked from, per the live semantics */
const blockedNow = (a: Assign): string[] => {
    const x = a.policy_ids[0];
    if (x) return x === D ? [...ALL] : (Object.entries(P).find(([, v]) => v === x)![0]).split(',');
    return a.opted_out ? [] : [...ALL];
};
const sorted = (xs: string[]) => [...xs].sort();
/** request from a country, optionally with only some families switched on (a switched-off family is blocked) */
async function from(u: { awdk: string }, country: string, families = 'anthropic,openai,google') {
    process.env.AI_CLOSED_WEIGHT_FAMILIES = families;
    try { return await askKey(u, at(country)); } finally { process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic,openai,google'; }
}
const allPuts: string[] = [];
const keep = () => allPuts.push(...puts());

await check('US sync (B empty): fresh key opted out of the default, no explicit policy → all three open', async () => {
    const u = user();
    const r = await from(u, 'US');
    assert.equal(r.status, 200);
    const k = keyOf(u.id);
    assert.equal(r.body.openrouterKey, k.plaintext);
    assert.deepEqual(puts(), ['PUT default false']);
    assert.deepEqual(k.a.policy_ids, []); assert.equal(k.a.opted_out, true);
    assert.deepEqual(blockedNow(k.a), []);
    keep(); trace = [];
    await from(u, 'US');
    assert.deepEqual(puts(), [], 'only call when the desired state differs');
});

await check('transitions opted-out → subset → all → none, each one step from the latest read', async () => {
    const u = user();
    await from(u, 'US'); keep();
    const k = () => keyOf(u.id);
    // → subset (VE: only google eligible, B = anthropic,openai): one atomic explicit assign
    trace = [];
    assert.equal((await from(u, 'VE')).status, 200);
    assert.deepEqual(puts(), [`PUT anthropic,openai true`]);
    assert.deepEqual(k().a.policy_ids, [P['anthropic,openai']]); assert.equal(k().a.opted_out, false);
    assert.deepEqual(sorted(blockedNow(k().a)), ['anthropic', 'openai']);
    keep();
    // subset → another subset (google switched off too: B = all but via a disabled family; use US with openai off → B = openai)
    trace = [];
    assert.equal((await from(u, 'US', 'anthropic,google')).status, 200);
    assert.deepEqual(puts(), ['PUT openai true'], 'replacing the explicit policy is one assign, never an unassign');
    assert.deepEqual(blockedNow(k().a), ['openai']);
    keep();
    // → all (CN): default assigned:true clears the explicit policy
    trace = [];
    assert.equal((await from(u, 'CN')).status, 200);
    assert.deepEqual(puts(), ['PUT default true']);
    assert.deepEqual(k().a.policy_ids, []); assert.equal(k().a.opted_out, false);
    assert.deepEqual(sorted(blockedNow(k().a)), sorted([...ALL]));
    keep();
    // → none (US)
    trace = [];
    assert.equal((await from(u, 'US')).status, 200);
    assert.deepEqual(puts(), ['PUT default false']);
    assert.deepEqual(blockedNow(k().a), []);
    keep();
});

await check('none ← explicit: default assigned:true FIRST, re-read, THEN default assigned:false (never unassign the explicit one)', async () => {
    const u = user();
    await from(u, 'US'); await from(u, 'VE'); // opted out, then explicit anthropic,openai
    trace = [];
    assert.equal((await from(u, 'US')).status, 200);
    assert.deepEqual(trace, ['GET', 'PUT default true', 'GET', 'PUT default false', 'GET']);
    const k = keyOf(u.id);
    assert.deepEqual(k.a.policy_ids, []); assert.equal(k.a.opted_out, true);
    keep();
});

await check('every B maps to its own subset policy (switched-off families count as blocked)', async () => {
    const cases: [string, string, string][] = [ // country, switched-on families, expected blocked-set key
        ['US', 'openai,google', 'anthropic'], ['US', 'anthropic,google', 'openai'], ['US', 'anthropic,openai', 'google'],
        ['US', 'google', 'anthropic,openai'], ['US', 'openai', 'anthropic,google'], ['US', 'anthropic', 'google,openai'],
        ['VE', 'anthropic,openai,google', 'anthropic,openai'],
    ];
    for (const [c, fams, key] of cases) {
        const u = user();
        trace = [];
        assert.equal((await from(u, c, fams)).status, 200, key);
        assert.deepEqual(puts(), [`PUT ${key} true`], key);
        assert.deepEqual(keyOf(u.id).a.policy_ids, [P[key]], key);
        keep();
    }
    // switched off everywhere = B all three = the default, no call for a fresh key
    const u = user();
    trace = [];
    await from(u, 'US', '');
    assert.deepEqual(puts(), []);
});

await check('a CN sync from each prior state ends under the default', async () => {
    const priors: [string, string][] = [['US', 'anthropic,openai,google'], ['VE', 'anthropic,openai,google'], ['US', 'anthropic'], ['CN', 'anthropic,openai,google']];
    for (const [c, fams] of priors) {
        const u = user();
        await from(u, c, fams);
        trace = [];
        const r = await from(u, 'CN');
        assert.equal(r.status, 200, `${c}/${fams}`);
        const k = keyOf(u.id);
        assert.deepEqual(k.a.policy_ids, [], `${c}/${fams}`); assert.equal(k.a.opted_out, false, `${c}/${fams}`);
        assert.ok(puts().length <= 1 && puts().every(p => p === 'PUT default true'), `${c}/${fams}: ${puts()}`);
        keep();
    }
});

await check('feature env unset → no guardrail call at all (key issued under the default as today)', async () => {
    const saved = { ...FEATURE_ENV };
    for (const k of Object.keys(FEATURE_ENV)) delete process.env[k];
    try {
        const u = user();
        const r = await from(u, 'US');
        assert.equal(r.status, 200);
        assert.deepEqual(trace.filter(t => t === 'GET' || t.startsWith('PUT')), []);
        assert.equal(keyOf(u.id).a.opted_out, false);
        assert.deepEqual(await cb.refreshClosedBlockPolicies(fakeFetch), { status: 'off' });
        assert.equal(cb.syncClosedBlockInBackground('h-any', { country: 'US', closedWeight: { anthropic: true, openai: true, google: true }, familiesEnabled: { anthropic: true, openai: true, google: true }, checkedAt: '' }), null);
    } finally { Object.assign(process.env, saved); }
    // half-configured (a subset policy missing, or no default id) is also off
    const partial = { ...P }; delete partial['google,openai'];
    assert.equal(cb.closedBlockConfig({ ...FEATURE_ENV, OPENROUTER_CLOSED_BLOCK_POLICIES: JSON.stringify(partial) }), null);
    assert.equal(cb.closedBlockConfig({ ...FEATURE_ENV, OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID: '' }), null);
    // keys in any order are accepted
    const shuffled = Object.fromEntries(Object.entries(P).map(([k, v]) => [k.split(',').reverse().join(','), v]));
    assert.ok(cb.closedBlockConfig({ ...FEATURE_ENV, OPENROUTER_CLOSED_BLOCK_POLICIES: JSON.stringify(shuffled) }));
});

await check('409 → exactly one re-read, then the step is retried', async () => {
    const u = user();
    await from(u, 'CN');
    trace = [];
    failNext = { policy: D, assigned: false, status: 409 };
    assert.equal((await from(u, 'US')).status, 200);
    assert.deepEqual(trace, ['GET', 'PUT default false', 'GET', 'PUT default false', 'GET']);
    assert.equal(keyOf(u.id).a.opted_out, true);
    keep();
    // a second 409 is a failure; toward more access → key left blocked but handed out
    const v = user();
    await from(v, 'CN');
    let calls = 0;
    mgmt.__setFetchForTests((async (url: string | URL | Request, init?: RequestInit) => {
        if ((init?.method || 'GET') === 'PUT' && String(url).includes('/assignments/')) { calls++; return new Response('{}', { status: 409 }); }
        return fakeFetch(url, init);
    }) as typeof fetch);
    try {
        const r = await from(v, 'US');
        assert.equal(r.status, 200, 'a failed step toward more access does not withhold the key');
        assert.equal(calls, 2, 'one retry after the re-read, no more');
        assert.equal(keyOf(v.id).a.opted_out, false, 'key left as it was (blocked)');
    } finally { mgmt.__setFetchForTests(fakeFetch); }
});

await check('fail closed: a failed move toward LESS access → key not handed out (502 upstream_failed)', async () => {
    const u = user();
    await from(u, 'US');
    failNext = { policy: D, assigned: true, status: 500 };
    const r = await from(u, 'CN');
    assert.equal(r.status, 502);
    assert.equal(r.body.error, 'upstream_failed');
    assert.ok(!JSON.stringify(r.body).includes('sk-or-'), 'no key in the body');
    // opted out → subset fails → withheld
    failNext = { policy: P['anthropic,openai'], assigned: true, status: 500 };
    assert.equal((await from(u, 'VE')).status, 502);
    // subset B=openai → subset B=anthropic,openai (B grew) fails → withheld; B shrank (→ openai from anthropic,openai) fails → handed out
    const v = user();
    await from(v, 'US', 'anthropic,google');
    failNext = { policy: P['anthropic,openai'], assigned: true, status: 500 };
    assert.equal((await from(v, 'VE')).status, 502);
    await from(v, 'VE');
    failNext = { policy: P.openai, assigned: true, status: 500 };
    assert.equal((await from(v, 'US', 'anthropic,google')).status, 200, 'still blocks anthropic,openai ⊇ openai');
    // none ← explicit: second step (opt-out) fails → key fully blocked, handed out
    const w = user();
    await from(w, 'VE');
    failNext = { policy: D, assigned: false, status: 500 };
    assert.equal((await from(w, 'US')).status, 200);
    assert.deepEqual(keyOf(w.id).a.policy_ids, []); assert.equal(keyOf(w.id).a.opted_out, false);
    // unreadable state while B is non-empty → withheld; for B empty → handed out
    const x = user();
    await from(x, 'US');
    mgmt.__setFetchForTests((async (url: string | URL | Request, init?: RequestInit) =>
        String(url).includes('/assignments/') ? new Response('{}', { status: 503 }) : fakeFetch(url, init)) as typeof fetch);
    try {
        assert.equal((await from(x, 'CN')).status, 502);
        assert.equal((await from(x, 'US')).status, 200);
    } finally { mgmt.__setFetchForTests(fakeFetch); }
    keep();
});

await check('the desktop\'s periodic ai-usage read re-syncs in the background (throttled per key)', async () => {
    const u = user();
    await from(u, 'US');
    cb.__resetClosedBlockThrottleForTests();
    const usage = () => aiUsageGET(new NextRequest('http://localhost/api/account/ai-usage', { headers: { authorization: `Bearer ${u.awdk}`, ...at('CN') } }));
    trace = [];
    assert.equal((await usage()).status, 200);
    for (let i = 0; i < 50 && keyOf(u.id).a.opted_out; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(keyOf(u.id).a.opted_out, false, 'put back under the default');
    keep(); trace = [];
    await usage();
    await new Promise(r => setTimeout(r, 50));
    assert.ok(!trace.includes('GET'), 'same verdict within the throttle window: no guardrail call');
});

// ---- requests our app server sends for a person (lib/platform-ai/person-region.ts) ----
const COUNTRY = 'x-awd-person-country';
/** the key our app server gets when a person signs in on the phone or in an add-in */
const serverKey = (id: string, bridge = true, name = 'Office Add-in') => ({ id, awdk: issueLoginKey(id, name, bridge).plaintextKey });
const fromServer = (u: { awdk: string }, stated?: string, server = 'US') => askKey(u, { ...at(server), ...(stated === undefined ? {} : { [COUNTRY]: stated }) });

await check('app server: closed families only with a stated country on the list', async () => {
    for (const bridge of [true, false]) {
        for (const stated of [undefined, '', 'unknown', 'CN', 'HK', 'MO', 'US,CN', 'US,unknown', 'US,', 'USA', 'US;JP', 'us']) {
            const u = user();
            const r = await fromServer(serverKey(u.id, bridge), stated);
            assert.equal(r.status, 200, 'the key is still handed out');
            assert.deepEqual(r.body.aiRegion.closedWeight, { anthropic: false, openai: false, google: false }, `stated ${stated}`);
            assert.deepEqual(sorted(blockedNow(keyOf(u.id).a)), sorted([...ALL]), `stated ${stated}`);
        }
        const u = user();
        const r = await fromServer(serverKey(u.id, bridge), 'US');
        assert.deepEqual(r.body.aiRegion.closedWeight, { anthropic: true, openai: true, google: true });
        assert.deepEqual(blockedNow(keyOf(u.id).a), [], 'a person in a supported country keeps every family');
        assert.equal((await fromServer(serverKey(u.id, bridge), 'US,VE')).status, 200);
        assert.deepEqual(sorted(blockedNow(keyOf(u.id).a)), ['anthropic', 'openai'], 'every stated country must be on the list');
    }
    keep();
});

await check('a stated country narrows only', async () => {
    const u = user();
    await fromServer(serverKey(u.id), 'US', 'CN');
    assert.deepEqual(sorted(blockedNow(keyOf(u.id).a)), sorted([...ALL]));
    const v = user();
    await askKey(v, { ...at('CN'), [COUNTRY]: 'US' });
    assert.deepEqual(sorted(blockedNow(keyOf(v.id).a)), sorted([...ALL]));
    await askKey(v, { ...at('US'), [COUNTRY]: 'CN' });
    assert.deepEqual(sorted(blockedNow(keyOf(v.id).a)), sorted([...ALL]));
    await from(v, 'US');
    assert.deepEqual(blockedNow(keyOf(v.id).a), [], 'a device that asks for itself is unchanged');
    keep();
});

await check('ai-usage from the app server follows the stated country', async () => {
    const u = user(), s = serverKey(u.id);
    await from(u, 'US');
    const usage = (stated?: string) => aiUsageGET(new NextRequest('http://localhost/api/account/ai-usage', { headers: { authorization: `Bearer ${s.awdk}`, ...at('US'), ...(stated ? { [COUNTRY]: stated } : {}) } }));
    const settled = async (blocked: number) => { for (let i = 0; i < 100 && blockedNow(keyOf(u.id).a).length !== blocked; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(blockedNow(keyOf(u.id).a).length, blocked); };
    await usage('US'); await settled(0);
    await usage(); await settled(3);
    await usage('US'); await settled(0);
    await usage('CN'); await settled(3);
    keep();
});

const update = async (bearer: string, accountId: unknown, stated?: string, server = 'US') => {
    const res = await regionPOST(new NextRequest('http://localhost/api/account/ai-key/region', { method: 'POST', body: JSON.stringify({ accountId }),
        headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json', ...at(server), ...(stated === undefined ? {} : { [COUNTRY]: stated }) } }));
    return { status: res.status, body: await res.json() };
};
const NONE = { anthropic: false, openai: false, google: false }, EVERY = { anthropic: true, openai: true, google: true };

await check('ai-key/region: an existing key follows the person on its next use, without a new sign-in', async () => {
    const u = user();
    await from(u, 'US');
    const key = keyOf(u.id).plaintext;
    for (const stated of ['CN', undefined, 'unknown', 'US,HK']) {
        assert.deepEqual((await update(key, u.id, 'US')).body.aiRegion.closedWeight, EVERY);
        assert.deepEqual(blockedNow(keyOf(u.id).a), []);
        const r = await update(key, u.id, stated);
        assert.equal(r.status, 200);
        assert.deepEqual(r.body.aiRegion.closedWeight, NONE);
        assert.deepEqual(sorted(blockedNow(keyOf(u.id).a)), sorted([...ALL]), `stated ${stated}`);
        assert.equal(keyOf(u.id).plaintext, key, 'same key');
        assert.ok(!JSON.stringify(r.body).includes('sk-or-'));
    }
    keep(); trace = [];
    await update(key, u.id, 'US,HK');
    assert.deepEqual(trace, [], 'same verdict within the throttle window: no guardrail call');
    // a block that cannot be confirmed is an error, never a yes
    await update(key, u.id, 'US');
    failNext = { policy: D, assigned: true, status: 500 };
    assert.equal((await update(key, u.id, 'CN')).status, 502);
    assert.equal((await update(key, u.id, 'CN')).status, 200, 'retried on the next call');
    assert.equal(blockedNow(keyOf(u.id).a).length, 3);
    keep();
});

await check('ai-key/region: yes only once OpenRouter has confirmed the setting', async () => {
    // an earlier attempt of ai-key that did not go through
    const u = user();
    failNext = { policy: D, assigned: false, status: 500 };
    await from(u, 'US');
    assert.equal(blockedNow(keyOf(u.id).a).length, 3);
    assert.deepEqual((await update(keyOf(u.id).plaintext, u.id, 'US')).body.aiRegion.closedWeight, EVERY);
    assert.deepEqual(blockedNow(keyOf(u.id).a), []);
    // one still under way in the background, which then fails
    await from(u, 'CN');
    let release = () => {}, answered = false;
    hold = new Promise<void>(r => { release = r; });
    failNext = { policy: D, assigned: false, status: 500 };
    await aiUsageGET(new NextRequest('http://localhost/api/account/ai-usage', { headers: { authorization: `Bearer ${u.awdk}`, ...at('US') } }));
    const asked = update(keyOf(u.id).plaintext, u.id, 'US').then(r => { answered = true; return r; });
    await new Promise(r => setTimeout(r, 50));
    assert.equal(answered, false);
    release(); hold = null;
    assert.deepEqual((await asked).body.aiRegion.closedWeight, EVERY);
    assert.deepEqual(blockedNow(keyOf(u.id).a), []);
    // overlapping requests are applied in the order they came
    await Promise.all([update(keyOf(u.id).plaintext, u.id, 'US'), update(keyOf(u.id).plaintext, u.id, 'CN')]);
    assert.equal(blockedNow(keyOf(u.id).a).length, 3);
    // settings that are not managed here: no family
    delete process.env.OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID;
    assert.deepEqual((await update(keyOf(u.id).plaintext, u.id, 'US')).body.aiRegion.closedWeight, NONE);
    Object.assign(process.env, FEATURE_ENV);
    keep();
});

await check('ai-key/region: only the holder of the key', async () => {
    const u = user(), v = user();
    await from(u, 'US'); await from(v, 'US');
    const key = keyOf(u.id).plaintext;
    for (const [bearer, id] of [[key, v.id], [key + 'x', u.id], ['x', u.id], [u.awdk, u.id], [key, 'nobody'], [key, null], [key, { a: 1 }]] as [string, unknown][])
        assert.equal((await update(bearer, id, 'CN')).status, 401);
    assert.deepEqual(blockedNow(keyOf(u.id).a), []); assert.deepEqual(blockedNow(keyOf(v.id).a), []);
});

await check('gateway credential: the listing and ai-key/region follow the same rule', async () => {
    const u = user(), s = serverKey(u.id);
    const token = (awdk: string) => issueRuntimeToken(u.id, new Request('http://localhost', { headers: { authorization: `Bearer ${awdk}` } }));
    const region = (bearer: string, stated?: string) => requestRegion(new Request('http://localhost', { headers: { authorization: `Bearer ${bearer}`, ...at('US'), ...(stated ? { [COUNTRY]: stated } : {}) } })).closedWeight;
    assert.deepEqual(region(token(u.awdk)), EVERY, 'desktop');
    assert.deepEqual(region(token(s.awdk)), NONE);
    assert.deepEqual(region(token(s.awdk), 'CN'), NONE);
    assert.deepEqual(region(token(s.awdk), 'US'), EVERY);
    assert.deepEqual((await update(token(s.awdk), u.id, 'US')).body.aiRegion.closedWeight, EVERY);
    assert.deepEqual((await update(token(s.awdk), u.id)).body.aiRegion.closedWeight, NONE);
});

await check('never assigned:false for a non-default policy (whole run)', async () => {
    assert.ok(allPuts.length > 20, `${allPuts.length} PUTs observed`);
    for (const p of allPuts) assert.ok(!(p.endsWith(' false') && !p.startsWith('PUT default ')), p);
});

// ---- policy refresh ----
const model = (id: string) => ({ id });
const BASE: Record<string, string[]> = { anthropic: ['anthropic/claude-a'], openai: ['openai/gpt-a'], google: ['google/gemini-a'] };
function seedPolicies() {
    policies.clear(); policyPuts.length = 0;
    policies.set(D, { name: 'block closed', is_workspace_default: true, config: { ignored_models: ['anthropic/claude-a', 'openai/gpt-a', 'google/gemini-a'], allowed_providers: null } });
    for (const [key, id] of Object.entries(P)) policies.set(id, { name: `block ${key}`, is_workspace_default: false, config: { ignored_models: key.split(',').flatMap(f => BASE[f]) } });
}
const baseCatalogue = [model('anthropic/claude-a'), model('openai/gpt-a'), model('google/gemini-a'), model('deepseek/deepseek-v4-pro'), model('qwen/qwen-x')];

await check('refresh: unchanged catalogue → no PUT', async () => {
    seedPolicies(); catalogue = { data: baseCatalogue };
    const r = await cb.refreshClosedBlockPolicies(fakeFetch);
    assert.equal(r.status, 'done');
    assert.equal(policyPuts.length, 0);
    assert.equal(Object.keys(r.policies!).length, 7);
    assert.ok(Object.values(r.policies!).every(p => p.status === 'unchanged'));
});

await check('refresh: new family models (incl. ~alias and :variant) → in the default and every subset policy containing that family, nowhere else', async () => {
    seedPolicies();
    catalogue = { data: [...baseCatalogue, model('openai/gpt-b'), model('openai/gpt-b:batch'), model('~google/gemini-latest'), model('openrouter/auto')] };
    const r = await cb.refreshClosedBlockPolicies(fakeFetch);
    const byId = new Map(policyPuts.map(p => [p.id, p.body]));
    const expectWritten = [D, ...Object.entries(P).filter(([k]) => k.includes('openai') || k.includes('google')).map(([, v]) => v)];
    assert.deepEqual([...byId.keys()].sort(), expectWritten.sort(), 'anthropic-only policy unchanged → not written');
    const ign = (id: string) => (byId.get(id)!.config as { ignored_models: string[] }).ignored_models;
    assert.deepEqual(ign(P.openai), ['openai/gpt-a', 'openai/gpt-b', 'openai/gpt-b:batch']);
    assert.deepEqual(ign(P.google), ['google/gemini-a', '~google/gemini-latest']);
    assert.deepEqual(sorted(ign(P['google,openai'])), sorted(['google/gemini-a', 'openai/gpt-a', 'openai/gpt-b', 'openai/gpt-b:batch', '~google/gemini-latest']));
    assert.deepEqual(sorted(ign(P['anthropic,openai'])), sorted(['anthropic/claude-a', 'openai/gpt-a', 'openai/gpt-b', 'openai/gpt-b:batch']));
    for (const id of ['openai/gpt-b', 'openai/gpt-b:batch', '~google/gemini-latest', 'anthropic/claude-a']) assert.ok(ign(D).includes(id), id);
    assert.ok(!ign(D).includes('openrouter/auto') && !ign(D).includes('deepseek/deepseek-v4-pro'));
    for (const [id, body] of byId) {
        for (const f of ['api_key_hashes', 'opted_out_api_key_hashes', 'member_ids', 'opted_out_member_ids']) assert.ok(!(f in body), `${f} never sent`);
        assert.equal(body.workspace_id, WS);
        assert.equal(body.is_workspace_default, id === D, 'default status written exactly as stored');
        assert.ok(!('allowed_providers' in (body.config as object)), 'null config fields dropped');
    }
    assert.ok(policyPuts.every(p => p.id === D || p.body.is_workspace_default === false), 'subset policies never written with is_workspace_default:true');
    assert.equal(r.policies!.openai!.added, 2);
    // the opt-outs stored on the default survive (they were never sent)
    assert.equal(r.policies!.default!.status, 'updated');
});

await check('refresh: empty or failed catalogue → no PUT, skipped; a subset policy reading as default is left alone', async () => {
    seedPolicies();
    for (const c of [{ data: [] }, 'error', { nope: 1 }]) {
        catalogue = c;
        const r = await cb.refreshClosedBlockPolicies(fakeFetch);
        assert.equal(r.status, 'skipped');
    }
    assert.equal(policyPuts.length, 0);
    seedPolicies();
    policies.get(P.anthropic)!.is_workspace_default = true;
    catalogue = { data: [...baseCatalogue, model('anthropic/claude-b')] };
    const r = await cb.refreshClosedBlockPolicies(fakeFetch);
    assert.equal(r.policies!.anthropic!.status, 'skipped');
    assert.ok(!policyPuts.some(p => p.id === P.anthropic));
    assert.ok(policyPuts.some(p => p.id === D), 'the default still gets the new model');
});

await check('no key, key hash, IP or country in any log line', async () => {
    assert.ok(logs.some(l => l.includes('[closed-block]')), 'failures above were logged');
    const hashes = [...remote.keys()], keys = [...remote.values()].map(r => r.plaintext);
    const ips = FIXTURE_NETWORKS.map(([, c]) => fixtureIp(c));
    for (const line of logs.filter(l => l.includes('[closed-block]'))) {
        for (const s of [...hashes, ...keys, ...ips, 'sk-or-']) assert.ok(!line.includes(s), `log line leaks: ${line}`);
        assert.ok(!/\b(US|CN|VE|HK|MO|JP)\b/.test(line), `log line names a country: ${line}`);
    }
});

console.log(`PASS ${passed} closed-block checks (catalogue calls ${catalogueCalls}); synthetic data only`);
mgmt.__setFetchForTests(null);
