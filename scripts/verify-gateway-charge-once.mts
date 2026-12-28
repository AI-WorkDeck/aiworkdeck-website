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
import Database from 'better-sqlite3';

const USER = '11111111-2222-4333-8444-555555555555';
const mode = process.env.CHARGE_ONCE_MODE;
Object.assign(process.env, { GW_BOCHA_API_KEY: 'x', AWD_TRANSFER_BILLING_SECRET: 'synthetic' });
if (!mode) {
    assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
    fs.mkdirSync('data', { recursive: true });
    fs.writeFileSync('data/gateway-config.json', JSON.stringify({ bochaApiKey: 'x', tushareToken: 'x', aliyunAccessKeyId: 'x', aliyunAccessKeySecret: 'x', tingwuAppKey: 'x', ossBucket: 'x', ossEndpoint: 'oss.test' }));
    fs.writeFileSync('data/users.json', JSON.stringify([{ id: USER, username: 'once', email: 'o@once.test.local', displayName: 'O', passwordHash: '', createdAt: new Date().toISOString() }]));
}

let calls = 0;
/** 上游桩。gate 不为空时，请求要等放行才返回。 */
let gate: ((n: number) => Promise<void>) | null = null;
globalThis.fetch = (async (url: string | URL | Request) => {
    if (String(url).includes('api.tushare.pro')) return Response.json({ code: 0, data: { items: [[`quote-${++calls}`]] } });
    if (!String(url).includes('bochaai')) throw new Error('offline');
    const n = ++calls;
    if (gate) await gate(n);
    return Response.json({ code: 200, data: { webPages: { value: [{ name: `result-${n}` }] } } });
}) as typeof fetch;

const { NextRequest } = await import('next/server');
const { getDb, closeDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { generateApiKey } = await import('@/lib/api-keys');
const { claim, clearExpiredResponses, reclaimStaleInFlight } = await import('@/lib/gateway/idempotency');
const { POST: gateway } = await import('@/app/api/gateway/[service]/[op]/route');

const call = async (apiKey: string, idem: string, service: string, op: string, body: unknown, lang = 'zh-CN') => {
    const r = await gateway(new NextRequest(`http://localhost/api/gateway/${service}/${op}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${apiKey}`, 'idempotency-key': idem, 'accept-language': lang } }),
        { params: Promise.resolve({ service, op }) });
    return { status: r.status, replay: r.headers.get('x-gateway-replay'), body: await r.json() };
};
const search = (apiKey: string, idem: string) => call(apiKey, idem, 'search', 'web', { query: 'q' });
const reclaimNow = () => reclaimStaleInFlight(new Date(Date.now() + 1000).toISOString());
const spends = () => (getDb().prepare("SELECT COUNT(*) AS n FROM wallet_ledger WHERE kind = 'service_spend'").get() as { n: number }).n;
const KEY = 'crash-and-retry-0001';

// ---- 语音转写的上游桩：taskGate 按次序放行 ----
const { POST: submit } = await import('@/app/api/gateway/asr/submit/route');
const { objectKeyPrefix, setAsrUpstream } = await import('@/lib/gateway/asr');
const audio = `${objectKeyPrefix(USER)}a.mp3`;
let tasks = 0, taskGate: Record<number, Promise<void>> = {}, sizeGate: Promise<void> | null = null;
let onSubmit: { presignGet?: () => Promise<string>; createTask?: () => Promise<string> } = {};
setAsrUpstream({
    objectSize: async () => { const g = sizeGate; sizeGate = null; if (g) await g; return 1000; },
    presignGet: async () => onSubmit.presignGet?.() ?? 'https://oss.test/a',
    createTask: async () => { const n = ++tasks; if (onSubmit.createTask) return onSubmit.createTask(); await taskGate[n]; return `up-${n}`; },
    deleteObject: async () => {},
} as unknown as Parameters<typeof setAsrUpstream>[0]);
const transcribe = async (k: string, key: string = apiKey) => {
    const r = await submit(new NextRequest('http://localhost/api/gateway/asr/submit', { method: 'POST', body: JSON.stringify({ objectKey: audio, durationSec: 600 }), headers: { authorization: `Bearer ${key}`, 'idempotency-key': k, 'accept-language': 'zh-CN' } }));
    return { status: r.status, body: await r.json() };
};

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

