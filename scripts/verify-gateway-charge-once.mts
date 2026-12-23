// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 同一次操作只扣一次费（app/api/gateway/[service]/[op]/route.ts）：进程在任何一次写入处退出，
 * 重开库、回收、同编号重试后都只扣一次；已付费的结果在余额用完、服务关闭后仍能取回。
 * 合成数据，不联网，必须在空目录里跑。断点那一段每个断点用真实子进程，SIGKILL 退出。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const USER = '11111111-2222-4333-8444-555555555555';
const mode = process.env.CHARGE_ONCE_MODE;
Object.assign(process.env, { GW_BOCHA_API_KEY: 'x' });
if (!mode) {
    assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
    fs.mkdirSync('data', { recursive: true });
    fs.writeFileSync('data/users.json', JSON.stringify([{ id: USER, username: 'once', email: 'o@once.test.local', displayName: 'O', passwordHash: '', createdAt: new Date().toISOString() }]));
}

let calls = 0;
/** 上游桩。gate 不为空时，请求要等放行才返回。 */
let gate: ((n: number) => Promise<void>) | null = null;
globalThis.fetch = (async (url: string | URL | Request) => {
    if (!String(url).includes('bochaai')) throw new Error('offline');
    const n = ++calls;
    if (gate) await gate(n);
    return Response.json({ code: 200, data: { webPages: { value: [{ name: `result-${n}` }] } } });
}) as typeof fetch;

const { NextRequest } = await import('next/server');
const { getDb, closeDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { generateApiKey } = await import('@/lib/api-keys');
const { reclaimStaleInFlight } = await import('@/lib/gateway/idempotency');
const { POST: gateway } = await import('@/app/api/gateway/[service]/[op]/route');

const search = async (apiKey: string, idem: string) => {
    const r = await gateway(new NextRequest('http://localhost/api/gateway/search/web', { method: 'POST', body: '{"query":"q"}', headers: { authorization: `Bearer ${apiKey}`, 'idempotency-key': idem, 'accept-language': 'zh-CN' } }),
        { params: Promise.resolve({ service: 'search', op: 'web' }) });
    return { status: r.status, replay: r.headers.get('x-gateway-replay'), body: await r.json() };
};
const reclaimNow = () => reclaimStaleInFlight(new Date(Date.now() + 1000).toISOString());
const spends = () => (getDb().prepare("SELECT COUNT(*) AS n FROM wallet_ledger WHERE kind = 'service_spend'").get() as { n: number }).n;
const KEY = 'crash-and-retry-0001';

// ---- 子进程：跑一次真实入口，在第 CHARGE_ONCE_AT 次写入之前退出；或者在断过的库上回收并重试 ----
if (mode === 'crash') {
    const at = Number(process.env.CHARGE_ONCE_AT);
    const proto = Object.getPrototypeOf(getDb().prepare('SELECT 1')) as { run: (...a: unknown[]) => unknown };
    const run = proto.run;
    let n = 0;
    proto.run = function (this: unknown, ...a: unknown[]) {
        if (++n === at) process.kill(process.pid, 'SIGKILL');
        return run.apply(this, a);
    };
    const r = await search(process.env.CHARGE_ONCE_KEY!, KEY);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    fs.writeFileSync('writes', String(n));
    process.exit(0);
}
if (mode === 'retry') {
    reclaimNow();
    const r = await search(process.env.CHARGE_ONCE_KEY!, KEY);
    const row = getDb().prepare('SELECT status, spendLedgerId FROM gateway_request WHERE idempotencyKey = ?').get(KEY);
    fs.writeFileSync('outcome.json', JSON.stringify({ status: r.status, hasData: !!r.body.data, balance: getBalance(USER), carry: getDb().prepare('SELECT payer, carryCents FROM ai_charge_carry WHERE userId = ?').get(USER), spends: spends(), row }));
    process.exit(0);
}

let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => void | Promise<void>) => {
    try { await fn(); passed++; console.log('  PASS', name); }
    catch (e) { failures.push(name); console.error('  FAIL', name, '\n   ', e instanceof Error ? e.message : e); }
};

