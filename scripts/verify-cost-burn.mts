// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Item 322: the cost ledger's Aliyun "days left" uses recent pay-as-you-go bills, not one-off orders;
 * auto-renewals are named separately; an account can have a fixed balance floor; prepaid servers and
 * disks without auto-renewal are named 14 and 3 days before they end.
 * Aliyun and the mail service are both faked; nothing leaves this process. Run in an empty directory.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

assert.ok(!fs.existsSync('data') && !fs.existsSync('package.json'), 'Use a fresh temporary cwd');
for (const k of Object.keys(process.env)) if (/^(GW_|AWD_|OPENROUTER|OR_)/.test(k)) delete process.env[k];
Object.assign(process.env, {
    NEXT_PUBLIC_AWD_SITE: 'cn',
    GW_BILLING_AK_ID: 'fake-primary', GW_BILLING_AK_SECRET: 'x',
    GW_BILLING_GF_AK_ID: 'fake-gongfu', GW_BILLING_GF_AK_SECRET: 'x',
    AWD_COST_ALERT_EMAIL: 'ops@test.local',
});
fs.mkdirSync('data'); fs.writeFileSync('data/users.json', '[]');

type Bill = { SubscriptionType: string; ProductCode: string; PretaxAmount: number };
type Instance = { ProductCode: string; InstanceID: string; Region?: string; RenewStatus: string; EndTime: string };
interface Account { balance: string; bills: Record<string, Bill[]>; instances: Instance[] }
const payg = (PretaxAmount: number): Bill => ({ SubscriptionType: 'PayAsYouGo', ProductCode: 'ecs', PretaxAmount });
const oneOff = (PretaxAmount: number): Bill => ({ SubscriptionType: 'Subscription', ProductCode: 'swas', PretaxAmount });

/** Real Ziyi figures of 2026-12-20..22 (BJ billing days), read from the billing API on 2026-12-23. */
const realBills = () => ({
    '2026-12-20': [payg(16.73), oneOff(56)],
    '2026-12-21': [payg(9.49)],
    '2026-12-22': [payg(8.22)],
});
const quiet = (): Account => ({ balance: '1,000.00', bills: {}, instances: [] });
let accounts: Record<string, Account>;
let billsDown = false;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    assert.equal(String(url), 'https://business.aliyuncs.com/', `unexpected request ${url}`);
    const q = new URLSearchParams(String(init?.body));
    const acc = accounts[q.get('AccessKeyId')!];
    // the real API answers "200" for the balance and "Success" for bills and instances
    const ok = (Data: unknown, Code = 'Success') => new Response(JSON.stringify({ Code, Data }));
    switch (q.get('Action')) {
        case 'QueryAccountBalance': return ok({ AvailableAmount: acc.balance }, '200');
        case 'QueryAccountBill':
            if (billsDown) return new Response(JSON.stringify({ Code: 'InternalError' }), { status: 500 });
            assert.equal(q.get('Granularity'), 'DAILY');
            assert.equal(q.get('BillingCycle'), q.get('BillingDate')!.slice(0, 7));
            return ok({ Items: { Item: acc.bills[q.get('BillingDate')!] ?? [] } });
        case 'QueryAvailableInstances': {
            assert.equal(q.get('SubscriptionType'), 'Subscription');
            const size = Number(q.get('PageSize')), from = (Number(q.get('PageNum')) - 1) * size;
            return ok({ TotalCount: acc.instances.length, InstanceList: acc.instances.slice(from, from + size) });
        }
        default: throw new Error(`unexpected action ${q.get('Action')}`);
    }
}) as typeof fetch;
const { fakeMail, MAIL_SECRET } = await import('./fake-mail.mjs');
const { mails, leaks } = await fakeMail();

