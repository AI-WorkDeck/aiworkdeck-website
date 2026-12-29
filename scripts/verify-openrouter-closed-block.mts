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
const O = '12121212-1212-4212-8212-121212121212'; // blocks no family, only carries the retention lock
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

const { getDb, withTransaction } = await import('@/lib/db');
const { grantCredits } = await import('@/lib/credits');
const { generateApiKey, issueLoginKey } = await import('@/lib/api-keys');
const { getActiveKeyRow } = await import('@/lib/openrouter-keys');
const { finishKeyReplacements } = await import('@/lib/openrouter-rotation');
const { recordSignInChange } = await import('@/lib/sign-in-changes');
const { deleteAccount } = await import('@/lib/account-deletion');
const { finishClosings } = await import('@/lib/account-closing');
const { acceptPostpaid, registerCreditGrant, cloudState, POSTPAID_VERSION } = await import('@/lib/postpaid');
const { syncAiQuota } = await import('@/lib/ai-quota');
const { bindRetentionLock, restoreBindings } = await import('@/lib/platform-ai/closed-block-bind');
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
const label = (id: string) => id === D ? 'default' : id === O ? 'none' : (Object.entries(P).find(([, v]) => v === id)?.[0] ?? id);
/** fault injection for the next matching assignment PUT */
let failNext: { policy: string; assigned: boolean; status: number } | null = null;
/** key and guardrail calls in order, for the retention lock checks */
let steps: string[] = [];
/** a status to answer with instead; null = carry on */
let fault: ((method: string, path: string, body: Record<string, unknown>) => number | null | Promise<number | null>) | null = null;
let onCreate: ((k: Remote) => void) | null = null, ignoreStart = false;
/** a stop or start has taken effect at OpenRouter; its answer waits for this */
let onSwitched: ((k: Remote, disabled: boolean) => Promise<unknown> | void) | null = null;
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
    const sent = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    const refused = await fault?.(method, path, sent);
    steps.push(method === 'POST' ? 'POST key' : path.includes('/assignments/') ? `${method} assignment` : path.includes('/model-availability/') ? `${method} policy ${label(decodeURIComponent(path.split('/').pop()!))}`
        : method === 'PATCH' && 'disabled' in sent ? `PATCH disabled ${sent.disabled}` : `${method} key`);
    if (refused) return new Response('{}', { status: refused });
    if (method === 'POST' && path === '/keys') {
        const body = JSON.parse(String(init?.body));
        const hash = `h-${++n}-${randomUUID().slice(0, 8)}`, plaintext = `sk-or-v1-synthetic-${n}`;
        remote.set(hash, { limit: body.limit, usage: 0, disabled: false, plaintext, a: { policy_ids: [], workspace_default_policy_ids: [D], opted_out: false }, optedOutBeforeExplicit: false });
        onCreate?.(remote.get(hash)!);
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
        if (typeof body.disabled === 'boolean' && !(ignoreStart && !body.disabled)) k.disabled = body.disabled;
        if (typeof body.disabled === 'boolean') await onSwitched?.(k, body.disabled);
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
    if (x === O) return [];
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

// ---- retention lock (dev-board#2286): "none" configured, all eight policies carry the lock ----
const LOCK = cb.RETENTION_LOCK;
const seedLocked = () => {
    policies.clear();
    const blocks = (k: string) => k.split(',').flatMap(f => BASE[f]);
    policies.set(D, { name: 'default', is_workspace_default: true, config: { ...LOCK, ignored_models: blocks('anthropic,google,openai') } });
    for (const [k, id] of Object.entries(P)) policies.set(id, { name: k, is_workspace_default: false, config: { ...LOCK, ignored_models: blocks(k) } });
    policies.set(O, { name: 'none', is_workspace_default: false, config: { ...LOCK } });
};
const lockOn = () => { process.env.OPENROUTER_CLOSED_BLOCK_POLICIES = JSON.stringify({ ...P, none: O }); seedLocked(); cb.__resetClosedBlockThrottleForTests(); };
const lockOff = () => { Object.assign(process.env, FEATURE_ENV); cb.__resetClosedBlockThrottleForTests(); };
/** the policy that governs the key in the fake, with its stored config */
const governing = (a: Assign) => policies.get(a.policy_ids[0] ?? (a.opted_out ? '' : D));
const rowsOf = (userId: string) => getDb().prepare('SELECT id, orKeyHash, disabledAt FROM openrouter_keys WHERE userId = ? ORDER BY id').all(userId) as { id: number; orKeyHash: string; disabledAt: string | null }[];
const pendingOf = (userId: string) => (getDb().prepare('SELECT COUNT(*) AS n FROM openrouter_key_replacement r JOIN openrouter_keys k ON k.id = r.keyId WHERE k.userId = ? AND r.doneAt IS NULL').get(userId) as { n: number }).n;
const usable = (userId: string) => rowsOf(userId).filter(r => !remote.get(r.orKeyHash)!.disabled);

await check('lock: "none" must be a valid policy id of its own, else the feature is off', () => {
    const cfg = (none: unknown) => cb.closedBlockConfig({ ...FEATURE_ENV, OPENROUTER_CLOSED_BLOCK_POLICIES: JSON.stringify({ ...P, none }) });
    assert.equal(cfg(O)!.openPolicyId, O);
    for (const bad of ['', 'x', null, 5, D, P.openai]) assert.equal(cfg(bad), null, String(bad));
});

await check('lock: all eight region combinations read back with every lock field, "all allowed" included', async () => {
    lockOn();
    const cases: [string, string, string][] = [
        ['US', 'anthropic,openai,google', ''], ['CN', 'anthropic,openai,google', 'anthropic,google,openai'],
        ['US', 'openai,google', 'anthropic'], ['US', 'anthropic,google', 'openai'], ['US', 'anthropic,openai', 'google'],
        ['US', 'google', 'anthropic,openai'], ['US', 'openai', 'anthropic,google'], ['US', 'anthropic', 'google,openai'],
    ];
    const u = user(); // one key through all of them, and a fresh key for each
    for (const [country, fams, blocked] of [...cases, ...cases.slice().reverse()]) for (const who of [u, user()]) {
        assert.equal((await from(who, country, fams)).status, 200, `${country}/${fams}`);
        const a = keyOf(who.id).a;
        assert.deepEqual(sorted(blockedNow(a)), blocked ? blocked.split(',') : [], `${country}/${fams}`);
        assert.equal(a.opted_out, false, 'never opted out of the lock');
        for (const f of Object.keys(LOCK)) assert.equal(governing(a)!.config[f], true, `${country}/${fams}: ${f}`);
    }
    trace = [];
    await from(u, 'US');
    assert.deepEqual(puts(), [], 'in sync: no PUT');
});

await check('lock: a policy missing one field, or a state that cannot be read → key withheld with a plain message', async () => {
    lockOn();
    const u = user();
    assert.equal((await from(u, 'US')).status, 200);
    for (const f of Object.keys(LOCK)) for (const bad of [false, null, undefined]) {
        seedLocked(); policies.get(O)!.config[f] = bad; cb.__resetClosedBlockThrottleForTests();
        const r = await from(u, 'US');
        assert.equal(r.status, 502, f); assert.equal(r.body.error, 'upstream_failed');
        assert.match(r.body.message, /安全设置|security settings/);
        assert.doesNotMatch(r.body.message, /登录|未授权|请先/, 'the desktop reads these as signed out');
        assert.ok(!JSON.stringify(r.body).includes('sk-or-'));
    }
    lockOn();
    fault = (m, p) => m === 'GET' && p.includes('/assignments/') ? 503 : null;
    assert.equal((await from(u, 'US')).status, 502, 'without the lock this one goes out');
    // the PUT to "none" fails: the key still sits under the locked default, so it may go out
    fault = null;
    const v = user();
    await from(v, 'CN');
    failNext = { policy: O, assigned: true, status: 500 };
    assert.equal((await from(v, 'US')).status, 200);
    assert.equal(blockedNow(keyOf(v.id).a).length, 3);
    // a key opted out earlier whose PUT fails has no lock
    const w = user();
    await from(w, 'US'); Object.assign(keyOf(w.id).a, { policy_ids: [], opted_out: true });
    failNext = { policy: O, assigned: true, status: 500 };
    assert.equal((await from(w, 'US')).status, 502);
    assert.equal((await from(w, 'US')).status, 200, 'retried');
});

await check('lock: a new key is stopped, read back, then started; the default is read before it is made', async () => {
    lockOn(); steps = [];
    const u = user();
    assert.equal((await from(u, 'CN')).status, 200);
    assert.deepEqual(steps.slice(0, 5), ['GET policy default', 'POST key', 'PATCH disabled true', 'GET assignment', 'PATCH disabled false']);
    assert.equal(rowsOf(u.id).length, 1); assert.equal(pendingOf(u.id), 0);
    assert.equal(rowsOf(u.id)[0].disabledAt, null);
    // nothing is made while the default is not right
    for (const spoil of [() => { policies.get(D)!.config.enforce_zdr_xai = false; }, () => { policies.get(D)!.is_workspace_default = false; }, () => { policies.delete(D); }]) {
        seedLocked(); spoil();
        const v = user(); steps = [];
        assert.equal((await from(v, 'CN')).status, 502);
        assert.ok(!steps.includes('POST key')); assert.equal(rowsOf(v.id).length, 0);
    }
});

await check('lock: the policy for the region is set and read back while the new key is still stopped; calls per case', async () => {
    const CASES: [string, string, string[], string[]][] = [ // country, target, before the key is made (cold), after it is stopped
        ['US', 'none', ['GET policy default', 'GET policy none'], ['GET assignment', 'PUT assignment', 'GET assignment']],
        ['VE', 'anthropic,openai', ['GET policy default', 'GET policy anthropic,openai'], ['GET assignment', 'PUT assignment', 'GET assignment']],
        ['CN', 'default', ['GET policy default'], ['GET assignment']],
    ];
    const counts: string[] = [];
    for (const [country, target, first, bind] of CASES) {
        lockOff(); steps = [];
        assert.equal((await from(user(), country)).status, 200);
        const off = steps.length;
        lockOn();
        for (const warm of [false, true]) {
            const u = user(); steps = []; let atStart: string | null = null;
            fault = (m, _p, b) => { if (m === 'PATCH' && b.disabled === false) atStart = governing([...remote.values()].at(-1)!.a)!.name; return null; };
            assert.equal((await from(u, country)).status, 200);
            fault = null;
            assert.equal(atStart, target, 'already under its policy when it is started');
            assert.deepEqual(steps, [...(warm ? first.slice(0, 1) : first), 'POST key', 'PATCH disabled true', ...bind, 'PATCH disabled false']);
            counts.push(`${country} ${warm ? 'warm' : 'cold'}: ${off} -> ${steps.length}`);
        }
    }
    console.log(`  calls for a first key, lock off -> on: ${counts.join('; ')}`);
    // the policy for the region has no lock: nothing is made
    lockOn(); policies.get(O)!.config.enforce_zdr_xai = false; steps = [];
    const u = user();
    assert.equal((await from(u, 'US')).status, 502); assert.equal(rowsOf(u.id).length, 0);
    // the read-back after the PUT fails: never started
    lockOn(); let reads = 0;
    const v = user();
    fault = (m, p) => m === 'GET' && p.includes('/assignments/') && ++reads > 1 ? 503 : null;
    steps = [];
    assert.equal((await from(v, 'US')).status, 502); fault = null;
    assert.ok(!steps.includes('PATCH disabled false')); assert.equal(usable(v.id).length, 0); assert.equal(pendingOf(v.id), 1);
    // two first requests at once from different regions: one key, and each answer only after its own verdict was read back
    const w = user(), both = await Promise.all([from(w, 'US'), from(w, 'CN')]);
    assert.ok(both.every(r => r.status === 200)); assert.equal(usable(w.id).length, 1);
});

/** each way the sequence after "POST key" can break; `n` counts matching calls */
const breaks: [string, (m: string, p: string, body: Record<string, unknown>) => boolean][] = [
    ['stop', (m, _p, b) => m === 'PATCH' && b.disabled === true],
    ['read back', (m, p) => m === 'GET' && p.includes('/assignments/')],
    ['start', (m, _p, b) => m === 'PATCH' && b.disabled === false],
];
await check('lock: any failed step leaves the new key unused; retries end with exactly one usable key', async () => {
    for (const [name, hit] of breaks) {
        lockOn();
        const u = user();
        for (let i = 1; i <= 2; i++) {
            let once = true;
            fault = (m, p, b) => once && steps.at(-1) !== undefined && rowsOf(u.id).length === i && hit(m, p, b) ? (once = false, 500) : null;
            const r = await from(u, 'CN');
            assert.equal(r.status, 502, name); assert.ok(!JSON.stringify(r.body).includes('sk-or-'), name);
            assert.equal(getActiveKeyRow(u.id), undefined, `${name}: nobody can use it`);
            assert.equal(pendingOf(u.id), 1, `${name}: queued, so it has an owner`);
        }
        fault = null;
        assert.equal((await from(u, 'CN')).status, 200, name);
        assert.deepEqual(usable(u.id).map(r => r.orKeyHash), [getActiveKeyRow(u.id)!.orKeyHash], `${name}: one usable key`);
        assert.equal(pendingOf(u.id), 0, name);
    }
    // the user never comes back: the every-minute job stops the leftover
    lockOn();
    const v = user();
    fault = (m, _p, b) => m === 'PATCH' && b.disabled === true && rowsOf(v.id).length === 1 ? 500 : null;
    assert.equal((await from(v, 'CN')).status, 502);
    fault = null;
    assert.equal(usable(v.id).length, 1, 'still running at OpenRouter');
    await finishKeyReplacements();
    assert.equal(usable(v.id).length, 0); assert.equal(pendingOf(v.id), 0);
});

await check('lock: not under the default after creation, or a start that did not take → not used', async () => {
    lockOn();
    const u = user();
    onCreate = k => { k.a = { ...k.a, opted_out: true }; };
    assert.equal((await from(u, 'CN')).status, 502);
    onCreate = null;
    assert.equal(usable(u.id).length, 0, 'stopped and left stopped');
    const v = user();
    ignoreStart = true;
    assert.equal((await from(v, 'CN')).status, 502);
    ignoreStart = false;
    assert.equal(getActiveKeyRow(v.id), undefined);
    assert.equal((await from(v, 'CN')).status, 200);
});

await check('lock: password change, account closing or the queue job while a key is being confirmed', async () => {
    const during = async (fn: (id: string) => Promise<void> | void) => {
        lockOn();
        const u = user(); let done = false;
        fault = async (m, _p, b) => { if (!done && m === 'PATCH' && b.disabled === false) { done = true; await fn(u.id); } return null; };
        const r = await from(u, 'CN');
        fault = null;
        assert.ok(done); assert.notEqual(r.status, 200); assert.ok(!JSON.stringify(r.body).includes('sk-or-'));
        return u;
    };
    const u = await during(id => withTransaction(db => recordSignInChange(db, id, null, new Date().toISOString())));
    assert.equal(getActiveKeyRow(u.id), undefined); assert.equal(pendingOf(u.id), 1);
    await finishKeyReplacements();
    assert.equal(usable(u.id).length, 0);
    // the queue job starts in the middle: it waits for the same lock, then finds a confirmed key and nothing to do
    lockOn();
    const v = user(); let job: Promise<unknown> | undefined;
    fault = (m, _p, b) => { if (!job && m === 'PATCH' && b.disabled === false) job = finishKeyReplacements(); return null; };
    assert.equal((await from(v, 'CN')).status, 200);
    fault = null;
    assert.ok(job); await job;
    assert.equal(usable(v.id).length, 1); assert.equal(pendingOf(v.id), 0);
    assert.equal(getActiveKeyRow(v.id)?.orKeyHash, usable(v.id)[0].orKeyHash);
    // closing the account does not wait for that lock: it stops the key just before our start reaches OpenRouter
    const hashesBefore = new Set(remote.keys());
    await during(async id => {
        getDb().prepare('UPDATE credit_lots SET remainingCents = 0 WHERE userId = ?').run(id); // a refundable balance would refuse the closing
        assert.ok('deletedAt' in await deleteAccount(id));
    });
    const made = [...remote].filter(([h]) => !hashesBefore.has(h));
    assert.equal(made.length, 1); assert.equal(made[0][1].disabled, false, 'our start arrived last');
    await finishKeyReplacements(); await finishClosings();
    assert.equal(made[0][1].disabled, true, 'stopped for good');
    assert.equal((getDb().prepare('SELECT encKey FROM openrouter_keys WHERE orKeyHash = ?').get(made[0][0]) as { encKey: string | null }).encKey, null);
});

/** Run `fn` when our start of a new key reaches OpenRouter, while the user is asking for it. Returns the key it was about. */
async function atStart(fn: (id: string, hash: string) => Promise<void> | void, wait = true) {
    lockOn();
    const u = user(), known = new Set(remote.keys()); let hit = '', reached = () => {};
    const seen = new Promise<void>(r => { reached = r; });
    fault = async (m, p, b) => {
        if (hit || m !== 'PATCH' || b.disabled !== false) return null;
        hit = decodeURIComponent(p.split('/').pop()!);
        assert.ok(!known.has(hit));
        try { await fn(u.id, hit); } finally { reached(); }
        return wait ? null : new Promise<null>(() => {}); // the process ends here: no answer, and nothing after it runs
    };
    const asked = from(u, 'CN');
    if (wait) assert.equal((await asked).status, 502); else await seen;
    fault = null;
    return remote.get(hit)!;
}
const closeAccount = async (id: string) => {
    getDb().prepare('UPDATE credit_lots SET remainingCents = 0 WHERE userId = ?').run(id);
    assert.ok('deletedAt' in await deleteAccount(id));
};
const lost = () => { throw new TypeError('socket hang up'); };
const minutes = (m: number) => new Date(Date.now() + m * 60_000);

await check('lock: account closed while the start is under way and its answer is lost → stopped for good', async () => {
    const k = await atStart(async (id, hash) => { await closeAccount(id); remote.get(hash)!.disabled = false; lost(); });
    assert.equal(k.disabled, false, 'started at OpenRouter although we got no answer');
    await finishKeyReplacements();
    assert.equal(k.disabled, true, 'the every-minute job stops it');
});

await check('lock: closing done first, the start takes effect only later, even after the queue job confirmed the stop', async () => {
    const soon = await atStart(async id => { await closeAccount(id); await finishClosings(); lost(); });
    soon.disabled = false; // arrives before the next run of the job
    await finishKeyReplacements();
    assert.equal(soon.disabled, true);
    const late = await atStart(async id => { await closeAccount(id); await finishClosings(); lost(); });
    await finishKeyReplacements();
    assert.equal(late.disabled, true);
    for (const at of [2, 4]) { // each time after the stop was confirmed
        late.disabled = false;
        await finishKeyReplacements(minutes(at));
        assert.equal(late.disabled, true, `read again and stopped (${at} min)`);
    }
});

/** Closing stops a new key, our start takes effect right after it, and `first` is answered first. */
async function overlap(first: 'start' | 'stop', afterwards?: (k: Remote, stops: number) => void) {
    lockOn();
    const u = user(), known = new Set(remote.keys());
    const gate = () => { let open = () => {}; const done = new Promise<void>(r => { open = r; }); return { open, done }; };
    const stopped = gate(), started = gate(), asked = gate();
    let closing: ReturnType<typeof deleteAccount> | null = null, stops = 0;
    fault = async (m, _p, b) => {
        if (closing || m !== 'PATCH' || b.disabled !== false) return null;
        getDb().prepare('UPDATE credit_lots SET remainingCents = 0 WHERE userId = ?').run(u.id);
        closing = deleteAccount(u.id);
        await stopped.done;
        return null;
    };
    onSwitched = (k, disabled) => {
        if (!closing) return;
        if (!disabled) { started.open(); return first === 'stop' ? closing : undefined; }
        if (++stops === 1) { stopped.open(); return first === 'start' ? asked.done : started.done; }
        afterwards?.(k, stops);
    };
    try {
        const status = (await from(u, 'CN')).status;
        asked.open();
        const result = await closing!;
        assert.ok('deletedAt' in result);
        const [hash, key] = [...remote].find(([h]) => !known.has(h))!;
        const count = (sql: string) => (getDb().prepare(sql).get(u.id) as { n: number }).n;
        return { status, cleaning: result.cleaning, key,
            row: getDb().prepare('SELECT userId, encKey, disabledAt FROM openrouter_keys WHERE orKeyHash = ?').get(hash) as { userId: string; encKey: string | null; disabledAt: string | null }, id: u.id,
            closing: () => count('SELECT COUNT(*) AS n FROM account_closing WHERE userId = ?') };
    } finally { fault = null; onSwitched = null; }
}

await check('lock: closing stops a new key, our start lands after it and is answered first → closing stops it again', async () => {
    const r = await overlap('start');
    assert.equal(r.status, 200, 'the key was already in use');
    assert.equal(r.key.disabled, true, 'stopped before the closing answers');
    assert.equal(r.cleaning, false); assert.equal(r.closing(), 0);
    assert.notEqual(r.row.userId, r.id); assert.equal(r.row.encKey, null); assert.ok(r.row.disabledAt);
    // the second stop is answered but did not take: not reported as finished, and tried again
    const again = await overlap('start', (k, stops) => { if (stops === 2) k.disabled = false; });
    assert.equal(again.key.disabled, false);
    assert.equal(again.cleaning, true); assert.equal(again.closing(), 1); assert.equal(again.row.userId, again.id);
    await finishClosings();
    assert.equal(again.key.disabled, true); assert.equal(again.closing(), 0);
});

await check('lock: the same, but the start is answered after the closing is done → refused, then stopped by the job', async () => {
    const r = await overlap('stop');
    assert.equal(r.status, 502);
    assert.equal(r.key.disabled, false, 'our start took effect last');
    await finishKeyReplacements();
    assert.equal(r.key.disabled, true);
});

await check('lock: the same without closing: the user got an error, the start takes effect later', async () => {
    const k = await atStart(lost);
    await finishKeyReplacements();
    k.disabled = false;
    await finishKeyReplacements(minutes(2));
    assert.equal(k.disabled, true);
});

await check('lock: the process ends between the start and its answer while the account is being closed', async () => {
    const k = await atStart(async (id, hash) => { await closeAccount(id); remote.get(hash)!.disabled = false; }, false);
    await finishKeyReplacements(); await finishKeyReplacements(minutes(2));
    assert.equal(k.disabled, true);
});

await check('lock: a key stopped by hand is not started again by a sync', async () => {
    lockOn();
    const u = user();
    await from(u, 'CN');
    keyOf(u.id).disabled = true; steps = [];
    await from(u, 'CN');
    assert.ok(!steps.includes('PATCH disabled false'));
    assert.equal(keyOf(u.id).disabled, true);
});

await check('lock: postpaid keys take the same steps, and a failure frees the reservation for the next one', async () => {
    lockOn();
    process.env.AWD_POSTPAID_ENABLED = 'true';
    try {
        const id = user(1).id, now = new Date().toISOString();
        acceptPostpaid(id, POSTPAID_VERSION);
        withTransaction(db => registerCreditGrant(db, id, `grant-${id}`, 1000, now, new Date(Date.now() + 86_400_000).toISOString()));
        for (const [name, hit] of breaks) {
            fault = (m, p, b) => hit(m, p, b) ? 500 : null;
            await assert.rejects(syncAiQuota(id), /closed_block_unconfirmed/, name);
            assert.equal(getActiveKeyRow(id), undefined, name);
            fault = null;
        }
        await syncAiQuota(id);
        assert.deepEqual(usable(id).map(r => r.orKeyHash), [getActiveKeyRow(id)!.orKeyHash]);
        const before = cloudState(id).billing.reservedCreditCents;
        await syncAiQuota(id);
        assert.equal(cloudState(id).billing.reservedCreditCents, before);
        assert.ok(before > 0 && before <= 251, `one reservation, not several: ${before}`);
    } finally { delete process.env.AWD_POSTPAID_ENABLED; fault = null; }
});

// ---- binding existing keys (scripts/openrouter-bind-lock.mts) ----
await check('bind script: read only by default; conflicts and unready policies stop it before any write', async () => {
    lockOff();
    const open = user(), full = user(), subset = user(), own = user(), odd = user();
    await from(open, 'US'); await from(full, 'CN'); await from(subset, 'VE'); await from(own, 'CN'); await from(odd, 'CN');
    const X = '88888888-8888-4888-8888-888888888888', Y = '99999999-9999-4999-8999-999999999999';
    lockOn();
    policies.set(X, { name: 'older', is_workspace_default: false, config: { ignored_models: [...BASE.openai], allowed_providers: null } });
    policies.set(Y, { name: 'other', is_workspace_default: false, config: { ignored_models: [...BASE.openai], allowed_providers: ['azure'] } });
    keyOf(own.id).a.policy_ids = [X]; keyOf(odd.id).a.policy_ids = [Y];
    const ids = [open, full, subset, own, odd].map(u => u.id), state = () => JSON.stringify(ids.map(i => keyOf(i).a));
    const start = state();
    trace = [];
    const plan = await bindRetentionLock({ userIds: ids });
    assert.deepEqual(plan.lines.map(l => [l.action, l.policy]), [['bind', 'none'], ['none', undefined], ['none', undefined], ['bind', 'openai'], ['conflict', undefined]]);
    await assert.rejects(bindRetentionLock({ userIds: ids, apply: true }), /record_required/);
    assert.equal((await bindRetentionLock({ userIds: ids, apply: true, record: 'r0.jsonl' })).stopped, true);
    policies.get(O)!.config.enforce_zdr_other = false;
    const unready = await bindRetentionLock({ userIds: [open.id], apply: true, record: 'r0.jsonl' });
    assert.ok(unready.stopped && unready.problems.length === 1);
    assert.deepEqual(puts(), []); assert.equal(state(), start); assert.ok(!fs.existsSync('r0.jsonl'));

    // apply, one by one, then back exactly as they were
    seedLocked(); policies.set(X, { name: 'older', is_workspace_default: false, config: { ignored_models: [...BASE.openai] } });
    const four = ids.slice(0, 4), done = await bindRetentionLock({ userIds: four, apply: true, record: 'r1.jsonl' });
    assert.deepEqual(done.lines.map(l => l.action), ['bound', 'none', 'none', 'bound']); assert.equal(done.stopped, false);
    assert.deepEqual(keyOf(open.id).a.policy_ids, [O]); assert.deepEqual(keyOf(own.id).a.policy_ids, [P.openai]);
    assert.equal(fs.statSync('r1.jsonl').mode & 0o777, 0o600);
    const record = fs.readFileSync('r1.jsonl', 'utf8');
    assert.ok(!record.includes('sk-or-')); assert.equal(record.trim().split('\n').length, 2);
    await assert.rejects(bindRetentionLock({ userIds: four, apply: true, record: 'r1.jsonl' }), /EEXIST/, 'a record is never overwritten');
    assert.deepEqual((await restoreBindings('r1.jsonl')).lines.map(l => l.action), ['restore', 'restore']);
    assert.deepEqual(keyOf(open.id).a.policy_ids, [O], 'read only');
    assert.deepEqual((await restoreBindings('r1.jsonl', { apply: true })).lines.map(l => l.action), ['restored', 'restored']);
    assert.equal(state(), start);
    assert.deepEqual((await restoreBindings('r1.jsonl', { apply: true })).lines.map(l => l.action), ['none', 'none'], 'can be run again');

    // 409 or a failed read-back: stop there, later keys untouched, the record already has the original state
    failNext = { policy: O, assigned: true, status: 409 };
    const cut = await bindRetentionLock({ userIds: four, apply: true, record: 'r2.jsonl' });
    assert.equal(cut.stopped, true); assert.deepEqual(cut.lines.map(l => l.action), ['failed', 'none', 'none', 'bind']);
    assert.equal(state(), start); assert.equal(fs.readFileSync('r2.jsonl', 'utf8').trim().split('\n').length, 1);
    // a key someone changed since is not touched by a restore
    await bindRetentionLock({ userIds: [open.id], apply: true, record: 'r3.jsonl' });
    keyOf(open.id).a.policy_ids = [P.google];
    const no = await restoreBindings('r3.jsonl', { apply: true });
    assert.equal(no.stopped, true); assert.equal(no.lines[0].action, 'conflict'); assert.deepEqual(keyOf(open.id).a.policy_ids, [P.google]);
    lockOff();
    await assert.rejects(bindRetentionLock({}), /not_configured/);

    // as in the handbook: "none" is taken out first, then the keys go back; --users limits that too
    lockOn(); keyOf(open.id).a = JSON.parse(start)[0]; policies.set(X, { name: 'older', is_workspace_default: false, config: { ignored_models: [...BASE.openai] } });
    assert.equal(state(), start);
    await bindRetentionLock({ userIds: four, apply: true, record: 'r4.jsonl' });
    lockOff();
    const one = await restoreBindings('r4.jsonl', { apply: true, userIds: [own.id] });
    assert.deepEqual(one.lines.map(l => [l.userId, l.action]), [[own.id, 'restored']]);
    assert.deepEqual(keyOf(open.id).a.policy_ids, [O], 'not asked for: left alone');
    assert.deepEqual((await restoreBindings('r4.jsonl', { apply: true })).lines.map(l => l.action), ['none', 'restored']);
    assert.equal(state(), start);

    // a key from before accounts were recorded belongs to the only account there is, or to the retired one if configured
    lockOn();
    getDb().prepare('UPDATE openrouter_keys SET mgmtAccount = NULL WHERE userId = ?').run(open.id);
    const old = await bindRetentionLock({ userIds: [open.id] });
    assert.deepEqual([old.lines.map(l => l.action), old.otherAccount], [['bind'], 0]);
    process.env.OPENROUTER_PROVISIONING_KEY_RETIRED = 'mgmt-synthetic-old';
    const other = await bindRetentionLock({ userIds: [open.id] });
    assert.deepEqual([other.lines.length, other.otherAccount], [0, 1]);
    delete process.env.OPENROUTER_PROVISIONING_KEY_RETIRED;
    lockOff();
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