const db0 = getDb();
// 断点那一段用带小数的精确单价，连账户上的尾数一起比
db0.prepare('UPDATE service_pricing SET enabled = 1, exactPrice = 1, costCentsPerUnit = 3.6, marginMultiplier = 1.2, creditsPerUnit = 5').run();
withTransaction(d => grantCredits(d, { userId: USER, pool: 'topup', amountCents: 10_000, ledgerKind: 'recharge' }));
const apiKey = generateApiKey(USER).key!.plaintextKey;
closeDb();

// ---- 1. 每一次写入处都断一次 ----
const root = process.cwd();
const tsx = process.argv[1] ? fileURLToPath(import.meta.url) : '';
const child = (cwd: string, env: Record<string, string>) => new Promise<{ signal: string | null; code: number | null; err: string }>(resolve => {
    const p = spawn(process.execPath, [...process.execArgv, tsx], { cwd, env: { ...process.env, CHARGE_ONCE_KEY: apiKey, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', b => { err += b; });
    p.on('close', (code, signal) => resolve({ signal, code, err }));
});
const copy = (name: string) => { const dir = path.join(root, name); fs.mkdirSync(dir); fs.cpSync(path.join(root, 'data'), path.join(dir, 'data'), { recursive: true }); return dir; };

const whole = copy('whole');
const clean = await child(whole, { CHARGE_ONCE_MODE: 'crash', CHARGE_ONCE_AT: '0' });
assert.equal(clean.code, 0, clean.err);
const writes = Number(fs.readFileSync(path.join(whole, 'writes'), 'utf8'));
assert.ok(writes >= 5, `only ${writes} writes seen`);
await child(whole, { CHARGE_ONCE_MODE: 'retry' });
const expected = JSON.parse(fs.readFileSync(path.join(whole, 'outcome.json'), 'utf8'));
assert.ok(expected.balance < 10_000 && expected.spends === 1 && expected.row.status === 'done' && expected.row.spendLedgerId, JSON.stringify(expected));

const points = Array.from({ length: writes }, (_, i) => i + 1);
const wrong: string[] = [];
await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, async () => {
    for (let at = points.shift(); at; at = points.shift()) {
        const dir = copy(`at-${at}`);
        const crash = await child(dir, { CHARGE_ONCE_MODE: 'crash', CHARGE_ONCE_AT: String(at) });
        if (crash.signal !== 'SIGKILL') { wrong.push(`${at}: did not stop (${crash.code}) ${crash.err}`); continue; }
        const retry = await child(dir, { CHARGE_ONCE_MODE: 'retry' });
        if (retry.code !== 0) { wrong.push(`${at}: retry failed ${retry.err}`); continue; }
        const got = JSON.parse(fs.readFileSync(path.join(dir, 'outcome.json'), 'utf8'));
        try {
            assert.deepEqual(got, expected);
        } catch { wrong.push(`${at}: ${JSON.stringify(got)}`); }
    }
}));
await check(`进程在 ${writes} 次写入的任何一次之前退出，回收并重试后都只扣一次`, () => assert.deepEqual(wrong, []));

// ---- 2. 余额用完、服务关闭后，已付费的结果仍能取回 ----
const db = getDb();
const newKey = () => `once-${crypto.randomUUID()}`;
const price = 4;
db.prepare('UPDATE service_pricing SET exactPrice = 0, creditsPerUnit = ?').run(price);
const setBalance = (cents: number) => {
    db.prepare('DELETE FROM credit_lots WHERE userId = ?').run(USER);
    if (cents) withTransaction(d => grantCredits(d, { userId: USER, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
};
await check('余额扣到 0 后同编号重试：拿回原结果，不再扣；新的一次仍然提示余额不足', async () => {
    setBalance(price);
    const k = newKey(), first = await search(apiKey, k), before = [calls, spends()];
    assert.equal(first.status, 200);
    assert.equal(getBalance(USER), 0);
    const again = await search(apiKey, k);
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.replay, '1');
    assert.deepEqual(again.body, first.body);
    assert.deepEqual([calls, spends()], before);
    const fresh = await search(apiKey, newKey());
    assert.deepEqual([fresh.status, fresh.body.error], [409, 'no_credits']);
    assert.equal(calls, before[0]);
});
setBalance(10_000);
await check('服务关闭后同编号重试：拿回原结果；新的一次仍然被拒', async () => {
    const k = newKey(), first = await search(apiKey, k), before = [calls, spends()];
    db.prepare("UPDATE service_pricing SET enabled = 0 WHERE service = 'search'").run();
    try {
        const again = await search(apiKey, k);
        assert.equal(again.status, 200, JSON.stringify(again.body));
        assert.deepEqual(again.body, first.body);
        const fresh = await search(apiKey, newKey());
        assert.equal(fresh.body.error, 'service_disabled');
        assert.deepEqual([calls, spends()], before);
    } finally { db.prepare("UPDATE service_pricing SET enabled = 1 WHERE service = 'search'").run(); }
});

// ---- 3. 并发与交错 ----
const hold = () => {
    const release: Record<number, () => void> = {};
    const waits: Record<number, Promise<void>> = {};
    const first = calls;
    for (const n of [1, 2]) waits[first + n] = new Promise<void>(r => { release[n] = r; });
    gate = n => waits[n] ?? Promise.resolve();
    return release;
};
const tick = () => new Promise(r => setTimeout(r, 20));
await check('并发同编号：一个执行，另一个报处理中，只扣一次', async () => {
    const k = newKey(), before = getBalance(USER);
    const both = await Promise.all([search(apiKey, k), search(apiKey, k)]);
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
    assert.equal(both.find(r => r.status === 409)!.body.error, 'in_flight');
    assert.equal(getBalance(USER), before - price);
});
for (const [name, order] of [['先发的先完成', [1, 2]], ['后发的先完成', [2, 1]]] as const) {
    await check(`前一次被回收后又完成，与重试交错（${name}）：只扣一次`, async () => {
        const k = newKey(), before = getBalance(USER), rows = spends();
        const release = hold();
        const a = search(apiKey, k); await tick();
        reclaimNow();
        const b = search(apiKey, k); await tick();
        const pending = { 1: a, 2: b };
        for (const n of order) { release[n](); await pending[n]; }
        gate = null;
        assert.equal(getBalance(USER), before - price);
        assert.equal(spends(), rows + 1);
        assert.equal((await search(apiKey, k)).replay, '1');
    });
}
gate = null;
await check('重试的上游失败，不会把已经完成的一次改成可以重跑', async () => {
    const k = newKey(), before = getBalance(USER);
    const release = hold();
    const a = search(apiKey, k); await tick();
    reclaimNow();
    const inner = gate!;
    const second = calls + 1;
    gate = async n => { await inner(n); if (n === second) throw new Error('upstream down'); };
    const b = search(apiKey, k); await tick();
    release[1](); assert.equal((await a).status, 200);
    release[2](); assert.notEqual((await b).status, 200);
    gate = null;
    assert.equal((await search(apiKey, k)).replay, '1');
    assert.equal(getBalance(USER), before - price);
});

// ---- 4. 结果记不下来 ----
await check('结果写不进去：一分不扣、不留流水，同编号马上可以重试', async () => {
    const k = newKey(), before = getBalance(USER), rows = (db.prepare('SELECT COUNT(*) AS n FROM wallet_ledger').get() as { n: number }).n;
    db.exec("CREATE TEMP TRIGGER no_result BEFORE UPDATE ON gateway_request WHEN NEW.status = 'done' BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    const bad = await search(apiKey, k);
    db.exec('DROP TRIGGER no_result');
    assert.deepEqual([bad.status, bad.body.error], [502, 'upstream_failed']);
    assert.equal(getBalance(USER), before);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM wallet_ledger').get() as { n: number }).n, rows);
    assert.equal((await search(apiKey, k)).status, 200);
    assert.equal(getBalance(USER), before - price);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