const { getDb } = await import('@/lib/db');
const { listCostAccounts, refreshAutoBalances, maybeSendCostAlert, maybeSendExpiryAlert } = await import('@/lib/cost-ledger');
const NOW = Date.parse('2026-12-23T00:30:00Z'); // the daily 08:30 BJ run
const HOUR = 3_600_000;
const view = (service: string, now = NOW) => listCostAccounts(now).find((a) => a.service === service)!;
function reset(primary: Account, gongfu = quiet()) {
    getDb().exec("DELETE FROM cost_snapshot; DELETE FROM cost_account; DELETE FROM admin_audit WHERE action IN ('cost_alert_emailed', 'cost_expiry_emailed')");
    accounts = { 'fake-primary': primary, 'fake-gongfu': gongfu };
    billsDown = false;
    mails.length = 0;
}
let passed = 0;
const check = async (name: string, fn: () => unknown) => { await fn(); passed++; console.log('  PASS', name); };

await check('real 12-20..22 figures: the CNY 56 server is not daily burn; about 5 days left, still alerting', async () => {
    reset({ balance: '59.82', bills: realBills(), instances: [] });
    // the real balance trail that produced the false "1 day" (30-day drop average)
    const add = getDb().prepare("INSERT INTO cost_snapshot (service, ts, balanceMinor, source) VALUES ('aliyun', ?, ?, 'auto')");
    for (const [ts, minor] of [['2026-12-19T15:15:47Z', 15887], ['2026-12-20T00:30:01Z', 15246], ['2026-12-21T00:30:01Z', 8152], ['2026-12-22T00:30:01Z', 7057]] as const) add.run(ts, minor);
    await refreshAutoBalances(NOW);
    const a = view('aliyun');
    assert.equal(a.burnBasis, 'payg');
    assert.equal(Math.round(a.burnMinorPerDay!), 1148); // (16.73 + 9.49 + 8.22) / 3
    assert.equal(Math.floor(a.daysLeft!), 5);
    assert.equal(a.alerting, true);
    assert.equal((await maybeSendCostAlert(listCostAccounts(NOW), NOW)).sent, true);
    assert.match(mails[0].text, /资易[^\n]*约 5 天/);
    console.log(`       balance 59.82, burn ${(a.burnMinorPerDay! / 100).toFixed(2)}/day, days left ${a.daysLeft!.toFixed(1)}`);
});

await check('a real run-out: yesterday cost as much as the whole balance -> 1 day, not averaged away', async () => {
    reset({ balance: '59.82', bills: { ...realBills(), '2026-12-22': [payg(55)] }, instances: [] });
    await refreshAutoBalances(NOW);
    const a = view('aliyun');
    assert.equal(Math.floor(a.daysLeft!), 1);
    await maybeSendCostAlert(listCostAccounts(NOW), NOW);
    assert.match(mails[0].text, /资易[^\n]*约 1 天/);
});

await check('auto-renewal inside 14 days is named in its own section, even when the balance is fine', async () => {
    const inst = (InstanceID: string, EndTime: string, RenewStatus = 'AutoRenewal'): Instance =>
        ({ ProductCode: 'ecs', InstanceID, Region: 'cn-beijing', RenewStatus, EndTime });
    reset({ balance: '1000.00', bills: realBills(), instances: [
        inst('i-soon', '2026-12-30T16:00:00Z'), inst('i-later', '2027-03-15T16:00:00Z'),
        inst('i-manual', '2026-12-30T16:00:00Z', 'ManualRenewal'),
    ] });
    await refreshAutoBalances(NOW);
    const a = view('aliyun');
    assert.equal(a.alerting, false);
    assert.deepEqual(a.renewals.map((r) => r.id), ['i-soon']);
    assert.equal((await maybeSendCostAlert(listCostAccounts(NOW), NOW)).sent, true);
    assert.match(mails[0].text, /即将自动续费[\s\S]*云服务器 ECS cn-beijing i-soon：2026-12-31 到期（约 7 天后）[^\n]*¥1000\.00/);
    assert.doesNotMatch(mails[0].text, /i-later|i-manual|即将见底/);
});

