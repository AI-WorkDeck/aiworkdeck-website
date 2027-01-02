// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 注销前后还会发生的事：迟到的付款与退款、还没结清的请求和欠款、并发写文件、中途失败、缺密钥、联系方式日志。
 * 各项互相独立，先全部跑完再一起报失败。合成数据，不联网，必须在空目录里跑，两站各跑一次。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-test-secret';
process.env.AWD_ADMIN_TOKEN = 'synthetic-admin-token';
globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
fs.mkdirSync('data', { recursive: true });
const writeJson = (f: string, v: unknown) => fs.writeFileSync(`data/${f}`, JSON.stringify(v));
const readJson = (f: string) => JSON.parse(fs.readFileSync(`data/${f}`, 'utf8'));
writeJson('users.json', []);

const { getDb, withTransaction } = await import('@/lib/db');
const { deleteAccount, tombstoneUserId } = await import('@/lib/account-deletion');
const { findUserById, findUserByUsername, createUser } = await import('@/lib/users');
const { siteConfig } = await import('@/lib/site-config');
const { getBalance } = await import('@/lib/credits');
const { createOrder, getOrder } = await import('@/lib/orders');
const { settleOrderPaid } = await import('@/lib/wallet');
const { getAdapterForChannel } = await import('@/lib/payments');
const apple = await import('@/lib/appstore-subscription');
const idem = await import('@/lib/gateway/idempotency');
const db = getDb();

let seq = 0;
const add = (name: string) => {
    const id = crypto.randomUUID();
    writeJson('users.json', [...readJson('users.json'), {
        id, username: name, email: `${name}@closing.test.local`, emailVerifiedAt: '2026-01-01T00:00:00.000Z', phone: `139000060${String(++seq).padStart(2, '0')}`,
        passwordHash: '', displayName: name, createdAt: '2026-01-01T00:00:00.000Z',
    }]);
    return id;
};
const closed = async (id: string) => assert.ok('deletedAt' in await deleteAccount(id));
const blocked = async (id: string, words: RegExp) => {
    const r = await deleteAccount(id, 'zh');
    assert.ok('blocked' in r, JSON.stringify(r));
    assert.match(r.message, words);
    for (const w of ['登录', '未授权', '请先']) assert.ok(!r.message.includes(w));
    assert.ok(!findUserById(id)!.deletedAt);
};
const one = (sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Record<string, unknown> | undefined;
const audits = (no: string) => (db.prepare("SELECT COUNT(*) n FROM closed_account_review WHERE kind='payment' AND ref LIKE ?").get(`%:${no}`) as { n: number }).n;
const quiet = async <T,>(fn: () => Promise<T> | T) => { const e = console.error; const lines: string[] = []; console.error = (...a) => { lines.push(a.join(' ')); }; try { return { value: await fn(), lines }; } finally { console.error = e; } };

const failures: string[] = [];
let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
    try { await fn(); passed++; console.log('  PASS', name); } catch (e) { failures.push(name); console.log('  FAIL', name, '\n      ', e instanceof Error ? e.message.split('\n').slice(0, 6).join('\n       ') : e); }
}