if (mode?.startsWith('asr-crash')) {
    const kill = () => { process.kill(process.pid, 'SIGKILL'); return new Promise<string>(() => {}); };
    onSubmit = mode === 'asr-crash-before' ? { presignGet: kill } : { createTask: kill };
    await transcribe(KEY, process.env.CHARGE_ONCE_KEY!);
    process.exit(0);
}
if (mode === 'asr-retry') {
    reclaimNow();
    fs.writeFileSync('outcome.json', JSON.stringify(await transcribe(KEY, process.env.CHARGE_ONCE_KEY!)));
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
const message = (r: { body: { message?: string } }) => { for (const w of ['登录', '未授权', '请先']) assert.ok(!String(r.body.message).includes(w)); };
const stateOf = (k: string) => (db.prepare('SELECT status FROM gateway_request WHERE idempotencyKey = ?').get(k) as { status: string }).status;
await check('被回收、没有人重试的旧请求跑完：不能扣款，说明没有扣费；同编号可以重来', async () => {
    const k = newKey(), before = getBalance(USER), rows = spends();
    const release = hold();
    const a = search(apiKey, k); await tick();
    reclaimNow();
    release[1]();
    const old = await a;
    gate = null;
    assert.deepEqual([old.status, old.body.error, old.body.reason], [502, 'upstream_failed', 'attempt_expired'], JSON.stringify(old.body));
    message(old);
    assert.deepEqual([getBalance(USER), spends(), stateOf(k)], [before, rows, 'failed']);
    assert.equal((await search(apiKey, k)).status, 200);
    assert.equal(getBalance(USER), before - price);
});
await check('旧请求被回收，重试还在跑时它先回来：它不能扣款，重试照常完成', async () => {
    const k = newKey(), before = getBalance(USER), rows = spends();
    const release = hold(), first = calls + 1;
    const a = search(apiKey, k); await tick();
    reclaimNow();
    const b = search(apiKey, k); await tick();
    release[1]();
    const old = await a;
    assert.deepEqual([old.status, old.body.error], [409, 'in_flight'], JSON.stringify(old.body));
    message(old);
    assert.deepEqual([getBalance(USER), spends(), stateOf(k)], [before, rows, 'in_flight']);
    release[2]();
    const fresh = await b;
    gate = null;
    assert.deepEqual([fresh.status, fresh.replay], [200, null]);
    assert.ok(JSON.stringify(fresh.body).includes(`result-${first + 1}`), '交付并记下的是重试自己的结果');
    assert.deepEqual([getBalance(USER), spends()], [before - price, rows + 1]);
    const again = await search(apiKey, k);
    assert.deepEqual([again.status, again.replay, again.body], [200, '1', fresh.body]);
});
for (const fails of [false, true]) await check(`重试先完成，旧请求随后${fails ? '失败' : '也成功'}：把已付费的结果还给它，只扣一次`, async () => {
    const k = newKey(), before = getBalance(USER), rows = spends();
    const release = hold(), inner = gate!, first = calls + 1;
    gate = async n => { await inner(n); if (fails && n === first) throw new Error('upstream down'); };
    const a = search(apiKey, k); await tick();
    reclaimNow();
    const b = search(apiKey, k); await tick();
    release[2]();
    const fresh = await b;
    assert.equal(fresh.status, 200);
    release[1]();
    const old = await a;
    gate = null;
    assert.deepEqual([old.status, old.replay, old.body], [200, '1', fresh.body]);
    assert.deepEqual([getBalance(USER), spends(), stateOf(k)], [before - price, rows + 1, 'done']);
});
await check('旧请求的上游失败，不会把正在跑的重试标成失败', async () => {
    const k = newKey(), before = getBalance(USER);
    const release = hold(), inner = gate!, first = calls + 1;
    gate = async n => { await inner(n); if (n === first) throw new Error('upstream down'); };
    const a = search(apiKey, k); await tick();
    reclaimNow();
    const b = search(apiKey, k); await tick();
    release[1]();
    assert.equal((await a).status, 502);
    assert.equal(stateOf(k), 'in_flight');
    const third = await search(apiKey, k);
    assert.deepEqual([third.status, third.body.error], [409, 'in_flight'], '不能再放第三次进上游');
    release[2]();
    assert.equal((await b).status, 200);
    gate = null;
    assert.equal(getBalance(USER), before - price);
});
await check('旧请求回来时结果已按期清空：说明结果已过期、没有再扣费', async () => {
    const k = newKey(), before = getBalance(USER);
    const release = hold();
    const a = search(apiKey, k); await tick();
    reclaimNow();
    const b = search(apiKey, k); await tick();
    release[2](); await b;
    clearExpiredResponses(new Date(Date.now() + 3_600_000).toISOString());
    release[1]();
    const old = await a;
    gate = null;
    assert.deepEqual([old.status, old.body.reason], [400, 'result_expired']);
    assert.equal(getBalance(USER), before - price);
});
await check('同一毫秒里回收再占用，前后两次也不会用到同一个执行编号', () => {
    const k = newKey(), at = new Date().toISOString(), seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
        const c = claim(USER, k, 'search', 'web', at);
        assert.equal(c.kind, 'claimed');
        seen.add((c as { attempt: string }).attempt);
        reclaimNow();
    }
    assert.equal(seen.size, 3);
});

