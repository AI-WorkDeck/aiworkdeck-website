// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Item 302: the intl site on two OpenRouter accounts behind the region gate. All OpenRouter calls are a local fake that
 * tells the two accounts apart by their management key. Synthetic data only; no key is printed.
 * Run in an empty directory: npm run test:openrouter-two-accounts
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { countryMmdb, FIXTURE_NETWORKS, fixtureIp } from './fixtures/mmdb-country-fixture';
assert.ok(!fs.existsSync('data') && !fs.existsSync('package.json'), 'Use a fresh temporary cwd');
Object.assign(process.env, {
    NEXT_PUBLIC_AWD_SITE: 'intl', AWD_KEY_ENCRYPTION_SECRET: 'synthetic-two-accounts',
    OPENROUTER_PROVISIONING_KEY: 'mgmt-NEW-synthetic', OPENROUTER_PROVISIONING_KEY_RETIRED: 'mgmt-OLD-synthetic',
    AI_REGION_COUNTRY_SOURCE: 'geoip', OPENROUTER_REGION_GATED_ACCOUNT: '1',
});
delete process.env.AI_CLOSED_WEIGHT_FAMILIES; delete process.env.AI_REGION_GEOIP_DB; delete process.env.AI_REGION_COUNTRY_HEADERS;
fs.mkdirSync('data/geoip', { recursive: true }); fs.writeFileSync('data/users.json', '[]');
// synthetic country database at the default path, built a week ago (country comes from nginx's X-Real-IP)
fs.writeFileSync('data/geoip/dbip-country-lite.mmdb', countryMmdb(FIXTURE_NETWORKS, new Date(Date.now() - 7 * 86_400_000)));
const at = (country: string): Record<string, string> => ({ 'x-real-ip': fixtureIp(country) });

const { withTransaction, getDb } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { generateApiKey, issueLoginKey } = await import('@/lib/api-keys');
const { getActiveKeyRow } = await import('@/lib/openrouter-keys');
const mgmt = await import('@/lib/openrouter-mgmt');
const { NextRequest } = await import('next/server');
const { POST: aiKeyPOST } = await import('@/app/api/account/ai-key/route');
const { POST: regionPOST } = await import('@/app/api/account/ai-key/region/route');
const { migrateToNewAccount } = await import('@/lib/openrouter-new-account-migration');
const { syncAiQuota } = await import('@/lib/ai-quota');
(await import('@/lib/ai-quota')).__setQuotaReadDefaultsForTests({ maxAgeMs: 0, waitMs: 60_000 });
(await import('@/lib/fx-rate')).__setFxFetchForTests(async () => { throw new Error('offline'); });

// ---- fake OpenRouter management API: account = which management key called ----
type Remote = { account: 'NEW' | 'OLD'; limit: number; usage: number; disabled: boolean; plaintext: string };
const remote = new Map<string, Remote>();
const created = { NEW: 0, OLD: 0 };
let n = 0;
mgmt.__setFetchForTests(async (url, init) => {
    const auth = new Headers(init?.headers).get('authorization') || '';
    const account = auth.includes('mgmt-NEW') ? 'NEW' : auth.includes('mgmt-OLD') ? 'OLD' : null;
    assert.ok(account, 'every management call carries one of the two keys');
    const path = new URL(String(url)).pathname.replace(/^\/api\/v1/, '');
    const method = init?.method || 'GET';
    if (method === 'POST' && path === '/keys') {
        const body = JSON.parse(String(init?.body));
        const hash = `h-${account}-${++n}`, plaintext = `sk-or-v1-${account}-${n}`;
        remote.set(hash, { account, limit: body.limit, usage: 0, disabled: false, plaintext });
        created[account]++;
        return Response.json({ key: plaintext, data: { hash, limit: body.limit } });
    }
    const m = /^\/keys\/(.+)$/.exec(path);
    assert.ok(m, `unexpected ${method} ${path}`);
    const k = remote.get(decodeURIComponent(m[1]));
    if (!k) return new Response('{}', { status: 404 });
    assert.equal(k.account, account, 'a key is read and changed only with the account that minted it');
    if (method === 'PATCH') {
        const body = JSON.parse(String(init?.body));
        if (typeof body.limit === 'number') k.limit = body.limit;
        if (typeof body.disabled === 'boolean') k.disabled = body.disabled;
    }
    return Response.json({ data: { hash: m[1], limit: k.limit, usage: k.usage, limit_remaining: k.limit - k.usage, disabled: k.disabled } });
});