// ---- 1. 苹果订阅（只有国内站卖） ----
if (siteConfig.currency === 'CNY') {
    const { appstoreEnv } = await import('@/lib/payments/appstore-adapter');
    const now = Date.now(), DAY = 86_400_000;
    const id = add('apple-user');
    const base = { transactionId: 'tx-1', originalTransactionId: 'orig-1', appAccountToken: apple.appstoreAccountToken(id), signedDate: now, purchaseDate: now - DAY,
        expiresDate: now + 20 * DAY, productId: apple.APPSTORE_PRO_MONTHLY, environment: appstoreEnv(), type: 'Auto-Renewable Subscription', inAppOwnershipType: 'PURCHASED' };
    type Tx = Parameters<typeof apple.applyAppstoreSubscription>[0];
    type Renewal = Parameters<typeof apple.applyAppstoreSubscription>[2];
    const renewal = (autoRenewStatus: number, signedDate: number) => ({ originalTransactionId: 'orig-1', productId: apple.APPSTORE_PRO_MONTHLY, environment: appstoreEnv(), autoRenewStatus, signedDate }) as unknown as Renewal;
    const send = (over: object = {}, r?: Renewal, reversed = false) => quiet(() => apple.applyAppstoreSubscription({ ...base, ...over } as unknown as Tx, undefined, r, reversed));
    await send({}, renewal(1, now));
    const { GET: me } = await import('@/app/api/auth/me/route');
    const { createSession } = await import('@/lib/sessions');
    const { NextRequest } = await import('next/server');
    const asMe = async (token: string) => (await (await me(new NextRequest('http://localhost/x', { headers: { cookie: `awd_session=${token}` } }))).json()).user;
    await check('苹果订阅：还在自动续费时，注销前页面能拿到提示标记；没有订阅的不提示', async () => {
        assert.equal((await asMe(createSession(id).token)).appleAutoRenew, true);
        assert.equal((await asMe(createSession(add('no-apple')).token)).appleAutoRenew, false);
    });
    const result = await deleteAccount(id, 'zh');
    const tomb = tombstoneUserId(id);
    const pro = () => one("SELECT expiresAt FROM entitlements WHERE userId=? AND feature='pro.appstore'", tomb)?.expiresAt as string;
    await check('苹果订阅：注销结果里再提醒一次', () => assert.ok('notes' in result && result.notes.some(n => /Apple/.test(n))));
    const proBefore = pro();
    await check('苹果订阅：注销后的续订记下交易并转人工，不延长权益、不加额度', async () => {
        const periods = one('SELECT COUNT(*) n FROM subscription_period WHERE userId=?', tomb)!.n;
        await send({ transactionId: 'tx-2', purchaseDate: now, expiresDate: now + 50 * DAY, signedDate: now + 1 }, renewal(1, now + 1));
        assert.equal(one("SELECT userId FROM appstore_subscription_transaction WHERE transactionId='tx-2'")?.userId, tomb);
        assert.equal(pro(), proBefore);
        assert.equal(one('SELECT COUNT(*) n FROM subscription_period WHERE userId=?', tomb)!.n, periods);
        assert.equal(audits('tx-2'), 1);
        await send({ transactionId: 'tx-2', purchaseDate: now, expiresDate: now + 50 * DAY, signedDate: now + 1 });
        assert.equal(audits('tx-2'), 1, '重复通知不重复记');
    });
    await check('苹果订阅：注销后的退款、撤销退款、取消续费都能记账', async () => {
        await send({ signedDate: now + 2, revocationDate: now });
        assert.ok(one("SELECT revokedAt FROM appstore_subscription_transaction WHERE transactionId='tx-1'")?.revokedAt);
        assert.ok(pro() <= new Date(now).toISOString(), '退款后权益到期时间只会变早');
        const cut = pro();
        await send({ signedDate: now + 3 }, undefined, true);
        assert.equal(one("SELECT revokedAt FROM appstore_subscription_transaction WHERE transactionId='tx-1'")?.revokedAt, null);
        assert.equal(pro(), cut, '撤销退款不恢复权益');
        await send({ transactionId: 'tx-2', purchaseDate: now, expiresDate: now + 50 * DAY, signedDate: now + 4 }, renewal(0, now + 4));
        assert.equal(one("SELECT autoRenewEnabled FROM appstore_subscription WHERE originalTransactionId='orig-1'")?.autoRenewEnabled, 0);
    });
}