// ---- 语音转写：预扣，另有自己的入口 ----
const held = () => (db.prepare("SELECT taskId FROM gateway_hold WHERE userId = ? AND status = 'held'").all(USER) as { taskId: string }[]).map(r => r.taskId);
const gated = () => { let release = () => {}; const p = new Promise<void>(r => { release = r; }); return { p, release }; };
const settleAll = () => db.prepare("UPDATE gateway_hold SET status = 'released' WHERE status = 'held'").run();
const COST = 40;
/** 每一步都查：有效预扣几笔、余额多少。 */
const now = (holds: number, balance: number, step: string) => assert.deepEqual([held().length, getBalance(USER)], [holds, balance], step);
for (const first of ['old', 'retry'] as const) await check(`转写：余额刚够一次，回收后重试沿用同一笔预扣，${first === 'old' ? '旧的' : '重试'}先回来，全程只有一笔`, async () => {
    settleAll(); setBalance(COST);
    const k = newKey(), one = gated(), two = gated(), from = tasks;
    taskGate = { [tasks + 1]: one.p, [tasks + 2]: two.p };
    const a = transcribe(k); await tick();
    now(1, 0, '旧的已预扣'); const [task] = held();
    reclaimNow();
    now(1, 0, '回收之后');
    const b = transcribe(k); await tick();
    now(1, 0, '重试已接手'); assert.deepEqual(held(), [task]);
    if (first === 'old') { one.release(); await a; } else { two.release(); await b; }
    now(1, 0, '先回来的那次之后'); assert.deepEqual(held(), [task]);
    if (first === 'old') two.release(); else one.release();
    const [old, fresh] = [await a, await b];
    now(1, 0, '都回来之后');
    assert.deepEqual([fresh.status, fresh.body.taskId, fresh.body.heldCents], [200, task, COST], JSON.stringify(fresh.body));
    if (first === 'old') assert.deepEqual([old.status, old.body.error], [409, 'in_flight'], JSON.stringify(old.body));
    else assert.deepEqual([old.status, old.body], [200, fresh.body]);
    const ref = (db.prepare('SELECT upstreamRef FROM gateway_hold WHERE taskId = ?').get(task) as { upstreamRef: string }).upstreamRef;
    assert.equal(ref, `up-${from + 2}`, '记下的是重试建的那个任务，旧的回来不改它');
    assert.deepEqual((await transcribe(k)).body, fresh.body);
    assert.equal(tasks, from + 2, '再来一次只回放');
});
await check('转写：重试还没回来，旧的失败了，不能退掉已被接手的预扣', async () => {
    settleAll(); setBalance(COST);
    const k = newKey(), one = gated(), two = gated();
    taskGate = { [tasks + 1]: one.p.then(() => { throw new Error('upstream down'); }), [tasks + 2]: two.p };
    const a = transcribe(k); await tick();
    reclaimNow();
    const b = transcribe(k); await tick();
    one.release();
    assert.equal((await a).status, 502);
    now(1, 0, '旧的失败之后');
    two.release();
    assert.equal((await b).status, 200);
    now(1, 0, '重试完成之后');
});
await check('转写：回收后没人重试，旧的回来就退回自己的预扣；同编号再来照常', async () => {
    settleAll(); setBalance(COST);
    const k = newKey(), one = gated();
    taskGate = { [tasks + 1]: one.p };
    const a = transcribe(k); await tick();
    reclaimNow();
    one.release();
    const old = await a;
    assert.deepEqual([old.status, old.body.reason], [502, 'attempt_expired'], JSON.stringify(old.body));
    now(0, COST, '已退回');
    assert.equal((await transcribe(k)).status, 200);
    now(1, 0, '重来之后');
});
await check('转写：上游已受理但没收到响应，当场退回预扣；同编号重试只占一笔，上游多建一次', async () => {
    settleAll(); setBalance(COST);
    const k = newKey(), from = tasks;
    taskGate = { [tasks + 1]: Promise.reject(new Error('socket hang up')) };
    taskGate[tasks + 1].catch(() => {});
    assert.equal((await transcribe(k)).status, 502);
    now(0, COST, '没收到响应之后');
    assert.equal((await transcribe(k)).status, 200);
    now(1, 0, '重试之后');
    assert.equal(tasks, from + 2);
});
await check('转写：接手之后重试自己失败，退回这一笔，不留悬着的预扣', async () => {
    settleAll(); setBalance(COST);
    const k = newKey(), one = gated();
    taskGate = { [tasks + 1]: one.p, [tasks + 2]: Promise.reject(new Error('upstream down')) };
    taskGate[tasks + 2].catch(() => {});
    const a = transcribe(k); await tick();
    reclaimNow();
    assert.equal((await transcribe(k)).status, 502);
    now(0, COST, '重试失败之后');
    one.release();
    assert.equal((await a).status, 502);
    now(0, COST, '旧的回来之后，不会退两次');
});
await check('转写：预扣之前就已被回收的，不再预扣，也不建任务', async () => {
    settleAll(); setBalance(10_000);
    const k = newKey(), wait = gated(), before = [getBalance(USER), tasks, spends()];
    taskGate = {};
    sizeGate = wait.p;
    const a = transcribe(k); await tick();
    reclaimNow();
    wait.release();
    const old = await a;
    assert.deepEqual([old.status, old.body.reason], [502, 'attempt_expired'], JSON.stringify(old.body));
    assert.deepEqual([getBalance(USER), tasks, spends()], before);
});
await check('转写：两个不同的编号互不影响，各占各的', async () => {
    settleAll(); setBalance(COST * 2);
    assert.equal((await transcribe(newKey())).status, 200);
    now(1, COST, '第一个');
    assert.equal((await transcribe(newKey())).status, 200);
    now(2, 0, '第二个');
    settleAll(); setBalance(10_000);
});
// 旧进程没返回就退出：真实子进程，SIGKILL
for (const at of ['before', 'after']) await check(`转写：旧进程在${at === 'before' ? '发出建任务请求之前' : '上游受理之后'}退出，重试沿用同一笔预扣`, async () => {
    const dir = copy(`asr-${at}`), seed = new Database(path.join(dir, 'data', 'awd.db'));
    seed.prepare('UPDATE credit_lots SET remainingCents = ? WHERE userId = ?').run(COST, USER);
    seed.prepare("UPDATE service_pricing SET exactPrice = 0, creditsPerUnit = 4 WHERE service = 'asr'").run();
    seed.close();
    const crash = await child(dir, { CHARGE_ONCE_MODE: `asr-crash-${at}` });
    assert.equal(crash.signal, 'SIGKILL', crash.err);
    const state = () => { const d = new Database(path.join(dir, 'data', 'awd.db')); try { return { holds: d.prepare("SELECT taskId FROM gateway_hold WHERE status = 'held'").all() as { taskId: string }[], left: (d.prepare('SELECT SUM(remainingCents) AS n FROM credit_lots WHERE userId = ?').get(USER) as { n: number }).n }; } finally { d.close(); } };
    const before = state();
    assert.deepEqual([before.holds.length, before.left], [1, 0]);
    const retry = await child(dir, { CHARGE_ONCE_MODE: 'asr-retry' });
    assert.equal(retry.code, 0, retry.err);
    const got = JSON.parse(fs.readFileSync(path.join(dir, 'outcome.json'), 'utf8'));
    assert.deepEqual([got.status, got.body.taskId], [200, before.holds[0].taskId], JSON.stringify(got));
    assert.deepEqual(state(), before, '还是那一笔预扣，余额没有再动');
});