let passed = 0;
const check = async (name: string, fn: () => unknown) => { await fn(); passed++; console.log('  PASS', name); };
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
const accountOfPlaintext = (k: string) => [...remote.values()].find(r => r.plaintext === k)?.account;

await check('supported country (US) → a key minted on the new account', async () => {
    const u = user();
    const r = await askKey(u, at('US'));
    assert.equal(r.status, 200);
    assert.equal(accountOfPlaintext(r.body.openrouterKey), 'NEW');
    assert.equal(getActiveKeyRow(u.id)?.mgmtAccount, mgmt.currentMgmtAccount());
});

await check('CN, HK, MO, unknown and missing address → never a new-account key', async () => {
    const before = created.NEW;
    for (const headers of [at('CN'), at('HK'), at('MO'), at('XX'), {},
        { 'cf-ipcountry': 'US', 'x-vercel-ip-country': 'US' } /* country headers are never trusted */] as Record<string, string>[]) {
        const u = user();
        const r = await askKey(u, headers);
        assert.equal(r.status, 200, JSON.stringify(headers));
        assert.equal(accountOfPlaintext(r.body.openrouterKey), 'OLD', JSON.stringify(headers));
    }
    assert.equal(created.NEW, before, 'no new-account mint');
});

await check('app server: the account follows the stated country of the person', async () => {
    const forPerson = (stated?: string) => ({ ...at('US'), ...(stated ? { 'x-awd-person-country': stated } : {}) });
    for (const [stated, account] of [['US', 'NEW'], ['US,JP', 'NEW'], ['CN', 'OLD'], ['US,HK', 'OLD'], ['unknown', 'OLD'], [undefined, 'OLD']] as [string | undefined, string][]) {
        const u = user();
        const r = await askKey({ awdk: issueLoginKey(u.id, 'Office Add-in', true).plaintextKey }, forPerson(stated));
        assert.equal(accountOfPlaintext(r.body.openrouterKey), account, `stated ${stated}`);
        // no yes for a key on the open-weight account, nor for one whose settings are not managed (as in this script)
        process.env.AI_CLOSED_WEIGHT_FAMILIES = 'anthropic';
        try {
            const res = await regionPOST(new NextRequest('http://localhost/api/account/ai-key/region', { method: 'POST', body: JSON.stringify({ accountId: u.id }),
                headers: { authorization: `Bearer ${r.body.openrouterKey}`, ...forPerson('US') } }));
            assert.equal(res.status, 200);
            assert.equal((await res.json()).aiRegion.closedWeight.anthropic, false);
        } finally { delete process.env.AI_CLOSED_WEIGHT_FAMILIES; }
    }
});

await check('Beijing QA machine (CN address) asking repeatedly never gets a new-account key', async () => {
    const qa = user();
    const before = created.NEW;
    for (let i = 0; i < 3; i++) {
        const r = await askKey(qa, at('CN'));
        assert.equal(accountOfPlaintext(r.body.openrouterKey), 'OLD');
    }
    assert.equal(created.NEW, before);
});

await check('eval-ci / QA accounts pinned with OPENROUTER_RETIRED_ONLY_USERS stay on the old account even from the US', async () => {
    const ci = user();
    process.env.OPENROUTER_RETIRED_ONLY_USERS = `someone-else,${ci.id}`;
    try {
        const r = await askKey(ci, at('US'));
        assert.equal(accountOfPlaintext(r.body.openrouterKey), 'OLD');
    } finally { delete process.env.OPENROUTER_RETIRED_ONLY_USERS; }
});

