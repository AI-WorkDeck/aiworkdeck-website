// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 注销收尾不误删、不漏清：不碰别的账户刚建的草稿；读不到的资料不当成已清完；
 * 注销前后才签发的 AI Key 都会在远端停掉。合成数据，不联网，空目录，两站各跑一次。
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';

assert.ok(!fs.existsSync('package.json'), 'Run in an isolated directory');
Object.assign(process.env, { AWD_KEY_ENCRYPTION_SECRET: 'synthetic-test-secret', OPENROUTER_PROVISIONING_KEY: 'synthetic', AWD_SIGN_IN_CHANGE_READERS: 'cloud' });
globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
fs.mkdirSync('data', { recursive: true });
const writeJson = (f: string, v: unknown) => fs.writeFileSync(`data/${f}`, JSON.stringify(v));
const readJson = (f: string) => JSON.parse(fs.readFileSync(`data/${f}`, 'utf8'));
writeJson('users.json', []);

const { getDb, withTransaction } = await import('@/lib/db');
const { deleteAccount, tombstoneUserId } = await import('@/lib/account-deletion');
const { finishClosings } = await import('@/lib/account-closing');
const { findUserById } = await import('@/lib/users');
const { createPackDraft, finalizePack } = await import('@/lib/packs-store');
const { queueKeyReplacement, encryptKeyMaterial } = await import('@/lib/openrouter-keys');
const { finishKeyReplacements } = await import('@/lib/openrouter-rotation');
const { noteReader, purgeSignInChanges } = await import('@/lib/sign-in-changes');
const { grantCredits } = await import('@/lib/credits');
const { syncAiQuota } = await import('@/lib/ai-quota');
const { __setFetchForTests } = await import('@/lib/openrouter-mgmt');
const { SITE_ID } = await import('@/lib/site-config');
const db = getDb();

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<void> | void) {
    try { await fn(); passed++; console.log('  PASS', name); }
    catch (e) { failures.push(name); console.log('  FAIL', name, '\n      ', e instanceof Error ? (e.stack ?? e.message).split('\n').slice(0, 9).join('\n       ') : e); }
}
const logs: string[] = [];
const quiet = async <T,>(fn: () => Promise<T> | T) => { const e = console.error; console.error = (...a) => { logs.push(a.join(' ')); }; try { return await fn(); } finally { console.error = e; } };
const add = (name: string) => {
    const id = crypto.randomUUID();
    writeJson('users.json', [...readJson('users.json'), { id, username: name, email: `${name}@races.test.local`, passwordHash: '', displayName: name, createdAt: '2026-01-01T00:00:00.000Z' }]);
    return id;
};
const closing = (id: string) => db.prepare('SELECT * FROM account_closing WHERE userId = ?').get(id) as { material: string | null; lastError: string | null } | undefined;
const files = (dir: string): string[] => fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter(f => fs.statSync(`${dir}/${f}`).isFile()) : [];

// ---- 1. 草稿目录 ----
const manifest = (id: string) => ({ schema: 1, id, version: '1.0.0', minAppVersion: '0.1.0', engineApi: 1, components: [{ name: 'c', archive: 'a.tar.gz', platforms: ['*'], unpackDir: 'd', size: 3, sha256: 'a'.repeat(64) }] });
const dirOf = (pack: string) => `data/pack-submissions/${pack}/1.0.0`;
const draftFor = (pack: string, owner: string, content: string) => {
    const r = createPackDraft(manifest(pack), { id: owner, username: 'author' });
    assert.ok(r.draft, JSON.stringify(r));
    fs.writeFileSync(`${dirOf(pack)}/a.tar.gz`, content);
    return r.draft!.token;
};
const expire = (pack: string) => writeJson('pack-drafts.json', readJson('pack-drafts.json').map((d: { id: string }) => d.id === pack ? { ...d, createdAt: '2020-01-01T00:00:00.000Z' } : d));