// ---- 跨设备传输：内部记账口 ----
const { POST: transfer } = await import('@/app/api/internal/transfer/route');
const send = async (k: string) => {
    const r = await transfer(new NextRequest('http://localhost/api/internal/transfer', { method: 'POST', body: JSON.stringify({ action: 'charge', accountId: USER, bytes: 1024 ** 3, refId: 'ref-1', idempotencyKey: k }), headers: { 'x-internal-secret': 'synthetic' } }));
    return { status: r.status, body: await r.json() };
};
const ledger = () => (db.prepare('SELECT COUNT(*) AS n FROM wallet_ledger').get() as { n: number }).n;
await check('传输：扣款与记结果之间编号失效或写不进去，扣款一起撤销，不靠事后退款；重试只扣一次', async () => {
    for (const then of ["UPDATE gateway_request SET status = 'failed' WHERE status = 'in_flight'", "SELECT RAISE(ABORT, 'disk full')"]) {
        const k = newKey(), before = [getBalance(USER), ledger()];
        db.exec(`CREATE TEMP TRIGGER lost AFTER INSERT ON wallet_ledger WHEN NEW.kind = 'service_spend' BEGIN ${then}; END`);
        const bad = await send(k);
        db.exec('DROP TRIGGER lost');
        assert.equal(bad.status, 502, JSON.stringify(bad.body));
        assert.deepEqual([getBalance(USER), ledger()], before);
        reclaimNow();
        const good = await send(k);
        assert.equal(good.status, 200, JSON.stringify(good.body));
        assert.equal(ledger(), before[1] + 1);
        assert.deepEqual((await send(k)).body, good.body);
        assert.equal(getBalance(USER), before[0] - good.body.credits);
    }
});