await check('a user with a new-account key who shows up from a denied country is not handed it; allowance carries over', async () => {
    const u = user(10_000);
    const us = await askKey(u, at('US'));
    const newKey = us.body.openrouterKey as string;
    assert.equal(accountOfPlaintext(newKey), 'NEW');
    const newRemote = [...remote.values()].find(r => r.plaintext === newKey)!;
    newRemote.usage = 2.5; // spent on the new account
    const startCredits = getBalance(u.id);
    const hk = await askKey(u, at('HK'));
    assert.equal(hk.status, 200);
    assert.notEqual(hk.body.openrouterKey, newKey, 'the new-account key is not handed out');
    assert.equal(accountOfPlaintext(hk.body.openrouterKey), 'OLD');
    assert.equal(newRemote.disabled, true, 'the new-account key is disabled before the old-account one is minted');
    const oldRemote = [...remote.values()].find(r => r.plaintext === hk.body.openrouterKey)!;
    // conservation: what the first key could still spend = what the replacement can spend (no money lost or doubled)
    const charged = startCredits - getBalance(u.id);
    assert.ok(charged > 0, 'the usage on the moved key was settled into the wallet');
    assert.ok(Math.abs((newRemote.limit - newRemote.usage) - oldRemote.limit) < 0.02,
        `remaining ${newRemote.limit - newRemote.usage} vs new limit ${oldRemote.limit}`);
    // and back again from the US: a fresh new-account key, the old one disabled
    const back = await askKey(u, at('US'));
    assert.equal(accountOfPlaintext(back.body.openrouterKey), 'NEW');
    assert.notEqual(back.body.openrouterKey, newKey);
    assert.equal(oldRemote.disabled, true);
    assert.equal((getDb().prepare('SELECT COUNT(*) c FROM openrouter_keys WHERE userId=? AND disabledAt IS NULL').get(u.id) as { c: number }).c, 1, 'one active key');
});

await check('background syncs (account page, reconcile) mint on the old account only', async () => {
    const u = user();
    const before = created.NEW;
    await syncAiQuota(u.id);
    assert.equal(getActiveKeyRow(u.id)?.mgmtAccount, mgmt.retiredMgmtAccount());
    assert.equal(created.NEW, before);
});

await check('migration dry run: per-user and total before/after, balance conserved, nothing written, no OpenRouter call', async () => {
    const a = user(5_000), b = user(12_345);
    await askKey(a, at('CN'));
    await askKey(b, {});
    const calls = { n: 0 };
    mgmt.__setFetchForTests(async () => { calls.n++; throw new Error('dry run must not call OpenRouter'); });
    const keysBefore = JSON.stringify(getDb().prepare('SELECT * FROM openrouter_keys ORDER BY id').all());
    const report = await migrateToNewAccount({ userIds: [a.id, b.id] });
    assert.equal(calls.n, 0);
    assert.equal(JSON.stringify(getDb().prepare('SELECT * FROM openrouter_keys ORDER BY id').all()), keysBefore, 'nothing written');
    assert.equal(report.dryRun, true);
    assert.deepEqual(report.lines.map(l => l.action), ['would_move', 'would_move']);
    assert.equal(report.total.users, 2);
    assert.ok(Math.abs(report.total.deltaUsd) < 0.02, `total conserved, delta ${report.total.deltaUsd}`);
    for (const l of report.lines) assert.ok(Math.abs(l.before!.remainingUsd - l.after!.limitUsd) < 0.02, JSON.stringify(l));
    assert.ok(!JSON.stringify(report).includes('sk-or-'), 'no key material in the report');
});

await check('without OPENROUTER_REGION_GATED_ACCOUNT=1 the plain rotation applies: every mint on the current account', async () => {
    process.env.OPENROUTER_REGION_GATED_ACCOUNT = '0';
    try {
        const { twoAccountMode, defaultMintAccount, keyAccountFor } = await import('@/lib/openrouter-account-routing');
        assert.equal(twoAccountMode(), false);
        assert.equal(defaultMintAccount(), 'current');
        assert.equal(keyAccountFor('x', null), 'current');
    } finally { process.env.OPENROUTER_REGION_GATED_ACCOUNT = '1'; }
});

console.log(`PASS ${passed} two-account checks; synthetic data only`);
mgmt.__setFetchForTests(null);
