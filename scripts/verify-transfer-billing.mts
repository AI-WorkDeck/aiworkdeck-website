/**
 * 跨设备文件传输内部记账口（dev-board#251，设计 §2.4）验证脚本。
 * 必须在一个空目录里执行（data/awd.db 与 users.json 会建在 cwd，与真实数据隔离）：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-transfer-billing.mts
 *
 * 覆盖：
 * - env 未设 AWD_TRANSFER_BILLING_SECRET → 404（与路由不存在无法区分）
 * - secret 错 → 404；secret 对但 accountId 查无 → 同样 404（不泄露哪一半错了）
 * - quote：两站都是精确价（成本 × 1.2）；credits 是最多会扣的整分，exactCents 是精确价
 * - charge：同 idempotencyKey 重放只扣一次、只产生一行 service_spend
 * - charge：余额不足 → 409 no_credits，带 availableCents/requiredCents
 * - refund：原批次原额退回；重复调用同一 ledgerId 幂等，不二次退款
 * - 不足一分的零头：很小的文件扣 0、连续小文件累计满一分才扣、大文件、重试、退款、与其他服务共用、按整分扣过的旧账不动
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import assert from 'assert';

const cwd = process.cwd();
console.log('isolated cwd =', cwd);
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), '必须在隔离目录运行');

fs.mkdirSync(path.join(cwd, 'data'), { recursive: true });
const userId = crypto.randomUUID();
fs.writeFileSync(
    path.join(cwd, 'data', 'users.json'),
    JSON.stringify([
        {
            id: userId,
            username: 'xfer-tester',
            email: 'xfer@test.local',
            passwordHash: 'x:y',
            displayName: 'Transfer Tester',
            createdAt: new Date().toISOString(),
        },
    ])
);

const SECRET = 'test-internal-secret-0123456789';
// 先不设环境变量：第一批用例要验证「未配置 = 404」，之后的用例再打开。

const { getDb, withTransaction } = await import('@/lib/db');
const { grantCredits, getBalance } = await import('@/lib/credits');
const { NextRequest } = await import('next/server');
const { POST: transferPOST } = await import('@/app/api/internal/transfer/route');
const { chargeAfterSuccess } = await import('@/lib/gateway/spend');
const { findPricing, upsertPricing } = await import('@/lib/gateway/pricing');
const { SITE_ID } = await import('@/lib/site-config');

const MB = 1024 * 1024;
/** 每 GB 的精确价，单位是百万分之一分：国内 50 分 × 1.2，国际 7.45601 美分 × 1.2。写死，不从被测代码取。 */
const RATE_MICRO = SITE_ID === 'cn' ? 60_000_000 : 8_947_212;
/** mb 个 MB 的精确价（分）。整数算完再除，与被测代码的算法无关。 */
const priceOf = (mb: number) => (RATE_MICRO * mb) / 1024 / 1e6;

let passed = 0;
function ok(name: string) {
    passed++;
    console.log('  PASS', name);
}

function fund(amountCents: number, pool: 'topup' | 'reward' = 'topup') {
    withTransaction((d) =>
        grantCredits(d, { userId, pool, amountCents, ledgerKind: 'recharge' })
    );
}

function req(body: Record<string, unknown>, secretHeader?: string | null) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (secretHeader !== null) headers['x-internal-secret'] = secretHeader ?? SECRET;
    return new NextRequest('https://test.local/api/internal/transfer', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
    });
}

function serviceSpendRows() {
    return getDb()
        .prepare(
            "SELECT * FROM wallet_ledger WHERE userId = ? AND kind = 'service_spend' ORDER BY id"
        )
        .all(userId) as { id: number; amountCents: number; meta: string | null }[];
}

// ===========================================================================
console.log('\n[1] env 未设 AWD_TRANSFER_BILLING_SECRET → 404');
// ===========================================================================
{
    delete process.env.AWD_TRANSFER_BILLING_SECRET;
    const res = await transferPOST(req({ action: 'quote', accountId: userId, bytes: 1024 }));
    assert.strictEqual(res.status, 404, '功能未开通时必须回 404，不能回 401/403 暴露端点存在');
    ok('env 未配置 → 404');
}

process.env.AWD_TRANSFER_BILLING_SECRET = SECRET;

// ===========================================================================
console.log('\n[2] secret 错 / 缺 → 404；secret 对但 accountId 查无 → 同样 404');
// ===========================================================================
{
    const r1 = await transferPOST(req({ action: 'quote', accountId: userId, bytes: 1024 }, 'wrong-secret'));
    assert.strictEqual(r1.status, 404, 'secret 错 → 404');

    const r2 = await transferPOST(req({ action: 'quote', accountId: userId, bytes: 1024 }, null));
    assert.strictEqual(r2.status, 404, '缺 header → 404');

    const r3 = await transferPOST(req({ action: 'quote', accountId: crypto.randomUUID(), bytes: 1024 }));
    assert.strictEqual(r3.status, 404, 'secret 对但 accountId 查无 → 同样 404（不泄露哪一半错）');
    ok('三种鉴权失败路径都回 404，互相之间在响应上不可区分');
}