// ---- 4. 回放只给同一项操作、没到期的结果 ----
settleAll(); setBalance(10_000); taskGate = {}; onSubmit = {};
const rowOf = (k: string) => db.prepare('SELECT * FROM gateway_request WHERE idempotencyKey = ?').get(k) as Record<string, unknown>;
/** 到期了，但还没有轮到清理：内容仍在库里。 */
const expire = (k: string) => {
    assert.equal(db.prepare('UPDATE gateway_request SET keepUntil = ? WHERE idempotencyKey = ? AND keepUntil IS NOT NULL').run(new Date(Date.now() - 1).toISOString(), k).changes, 1);
    assert.ok(JSON.parse(String(rowOf(k).responseJson)).data);
};
/** 被拒绝的请求：不调上游、不扣费、不预扣，原来那一行一个字段都不变。 */
const refused = async (k: string, reason: string, run: () => Promise<{ status: number; body: Record<string, unknown> }>) => {
    const state = () => ({ row: rowOf(k), calls, tasks, ledger: ledger(), holds: held(), balance: getBalance(USER) });
    const before = state(), got = await run();
    assert.deepEqual([got.status, got.body.error, got.body.reason, got.body.data], [400, 'bad_request', reason, undefined], JSON.stringify(got.body));
    message(got as { body: { message?: string } });
    assert.deepEqual(state(), before);
};
const quote = (k: string, lang?: string) => call(apiKey, k, 'tushare', 'query', { apiName: 'daily' }, lang);
db.prepare("UPDATE service_pricing SET creditsPerUnit = 0, exactPrice = 0 WHERE service = 'tushare'").run();
const pro = (on: boolean) => {
    db.prepare("DELETE FROM entitlements WHERE userId = ?").run(USER);
    db.prepare('DELETE FROM subscription_period WHERE userId = ?').run(USER);
    if (!on) return;
    const [from, to] = [new Date(Date.now() - 86_400_000).toISOString(), new Date(Date.now() + 86_400_000).toISOString()];
    db.prepare('INSERT INTO subscription_period(userId,outTradeNo,cycle,startsAt,endsAt,monthlyCents,weeklyCents) VALUES(?,?,0,?,?,1,1)').run(USER, 'pro-1', from, to);
    db.prepare("INSERT INTO entitlements(userId,feature,orderId,createdAt,expiresAt) VALUES(?,'pro','pro-1',?,NULL)").run(USER, from);
};

