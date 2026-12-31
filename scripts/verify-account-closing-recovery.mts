// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 注销一旦开始就一定做完：提交的那一刻账户即关闭，剩下的由站点进程接着做（lib/account-closing.ts）。
 * 逐个在每一次写入处「断电」，再启动，最后结果都要与没断过的一样。合成数据，不联网，空目录，两站各跑一次。
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
Object.assign(process.env, { AWD_KEY_ENCRYPTION_SECRET: 'synthetic-test-secret', AWD_ADMIN_TOKEN: 'synthetic-admin-token', OPENROUTER_PROVISIONING_KEY: 'synthetic', AWD_COST_ALERT_EMAIL: 'ops@closing.test.local' });
const disabled: string[] = [];
let openrouterUp = true;
globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('/keys/')) { if (!openrouterUp) throw new Error('offline'); disabled.push(u.split('/').pop()!); return Response.json({ data: { hash: 'h', disabled: true, limit: 0, usage: 0 } }); }
    throw new Error('offline');
}) as typeof fetch;
const { fakeMail } = await import('./fake-mail.mjs');
const { mails, leaks } = await fakeMail();
fs.mkdirSync('data', { recursive: true });
const writeJson = (f: string, v: unknown) => fs.writeFileSync(`data/${f}`, JSON.stringify(v));
const readJson = (f: string) => JSON.parse(fs.readFileSync(`data/${f}`, 'utf8'));
writeJson('users.json', []);

const { getDb, withTransaction } = await import('@/lib/db');
const { deleteAccount, tombstoneUserId, deletedDisplayName } = await import('@/lib/account-deletion');
const { finishClosings } = await import('@/lib/account-closing');
const { findUserById, createUser, findUserByAccount } = await import('@/lib/users');
const { createSession, getUserByToken } = await import('@/lib/sessions');
const { siteConfig } = await import('@/lib/site-config');
const { setWalletFallback } = await import('@/lib/subscription');
const { createOrder, getOrder } = await import('@/lib/orders');
const { settleOrderPaid } = await import('@/lib/wallet');
const { getAdapterForChannel } = await import('@/lib/payments');
const db = getDb();
let seq = 0, passed = 0;
const failures: string[] = [];
const add = (name: string) => {
    const id = crypto.randomUUID();
    writeJson('users.json', [...readJson('users.json'), { id, username: name, email: `${name}@closing.test.local`, emailVerifiedAt: '2026-01-01T00:00:00.000Z',
        phone: `13900007${String(++seq).padStart(3, '0')}`, passwordHash: '', displayName: `${name}-real`, createdAt: '2026-01-01T00:00:00.000Z' }]);
    return id;
};
const pending = () => (db.prepare('SELECT COUNT(*) n FROM account_closing').get() as { n: number }).n;
const quiet = async <T,>(fn: () => Promise<T> | T) => { const e = console.error, w = console.warn; const lines: string[] = []; console.error = console.warn = (...a) => { lines.push(a.join(' ')); }; try { return { value: await fn(), lines }; } finally { console.error = e; console.warn = w; } };
async function check(name: string, fn: () => Promise<void> | void) {
    try { await fn(); passed++; console.log('  PASS', name); } catch (e) { failures.push(name); console.log('  FAIL', name, '\n      ', e instanceof Error ? (e.stack ?? e.message).split('\n').slice(0, 9).join('\n       ') : e); }
}
const breakRename = (file: string) => { const real = fs.renameSync; fs.renameSync = ((f: string, t: string) => { if (String(t).endsWith(file)) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); return real(f, t); }) as typeof fs.renameSync; return () => { fs.renameSync = real; }; };
const placesWith = (text: string) => [
    ...(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(t => t.name).filter(t => JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all()).includes(text)),
    ...fs.readdirSync('data').filter(f => /\.jsonl?$/.test(f) && fs.readFileSync(`data/${f}`, 'utf8').includes(text))];