// ===========================================================================
console.log('\n[3] quote：精确价，credits 是最多会扣的整分');
// ===========================================================================
{
    const GB = 1024 ** 3;
    const r10mb = await transferPOST(
        req({ action: 'quote', accountId: userId, bytes: 10 * 1024 * 1024 })
    );
    assert.strictEqual(r10mb.status, 200);
    const b10mb = await r10mb.json();
    assert.strictEqual(b10mb.ok, true);
    assert.strictEqual(b10mb.credits, 1, '10MB 最多扣 1 credit');
    assert.strictEqual(b10mb.exactCents, priceOf(10), '精确价照实给出');

    const r1gb = await transferPOST(req({ action: 'quote', accountId: userId, bytes: GB }));
    const b1gb = await r1gb.json();
    assert.strictEqual(b1gb.credits, Math.ceil(priceOf(1024)));
    assert.strictEqual(b1gb.exactCents, priceOf(1024));
    assert.ok('balanceCents' in b1gb, 'quote 必须带 balanceCents');
    ok('quote 计价：精确价与最多会扣的整分都对，且带余额');

    const rBad = await transferPOST(req({ action: 'quote', accountId: userId, bytes: -1 }));
    assert.strictEqual(rBad.status, 400);
    assert.strictEqual((await rBad.json()).error, 'bad_request');
    ok('bytes 非正整数 → 400 bad_request');

    const rOverCap = await transferPOST(req({ action: 'quote', accountId: userId, bytes: 4 * GB }));
    assert.strictEqual(rOverCap.status, 400, '超 maxUnitsPerCall(3GB) 应拒');
    ok('超 maxUnitsPerCall 上限 → 400 bad_request');
}

// ===========================================================================
console.log('\n[4] charge：幂等重放同一 idempotencyKey 只扣一次');
// ===========================================================================
let chargeLedgerId: number;
{
    fund(10_000); // 100 元，足够覆盖测试
    const idemKey = 'xfer-charge-' + crypto.randomUUID();
    const bytes = 1024 * MB;

    const r1 = await transferPOST(
        req({ action: 'charge', accountId: userId, bytes, refId: 'req-aaa', idempotencyKey: idemKey })
    );
    assert.strictEqual(r1.status, 200);
    const b1 = await r1.json();
    assert.strictEqual(b1.ok, true);
    assert.strictEqual(b1.credits, Math.floor(priceOf(1024)));
    assert.ok(typeof b1.ledgerId === 'number');
    chargeLedgerId = b1.ledgerId;

    const r2 = await transferPOST(
        req({ action: 'charge', accountId: userId, bytes, refId: 'req-aaa', idempotencyKey: idemKey })
    );
    assert.strictEqual(r2.status, 200);
    const b2 = await r2.json();
    assert.deepStrictEqual(b2, b1, '同一幂等键重放必须回放同一响应');

    const rows = serviceSpendRows();
    assert.strictEqual(rows.length, 1, '重放不应产生第二行 service_spend');
    const meta = JSON.parse(rows[0].meta ?? '{}');
    assert.strictEqual(meta.service, 'transfer');
    assert.strictEqual(meta.bytes, bytes);
    assert.strictEqual(meta.refId, 'req-aaa');
    ok('charge 幂等重放：同 ledgerId、只产生一行 service_spend，meta 带 service/bytes/refId');
}

// ===========================================================================
console.log('\n[5] charge：余额不足 → 409 no_credits，带 availableCents/requiredCents');
// ===========================================================================
{
    const freshUserId = crypto.randomUUID();
    const users = JSON.parse(fs.readFileSync(path.join(cwd, 'data', 'users.json'), 'utf-8'));
    users.push({
        id: freshUserId,
        username: 'xfer-poor',
        email: 'poor@test.local',
        passwordHash: 'x:y',
        displayName: 'Poor Tester',
        createdAt: new Date().toISOString(),
    });
    fs.writeFileSync(path.join(cwd, 'data', 'users.json'), JSON.stringify(users));

    const GB = 1024 ** 3;
    const r = await transferPOST(
        req({
            action: 'charge',
            accountId: freshUserId,
            bytes: GB, // 穷户余额为 0
            refId: 'req-poor',
            idempotencyKey: 'xfer-charge-poor-' + crypto.randomUUID(),
        })
    );
    assert.strictEqual(r.status, 409);
    const body = await r.json();
    assert.strictEqual(body.error, 'no_credits');
    assert.strictEqual(body.availableCents, 0);
    assert.strictEqual(body.requiredCents, Math.ceil(priceOf(1024)));

    const rows = getDb()
        .prepare("SELECT * FROM wallet_ledger WHERE userId = ? AND kind = 'service_spend'")
        .all(freshUserId) as unknown[];
    assert.strictEqual(rows.length, 0, '余额不足必须整体回滚，不留半笔账');
    ok('余额不足 → 409 no_credits 带两个金额，且不留坏账');
}

