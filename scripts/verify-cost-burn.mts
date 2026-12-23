// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Item 322: the cost ledger's Aliyun "days left" uses recent pay-as-you-go bills, not one-off orders;
 * auto-renewals are named separately; an account can have a fixed balance floor.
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
    AWD_COST_ALERT_EMAIL: 'ops@test.local', AWD_MAIL_RESEND_KEY: 'synthetic', AWD_MAIL_FROM: 'noreply@test.local',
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
const mails: { subject: string; text: string }[] = [];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url) === 'https://api.resend.com/emails') {
        mails.push(JSON.parse(String(init?.body)));
        return new Response('{}');
    }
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
        case 'QueryAvailableInstances': return ok({ InstanceList: acc.instances });
        default: throw new Error(`unexpected action ${q.get('Action')}`);
    }
}) as typeof fetch;

const { getDb } = await import('@/lib/db');
const { listCostAccounts, refreshAutoBalances, maybeSendCostAlert } = await import('@/lib/cost-ledger');
const NOW = Date.parse('2026-12-23T00:30:00Z'); // the daily 08:30 BJ run
const HOUR = 3_600_000;
const view = (service: string, now = NOW) => listCostAccounts(now).find((a) => a.service === service)!;
function reset(primary: Account, gongfu = quiet()) {
    getDb().exec("DELETE FROM cost_snapshot; DELETE FROM cost_account; DELETE FROM admin_audit WHERE action = 'cost_alert_emailed'");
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
    assert.match(mails[0].text, /公富[^\n]*余额 ¥300\.00，已到底线 ¥300\.00/);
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

console.log(`PASS ${passed} cost-burn checks; Aliyun and mail are faked`);