await check('billing API down: balance is still recorded, the error is reported, the old estimate steps in', async () => {
    reset({ balance: '59.82', bills: realBills(), instances: [] });
    getDb().prepare("INSERT INTO cost_snapshot (service, ts, balanceMinor, source) VALUES ('aliyun', '2026-12-22T00:30:00Z', 7057, 'auto')").run();
    billsDown = true;
    const r = await refreshAutoBalances(NOW);
    assert.ok(r.refreshed.some((x) => x.service === 'aliyun' && x.balanceMinor === 5982));
    assert.ok(r.errors.some((x) => x.service === 'aliyun' && /QueryAccountBill/.test(x.message)));
    assert.equal(view('aliyun').burnBasis, 'snapshots');
});

await check('Gongfu floor: 300.01 no alert, 300.00 alert, unknown balance no alert; the mail states both amounts', async () => {
    reset(quiet(), { ...quiet(), balance: '300.01' });
    await refreshAutoBalances(NOW);
    assert.equal(view('aliyun-gongfu').alerting, false);
    assert.equal((await maybeSendCostAlert(listCostAccounts(NOW), NOW)).reason, 'no_alerts');
    reset(quiet(), { ...quiet(), balance: '300.00' });
    assert.equal(view('aliyun-gongfu').alerting, false, 'unknown balance');
    await refreshAutoBalances(NOW);
    assert.equal(view('aliyun-gongfu').alerting, true);
    assert.equal(view('aliyun').alerting, false, 'no floor on the other account');
    await maybeSendCostAlert(listCostAccounts(NOW), NOW);
    assert.match(mails[0].text, /公富[^\n]*余额 ¥300\.00，已到底线 ¥300\.00/); // brand-ok: test of the default brand
});

await check('throttle: same account stays quiet for 72 h, a newly alerting account gets through', async () => {
    reset({ balance: '59.82', bills: realBills(), instances: [] });
    await refreshAutoBalances(NOW);
    const send = async (at: number) => (await maybeSendCostAlert(listCostAccounts(at), at)).reason;
    assert.equal(await send(NOW), 'sent');
    assert.equal(await send(NOW + 24 * HOUR), 'throttled');
    getDb().prepare("UPDATE cost_account SET balanceMinor = 29999 WHERE service = 'aliyun-gongfu'").run();
    assert.equal(await send(NOW + 25 * HOUR), 'sent');
    assert.equal(await send(NOW + 26 * HOUR), 'throttled');
    assert.equal(mails.length, 2);
    // mails written before this change have no "renewals" in the audit row
    getDb().prepare("UPDATE admin_audit SET detail = ? WHERE action = 'cost_alert_emailed'").run('{"to":"x","services":["aliyun","aliyun-gongfu"]}');
    assert.equal(await send(NOW + 27 * HOUR), 'throttled');
});

/** Real prepaid items of both accounts, read from the billing API on 2026-12-23. */
const manual = (ProductCode: string, InstanceID: string, Region: string | undefined, EndTime: string): Instance =>
    ({ ProductCode, InstanceID, Region, RenewStatus: 'ManualRenewal', EndTime });