// ===========================================================================
console.log('\n[6] refund：原批次原额退回，重复 refund 幂等不二次退款');
// ===========================================================================
{
    const before = getDb()
        .prepare('SELECT balanceAfterCents FROM wallet_ledger WHERE userId = ? ORDER BY id DESC LIMIT 1')
        .get(userId) as { balanceAfterCents: number };

    const r1 = await transferPOST(req({ action: 'refund', accountId: userId, ledgerId: chargeLedgerId }));
    assert.strictEqual(r1.status, 200);
    assert.deepStrictEqual(await r1.json(), { ok: true });

    const afterFirst = getDb()
        .prepare('SELECT balanceAfterCents FROM wallet_ledger WHERE userId = ? ORDER BY id DESC LIMIT 1')
        .get(userId) as { balanceAfterCents: number };
    assert.strictEqual(afterFirst.balanceAfterCents, before.balanceAfterCents + Math.floor(priceOf(1024)), '扣了多少退多少');

    // 再退一次：幂等，不产生第二笔 adjust 退款、余额不再变化
    const r2 = await transferPOST(req({ action: 'refund', accountId: userId, ledgerId: chargeLedgerId }));
    assert.strictEqual(r2.status, 200);
    assert.deepStrictEqual(await r2.json(), { ok: true });

    const afterSecond = getDb()
        .prepare('SELECT balanceAfterCents FROM wallet_ledger WHERE userId = ? ORDER BY id DESC LIMIT 1')
        .get(userId) as { balanceAfterCents: number };
    assert.strictEqual(
        afterSecond.balanceAfterCents,
        afterFirst.balanceAfterCents,
        '重复 refund 不应再次改变余额'
    );

    const refundRows = getDb()
        .prepare(`SELECT * FROM wallet_ledger WHERE userId = ? AND json_extract(meta, '$.refundOf') = ?`)
        .all(userId, chargeLedgerId) as unknown[];
    assert.strictEqual(refundRows.length, 1, 'refundOf 指向该 ledgerId 的退款行必须恰好一行，不能有第二笔');
    ok('refund：原批次原额退回一次；重复调用幂等回放，不二次退款');

    // ledgerId 传成数字字符串也要接受（云后端 chargeLedgerId 是 TEXT 列）
    const rStr = await transferPOST(
        req({ action: 'refund', accountId: userId, ledgerId: String(chargeLedgerId) })
    );
    assert.strictEqual(rStr.status, 200);
    ok('refund 的 ledgerId 接受数字字符串（贴合云后端 TEXT 列）');
}