await check('3 分钟内同编号重试照常回放；到期未清理的一律拒绝，不重扣、不重调上游', async () => {
    const k = newKey(), first = await search(apiKey, k), before = [calls, spends()];
    db.prepare('UPDATE gateway_request SET keepUntil = ? WHERE idempotencyKey = ?').run(new Date(Date.now() + 5_000).toISOString(), k);
    const again = await search(apiKey, k);
    assert.deepEqual([again.status, again.replay, again.body], [200, '1', first.body]);
    assert.deepEqual([calls, spends()], before);
    expire(k);
    await refused(k, 'result_expired', () => search(apiKey, k));
});
await check('占编号时也查到期：正好到期就拒绝，差 1 毫秒仍回放', async () => {
    const k = newKey(); assert.equal((await search(apiKey, k)).status, 200);
    const until = String(rowOf(k).keepUntil), early = new Date(Date.parse(until) - 1).toISOString();
    assert.equal(claim(USER, k, 'search', 'web', early).kind, 'replay');
    assert.throws(() => claim(USER, k, 'search', 'web', until), (e: { detail?: { reason?: string } }) => e.detail?.reason === 'result_expired');
});
await check('旧请求回来时结果已到期但还没清理：说明结果已过期，没有再扣费', async () => {
    const k = newKey(), release = hold();
    const a = search(apiKey, k); await tick();
    reclaimNow();
    const b = search(apiKey, k); await tick();
    release[2](); assert.equal((await b).status, 200);
    expire(k);
    await refused(k, 'result_expired', () => { release[1](); return a; }).finally(() => { gate = null; });
});
await check('Pro 到期：没过期的结果仍能取回，过期未清理的拒绝，新的一次要求 Pro', async () => {
    pro(true);
    const k = newKey(), first = await quote(k);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    pro(false);
    assert.deepEqual((await quote(k)).body, first.body);
    expire(k);
    await refused(k, 'result_expired', () => quote(k));
    const before = calls;
    assert.equal((await quote(newKey())).body.error, 'pro_required');
    assert.equal(calls, before);
});
await check('同一个编号换到别的服务或操作：三个入口都拒绝，不扣费，原结果仍可取回', async () => {
    const uses: Record<string, (k: string) => Promise<{ status: number; body: Record<string, unknown> }>> = {
        search: k => search(apiKey, k), tushare: async k => { pro(true); try { return await quote(k); } finally { pro(false); } }, asr: k => transcribe(k), transfer: k => send(k),
    };
    for (const [from, original] of Object.entries(uses)) {
        const k = newKey(), first = await original(k);
        assert.equal(first.status, 200, JSON.stringify(first.body));
        for (const [to, other] of Object.entries(uses)) if (to !== from) await refused(k, 'key_reused', () => other(k)).catch(e => { throw new Error(`${from} -> ${to}: ${e.message}`); });
        assert.deepEqual((await original(k)).body, first.body);
    }
});
await check('同一个服务换操作、换成不存在的服务，也拿不到原结果；中英文各有说明', async () => {
    const k = newKey(); assert.equal((await search(apiKey, k)).status, 200);
    await refused(k, 'key_reused', () => call(apiKey, k, 'search', 'other', {}));
    await refused(k, 'key_reused', () => call(apiKey, k, 'nope', 'web', {}));
    assert.match((await quote(k, 'zh-CN')).body.message, /^这个请求编号已经用于另一项操作/);
    const en = (await quote(k, 'en-US')).body.message;
    assert.match(en, /^This request number was already used for a different operation/);
    assert.doesNotMatch(en, /[\u4e00-\u9fff]/);
    assert.throws(() => claim(USER, k, 'search', 'other'), (e: { detail?: { reason?: string } }) => e.detail?.reason === 'key_reused');
});
await check('旧请求回来时编号已被另一项操作用掉并完成：不把别的结果交给它，也不扣费', async () => {
    const k = newKey(), release = hold();
    const a = search(apiKey, k); await tick();
    reclaimNow();
    assert.equal((await send(k)).status, 200);
    await refused(k, 'key_reused', async () => { const n = calls; release[1](); const r = await a; assert.equal(calls, n); return r; }).finally(() => { gate = null; });
});

// ---- 5. 结果记不下来 ----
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