const SG_PROD = '42613050dcd54240a6ddf7696eeb2ad4';
const ziyi = (): Account => ({ ...quiet(), instances: [
    { ProductCode: 'alimail', InstanceID: 'S201603155547862', RenewStatus: 'AutoRenewal', EndTime: '2027-03-15T16:00:00Z' },
    manual('dysms', 'newdysmsbag1-cn-7xh48054303', undefined, '2027-01-20T16:00:00Z'),
    manual('ecs', 'i-j6c32yxnkay2xgg5cneb', 'cn-hongkong', '2027-01-13T16:00:00Z'),
    manual('ace_eweb', '6acbc0cb86554436aae3e9197d62aa93', 'ap-southeast-1', '2027-01-20T16:00:00Z'),
    manual('ecs', 'i-2ze5osyniuy9tm7inqqh', 'cn-beijing', '2028-01-28T16:00:00Z'),
] });
const gongfu = (sgProdEnds = '2027-01-20T16:00:00Z'): Account => ({ ...quiet(), instances: [
    manual('ace_eweb', SG_PROD, 'ap-southeast-1', sgProdEnds),
    manual('ace_eweb', '576409cc9f1341ec9ae4f821c387ad5e', 'ap-southeast-1', '2027-01-22T16:00:00Z'),
] });
/** Runs the daily 08:30 BJ job for each day and returns the days a mail went out. */
async function daily(from: string, to: string) {
    const out: { day: string; subject: string; text: string }[] = [];
    for (let t = Date.parse(`${from}T00:30:00Z`); t <= Date.parse(`${to}T00:30:00Z`); t += 24 * HOUR) {
        await refreshAutoBalances(t);
        mails.length = 0;
        await maybeSendExpiryAlert(t);
        assert.ok(mails.length <= 1);
        if (mails[0]) out.push({ day: new Date(t).toISOString().slice(0, 10), ...mails[0] });
    }
    return out;
}

await check('expiry: gongfu-sg-prod is named with its end date 14 and 3 days before, one mail per date on both accounts', async () => {
    reset(ziyi(), gongfu());
    const sent = await daily('2026-12-23', '2027-01-25');
    // ends 01-21 (sg-prod + Ziyi relay) and 01-23 (assistants), Beijing time
    assert.deepEqual(sent.map((m) => m.day), ['2027-01-07', '2027-01-09', '2027-01-18', '2027-01-20']);
    assert.match(sent[0].text, /gongfu-sg-prod 轻量应用服务器 ap-southeast-1 42613050dcd54240a6ddf7696eeb2ad4：北京时间 2027-01-21 00:00 到期（还有约 13 天）[^\n]*公富/);
    assert.match(sent[0].text, /primary-sg-relay[^\n]*资易/);
    assert.doesNotMatch(sent[0].text, /wechat-assistants-sg/);
    assert.match(sent[1].text, /wechat-assistants-sg/);
    assert.match(sent[2].text, /gongfu-sg-prod[^\n]*还有约 2 天/);
    const all = sent.map((m) => m.text).join();
    assert.doesNotMatch(all, /i-j6c32yxnkay2xgg5cneb/, 'Hong Kong relay was stopped on purpose');
    assert.doesNotMatch(all, /newdysmsbag1|S201603155547862|i-2ze5osyniuy9tm7inqqh/);
});

await check('expiry: a failed mail is retried the next day; a renewed server warns again next time', async () => {
    reset(quiet(), gongfu());
    const now = Date.parse('2027-01-07T00:30:00Z');
    await refreshAutoBalances(now);
    const key = process.env[MAIL_SECRET];
    delete process.env[MAIL_SECRET];
    assert.equal((await maybeSendExpiryAlert(now)).reason, 'not_configured');
    process.env[MAIL_SECRET] = key;
    assert.equal((await maybeSendExpiryAlert(now + 24 * HOUR)).reason, 'sent');
    assert.equal((await maybeSendExpiryAlert(now + 25 * HOUR)).reason, 'no_alerts');
    accounts['fake-gongfu'] = gongfu('2027-02-20T16:00:00Z');
    const sent = (await daily('2027-01-08', '2027-02-08')).filter((m) => m.text.includes(SG_PROD));
    assert.deepEqual(sent.map((m) => m.day), ['2027-02-07']);
});