// ---- A：清理中途失败后，不能再写入，也不会卡成永久冲突 ----
await check('A 资料文件写失败：账户立即关闭，不能再改偏好；后台接着做完', async () => {
    const id = add('case-a'), { token } = createSession(id);
    setWalletFallback(id, true);
    writeJson('profile-sections.json', { [id]: { order: [], practice: { title: 'case-a-title' } } });
    const restore = breakRename('profile-sections.json');
    const { value: r } = await quiet(() => deleteAccount(id, 'zh'));
    assert.ok('deletedAt' in r && r.cleaning === true, JSON.stringify(r));
    assert.equal(getUserByToken(token), undefined);
    assert.equal(findUserByAccount('case-a'), undefined);
    assert.equal(findUserById(id)!.displayName, deletedDisplayName(), '还没改写 users.json，也已按注销显示');
    assert.throws(() => setWalletFallback(id, false), /account_closed/);
    await quiet(() => finishClosings());
    assert.equal(pending(), 1);
    restore();
    await finishClosings();
    assert.equal(pending(), 0);
    for (const t of ['case-a', 'case-a-title', findUserById(id)!.phone ?? '139-none']) assert.deepEqual(placesWith(t), [], t);
});

// ---- B：最后阶段的 SQL 失败，旧用户名仍被保留 ----
await check('B 收尾时数据库出错：旧用户名不会放出来，之后能做完', async () => {
    const id = add('case-b');
    db.exec("CREATE TRIGGER boom BEFORE DELETE ON account_closing BEGIN SELECT RAISE(ABORT,'boom'); END");
    const { value: r } = await quiet(() => deleteAccount(id));
    assert.ok('deletedAt' in r && r.cleaning);
    const again = () => createUser({ username: 'Case-B', email: `${crypto.randomUUID()}@closing.test.local`, password: 'test-password-only', displayName: 'N' });
    assert.equal((await again()).error, 'username_taken');
    db.exec('DROP TRIGGER boom');
    await finishClosings();
    assert.equal(pending(), 0);
    assert.equal((await again()).error, 'username_taken');
});

await check('B 提交之后连收尾记录都读不出来：仍按「已关闭、正在清理」答复，之后能做完', async () => {
    const id = add('case-b2');
    const prepare = Database.prototype.prepare;
    Database.prototype.prepare = function (this: Database.Database, sql: string) { if (/FROM account_closing WHERE userId/.test(sql)) throw Object.assign(new Error('busy'), { code: 'SQLITE_BUSY' }); return prepare.call(this, sql); } as typeof Database.prototype.prepare;
    let r;
    try { r = (await quiet(() => deleteAccount(id))).value; } finally { Database.prototype.prepare = prepare; }
    assert.ok('deletedAt' in r && r.cleaning);
    await finishClosings();
    assert.equal(pending(), 0);
});

// ---- C：会话文件清理失败 ----
await check('C 会话文件写失败：提示是「已关闭、正在清理」，后台删完会话', async () => {
    const id = add('case-c'), { token } = createSession(id);
    const { POST } = await import('@/app/api/auth/delete/route'), { NextRequest } = await import('next/server');
    const restore = breakRename('sessions.json');
    const { value: res } = await quiet(() => POST(new NextRequest('http://localhost/x', { method: 'POST', headers: { cookie: `awd_session=${token}` }, body: JSON.stringify({ confirmUsername: 'case-c', lang: 'zh' }) })));
    restore();
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.cleaning, true);
    assert.equal(body.message, '账户已关闭，剩余资料正在清理，几分钟内完成，不用再操作。');
    assert.ok(!body.notes.some((n: string) => /清理|已删除或匿名化/.test(n)), '没清完就不能说已删除');
    assert.ok(fs.readFileSync('data/sessions.json', 'utf8').includes(id));
    await finishClosings();
    assert.ok(!fs.readFileSync('data/sessions.json', 'utf8').includes(id));
});