// ---- 2. 未付订单与迟到的付款 ----
const order = (userId: string, no: string, channel: string, over: object = {}) => createOrder({ id: no, outTradeNo: no, description: 'x', amount: 100, status: 'pending', userId, kind: 'recharge', channel, currency: siteConfig.currency, providerRef: `ref-${no}`, ...over });
await check('待付订单：能取消的先到支付方取消，取消不了的保持待付', async () => {
    const id = add('pending-user');
    const main = getAdapterForChannel(siteConfig.paymentChannel)! as { cancelCharge?: (no: string) => Promise<void>; isConfigured(): boolean };
    const old = { ...main };
    const seen: string[] = [];
    main.isConfigured = () => true;
    main.cancelCharge = async no => { seen.push(no); if (no === 'P-paid') throw new Error('already paid'); };
    try {
        order(id, 'P-open', siteConfig.paymentChannel); order(id, 'P-paid', siteConfig.paymentChannel); order(id, 'P-vp', 'wxvp');
        await quiet(() => closed(id));
    } finally { main.isConfigured = old.isConfigured; if (old.cancelCharge) main.cancelCharge = old.cancelCharge; else delete main.cancelCharge; }
    assert.deepEqual(seen.sort(), ['P-open', 'P-paid']);
    assert.deepEqual(['P-open', 'P-paid', 'P-vp'].map(n => getOrder(n)!.status), ['closed', 'pending', 'pending']);
    assert.ok(old.cancelCharge, '本站默认支付方应支持取消');
    const tomb = tombstoneUserId(id);
    for (const no of ['P-open', 'P-paid', 'P-vp']) {
        const { lines } = await quiet(() => settleOrderPaid(no, { transactionId: `t-${no}`, payerOpenid: 'payer-person' }));
        assert.ok(lines.some(l => l.includes(no)), '要留一条错误日志');
        const o = one('SELECT * FROM orders WHERE outTradeNo=?', no)!;
        assert.deepEqual([o.status, o.transactionId, o.payerOpenid, o.providerRef && no === 'P-vp'], ['paid', `t-${no}`, null, no === 'P-vp' ? null : o.providerRef && false], no);
        assert.equal(audits(no), 1);
        await quiet(() => settleOrderPaid(no, { transactionId: `t-${no}` }));
        assert.equal(audits(no), 1, '重复回调不重复记');
    }
    assert.equal(getBalance(tomb), 0, '不给已注销账户加余额');
    assert.equal(one('SELECT COUNT(*) n FROM wallet_ledger WHERE userId=?', tomb)!.n, 0);
});
await check('迟到的买家付款：买家照常拿到作品，已注销作者不再记收益', () => {
    const creator = add('gone-creator'), alive = add('alive-creator'), buyer = add('late-buyer');
    writeJson('skills.json', [{ id: 'gone-skill', authorId: creator, priceCents: 100 }, { id: 'alive-skill', authorId: alive, priceCents: 100 }]);
    order(buyer, 'B-gone', siteConfig.paymentChannel, { kind: 'purchase', skuId: 'skill:gone-skill' });
    order(buyer, 'B-alive', siteConfig.paymentChannel, { kind: 'purchase', skuId: 'skill:alive-skill' });
    return closed(creator).then(() => {
        settleOrderPaid('B-gone', {}); settleOrderPaid('B-alive', {});
        for (const id of [creator, tombstoneUserId(creator)]) assert.equal(one('SELECT COUNT(*) n FROM creator_earnings WHERE creatorUserId=?', id)!.n, 0);
        assert.equal(getBalance(creator), 0);
        assert.ok(one("SELECT 1 FROM entitlements WHERE userId=? AND feature='skill:gone-skill'", buyer));
        assert.equal(one('SELECT platformShareCents s FROM purchases WHERE orderId=?', 'B-gone')!.s, 100);
        assert.equal(one('SELECT SUM(amountCents) s FROM creator_earnings WHERE creatorUserId=?', alive)!.s, 70);
    });
});

// ---- 3. 还在处理的请求与没还的欠款 ----
await check('还在处理的服务调用：先不能注销，15 分钟后不再拦', async () => {
    const id = add('busy-call');
    idem.claim(id, 'key-in-flight', 'ocr', 'recognize');
    await blocked(id, /处理完.*再试/);
    db.prepare("UPDATE gateway_request SET createdAt=? WHERE userId=?").run(new Date(Date.now() - 16 * 60_000).toISOString(), id);
    await closed(id);
    assert.equal(one('SELECT status FROM gateway_request WHERE userId=?', tombstoneUserId(id))?.status, 'failed');
});
await check('还没计价的 AI 用量：先不能注销，15 分钟后不再拦', async () => {
    const id = add('busy-usage');
    db.prepare("INSERT INTO or_generation(genId,userId,orKeyId,turnTag,state,reportedAt) VALUES('gen-x',?,1,'t','pending',?)").run(id, new Date().toISOString());
    await blocked(id, /处理完.*再试/);
    db.prepare("UPDATE or_generation SET reportedAt=? WHERE userId=?").run(new Date(Date.now() - 16 * 60_000).toISOString(), id);
    await closed(id);
});
const spend = (id: string) => db.prepare("INSERT INTO wallet_ledger(userId,ts,kind,amountCents,balanceAfterCents,meta) VALUES(?,?,'service_spend',-100,0,'{}')").run(id, new Date().toISOString()).lastInsertRowid;
await check('没还的后付费欠款：还清前不能注销，充值还清后可以', async () => {
    const id = add('in-debt');
    db.prepare('INSERT INTO postpaid_debt(ledgerId,userId,originalCents,outstandingCents,reserved) VALUES(?,?,100,60,0)').run(spend(id), id);
    await blocked(id, /0\.60.*结清/);
    db.prepare('UPDATE postpaid_debt SET outstandingCents=0 WHERE userId=?').run(id);
    await closed(id);
});
await check('冲销过的欠款不拦', async () => {
    const id = add('reversed-debt');
    db.prepare('INSERT INTO postpaid_debt(ledgerId,userId,originalCents,outstandingCents,reserved,reversed) VALUES(?,?,100,100,0,1)').run(spend(id), id);
    await closed(id);
});