await check('expiry: still warns when the billing API has been down for weeks; only the mainland site mails', async () => {
    reset(quiet(), gongfu());
    await refreshAutoBalances(NOW);
    billsDown = true;
    const later = Date.parse('2027-01-07T00:30:00Z');
    await refreshAutoBalances(later);
    assert.equal((await maybeSendExpiryAlert(later, 'intl')).reason, 'cn_site_only');
    assert.equal(mails.length, 0);
    assert.equal((await maybeSendExpiryAlert(later)).reason, 'sent');
    assert.match(mails[0].text, /gongfu-sg-prod/);
});

await check('expiry: first seen 2 days before the end gives one mail, and more than 100 items are all read', async () => {
    const many = Array.from({ length: 120 }, (_, i) => manual('ecs', `i-far-${i}`, 'cn-beijing', '2028-01-01T16:00:00Z'));
    reset({ ...quiet(), instances: [...many, manual('yundisk', 'd-late', 'cn-beijing', '2026-12-25T16:00:00Z')] });
    const sent = await daily('2026-12-23', '2026-12-27');
    assert.deepEqual(sent.map((m) => m.day), ['2026-12-23']);
    assert.match(sent[0].text, /yundisk cn-beijing d-late/);
});

await check('pkulaw free balance inquiry (get_points_balance): auto refresh and low-balance alert in points', async () => {
    const prevFetch = globalThis.fetch;
    const PKU_TOKEN = 'synthetic-pkulaw-token-never-leak';
    process.env.GW_PKULAW_TOKEN = PKU_TOKEN;
    let pkuResponse = () =>
        new Response(JSON.stringify({ jsonrpc: '2.0', id: '1', result: { structuredContent: { available_points: 8000 } } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
        });
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
        if (String(url) === 'https://apim-gateway.pkulaw.com/pkulaw-account/mcp') {
            const h = new Headers(init?.headers);
            assert.equal(h.get('authorization'), `Bearer ${PKU_TOKEN}`);
            return pkuResponse();
        }
        return prevFetch(url, init);
    }) as typeof fetch;

    try {
        reset(quiet(), quiet());
        const r1 = await refreshAutoBalances(NOW);
        assert.ok(r1.refreshed.some((x) => x.service === 'pkulaw' && x.balanceMinor === 8000));
        assert.equal(view('pkulaw').alerting, false);
        assert.equal((await maybeSendCostAlert(listCostAccounts(NOW), NOW)).reason, 'no_alerts');

        // SSE + 低于 5000 点底线 → 触发预警，邮件按「点」展示而不是「¥」
        pkuResponse = () =>
            new Response(
                'event: message\ndata: ' +
                    JSON.stringify({
                        jsonrpc: '2.0',
                        id: '1',
                        result: { content: [{ type: 'text', text: JSON.stringify({ balance: 4500 }) }] },
                    }) +
                    '\n\n',
                { status: 200, headers: { 'content-type': 'text/event-stream' } }
            );
        const r2 = await refreshAutoBalances(NOW + HOUR);
        assert.ok(r2.refreshed.some((x) => x.service === 'pkulaw' && x.balanceMinor === 4500));
        assert.equal(view('pkulaw').belowFloor, true);
        assert.equal(view('pkulaw').alerting, true);
        const alertRes = await maybeSendCostAlert(listCostAccounts(NOW + HOUR), NOW + HOUR);
        assert.equal(alertRes.sent, true);
        assert.match(mails[0].text, /北大法宝[^\n]*余额 4500 点，已到底线 5000 点/);
        assert.doesNotMatch(mails[0].text, new RegExp(PKU_TOKEN));
    } finally {
        delete process.env.GW_PKULAW_TOKEN;
        globalThis.fetch = prevFetch;
    }
});