// ---- D：外部查询回来时账户已注销 ----
await check('D 等外部查价时账户注销了：不写回旧编号，转人工核对', async () => {
    const id = add('case-d');
    const { encryptKeyMaterial } = await import('@/lib/openrouter-keys');
    const gens = await import('@/lib/platform-ai/or-generations');
    const { withQuotaLock } = await import('@/lib/ai-quota');
    const keyId = db.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,encKey,settledUsageUsd,usageReadAt) VALUES(?,'hash-d',10,'2026-01-01T00:00:00.000Z',?,0,'2026-01-01T00:00:00.000Z')").run(id, encryptKeyMaterial('sk-synthetic')).lastInsertRowid;
    db.prepare("INSERT INTO or_generation(genId,userId,orKeyId,turnTag,state,reportedAt) VALUES('gen-d',?,?,'t','pending',?)").run(id, keyId, new Date(Date.now() - 16 * 60_000).toISOString());
    let release = () => {};
    const gate = new Promise<void>(r => { release = r; });
    gens.__setGenerationFetchForTests((async () => { await gate; return Response.json({ data: { total_cost: 0.5, created_at: new Date().toISOString() } }); }) as typeof fetch);
    const mgmt = globalThis.fetch;
    globalThis.fetch = (async (u: string, i?: RequestInit) => String(u).includes('/keys/hash-d') && (i?.method ?? 'GET') === 'GET' ? Response.json({ data: { hash: 'hash-d', usage: 5, limit: 10, disabled: false } }) : mgmt(u, i)) as typeof fetch;
    const settling = withQuotaLock(id, () => gens.settlePendingGenerationsLocked(id));
    await new Promise(r => setTimeout(r, 20));
    assert.ok('deletedAt' in await deleteAccount(id));
    release();
    const { value: out } = await quiet(() => settling);
    globalThis.fetch = mgmt; gens.__setGenerationFetchForTests(null);
    assert.equal(out.settled, 0);
    assert.deepEqual(placesWith(id).filter(t => !['users.json', 'sign_in_change'].includes(t)), [], '旧编号不应再出现');
    assert.equal((db.prepare("SELECT state FROM or_generation WHERE genId='gen-d'").get() as { state: string }).state, 'rejected');
    assert.ok(db.prepare("SELECT 1 FROM closed_account_review WHERE kind='usage' AND detail LIKE ?").get(`%${tombstoneUserId(id)}%`));
});
const { spendCredits } = await import('@/lib/credits');
const { addAiCharge, dec } = await import('@/lib/ai-carry');
const spend = (id: string) => withTransaction(d => spendCredits(d, { userId: id, amountCents: 1, ledgerKind: 'service_spend' }));
await check('D 任何扣费在落账前都会重查账户', async () => {
    const id = add('case-d2');
    await deleteAccount(id);
    assert.throws(() => spend(id), /account_closed/);
    assert.throws(() => withTransaction(d => addAiCharge(d, id, dec(1))), /account_closed/);
});

// ---- E：先收到退款、再撤销退款 ----
if (siteConfig.currency === 'CNY') await check('E 苹果新交易先退款、后撤销退款：转人工；再退款则自动结掉', async () => {
    const apple = await import('@/lib/appstore-subscription'), { appstoreEnv } = await import('@/lib/payments/appstore-adapter');
    const id = add('case-e'), now = Date.now(), token = apple.appstoreAccountToken(id);
    await deleteAccount(id);
    const send = (over: object, reversed = false) => quiet(() => apple.applyAppstoreSubscription({ transactionId: 'e-1', originalTransactionId: 'e-0', appAccountToken: token, purchaseDate: now - 1000, expiresDate: now + 86_400_000,
        productId: apple.APPSTORE_PRO_MONTHLY, environment: appstoreEnv(), type: 'Auto-Renewable Subscription', inAppOwnershipType: 'PURCHASED', ...over } as never, undefined, undefined, reversed));
    const open = () => (db.prepare("SELECT COUNT(*) n FROM closed_account_review WHERE ref='apple:e-1' AND handledAt IS NULL").get() as { n: number }).n;
    await send({ signedDate: now, revocationDate: now }); assert.equal(open(), 0);
    await send({ signedDate: now + 1 }, true); assert.equal(open(), 1);
    await send({ signedDate: now + 1 }, true); assert.equal(open(), 1, '重复通知不重复建单');
    await send({ signedDate: now + 2, revocationDate: now }); assert.equal(open(), 0, '钱已退，不用人再处理');
    await send({ signedDate: now + 3 }, true); assert.equal(open(), 1, '又撤销退款，重新打开');
});