// ---- 4. 文件写入共用一把锁 ----
await check('相关文件的每次写入都在同一把数据库锁里', async () => {
    const id = add('file-writer');
    const unlocked = new Set<string>(), touched = new Set<string>();
    const real = { w: fs.writeFileSync, r: fs.renameSync, a: fs.appendFileSync };
    const watch = (f: unknown) => { const m = /data\/((?:avatars|profile-qr)\/|[\w-]+\.jsonl?)/.exec(String(f)); if (m) { touched.add(m[1]); if (!db.inTransaction) unlocked.add(m[1]); } };
    fs.writeFileSync = ((f: string, ...a: []) => { watch(f); return real.w(f, ...a as unknown as [string]); }) as typeof fs.writeFileSync;
    fs.renameSync = ((f: string, t: string) => { watch(t); return real.r(f, t); }) as typeof fs.renameSync;
    fs.appendFileSync = ((f: string, ...a: []) => { watch(f); return real.a(f, ...a as unknown as [string]); }) as typeof fs.appendFileSync;
    try {
        const sharp = (await import('sharp')).default;
        const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
        const sections = await import('@/lib/profile-sections'), quiz = await import('@/lib/quiz-results'), skills = await import('@/lib/skills-store');
        const sessions = await import('@/lib/sessions'), avatars = await import('@/lib/avatars'), referral = await import('@/lib/signup-referral');
        sections.saveProfileSections(id, { order: ['practice'], practice: { title: 'T', org: 'O' } });
        assert.deepEqual(await sections.saveWechatQr(id, png), {});
        sections.deleteWechatQr(id);
        quiz.saveQuizResult(id, 'x', [1, 2, 3]);
        assert.ok((await avatars.saveAvatar(id, png)).stamp);
        const input = { id: 'lock-skill', name: 'N', description: 'D', triggers: ['t'], prompt: 'p' };
        assert.ok(skills.createSkill(input, id).skill);
        skills.updateSkill('lock-skill', input, id); skills.incrementDownloads('lock-skill'); skills.setSkillFeatured('lock-skill', true); skills.deleteSkill('lock-skill');
        skills.logFailedSubmission({ userId: id, error: 'x', input });
        referral.logVerifiedSignupReferral('u-someone', true, id);
        const s = sessions.createSession(id); sessions.deleteSession(s.token);
        const pack = { id: 'lock-pack', version: '1.0.0', author: 'x', authorId: id, note: '', status: 'pending', components: [], submittedAt: 'x', updatedAt: 'x', manifest: {} };
        writeJson('packs.json', [pack]); unlocked.delete('packs.json');
        (await import('@/lib/packs-store')).rejectPack('lock-pack', '1.0.0', 'n');
        const plugin = { ...pack, id: 'lock-plugin', status: 'pending', downloads: 0, name: 'P', permissions: [], tools: [], files: {}, scan: {} };
        writeJson('plugins.json', [plugin]); unlocked.delete('plugins.json');
        const plugins = await import('@/lib/plugins-store');
        plugins.incrementDownloads('lock-plugin', '1.0.0'); plugins.rejectPlugin('lock-plugin', '1.0.0', 'n');
        await closed(id);
    } finally { fs.writeFileSync = real.w; fs.renameSync = real.r; fs.appendFileSync = real.a; }
    for (const f of ['profile-sections.json', 'quiz-results.json', 'skills.json', 'packs.json', 'plugins.json', 'sessions.json', 'failed-submissions.jsonl', 'wx-phone.jsonl', 'avatars/', 'profile-qr/', 'users.json']) assert.ok(touched.has(f), `没测到 ${f}`);
    assert.deepEqual([...unlocked], []);
    // 其余写入点不便在这里触发，按源码查：读改写函数都要套 withTransaction
    const src = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
    for (const f of ['app/api/auth/wx-phone/route.ts', 'app/[lang]/start/page.tsx', 'app/app/route.ts', 'app/[lang]/u/[username]/page.tsx']) assert.match(src(f), /withTransaction\(\(\) => fs\.appendFileSync\(/, f);
});
await check('头像、二维码、资料在处理期间账户被注销：不再落盘', async () => {
    const id = add('slow-upload');
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
    const { saveAvatar } = await import('@/lib/avatars'), { saveWechatQr, saveProfileSections } = await import('@/lib/profile-sections'), { setAvatarStamp } = await import('@/lib/users');
    const uploads = [saveAvatar(id, png), saveWechatQr(id, png)];
    writeJson('users.json', readJson('users.json').map((u: { id: string }) => u.id === id ? { ...u, deletedAt: '2026-01-01T00:00:00.000Z' } : u));
    for (const r of await Promise.all(uploads)) assert.ok(r.error);
    saveProfileSections(id, { order: ['practice'], practice: { title: 'T' } });
    setAvatarStamp(id, 'x');
    assert.ok(!fs.existsSync(`data/avatars/${id}.webp`) && !fs.existsSync(`data/profile-qr/${id}.webp`));
    assert.ok(!fs.readFileSync('data/profile-sections.json', 'utf8').includes(id));
    assert.equal(findUserById(id)!.avatarUpdatedAt, undefined);
});

// ---- 5. 中途失败：见 verify-account-closing-recovery.mts ----

// ---- 6. 没配密钥 ----
await check('没配密钥：不开始注销，提示稍后再试，记错误日志，数据不动', async () => {
    const id = add('no-secret');
    db.prepare("INSERT INTO trial_balance(accountId,status,daysQuota,callsQuota,callsUsed,updatedAt) VALUES(?,'active',14,80,0,'x')").run(id);
    const secret = process.env.AWD_KEY_ENCRYPTION_SECRET;
    delete process.env.AWD_KEY_ENCRYPTION_SECRET;
    const { value, lines } = await quiet(() => deleteAccount(id, 'zh'));
    process.env.AWD_KEY_ENCRYPTION_SECRET = secret;
    assert.ok(!('deletedAt' in value) && !('blocked' in value) && /稍后/.test(value.message), JSON.stringify(value));
    assert.ok(lines.some(l => l.includes('AWD_KEY_ENCRYPTION_SECRET')));
    assert.equal(findUserById(id)?.username, 'no-secret');
    assert.ok(one('SELECT 1 FROM trial_balance WHERE accountId=?', id));
});

// ---- 7. 补清脚本要写明站点 ----
await check('补清脚本：没写站点、写错站点、数据是另一站的，都在备份前退出', () => {
    const id = add('old-closed');
    writeJson('users.json', readJson('users.json').map((u: { id: string }) => u.id === id ? { ...u, email: '', phone: undefined, deletedAt: '2026-01-02T00:00:00.000Z' } : u));
    const repo = path.join(import.meta.dirname, '..');
    const run = (...a: string[]) => { const r = spawnSync(path.join(repo, 'node_modules', '.bin', 'tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), path.join(repo, 'scripts', 'clean-closed-accounts.mts'), ...a], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
    const other = siteConfig.id === 'cn' ? 'intl' : 'cn';
    assert.equal(run('--apply').code, 2);
    assert.equal(run('--site', 'us', '--apply').code, 2);
    const wrong = run('--site', other, '--apply');
    assert.equal(wrong.code, 1, wrong.out);
    db.prepare("INSERT INTO trial_balance(accountId,status,daysQuota,callsQuota,callsUsed,region,updatedAt) VALUES('someone','active',14,80,0,?,'x')").run(other);
    const foreign = run('--site', siteConfig.id, '--apply');
    assert.equal(foreign.code, 1, foreign.out);
    assert.ok(!fs.existsSync('data/backups'));
    assert.equal(findUserById(id)?.username, 'old-closed');
    db.prepare("DELETE FROM trial_balance WHERE accountId='someone'").run();
    const right = run('--site', siteConfig.id, '--apply');
    assert.equal(right.code, 0, right.out);
    assert.match(findUserById(id)!.username, /^deleted-/);
});

// ---- 8. 联系方式日志 ----
const { POST: reconcile } = await import('@/app/api/admin/ai/reconcile/route');
const { NextRequest: Req } = await import('next/server');
await check('发送记录与登录失败记录：注销时清掉本人的，别人的和按 IP 的不动', async () => {
    const id = add('logged-user'), me = findUserById(id)!, now = Date.now();
    const shared = add('unverified-user');
    writeJson('users.json', readJson('users.json').map((u: { id: string }) => u.id === shared ? { ...u, email: 'someone-else@closing.test.local', emailVerifiedAt: undefined } : u));
    const sms = db.prepare("INSERT INTO sms_send_log(scene,phone,sentAt,ip) VALUES('login',?,?,'9.9.9.9')"), mail = db.prepare("INSERT INTO mail_send_log(scene,email,sentAt,ip) VALUES('login',?,?,'9.9.9.9')");
    const fail = db.prepare('INSERT INTO login_attempt(scope,key,failedAt) VALUES(?,?,?)');
    for (const p of [me.phone, '13800009999']) sms.run(p, now);
    for (const e of [me.email, 'someone-else@closing.test.local']) mail.run(e, now);
    for (const k of [me.phone, me.email, me.username, 'someone-else@closing.test.local']) fail.run('account', k, now);
    fail.run('ip', '9.9.9.9', now);
    await closed(id); await closed(shared);
    assert.deepEqual(db.prepare('SELECT phone FROM sms_send_log').all(), [{ phone: '13800009999' }]);
    assert.deepEqual(db.prepare('SELECT email FROM mail_send_log').all(), [{ email: 'someone-else@closing.test.local' }], '没验证过的邮箱可能是别人的，不按它删');
    assert.deepEqual(db.prepare('SELECT key FROM login_attempt ORDER BY key').all(), [{ key: '9.9.9.9' }, { key: 'someone-else@closing.test.local' }]);
});
await check('到期的发送记录与登录失败记录由每小时任务删除，没到期的保留', async () => {
    const now = Date.now();
    for (const t of ['sms_send_log', 'mail_send_log', 'login_attempt']) db.prepare(`DELETE FROM ${t}`).run();
    for (const [age, who] of [[25 * 3_600_000, 'old'], [60_000, 'new']] as const) {
        db.prepare("INSERT INTO sms_send_log(scene,phone,sentAt) VALUES('login',?,?)").run(who, now - age);
        db.prepare("INSERT INTO mail_send_log(scene,email,sentAt) VALUES('login',?,?)").run(who, now - age);
        db.prepare("INSERT INTO login_attempt(scope,key,failedAt) VALUES('account',?,?)").run(who, now - age);
    }
    await quiet(() => reconcile(new Req('http://localhost/x', { method: 'POST', headers: { 'x-awd-admin-token': 'synthetic-admin-token' } })));
    for (const [t, c] of [['sms_send_log', 'phone'], ['mail_send_log', 'email'], ['login_attempt', 'key']]) assert.deepEqual(db.prepare(`SELECT ${c} AS v FROM ${t}`).all(), [{ v: 'new' }], t);
});

await check('过期没用的验证码行由每小时任务删除；有效的、以及更早版本留下的不动', async () => {
    const since = Date.parse((one('SELECT appliedAt FROM schema_version WHERE version = 72') as { appliedAt: string }).appliedAt);
    for (const [t, c] of [['sms_code', 'phone'], ['mail_code', 'email']]) {
        db.prepare(`DELETE FROM ${t}`).run();
        for (const [who, at] of [['older', since - 1000], ['expired', since + 1], ['valid', Date.now() + 300_000]] as const) db.prepare(`INSERT INTO ${t}(scene,${c},codeHash,expiresAt) VALUES('login',?,'h',?)`).run(who, at);
    }
    await quiet(() => reconcile(new Req('http://localhost/x', { method: 'POST', headers: { 'x-awd-admin-token': 'synthetic-admin-token' } })));
    for (const [t, c] of [['sms_code', 'phone'], ['mail_code', 'email']]) assert.deepEqual(db.prepare(`SELECT ${c} AS v FROM ${t} ORDER BY v`).all(), [{ v: 'older' }, { v: 'valid' }], t);
    const { oldCodes } = await import('@/lib/contact-logs');
    assert.deepEqual(oldCodes(db, false), { sms_code: 1, mail_code: 1 });
    assert.deepEqual(oldCodes(db, false), { sms_code: 1, mail_code: 1 }, '只数不删');
    oldCodes(db, true);
    assert.deepEqual(oldCodes(db, false), { sms_code: 0, mail_code: 0 });
    assert.ok(one("SELECT 1 FROM sms_code WHERE phone='valid'"));
});

await check('AI 出境同意：注销后留作证明，满 3 年由定期清理删除；没满、没注销、登记了先不删的都不动', async () => {
    const { purgeOldConsents } = await import('@/lib/web-ai/consent');
    db.prepare('DELETE FROM web_ai_consent').run();
    const answer = (id: string, a: 'yes' | 'no', at: string, source = 'web') => db.prepare("INSERT INTO web_ai_consent(id,userId,answer,answeredAt,receivedAt,noticeVersion,source,kind) VALUES(?,?,?,?,?,'2026-10-29',?,'live')").run(crypto.randomUUID(), id, a, at, at, source);
    const ids: Record<string, string> = Object.fromEntries(['consent-now', 'consent-three', 'consent-almost', 'consent-active', 'consent-dispute', 'consent-unclear'].map(n => [n, add(n)]));
    ids['consent-nobody'] = 'no-such-account';
    for (const id of Object.values(ids)) answer(id, 'yes', '2026-12-01T00:00:00.000Z');
    // 同意、撤回的时间不影响起算：没注销的同意得再早也不删
    for (const id of [ids['consent-active'], ids['consent-now']]) { answer(id, 'yes', '2020-01-01T00:00:00.000Z'); answer(id, 'no', '2020-02-01T00:00:00.000Z'); }
    answer(ids['consent-three'], 'no', '2026-12-02T00:00:00.000Z', 'desktop');
    const left = () => (db.prepare('SELECT DISTINCT userId FROM web_ai_consent').all() as { userId: string }[]).map(r => Object.keys(ids).find(n => ids[n] === r.userId)).sort();
    const r = await deleteAccount(ids['consent-now'], 'zh');
    assert.ok('deletedAt' in r && r.notes.some(n => /同意记录.*3 年/.test(n)), JSON.stringify(r));
    const plainClose = await deleteAccount(add('consent-none'), 'zh');
    assert.ok('deletedAt' in plainClose && !plainClose.notes.some(n => /同意记录/.test(n)), '没有这项记录的人不提');
    for (const n of ['consent-three', 'consent-almost', 'consent-dispute', 'consent-unclear']) assert.ok('deletedAt' in await deleteAccount(ids[n]));
    const closedAt = (n: string, at: string) => fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: { id: string }) => u.id === ids[n] ? { ...u, deletedAt: at } : u)));
    const now = new Date('2030-03-01T12:00:00.000Z');
    closedAt('consent-now', '2030-03-01T00:00:00.000Z');
    closedAt('consent-three', '2027-03-01T12:00:00.000Z');
    closedAt('consent-almost', '2027-03-01T12:00:00.001Z');
    closedAt('consent-dispute', '2026-12-24T00:00:00.000Z');
    closedAt('consent-unclear', '0 not a time');
    const everyone = Object.keys(ids).sort();
    fs.writeFileSync('data/consent-hold.txt', '*\n');
    assert.equal(purgeOldConsents(now), 0);
    assert.deepEqual(left(), everyone, '写 * 就全部先不删');
    fs.rmSync('data/consent-hold.txt'); fs.mkdirSync('data/consent-hold.txt');
    assert.throws(() => purgeOldConsents(now));
    assert.deepEqual(left(), everyone, '名单读不到就不删');
    fs.rmdirSync('data/consent-hold.txt');
    for (const text of [`${ids['consent-dispute']}, ${ids['consent-three']}`, `${ids['consent-dispute']} 投诉处理中`, '＊']) {
        fs.writeFileSync('data/consent-hold.txt', text);
        assert.throws(() => purgeOldConsents(now), /not an account id/);
        assert.deepEqual(left(), everyone, '有一行看不懂就不删');
    }
    fs.writeFileSync('data/consent-hold.txt', `\uFEFF# 投诉处理中\r${ids['consent-dispute'].toUpperCase()} # 2026-12 投诉\r\n`);
    assert.equal(purgeOldConsents(now), 2, '一个账户的每一次回答都删');
    assert.deepEqual(left(), everyone.filter(n => n !== 'consent-three'));
    fs.rmSync('data/consent-hold.txt');
    assert.equal(purgeOldConsents(now), 1, '名单撤掉后照常删');
    // 闰年：从注销时间往后数三年
    closedAt('consent-almost', '2029-03-01T10:00:00.000Z');
    assert.equal(purgeOldConsents(new Date('2032-02-29T23:59:59.999Z')), 0);
    closedAt('consent-almost', '2028-02-29T10:00:00.000Z');
    assert.equal(purgeOldConsents(new Date('2031-02-28T23:59:59.999Z')), 0);
    for (const odd of ['0', '1', '待核对 1', '2020-01-01', '']) { closedAt('consent-unclear', odd); assert.equal(purgeOldConsents(new Date('2031-01-01T00:00:00.000Z')), 0, `看不懂的注销时间：${odd}`); }
    assert.deepEqual(left(), ['consent-active', 'consent-almost', 'consent-nobody', 'consent-now', 'consent-unclear']);
    closedAt('consent-almost', new Date(Date.now() - 4 * 365 * 86_400_000).toISOString());
    const { value: cron } = await quiet(() => reconcile(new Req('http://localhost/x', { method: 'POST', headers: { 'x-awd-admin-token': 'synthetic-admin-token' } })));
    const body = await cron.json();
    assert.equal(body.oldConsents, 1, '挂在现有的定期清理上');
    assert.deepEqual(left(), ['consent-active', 'consent-nobody', 'consent-now', 'consent-unclear'], '没有可用注销时间的留着待人工核对');
});

await check('到期清理不只靠每小时任务：站点进程自己也会清', () => {
    const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'instrumentation.ts'), 'utf8');
    assert.match(src, /setInterval\([\s\S]*finishClosings\(\)/);
    assert.match(src, /setInterval\([\s\S]*purgeContactLogs\([\s\S]*60_000/);
    assert.match(src, /setInterval\([\s\S]*purgeOldConsents\([\s\S]*60_000/);
});

await check('还没开始就失败：网页接口与手机走的内部接口都记错误日志，界面明确说还没有注销成功', async () => {
    const name = 'unfinished', id = add(name);
    const { createSession } = await import('@/lib/sessions');
    const { POST: byWeb } = await import('@/app/api/auth/delete/route'), { POST: byPhone } = await import('@/app/api/internal/account/route');
    process.env.AWD_MOBILE_BILLING_SECRET = 'synthetic-billing-secret';
    const { token } = createSession(id);
    const web = () => byWeb(new Req('http://localhost/x', { method: 'POST', headers: { cookie: `awd_session=${token}` }, body: JSON.stringify({ confirmUsername: name, lang: 'zh' }) }));
    const phone = () => byPhone(new Req('http://localhost/x', { method: 'POST', headers: { 'x-internal-secret': 'synthetic-billing-secret' }, body: JSON.stringify({ action: 'delete-account', accountId: id }) }));
    db.exec("CREATE TRIGGER boom BEFORE INSERT ON account_closing BEGIN SELECT RAISE(ABORT,'boom'); END");
    try {
        for (const send of [web, phone]) {
            const { value: r, lines } = await quiet(send);
            assert.ok(r.status >= 500, String(r.status));
            const body = await r.json();
            if (send === web) { assert.equal(body.error, 'incomplete'); assert.match(body.message, /还没有注销成功，请再试一次/); }
            const line = lines.find(l => l.includes('account closing did not start'));
            assert.ok(line && line.includes(id) && line.includes('SQLITE_CONSTRAINT'), `缺错误日志：${lines.join(' / ')}`);
            for (const personal of [name, findUserById(id)!.email, findUserById(id)!.phone!]) assert.ok(!line!.includes(personal), '日志里只写编号');
        }
    } finally { db.exec('DROP TRIGGER boom'); }
    assert.equal(findUserById(id)!.username, name, '账户原样还在');
    assert.equal((await web()).status, 200);
    const ui = fs.readFileSync(path.join(import.meta.dirname, '..', 'app/[lang]/account/DangerZoneSection.tsx'), 'utf8');
    assert.match(ui, /data\.message && data\.error !== 'incomplete'/, '走各语种词典，不当成「不能自助注销」显示');
    const dict = (l: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'dictionaries', `${l}.json`), 'utf8')).accountPage.dangerFailed as string;
    assert.match(ui, /cleaning \? t\.dangerClosedTitle/);
    assert.equal(dict('zh'), '还没有注销成功，请再试一次。');
    assert.equal(dict('en'), 'Your account has not been deleted yet. Please try again.');
});

console.log(failures.length ? `失败 ${failures.length} 项：\n- ${failures.join('\n- ')}` : `全部通过：${passed} 项`);
process.exit(failures.length ? 1 : 0);