await check('pkulaw balance edge cases: drop totalPoints fallback, frozen warning, negative=exhausted, refresh failure timestamp, auto-clear red banner', async () => {
    const prevFetch = globalThis.fetch;
    const PKU_TOKEN = 'synthetic-pkulaw-token-edge-never-leak';
    process.env.GW_PKULAW_TOKEN = PKU_TOKEN;
    const {
        recordPkulawCreditsExhausted,
        getPkulawCreditsAlertStatus,
        waitForPkulawNotifications,
        resetPkulawAlertStateForTests,
        AUDIT_EXHAUSTED,
        AUDIT_RECOVERED,
    } = await import('@/lib/gateway/pkulaw-credits');

    let pkuResponse = () =>
        new Response(JSON.stringify({ jsonrpc: '2.0', id: '1', result: { structuredContent: { totalPoints: 9000 } } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
        });
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
        if (String(url) === 'https://apim-gateway.pkulaw.com/pkulaw-account/mcp') {
            return pkuResponse();
        }
        return prevFetch(url, init);
    }) as typeof fetch;

    try {
        reset(quiet(), quiet());
        getDb().prepare('DELETE FROM admin_audit WHERE action IN (?, ?)').run(AUDIT_EXHAUSTED, AUDIT_RECOVERED);
        resetPkulawAlertStateForTests();

        // 1) 只有 totalPoints / total_points 时不得把总额当余额
        const rTotal = await refreshAutoBalances(NOW);
        assert.equal(rTotal.refreshed.some((x) => x.service === 'pkulaw'), false, 'totalPoints 不得当可用余额');
        assert.ok(rTotal.errors.some((x) => x.service === 'pkulaw'), '缺少可用余额字段时应记入 errors');
        assert.equal(view('pkulaw').balanceMinor, null);

        // 2) 刷新失败时保留旧余额，同时持久化「刷新失败」时间供后台展示；下次刷新成功后清空
        pkuResponse = () =>
            Response.json({ jsonrpc: '2.0', id: '2', result: { structuredContent: { availablePoints: 8000 } } });
        await refreshAutoBalances(NOW + HOUR);
        assert.equal(view('pkulaw', NOW + HOUR).balanceMinor, 8000);
        assert.equal((view('pkulaw', NOW + HOUR) as { lastRefreshError?: unknown }).lastRefreshError ?? null, null);

        pkuResponse = () => new Response('upstream 500', { status: 500 });
        const rFail = await refreshAutoBalances(NOW + 2 * HOUR);
        assert.ok(rFail.errors.some((x) => x.service === 'pkulaw'));
        const afterFail = view('pkulaw', NOW + 2 * HOUR) as {
            balanceMinor: number | null;
            balanceAt: string | null;
            lastRefreshError?: { at: string; message: string } | null;
        };
        assert.equal(afterFail.balanceMinor, 8000, '刷新失败应保留旧余额');
        assert.equal(afterFail.balanceAt, new Date(NOW + HOUR).toISOString(), '刷新失败应保留旧时间');
        assert.ok(afterFail.lastRefreshError, '刷新失败应持久化 lastRefreshError');
        assert.equal(afterFail.lastRefreshError!.at, new Date(NOW + 2 * HOUR).toISOString());
        assert.ok(!afterFail.lastRefreshError!.message.includes(PKU_TOKEN));

        // 3) 账户冻结：即使余额 > 底线也要标 frozen + alerting + 发冻结预警，且不能关闭 900001 红条
        reset(quiet(), quiet());
        getDb().prepare('DELETE FROM admin_audit WHERE action IN (?, ?)').run(AUDIT_EXHAUSTED, AUDIT_RECOVERED);
        resetPkulawAlertStateForTests();
        recordPkulawCreditsExhausted('search_article', new Date(NOW + 2 * HOUR).toISOString());
        await waitForPkulawNotifications();
        mails.length = 0;

        pkuResponse = () =>
            Response.json({
                jsonrpc: '2.0',
                id: '3',
                result: { structuredContent: { availablePoints: 9000, status: 'FROZEN' } },
            });
        await refreshAutoBalances(NOW + 3 * HOUR);
        await waitForPkulawNotifications();
        const frozenView = view('pkulaw', NOW + 3 * HOUR) as {
            balanceMinor: number | null;
            accountFrozen?: boolean;
            alerting: boolean;
            lastRefreshError?: unknown;
        };
        assert.equal(frozenView.accountFrozen, true, '冻结账户必须标出 accountFrozen');
        assert.equal(frozenView.alerting, true, '冻结账户必须触发 alerting');
        assert.equal(frozenView.lastRefreshError ?? null, null, '成功刷新后应清空旧的刷新失败');
        assert.equal(getPkulawCreditsAlertStatus().active, true, '账户冻结时不得自动消红条');
        const frozenAlert = await maybeSendCostAlert(listCostAccounts(NOW + 3 * HOUR), NOW + 3 * HOUR);
        assert.equal(frozenAlert.sent, true);
        assert.match(mails[0].text, /冻结/);

        // 4) 余额为负：不报无法解析，按已用尽处理（alerting=true, balanceExhausted=true, daysLeft=0）
        reset(quiet(), quiet());
        getDb().prepare('DELETE FROM admin_audit WHERE action IN (?, ?)').run(AUDIT_EXHAUSTED, AUDIT_RECOVERED);
        resetPkulawAlertStateForTests();
        pkuResponse = () =>
            Response.json({
                jsonrpc: '2.0',
                id: '4',
                result: { structuredContent: { availablePoints: -50 } },
            });
        const rNeg = await refreshAutoBalances(NOW + 4 * HOUR);
        assert.equal(rNeg.errors.some((x) => x.service === 'pkulaw'), false, '负余额不得报无法解析');
        const negView = view('pkulaw', NOW + 4 * HOUR) as {
            balanceMinor: number | null;
            balanceExhausted?: boolean;
            alerting: boolean;
            daysLeft: number | null;
        };
        assert.equal(negView.balanceMinor, -50);
        assert.equal(negView.balanceExhausted, true, '负余额按已用尽处理');
        assert.equal(negView.alerting, true);
        assert.equal(negView.daysLeft, 0);
        const negAlert = await maybeSendCostAlert(listCostAccounts(NOW + 4 * HOUR), NOW + 4 * HOUR);
        assert.equal(negAlert.sent, true);
        assert.match(mails[0].text, /已用尽/);

        // 5) 充值后没人检索，通过余额刷新确认高于底线（8000 > 5000 且未冻结），红条自动消失并发 1 封已恢复
        reset(quiet(), quiet());
        getDb().prepare('DELETE FROM admin_audit WHERE action IN (?, ?)').run(AUDIT_EXHAUSTED, AUDIT_RECOVERED);
        resetPkulawAlertStateForTests();
        recordPkulawCreditsExhausted('search_article', new Date(NOW + 5 * HOUR).toISOString());
        await waitForPkulawNotifications();
        assert.equal(getPkulawCreditsAlertStatus().active, true);
        mails.length = 0;

        pkuResponse = () =>
            Response.json({
                jsonrpc: '2.0',
                id: '5',
                result: { structuredContent: { availablePoints: 8000, status: 'NORMAL' } },
            });
        await refreshAutoBalances(NOW + 6 * HOUR);
        await waitForPkulawNotifications();
        assert.equal(getPkulawCreditsAlertStatus().active, false, '充值后无人检索，余额刷新高于底线应自动消红条');
        assert.equal(mails.length, 1, '真恢复后发 1 封已恢复邮件');
        assert.match(mails[0].subject, /已恢复/);
    } finally {
        getDb().prepare('DELETE FROM admin_audit WHERE action IN (?, ?)').run(AUDIT_EXHAUSTED, AUDIT_RECOVERED);
        resetPkulawAlertStateForTests();
        delete process.env.GW_PKULAW_TOKEN;
        globalThis.fetch = prevFetch;
    }
});

console.log(`PASS ${passed} cost-burn checks; Aliyun and mail are faked`);