// ===========================================================================
console.log('\n[7] 不足一分的零头留到下次，与其他服务共用');
// ===========================================================================
{
    let n = 0;
    const account = (cents: number) => {
        const id = crypto.randomUUID(), file = path.join(cwd, 'data', 'users.json');
        const users = JSON.parse(fs.readFileSync(file, 'utf-8'));
        users.push({ id, username: `xfer-${++n}`, email: `xfer-${n}@test.local`, passwordHash: 'x:y', displayName: 'x', createdAt: new Date().toISOString() });
        fs.writeFileSync(file, JSON.stringify(users));
        withTransaction((d) => grantCredits(d, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
        return id;
    };
    const charge = async (accountId: string, bytes: number, idempotencyKey = 'xfer-' + crypto.randomUUID()) => {
        const r = await transferPOST(req({ action: 'charge', accountId, bytes, refId: 'req-small', idempotencyKey }));
        assert.strictEqual(r.status, 200);
        return (await r.json()) as { credits: number; ledgerId: number; exactCents?: number };
    };
    const refund = async (accountId: string, ledgerId: number) =>
        assert.strictEqual((await transferPOST(req({ action: 'refund', accountId, ledgerId }))).status, 200);
    const carried = (u: string) =>
        Number((getDb().prepare("SELECT carryCents c FROM ai_charge_carry WHERE userId = ? AND payer = 'wallet'").get(u) as { c: string } | undefined)?.c ?? 0);
    const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} / ${b}`);

    const tiny = account(100), t = await charge(tiny, 2048);
    assert.deepStrictEqual([t.credits, getBalance(tiny)], [0, 100], '2KB 的文件不扣整分');
    assert.ok(t.ledgerId > 0, '扣 0 也有流水编号，退款认它');
    near(carried(tiny), priceOf(2 / 1024), '零头记在账户上');
    ok('很小的文件：扣 0，零头记下');

    const many = account(100), each = SITE_ID === 'cn' ? 4 : 25; // 每个文件约 0.2 分
    let taken = 0;
    for (let i = 1; i <= 12; i++) {
        taken += (await charge(many, each * MB)).credits;
        assert.strictEqual(taken, Math.floor((RATE_MICRO * each * i) / 1024 / 1e6), `第 ${i} 个文件之后一共扣的整分`);
        assert.strictEqual(getBalance(many), 100 - taken);
        near(taken + carried(many), priceOf(each * i), `第 ${i} 个文件之后整分加零头`);
    }
    assert.strictEqual(taken, 2, '12 个文件一共 2 分，不是 12 分');
    ok('连续小文件：累计满 1 分才扣 1 分，整分加零头始终等于用量 × 单价');

    const large = account(1000), b = await charge(large, 2.5 * 1024 * MB);
    assert.deepStrictEqual([b.credits, getBalance(large)], [Math.floor(priceOf(2560)), 1000 - Math.floor(priceOf(2560))]);
    near(b.credits + carried(large), priceOf(2560), '大文件');
    ok('大文件：按用量 × 单价扣，不多收');

    for (const mb of [1, 1024]) {
        const u = account(1000), key = 'xfer-retry-' + crypto.randomUUID();
        const first = await charge(u, mb * MB, key), after = [getBalance(u), carried(u)];
        assert.deepStrictEqual(await charge(u, mb * MB, key), first);
        assert.deepStrictEqual([getBalance(u), carried(u)], after);
        // 扣完、结果还没记下进程就没了：同一个编号再来，找回的是同一笔
        getDb().prepare("UPDATE gateway_request SET status = 'failed', responseJson = NULL, spendLedgerId = NULL WHERE idempotencyKey = ?").run(key);
        assert.strictEqual((await charge(u, mb * MB, key)).ledgerId, first.ledgerId);
        assert.deepStrictEqual([getBalance(u), carried(u)], after);
        await refund(u, first.ledgerId);
        await refund(u, first.ledgerId);
        assert.deepStrictEqual([getBalance(u), carried(u)], [1000, 0], '退款把整分和零头都还回去，只还一次');
    }
    ok('重试：整分和零头都不重复扣；退款只退一次');

    // 传文件留下的零头，和一次联网搜索凑满一分；反过来也一样
    const search = findPricing('search', 'web')!, searchPrice = SITE_ID === 'cn' ? 4.32 : 0.6441996;
    const mb = SITE_ID === 'cn' ? 14 : 80; // 国内 0.8203125 分，国际约 0.699 分
    for (const transferFirst of [true, false]) {
        const u = account(100);
        const steps = [async () => (await charge(u, mb * MB)).credits, async () => chargeAfterSuccess({ userId: u, pricing: search, actualUnits: 1 }).chargedCents];
        const got = [];
        for (const step of transferFirst ? steps : steps.reverse()) got.push(await step());
        const alone = transferFirst ? [priceOf(mb), searchPrice] : [searchPrice, priceOf(mb)];
        assert.deepStrictEqual(got, [Math.floor(alone[0]), Math.floor(alone[1]) + 1], '第二笔凑满的那一分由第二笔扣');
        near(100 - getBalance(u) + carried(u), priceOf(mb) + searchPrice, '两项合计');
    }
    ok('与联网搜索共用同一份零头，先后都一样');

    // 换成精确价之前按整分扣过的账：金额不变，同一个编号再来也不重扣，退款仍退那 1 分
    const row = findPricing('transfer', 'relay')!;
    const setExact = (exactPrice: boolean) => upsertPricing({ ...row, exactPrice });
    const past = account(100), oldKey = 'xfer-old-' + crypto.randomUUID();
    setExact(false);
    const legacy = await charge(past, MB, oldKey);
    assert.deepStrictEqual([legacy.credits, getBalance(past)], [1, 99]);
    setExact(true);
    assert.deepStrictEqual(await charge(past, MB, oldKey), legacy);
    getDb().prepare("UPDATE gateway_request SET status = 'failed', responseJson = NULL, spendLedgerId = NULL WHERE idempotencyKey = ?").run(oldKey);
    assert.deepStrictEqual(await charge(past, MB, oldKey), legacy);
    assert.deepStrictEqual([getBalance(past), carried(past)], [99, 0]);
    await refund(past, legacy.ledgerId);
    assert.deepStrictEqual([getBalance(past), carried(past)], [100, 0]);
    ok('按整分扣过的旧账不动，也不会按新价再扣一次');
}

console.log(`\n全部通过：${passed} 项`);