// ---- 每一次写入处断电 ----
const channel = siteConfig.paymentChannel, adapter = getAdapterForChannel(channel)!;
const realAdapter = { isConfigured: adapter.isConfigured, cancelCharge: adapter.cancelCharge };
adapter.isConfigured = () => true;
adapter.cancelCharge = async () => {};
/** 从第 at 次写入起，所有写入都失败，直到「重启」。返回这期间一共写了多少次。 */
const realRun = Database.prototype.prepare;
function powerCut(at: number) {
    let n = 0;
    const real = { rename: fs.renameSync, rm: fs.rmSync, write: fs.writeFileSync };
    const hit = () => { if (++n >= at) throw Object.assign(new Error('power cut'), { code: 'POWER' }); };
    fs.renameSync = ((...a: Parameters<typeof fs.renameSync>) => { hit(); return real.rename(...a); }) as typeof fs.renameSync;
    fs.rmSync = ((f: string, o?: fs.RmOptions) => { hit(); return real.rm(f, o); }) as typeof fs.rmSync;
    fs.writeFileSync = ((...a: Parameters<typeof fs.writeFileSync>) => { hit(); return real.write(...a); }) as typeof fs.writeFileSync;
    Database.prototype.prepare = function (this: Database.Database, sql: string) {
        const s = realRun.call(this, sql);
        if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) { const run = s.run.bind(s); s.run = ((...a: unknown[]) => { hit(); return (run as (...x: unknown[]) => unknown)(...a); }) as typeof s.run; }
        return s;
    } as typeof Database.prototype.prepare;
    return () => { fs.renameSync = real.rename; fs.rmSync = real.rm; fs.writeFileSync = real.write; Database.prototype.prepare = realRun; return n; };
}
let round = 0;
/** 建一个样样都有的账户，注销（在第 at 次写入处断电），重启后做完，返回去掉随机量的最终状态。 */
async function closeWithCut(at: number) {
    const name = `cut-${++round}-x`, id = add(name), tomb = tombstoneUserId(id), me = findUserById(id)!;
    const secrets = [name, me.phone!, me.email, `${name}-title`];
    createSession(id); setWalletFallback(id, true);
    writeJson('profile-sections.json', { [id]: { order: [], practice: { title: `${name}-title` } } });
    writeJson('quiz-results.json', [{ userId: id, typeId: 'x', dims: [1, 2, 3], at: 'x' }]);
    writeJson('skills.json', [{ id: 's', authorId: id, priceCents: 5 }]);
    writeJson('plugins.json', [{ id: 'p', authorId: id, author: name, priceCents: 5, version: '1' }]);
    writeJson('pack-drafts.json', [{ token: 't', id: 'cut-draft', version: '1.0.0', authorId: id }]);
    fs.mkdirSync('data/pack-submissions/cut-draft/1.0.0', { recursive: true });
    fs.writeFileSync('data/start-refs.jsonl', JSON.stringify({ ref: `u-${name}` }) + '\n');
    fs.writeFileSync('data/failed-submissions.jsonl', JSON.stringify({ userId: id }) + '\n');
    db.prepare("INSERT INTO trial_balance(accountId,status,daysQuota,callsQuota,callsUsed,updatedAt) VALUES(?,'active',1,1,0,'x')").run(id);
    db.prepare("INSERT INTO sms_send_log(scene,phone,sentAt) VALUES('login',?,1)").run(me.phone);
    db.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt) VALUES(?,?,1,'x')").run(id, `hash-${round}`);
    createOrder({ id: name.toUpperCase(), outTradeNo: `NO${round}`, description: 'x', amount: 100, status: 'pending', userId: id, kind: 'recharge', channel, currency: siteConfig.currency });
    const restart = powerCut(at);
    const { value: r } = await quiet(async () => { try { return await deleteAccount(id); } catch { return 'threw' as const; } });
    const writes = restart();
    const started = !!findUserById(id)!.deletedAt;
    if (!started) {
        assert.equal(r, 'threw', `第 ${at} 次写入`);
        assert.equal(findUserById(id)!.username, name, '没开始就失败：账户原样还在');
        assert.ok('deletedAt' in await deleteAccount(id));
    } else assert.notEqual(r, 'threw', `第 ${at} 次写入：已经开始就不能报「还没有注销成功」`);
    await quiet(() => finishClosings());
    assert.equal(pending(), 0, `第 ${at} 次写入后重启没做完`);
    for (const s of secrets) assert.deepEqual(placesWith(s).filter(t => t !== 'orders' || s !== name), [], `第 ${at} 次写入：${s}`);
    assert.deepEqual(placesWith(id).filter(t => !['users.json', 'skills.json', 'plugins.json', 'sign_in_change'].includes(t)), []);
    assert.equal(getOrder(`NO${round}`)!.status, 'closed');
    assert.ok(disabled.includes(`hash-${round}`));
    assert.ok(!fs.existsSync('data/pack-submissions/cut-draft/1.0.0'));
    const user = readJson('users.json').find((u: { id: string }) => u.id === id);
    const state = JSON.stringify({ user, skills: readJson('skills.json'), plugins: readJson('plugins.json'), pref: db.prepare('SELECT * FROM subscription_preferences WHERE userId=?').all(tomb),
        keys: db.prepare('SELECT userId,encKey,disabledAt IS NOT NULL AS off FROM openrouter_keys WHERE userId=?').all(tomb), audit: db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action='account_deleted' AND detail LIKE ?").get(`%${tomb}%`) })
        .replaceAll(id, 'ID').replaceAll(tomb, 'TOMB').replace(/deleted-[0-9a-f]{12}/g, 'ANON').replace(/"deletedAt":"[^"]+"/g, '"deletedAt":"T"');
    return { writes, state, started };
}
await check('在每一次写入处断电再启动，最后结果都与没断过的一样', async () => {
    const clean = await closeWithCut(Infinity);
    assert.ok(clean.writes > 60, String(clean.writes));
    let before = 0, after = 0;
    for (let at = 1; at <= clean.writes; at++) {
        const cut = await closeWithCut(at);
        if (cut.started) after++; else before++;
        assert.equal(cut.state, clean.state, `第 ${at} 次写入处断电`);
    }
    assert.ok(before > 20 && after > 10, `${before} / ${after}`);
    console.log(`       共 ${clean.writes} 个断点：${before} 个在开始之前（账户原样还在），${after} 个在开始之后（后台做完）`);
});
Object.assign(adapter, realAdapter);

// ---- 对外动作 ----
await check('注销期间新发的 AI Key：后台停掉；停不掉就一直留着收尾记录', async () => {
    const id = add('late-key'); createSession(id);
    const restore = breakRename('sessions.json');
    await quiet(() => deleteAccount(id)); restore();
    db.prepare("INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,encKey) VALUES(?,'hash-late',1,'x','enc')").run(id);
    openrouterUp = false;
    await quiet(() => finishClosings());
    assert.equal(pending(), 1);
    assert.ok(!/closing\.test\.local|1390000|late-key/.test(JSON.stringify(db.prepare('SELECT * FROM account_closing').all())), '本地都清完了，手机号、邮箱、旧用户名就先删，不等对外动作');
    openrouterUp = true;
    await finishClosings();
    assert.equal(pending(), 0);
    assert.ok(disabled.includes('hash-late'));
    assert.deepEqual(db.prepare("SELECT userId, encKey FROM openrouter_keys WHERE orKeyHash='hash-late'").get(), { userId: tombstoneUserId(id), encKey: null });
});
await check('手机号被本人重新注册：后台重做时不碰新账户', async () => {
    const id = add('reuse-old'), phone = findUserById(id)!.phone!;
    const restore = breakRename('profile-sections.json');
    writeJson('profile-sections.json', { [id]: {} });
    await quiet(() => deleteAccount(id)); restore();
    const { findOrCreateByPhone } = await import('@/lib/users');
    assert.ok(findOrCreateByPhone(phone).created, '马上就能用原手机号重新注册');
    db.prepare("INSERT INTO sms_code(scene,phone,codeHash,expiresAt) VALUES('login',?,'h',1)").run(phone);
    await finishClosings();
    assert.equal(pending(), 0);
    assert.ok(db.prepare('SELECT 1 FROM sms_code WHERE phone=?').get(phone));
});

// ---- F：大文件不占数据库锁 ----
await check('F 审核通过复制资源包、作废旧草稿时，不占着数据库锁', async () => {
    const packs = await import('@/lib/packs-store');
    process.env.AWD_PLUGIN_SIGNING_KEY = String(crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }));
    const locked: string[] = [];
    const real = { copy: fs.copyFileSync, rm: fs.rmSync };
    fs.copyFileSync = ((...a: Parameters<typeof fs.copyFileSync>) => { if (db.inTransaction) locked.push('copy'); return real.copy(...a); }) as typeof fs.copyFileSync;
    fs.rmSync = ((f: string, o?: fs.RmOptions) => { if (db.inTransaction && o?.recursive) locked.push(`rm ${f}`); return real.rm(f, o); }) as typeof fs.rmSync;
    try {
        const component = { name: 'c', archive: 'a.tar.gz', platforms: ['*'], unpackDir: 'd', size: 3, sha256: 'a'.repeat(64) };
        const manifest = { schema: 1, id: 'big-pack', version: '1.0.0', minAppVersion: '0.1.0', engineApi: 1, components: [component] };
        fs.mkdirSync('data/pack-submissions/big-pack/1.0.0', { recursive: true });
        fs.writeFileSync('data/pack-submissions/big-pack/1.0.0/a.tar.gz', 'abc');
        writeJson('packs.json', [{ id: 'big-pack', version: '1.0.0', author: 'x', authorId: 'x', note: '', manifest, components: [], status: 'pending', submittedAt: 'x', updatedAt: 'x' }]);
        fs.mkdirSync('data/pack-publish/big-pack/1.0.0', { recursive: true });
        fs.writeFileSync('data/pack-publish/big-pack/1.0.0/stale', 'old');
        assert.deepEqual(packs.approvePack('big-pack', '1.0.0'), { ok: true });
        assert.deepEqual(fs.readdirSync('data/pack-publish/big-pack/1.0.0').sort(), ['a.tar.gz', 'manifest.json', 'manifest.json.sig']);
        assert.deepEqual(fs.readdirSync('data/pack-publish/big-pack'), ['1.0.0'], '不留临时目录');
        assert.equal(packs.getPack('big-pack', '1.0.0')!.status, 'approved');
        const draft = { ...manifest, id: 'draft-pack' };
        const first = packs.createPackDraft(draft, { id: 'u', username: 'u' });
        assert.ok(first.draft, JSON.stringify(first));
        fs.writeFileSync('data/pack-submissions/draft-pack/1.0.0/a.tar.gz', 'half');
        assert.ok(packs.createPackDraft(draft, { id: 'u', username: 'u' }).draft);
        assert.deepEqual(fs.readdirSync('data/pack-submissions/draft-pack/1.0.0'), [], '旧的半成品作废');
        assert.deepEqual(fs.readdirSync('data/pack-submissions/draft-pack'), ['1.0.0']);
        fs.rmSync('data/pack-submissions/big-pack/1.0.0/a.tar.gz');
        assert.deepEqual(packs.approvePack('big-pack', '1.0.0'), { ok: false, reason: 'archive_missing' });
        assert.ok(fs.existsSync('data/pack-publish/big-pack/1.0.0/a.tar.gz'), '失败不动已有的发布件');
        writeJson('pack-drafts.json', [{ token: 't', id: 'mine-draft', version: '1.0.0', authorId: add('packer') }]);
        fs.mkdirSync('data/pack-submissions/mine-draft/1.0.0', { recursive: true });
        await deleteAccount(readJson('pack-drafts.json')[0].authorId);
        assert.ok(!fs.existsSync('data/pack-submissions/mine-draft/1.0.0'));
    } finally { fs.copyFileSync = real.copy; fs.rmSync = real.rm; }
    assert.deepEqual(locked, []);
});