await check('草稿：清理正要删目录时，别人接手了同一个过期编号，别人的文件不受影响', async () => {
    const a = add('draft-a'), b = add('draft-b');
    draftFor('reused', a, 'OLD');
    expire('reused');
    const rm = fs.rmSync;
    let taken = false;
    fs.rmSync = ((f: string, o: fs.RmOptions) => {
        if (!taken && String(f).includes('pack-submissions')) { taken = true; assert.equal(db.inTransaction, false, '大目录不在数据库锁里删'); draftFor('reused', b, 'NEW'); }
        return rm(f, o);
    }) as typeof fs.rmSync;
    try { await deleteAccount(a); } finally { fs.rmSync = rm; }
    assert.ok(taken);
    assert.equal(fs.readFileSync(`${dirOf('reused')}/a.tar.gz`, 'utf8'), 'NEW');
    assert.deepEqual(readJson('pack-drafts.json').map((d: { authorId: string }) => d.authorId), [b]);
    assert.deepEqual(files('data/pack-submissions'), ['reused/1.0.0/a.tar.gz'], '注销账户的草稿文件都删掉了');
});
await check('草稿：清单已改、目录没删成，下一轮接着删，不会丢了线索', async () => {
    const a = add('draft-c');
    draftFor('stuck', a, 'PRIVATE');
    const rm = fs.rmSync;
    fs.rmSync = ((f: string, o: fs.RmOptions) => { if (String(f).includes('pack-submissions')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rm(f, o); }) as typeof fs.rmSync;
    let r;
    try { r = await quiet(() => deleteAccount(a)); } finally { fs.rmSync = rm; }
    assert.ok('deletedAt' in r && r.cleaning);
    assert.ok(files('data/pack-submissions').some(f => fs.readFileSync(`data/pack-submissions/${f}`, 'utf8') === 'PRIVATE'));
    await finishClosings();
    assert.equal(closing(a), undefined);
    assert.ok(!files('data/pack-submissions').some(f => fs.readFileSync(`data/pack-submissions/${f}`, 'utf8') === 'PRIVATE'));
});
await check('草稿：注销时正在受理的那份随后失败，不删别人接手后的新目录', async () => {
    const a = add('draft-d'), b = add('draft-e');
    const token = draftFor('taken', a, 'OLD');
    writeJson('pack-drafts.json', readJson('pack-drafts.json').map((d: { id: string }) => d.id === 'taken' ? { ...d, uploaded: { 'a.tar.gz': { size: 3, sha256: 'a'.repeat(64) } } } : d));
    const open = fs.createReadStream;
    let once = false;
    fs.createReadStream = ((...args: Parameters<typeof open>) => {
        if (once) return open(...args);
        once = true;
        return Readable.from((async function* () { yield Buffer.from('OLD'); await deleteAccount(a); draftFor('taken', b, 'NEW'); })());
    }) as typeof open;
    let r;
    try { r = await finalizePack(token, { authorId: a }); } finally { fs.createReadStream = open; }
    assert.equal(r.error, 'sha256_mismatch');
    assert.equal(fs.readFileSync(`${dirOf('taken')}/a.tar.gz`, 'utf8'), 'NEW');
});

await check('草稿：补清脚本第一次删目录失败，再跑时仍列得出来，并真的删掉', async () => {
    const a = add('draft-past');
    assert.ok('deletedAt' in await deleteAccount(a));
    // 以前注销的账户：行已匿名、没有收尾记录，只剩一份草稿。里面有个不可写的子目录，系统会真的拒绝删除
    writeJson('pack-drafts.json', [...readJson('pack-drafts.json'), { id: 'left-over', version: '1.0.0', authorId: a, createdAt: '2020-01-01T00:00:00.000Z' }]);
    fs.mkdirSync(`${dirOf('left-over')}/locked`, { recursive: true });
    fs.writeFileSync(`${dirOf('left-over')}/locked/private.txt`, 'PRIVATE');
    fs.chmodSync(`${dirOf('left-over')}/locked`, 0o555);
    const repo = path.join(import.meta.dirname, '..');
    const run = (...args: string[]) => { const r = spawnSync(path.join(repo, 'node_modules', '.bin', 'tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), path.join(repo, 'scripts', 'clean-closed-accounts.mts'), '--site', SITE_ID, ...args], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
    const locked = () => files('data/pack-submissions').filter(f => f.endsWith('private.txt'));
    const first = run('--apply');
    assert.notEqual(first.code, 0, '没删成要报错');
    assert.equal(locked().length, 1);
    assert.ok(!readJson('pack-drafts.json').some((d: { id: string }) => d.id === 'left-over'), '清单已经改了，只剩待删目录');
    fs.chmodSync(`data/pack-submissions/${path.dirname(locked()[0])}`, 0o755);
    const listed = run();
    assert.match(listed.out, /pack-submissions\/\.closed\/\s+\S+\s+1\b/, listed.out);
    assert.equal(locked().length, 1, '只列出时不删');
    const second = run('--apply');
    assert.equal(second.code, 0, second.out);
    assert.deepEqual(locked(), []);
    assert.match(run().out, /没有需要处理的行/);
});

// ---- 2. 读不到不等于没有 ----
const unread = (name: string, code: string) => { const real = fs.readFileSync; fs.readFileSync = ((f: string, ...a: unknown[]) => { if (String(f).endsWith(`data/${name}`)) throw Object.assign(new Error('synthetic'), { code }); return (real as (...x: unknown[]) => unknown)(f, ...a); }) as typeof fs.readFileSync; return () => { fs.readFileSync = real; }; };
const secret = (id: string) => ({ authorId: id, userId: id, author: 'private-name', priceCents: 500, id: 'x', version: '1.0.0' });
const content: Record<string, (id: string) => string> = {
    'profile-sections.json': id => JSON.stringify({ [id]: { practice: { title: 'private-title' } } }),
    'quiz-results.json': id => JSON.stringify([secret(id)]),
    'pack-drafts.json': id => JSON.stringify([secret(id)]),
    'plugins.json': id => JSON.stringify([secret(id)]),
    'packs.json': id => JSON.stringify([secret(id)]),
    'skills.json': id => JSON.stringify([secret(id)]),
    'failed-submissions.jsonl': id => `${JSON.stringify(secret(id))}\n`,
    'wx-phone.jsonl': id => `${JSON.stringify({ userId: id, created: true })}\n`,
};
const stillThere = (name: string, id: string) => {
    const text = fs.readFileSync(`data/${name}`, 'utf8');
    return ['plugins.json', 'packs.json'].includes(name) ? text.includes('private-name') : name === 'skills.json' ? text.includes('priceCents') : text.includes(id);
};
let n = 0;
for (const name of Object.keys(content)) {
    await check(`读不到 ${name}：不算清完，保留收尾记录；能读了再清`, async () => {
        const id = add(`unread-${++n}`);
        fs.writeFileSync(`data/${name}`, content[name](id));
        const restore = unread(name, 'EIO');
        let r;
        try { r = await quiet(() => deleteAccount(id)); await quiet(() => finishClosings()); } finally { restore(); }
        assert.ok('deletedAt' in r && r.cleaning, '不能说已经清完');
        assert.ok(closing(id)?.material, '收尾材料还在');
        assert.match(closing(id)!.lastError!, new RegExp(`${name.replace('.', '\\.')}.*EIO`), '说得出是哪个文件');
        assert.ok(stillThere(name, id));
        await finishClosings();
        assert.equal(closing(id), undefined);
        assert.ok(!stillThere(name, id));
        fs.rmSync(`data/${name}`);
    });
}
await check('内容看不懂的文件：原样保留，标为没清完，别的文件照样清；日志不带内容', async () => {
    for (const [name, bad] of [['quiz-results.json', '[{"userId":"private-broken'], ['profile-sections.json', '[]'], ['skills.json', '{"private-broken":1}']]) {
        const id = add(`broken-${++n}`);
        fs.writeFileSync(`data/${name}`, bad);
        fs.writeFileSync('data/packs.json', content['packs.json'](id));
        const r = await quiet(() => deleteAccount(id));
        assert.ok('deletedAt' in r && r.cleaning, name);
        assert.equal(fs.readFileSync(`data/${name}`, 'utf8'), bad);
        assert.ok(!stillThere('packs.json', id), '别的文件照样清');
        fs.rmSync(`data/${name}`);
        await finishClosings();
        assert.equal(closing(id), undefined, name);
    }
    assert.ok(!logs.join('\n').includes('private-'));
});
await check('流水里有看不懂的一行：与这个账户无关就不管，写着这个账户就标为没清完', async () => {
    const other = add('line-other'), id = add('line-mine');
    fs.writeFileSync('data/wx-phone.jsonl', `${JSON.stringify({ userId: other })}\nnot json\n`);
    assert.equal((await deleteAccount(other) as { cleaning?: boolean }).cleaning, false);
    fs.writeFileSync('data/wx-phone.jsonl', `not json\n{"userId":"${id}","ref`);
    const r = await quiet(() => deleteAccount(id));
    assert.ok('deletedAt' in r && r.cleaning);
    fs.writeFileSync('data/wx-phone.jsonl', 'not json\n');
    await finishClosings();
    assert.equal(closing(id), undefined);
});

// ---- 3. 注销前后才签发的 AI Key ----
let disabled: string[] = [], mintHash = '';
const remote = (hold: { path: string; method: string; gate: Promise<void>; entered: () => void } | null, up = () => true) => __setFetchForTests(async (url, init) => {
    const method = init?.method ?? 'GET';
    if (!up()) throw new Error('offline');
    if (hold && method === hold.method && String(url).endsWith(hold.path)) { hold.entered(); await hold.gate; }
    if (method === 'POST') return Response.json({ key: 'synthetic-runtime', data: { hash: mintHash, limit: 1 } });
    if (method === 'PATCH') disabled.push(String(url).split('/').pop()!);
    return Response.json({ data: { hash: 'h', usage: 0, disabled: true, limit: 1 } });
});
const gateOf = (path: string, method: string) => { let release = () => {}, entered = () => {}; const gate = new Promise<void>(r => { release = r; }), called = new Promise<void>(r => { entered = r; }); return { hold: { path, method, gate, entered }, release, called }; };
const issue = (userId: string, hash: string) => Number(db.prepare('INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,encKey,settledUsageUsd) VALUES(?,?,1,?,?,0)').run(userId, hash, new Date().toISOString(), encryptKeyMaterial('sk-synthetic')).lastInsertRowid);
const keyRow = (hash: string) => db.prepare('SELECT * FROM openrouter_keys WHERE orKeyHash = ?').get(hash) as { id: number; userId: string; encKey: string | null; disabledAt: string | null };
const settled = (id: string, hash: string) => {
    assert.ok(disabled.includes(hash), '远端要真的停过');
    const k = keyRow(hash);
    assert.deepEqual([k.userId, k.encKey, !!k.disabledAt], [tombstoneUserId(id), null, true]);
    assert.ok(!db.prepare('SELECT 1 FROM openrouter_key_replacement WHERE keyId = ? AND doneAt IS NULL').get(k.id), '更换队列里没有剩下的');
    assert.equal(closing(id), undefined);
};
await check('Key：注销途中签发、又被本地排进更换队列的，也要远端停掉才算完', async () => {
    disabled = [];
    const id = add('late-queued'), g = gateOf('/first-key', 'PATCH');
    issue(id, 'first-key');
    let up = true;
    remote(g.hold, () => up);
    const closed = quiet(() => deleteAccount(id));
    await g.called;
    issue(id, 'queued-key');
    withTransaction(d => queueKeyReplacement(d, id, new Date().toISOString()));
    // 停第二把时远端连不上：不能当成已停
    const realPatch = disabled.push.bind(disabled);
    disabled.push = (h: string) => { up = false; return realPatch(h); };
    g.release();
    const r = await closed;
    assert.ok('deletedAt' in r && r.cleaning, JSON.stringify(r));
    assert.ok(!disabled.includes('queued-key'));
    assert.equal(keyRow('queued-key').userId, id);
    assert.ok(closing(id));
    delete (disabled as { push?: unknown }).push;
    up = true;
    await finishClosings();
    settled(id, 'queued-key');
    settled(id, 'first-key');
});
await check('Key：收尾正要结束时才签发的，不会随收尾记录一起漏掉', async () => {
    disabled = [];
    remote(null);
    const id = add('late-last');
    const prepare = db.constructor.prototype.prepare;
    let done = false;
    db.constructor.prototype.prepare = function (sql: string) { if (!done && /^DELETE FROM account_closing/.test(sql)) { done = true; issue(id, 'last-key'); } return prepare.call(this, sql); };
    try { await quiet(() => deleteAccount(id)); } finally { db.constructor.prototype.prepare = prepare; }
    assert.ok(done);
    await finishClosings();
    settled(id, 'last-key');
});
const lateMint = async (id: string, start: () => Promise<unknown>) => {
    disabled = [];
    mintHash = `mint-${id}`;
    const g = gateOf('/keys', 'POST');
    let up = true;
    remote(g.hold, () => up);
    const minting = start().then(v => ({ v }), e => ({ e: e as Error }));
    await g.called;
    const r = await deleteAccount(id);
    assert.ok('deletedAt' in r && !r.cleaning, JSON.stringify(r));
    // 云端确认读过注销通知，通知行随即删除
    noteReader('cloud', (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'sign_in_change'").get() as { seq: number }).seq);
    purgeSignInChanges();
    assert.ok(!db.prepare('SELECT 1 FROM sign_in_change WHERE userId = ?').get(id));
    const at = findUserById(id)!;
    g.release();
    const out = await minting;
    assert.ok('e' in out, '不能把这把 Key 交出去');
    assert.ok(closing(id), '登记了待停用');
    up = false;
    await quiet(() => finishClosings());
    assert.ok(closing(id), '远端连不上就一直留着');
    up = true;
    await finishClosings(); await finishKeyReplacements();
    settled(id, mintHash);
    assert.deepEqual(findUserById(id), at, '注销后的账户行不变');
};
if (SITE_ID === 'intl') {
    await check('Key：全部收尾做完之后签发才返回，也会登记并停掉', async () => {
        const id = add('late-mint');
        withTransaction(d => grantCredits(d, { userId: id, pool: 'reward', amountCents: 100, ledgerKind: 'gift' }));
        await lateMint(id, () => syncAiQuota(id));
    });
}
await check('Key：后付费的签发入口同样如此', async () => {
    const { syncPostpaidOpenRouter } = await import('@/lib/postpaid-openrouter');
    const id = add('late-postpaid');
    withTransaction(d => grantCredits(d, { userId: id, pool: 'reward', amountCents: 1000, ledgerKind: 'gift' }));
    await lateMint(id, () => syncPostpaidOpenRouter(id));
});
__setFetchForTests(null);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