// ---- 告警与清单 ----
await check('收尾超过 24 小时没做完：发告警邮件，一天一封，不含个人信息', async () => {
    const id = add('stuck'); createSession(id);
    const restore = breakRename('sessions.json');
    await quiet(() => deleteAccount(id));
    mails.length = 0;
    const { lines } = await quiet(() => finishClosings());
    assert.ok(lines.some(l => l.includes(id) && l.includes('sessions')), lines.join('/'));
    assert.equal(mails.filter(m => m.subject.includes('24 小时')).length, 0);
    db.prepare('UPDATE account_closing SET startedAt=?').run(new Date(Date.now() - 25 * 3_600_000).toISOString());
    await quiet(() => finishClosings()); await quiet(() => finishClosings());
    const sent = mails.filter(m => m.subject.includes('24 小时')).map(m => JSON.stringify(m));
    assert.equal(sent.length, 1);
    assert.ok(sent[0].includes('ops@closing.test.local') && sent[0].includes(id));
    for (const l of [...sent, ...lines]) assert.ok(!/stuck@|13900007|"stuck/.test(l));
    restore(); await finishClosings(); assert.equal(pending(), 0);
});
await check('注销后的付款：发告警邮件，后台清单可标已处理', async () => {
    const id = add('payer');
    createOrder({ id: 'PAY1', outTradeNo: 'PAY1', description: 'x', amount: 250, status: 'pending', userId: id, kind: 'recharge', channel: 'wxvp', currency: siteConfig.currency });
    await deleteAccount(id);
    await quiet(() => settleOrderPaid('PAY1', { transactionId: 'T-PAY1' }));
    mails.length = 0;
    await quiet(() => finishClosings()); await quiet(() => finishClosings());
    const sent = mails.filter(m => m.text.includes('PAY1')).map(m => JSON.stringify(m));
    assert.equal(sent.length, 1);
    assert.ok(!sent[0].includes('payer') && !sent[0].includes('13900007'));
    const { newSession } = await import('@/lib/admin');
    const { GET, POST } = await import('@/app/api/admin/closed-payments/route'), { NextRequest } = await import('next/server');
    const req = (cookie: string, body?: object) => new NextRequest('http://localhost/x', { method: body ? 'POST' : 'GET', headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal((await GET(req(''))).status, 401);
    assert.equal((await POST(req('', { id: 1 }))).status, 401);
    const admin = `awd_admin=${newSession('full')}`;
    const list = async () => (await (await GET(req(admin))).json()).items as { id: number; ref: string; handledAt: string | null; detail: Record<string, unknown> }[];
    const item = (await list()).find(i => i.ref === 'order:PAY1')!;
    assert.equal(item.handledAt, null);
    assert.equal(item.detail.amountCents, 250);
    assert.equal((await POST(req(admin, { id: item.id, note: '已退款' }))).status, 200);
    assert.ok((await list()).find(i => i.id === item.id)!.handledAt);
    assert.equal((await POST(req(admin, { id: 999999 }))).status, 404);
});

assert.deepEqual(leaks, []);
console.log(failures.length ? `失败 ${failures.length} 项：\n- ${failures.join('\n- ')}` : `全部通过：${passed} 项`);
process.exit(failures.length ? 1 : 0);
