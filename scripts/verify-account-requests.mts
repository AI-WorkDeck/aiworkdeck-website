// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Account requests: signed-in and email-code submission, same answer for unknown addresses, repeats, limits,
 * who can read what, the admin list, and the site switch. Synthetic data, no email leaves the machine.
 * Run in an empty directory, once per site (NEXT_PUBLIC_AWD_SITE=cn / intl).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const intl = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
const ADMIN = 'synthetic-admin-token';
Object.assign(process.env, { AWD_ADMIN_TOKEN: ADMIN, AWD_MAIL_RESEND_KEY: 'synthetic', AWD_MAIL_FROM: 'synthetic@example.invalid' });
delete process.env.ACCOUNT_REQUESTS_ENABLED;
delete process.env.ACCOUNT_REQUEST_RETENTION_YEARS;
process.env.AWD_KEY_ENCRYPTION_SECRET = 'synthetic-test-secret';
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');

const { NextRequest } = await import('next/server');
const { getDb } = await import('@/lib/db');
const { newSession } = await import('@/lib/admin');
const { createUser, findOrCreateByEmail, findOrCreateByPhone } = await import('@/lib/users');
const { createSession } = await import('@/lib/sessions');
const { deleteAccount, tombstoneUserId } = await import('@/lib/account-deletion');
const requests = await import('@/lib/account-requests');
const { recordLoginFailure } = await import('@/lib/login-throttle');
const { DETAILS_MAX, accountRequestsEnabled } = await import('@/lib/account-request-policy');
const submit = (await import('@/app/api/account-requests/route')).POST;
const sendCode = (await import('@/app/api/account-requests/send-code/route')).POST;
const byEmail = (await import('@/app/api/account-requests/by-email/route')).POST;
const adminList = (await import('@/app/api/admin/account-requests/route')).GET;
const adminOne = await import('@/app/api/admin/account-requests/[id]/route');

const db = getDb();
let passed = 0;
const ok = (m: string) => { passed++; console.log('  ok -', m); };
const count = (sql: string, ...p: unknown[]) => (db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...p) as { n: number }).n;

let sent: string[] = [];
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)).to[0]);
    return new Response(JSON.stringify({ id: 'synthetic' }));
}) as typeof fetch;

type Handler = (r: InstanceType<typeof NextRequest>) => Promise<Response>;
async function call(handler: Handler, body: unknown, { token = '', admin = '', ip = '192.0.2.10', method = 'POST' } = {}) {
    const cookie = [token && `awd_session=${token}`, admin && `awd_admin=${admin === ADMIN ? newSession('full') : admin}`].filter(Boolean).join('; ');
    const res = await handler(new NextRequest('http://localhost/api/test', {
        method, headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...(cookie ? { cookie } : {}) },
        ...(method === 'GET' ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }));
    return { status: res.status, data: await res.json() };
}
const one = (id: string): Record<'GET' | 'PATCH', Handler> => ({
    GET: r => adminOne.GET(r, { params: Promise.resolve({ id }) }),
    PATCH: r => adminOne.PATCH(r, { params: Promise.resolve({ id }) }),
});
const person = async (name: string, email: string) => {
    const user = (await createUser({ username: name, email, password: 'Synthetic password', displayName: name })).user!;
    return { user, token: createSession(user.id).token };
};
function seedCode(email: string, code = '123456') {
    db.prepare('INSERT OR REPLACE INTO mail_code(scene,email,codeHash,expiresAt,attempts) VALUES(?,?,?,?,0)')
        .run(requests.SCENE_ACCOUNT_REQUEST, email, crypto.createHash('sha256').update(`${email}:${code}`).digest('hex'), Date.now() + 60_000);
}

// ---- The switch ----
assert.equal(accountRequestsEnabled({}), intl);
assert.equal(accountRequestsEnabled({ ACCOUNT_REQUESTS_ENABLED: 'true' }), true);
assert.equal(accountRequestsEnabled({ ACCOUNT_REQUESTS_ENABLED: 'false' }), false);
assert.equal(accountRequestsEnabled({ ACCOUNT_REQUESTS_ENABLED: 'nonsense' }), intl);
const alice = await person('req-alice', 'alice@example.invalid');
const bob = await person('req-bob', 'bob@example.invalid');
if (!intl) {
    for (const [handler, body] of [[submit, { kind: 'refund' }], [sendCode, { email: 'alice@example.invalid' }], [byEmail, { email: 'alice@example.invalid', code: '123456', kind: 'refund' }]] as const) {
        const r = await call(handler, body, { token: alice.token });
        assert.equal(r.status, 404);
        assert.equal(r.data.error, 'not_available');
    }
    assert.equal(count('account_request'), 0);
    assert.deepEqual(sent, []);
    ok('off by default on this site: nothing is stored and no code is sent');
    process.env.ACCOUNT_REQUESTS_ENABLED = 'true';
    assert.equal((await call(submit, { kind: 'refund' }, { token: alice.token })).status, 200);
    assert.equal((await call(sendCode, { email: 'alice@example.invalid' })).status, 404, 'email codes need a site whose accounts are email addresses');
    ok('the switch opens it for signed-in accounts');
    db.exec('DELETE FROM account_request');
}

// ---- Signed in ----
assert.equal((await call(submit, { kind: 'refund' })).status, 401);
for (const [body, error] of [[{ kind: 'delete' }, 'invalid_kind'], [{}, 'invalid_kind'], [{ kind: 'export', details: 5 }, 'invalid_details'],
    [{ kind: 'export', details: 'x'.repeat(DETAILS_MAX + 1) }, 'details_too_long'], ['{', 'bad_request'], ['null', 'invalid_kind']] as const) {
    const r = await call(submit, body, { token: alice.token });
    assert.equal(r.status, 400, error);
    assert.equal(r.data.error, error);
}
assert.equal(count('account_request'), 0);
const first = await call(submit, { kind: 'refund', details: '  synthetic reason  ', userId: bob.user.id, email: 'bob@example.invalid', status: 'done' }, { token: alice.token });
assert.equal(first.status, 200);
assert.match(first.data.request.id, /^REQ-[2-9A-HJ-NP-Z]{8}$/);
assert.deepEqual(Object.keys(first.data.request).sort(), ['createdAt', 'id', 'kind', 'status']);
assert.equal(first.data.request.status, 'received');
const row = db.prepare('SELECT * FROM account_request').get() as Record<string, unknown>;
assert.equal(row.userId, alice.user.id, 'the account comes from the session, not from the body');
assert.equal(row.email, null);
assert.equal(row.details, 'synthetic reason');
assert.deepEqual(Object.keys(row).sort(), ['createdAt', 'details', 'doneAt', 'email', 'emailVerified', 'id', 'kind', 'note', 'status', 'userId'], 'no address of the visitor in the table');
ok('signed-in submission, input checks, only the agreed fields');

// An account created before terms and email checks existed, with its cloud features frozen.
db.prepare('INSERT INTO postpaid_policy(userId,version,acceptedAt,frozen) VALUES(?,?,?,1)').run(bob.user.id, 'synthetic', new Date().toISOString());
assert.equal(bob.user.emailVerifiedAt, undefined);
assert.equal((await call(submit, { kind: 'export' }, { token: bob.token })).status, 200);
ok('an old account with frozen features can submit');

// ---- Repeats ----
const again = await call(submit, { kind: 'refund', details: 'synthetic reason' }, { token: alice.token });
assert.equal(again.data.request.id, first.data.request.id);
const changed = await call(submit, { kind: 'refund', details: 'another reason' }, { token: alice.token });
assert.notEqual(changed.data.request.id, first.data.request.id);
assert.equal(count('account_request WHERE userId=?', alice.user.id), 2);
ok('the same open request keeps its number; a different text is a new request');

// ---- Who can see what ----
assert.deepEqual(requests.listOwnRequests(alice.user).map(r => r.id).sort(), [first.data.request.id, changed.data.request.id].sort());
assert.ok(!requests.listOwnRequests(bob.user).some(r => r.id === first.data.request.id));
assert.ok(requests.listOwnRequests(alice.user).every(r => !('note' in r) && !('details' in r) && !('userId' in r)));
for (const auth of [{}, { token: alice.token }, { admin: 'wrong-admin-token' }, { admin: alice.token }]) {
    assert.equal((await call(adminList, null, { ...auth, method: 'GET' })).status, 401);
    assert.equal((await call(one(first.data.request.id).GET, null, { ...auth, method: 'GET' })).status, 401);
    assert.equal((await call(one(first.data.request.id).PATCH, { status: 'done' }, { ...auth, method: 'PATCH' })).status, 401);
}
assert.equal(count('account_request WHERE status<>?', 'received'), 0);
assert.equal(count("admin_audit WHERE action LIKE 'account_request%'"), 0);
ok('people see only their own requests; the admin routes refuse everyone else');

// ---- Admin ----
const list = await call(adminList, null, { admin: ADMIN, method: 'GET' });
assert.equal(list.status, 200);
assert.deepEqual(list.data.counts, { received: 3, processing: 0, done: 0 });
assert.deepEqual(Object.keys(list.data.requests[0]).sort(), ['account', 'createdAt', 'id', 'kind', 'registeredAt', 'status', 'termsVersion', 'userId']);
assert.ok(!JSON.stringify(list.data).includes('synthetic reason'));
const listed = (id: string) => list.data.requests.find((r: { id: string }) => r.id === id);
assert.deepEqual([listed(first.data.request.id).account, listed(first.data.request.id).registeredAt, listed(first.data.request.id).termsVersion], ['open', alice.user.createdAt, null]);
assert.equal(count("admin_audit WHERE action LIKE 'account_request%'"), 0);
ok('the list shows the registration date and accepted terms, has no text and leaves no opening record');

const target = one(first.data.request.id);
const opened = await call(target.GET, null, { admin: ADMIN, method: 'GET' });
assert.equal(opened.data.details, 'synthetic reason');
assert.equal(opened.data.log.length, 1);
assert.equal((await call(one('REQ-NOTHERE2').GET, null, { admin: ADMIN, method: 'GET' })).status, 404);
for (const body of [{}, { status: 'closed' }, { note: 5 }, { note: 'x'.repeat(requests.NOTE_MAX + 1) }]) assert.equal((await call(target.PATCH, body, { admin: ADMIN, method: 'PATCH' })).status, 400);
const patched = await call(target.PATCH, { status: 'done', note: 'synthetic private note' }, { admin: ADMIN, method: 'PATCH' });
assert.equal(patched.data.status, 'done');
assert.equal(patched.data.note, 'synthetic private note');
assert.ok(patched.data.doneAt);
await call(target.PATCH, { status: 'done', note: 'synthetic private note' }, { admin: ADMIN, method: 'PATCH' });
const audit = db.prepare("SELECT action, detail FROM admin_audit WHERE action LIKE 'account_request%' ORDER BY id").all() as { action: string; detail: string }[];
assert.deepEqual(audit.map(a => a.action), ['account_request_opened', 'account_request_updated']);
assert.deepEqual(JSON.parse(audit[1].detail), { id: first.data.request.id, from: 'received', to: 'done', noteChanged: true });
assert.ok(!JSON.stringify(audit).includes('synthetic private note') && !JSON.stringify(audit).includes(alice.user.id));
assert.equal(requests.listOwnRequests(alice.user).find(r => r.id === first.data.request.id)?.status, 'done');
const afterDone = await call(submit, { kind: 'refund', details: 'synthetic reason' }, { token: alice.token });
assert.notEqual(afterDone.data.request.id, first.data.request.id, 'a finished request can be made again');
assert.equal((await call(target.PATCH, { status: 'processing' }, { admin: ADMIN, method: 'PATCH' })).data.doneAt, null);
ok('opening and every change are recorded without the text; the owner sees the new status');

// ---- Daily limit ----
let limited = { status: 0, data: {} as { error?: string } };
for (let i = 0; i < requests.MAX_PER_DAY + 1; i++) limited = await call(submit, { kind: 'other', details: `n${i}` }, { token: alice.token });
assert.equal(limited.status, 429);
assert.equal(limited.data.error, 'too_many_today');
assert.equal(count('account_request WHERE userId=?', alice.user.id), requests.MAX_PER_DAY);
assert.equal((await call(submit, { kind: 'refund' }, { token: bob.token })).status, 200);
ok('one account cannot flood the list, others are not affected');

// ---- Not signed in ----
if (intl) {
    sent = [];
    const known = await call(sendCode, { email: ' Alice@Example.invalid ' }, { ip: '192.0.2.21' });
    const unknown = await call(sendCode, { email: 'nobody@example.invalid' }, { ip: '192.0.2.22' });
    assert.deepEqual(known, unknown);
    assert.equal(known.status, 200);
    assert.deepEqual(sent, ['alice@example.invalid', 'nobody@example.invalid']);
    const cool = [await call(sendCode, { email: 'alice@example.invalid' }, { ip: '192.0.2.23' }), await call(sendCode, { email: 'nobody@example.invalid' }, { ip: '192.0.2.24' })];
    assert.deepEqual(cool[0], cool[1]);
    assert.deepEqual(cool[0], { status: 429, data: { error: 'code_cooldown' } });
    const mailWorks = globalThis.fetch;
    for (const status of [422, 429, 500]) {
        globalThis.fetch = (async () => new Response('{}', { status })) as typeof fetch;
        assert.deepEqual(await call(sendCode, { email: `fails${status}@example.invalid` }, { ip: '192.0.2.26' }), { status: 400, data: { error: 'code_send_failed' } }, 'no text from the mail service or the server');
    }
    globalThis.fetch = mailWorks;
    assert.equal((await call(sendCode, { email: 'not-an-address' })).data.error, 'invalid_email');
    assert.equal(sent.length, 2);
    for (let i = 0; i < 5; i++) assert.equal((await call(sendCode, { email: `many${i}@example.invalid` }, { ip: '192.0.2.25' })).status, 200);
    assert.equal((await call(sendCode, { email: 'many5@example.invalid' }, { ip: '192.0.2.25' })).data.error, 'too_many_requests');
    ok('codes: same answer for known and unknown addresses, cool-down and per-visitor limit');

    const verified = findOrCreateByEmail('carol@example.invalid').user;
    const users = fs.readFileSync('data/users.json', 'utf8');
    const answers = [];
    for (const email of ['carol@example.invalid', 'alice@example.invalid', 'stranger@example.invalid']) {
        const wrong = await call(byEmail, { email, code: '123456', kind: 'export' }, { ip: '192.0.2.31' });
        seedCode(email);
        const early = await call(byEmail, { email, code: '123456', kind: 'nothing' }, { ip: '192.0.2.31' });
        const good = await call(byEmail, { email, code: '123456', kind: 'export', details: 'from outside' }, { ip: '192.0.2.31' });
        const reused = await call(byEmail, { email, code: '123456', kind: 'export' }, { ip: '192.0.2.31' });
        assert.equal(good.status, 200);
        answers.push({ wrong, early, good: { status: good.status, keys: Object.keys(good.data.request).sort(), more: Object.keys(good.data) }, reused });
    }
    assert.deepEqual(answers[0], answers[1]);
    assert.deepEqual(answers[0], answers[2]);
    assert.deepEqual([answers[0].wrong.status, answers[0].wrong.data.error, answers[0].early.data.error, answers[0].reused.status], [401, 'invalid_code', 'invalid_kind', 401]);
    assert.equal(fs.readFileSync('data/users.json', 'utf8'), users, 'no account is created or changed');
    assert.equal(count('account_request WHERE userId=? AND email IS NULL', verified.id), 1);
    assert.equal(count('account_request WHERE email=? AND userId IS NULL', 'alice@example.invalid'), 1);
    assert.equal(count('account_request WHERE email=? AND userId IS NULL', 'stranger@example.invalid'), 1);
    ok('code submission works for any address, creates no account and answers the same');

    const aliceMail = db.prepare("SELECT id FROM account_request WHERE email='alice@example.invalid'").get() as { id: string };
    assert.ok(!requests.listOwnRequests(alice.user).some(r => r.id === aliceMail.id), 'an address the account never proved does not open the request');
    const proven = findOrCreateByEmail('alice@example.invalid').user;
    assert.ok(requests.listOwnRequests(proven).some(r => r.id === aliceMail.id));
    const strangerRow = db.prepare("SELECT id FROM account_request WHERE email='stranger@example.invalid'").get() as { id: string };
    const strangerDetail = (await call(one(strangerRow.id).GET, null, { admin: ADMIN, method: 'GET' })).data;
    assert.equal(strangerDetail.email, 'stranger@example.invalid');
    assert.deepEqual([strangerDetail.account, strangerDetail.registeredAt, strangerDetail.sameEmailAccount], ['none', null, null]);
    assert.deepEqual((await call(one(aliceMail.id).GET, null, { admin: ADMIN, method: 'GET' })).data.sameEmailAccount, { userId: alice.user.id, registeredAt: alice.user.createdAt, termsVersion: null });
    ok('the owner of a proven address sees the request; the admin sees the matching account');

    for (let i = 0; i < 12; i++) await call(byEmail, { email: 'guess@example.invalid', code: '000000', kind: 'refund' }, { ip: `192.0.2.${100 + i}` });
    seedCode('guess@example.invalid');
    const blocked = await call(byEmail, { email: 'guess@example.invalid', code: '123456', kind: 'refund' }, { ip: '192.0.2.140' });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.error, 'too_many_attempts');
    ok('guessing codes is stopped');

    process.env.ACCOUNT_REQUESTS_ENABLED = 'false';
    assert.equal((await call(submit, { kind: 'refund' }, { token: bob.token })).status, 404);
    assert.equal((await call(adminList, null, { admin: ADMIN, method: 'GET' })).data.enabled, false);
    process.env.ACCOUNT_REQUESTS_ENABLED = 'true';
    ok('switched off: no new requests, the admin still reads the existing ones');
}

// ---- Closing the account ----
const dana = findOrCreateByEmail('dana@example.invalid').user;
const editUsers = (edit: (u: Record<string, unknown>) => void) => { const list = JSON.parse(fs.readFileSync('data/users.json', 'utf8')); list.forEach(edit); fs.writeFileSync('data/users.json', JSON.stringify(list)); };
editUsers(u => { if (u.id === dana.id) u.termsVersion = '2026-01-02'; });
const personal = [dana.id, tombstoneUserId(dana.id), 'dana@example.invalid', 'dana text', 'dana note'];
const send = (sender: { userId: string } | { email: string }, kind: 'refund' | 'export' | 'other') => requests.submitRequest(sender, { kind, details: `dana text ${kind}` }).id;
const patch = (id: string, body: object) => call(one(id).PATCH, body, { admin: ADMIN, method: 'PATCH' });
const doneIds = [send({ userId: dana.id }, 'refund'), send({ email: 'dana@example.invalid' }, 'refund')];
const openIds = [send({ userId: dana.id }, 'export'), send({ email: 'dana@example.invalid' }, 'export')];
const others = [send({ userId: 'someone-else' }, 'other'), send({ email: 'other@example.invalid' }, 'other')];
for (const id of [...doneIds, ...openIds, ...others]) { await call(one(id).GET, null, { admin: ADMIN, method: 'GET' }); await patch(id, { note: 'dana note', status: openIds.includes(id) ? 'processing' : 'done' }); }
const rowOf = (id: string) => db.prepare('SELECT * FROM account_request WHERE id=?').get(id) as Record<string, unknown>;
const auditOf = (id: string) => db.prepare("SELECT * FROM admin_audit WHERE json_extract(detail,'$.id')=?").all(id) as { detail: string }[];
const beforeClosing = Object.fromEntries([...doneIds, ...openIds, ...others].map(id => [id, rowOf(id)]));
assert.equal((await call(one(doneIds[0]).GET, null, { admin: ADMIN, method: 'GET' })).data.termsVersion, '2026-01-02');
/** Everything that may remain: number, type, dates, status. The account column holds one word, the same for everybody. */
function assertBare(id: string) {
    const { kind, createdAt } = beforeClosing[id];
    const { doneAt, ...rest } = rowOf(id);
    assert.ok(doneAt);
    assert.deepEqual(rest, { id, userId: 'closed', email: null, emailVerified: 0, kind, details: null, status: 'done', note: null, createdAt });
    const records = auditOf(id);
    assert.ok(records.length >= 2);
    for (const word of personal) assert.ok(!JSON.stringify([rowOf(id), records]).includes(word), `${id} still contains ${word}`);
    for (const r of records) assert.deepEqual(Object.keys(JSON.parse(r.detail)).filter(k => !['id', 'from', 'to', 'noteChanged'].includes(k)), []);
}
assert.ok('deletedAt' in await deleteAccount(dana.id));
doneIds.forEach(assertBare);
ok('closing: a completed request keeps only number, type, dates and status, also in the records of the console');
assert.deepEqual(rowOf(openIds[0]), { ...beforeClosing[openIds[0]], email: 'dana@example.invalid', emailVerified: 1 }, 'the address of the account is copied in for the answer');
assert.deepEqual(rowOf(openIds[1]), { ...beforeClosing[openIds[1]], userId: 'closed' }, 'the address stays, it is needed for the answer');
for (const id of others) assert.deepEqual(rowOf(id), beforeClosing[id]);
const openAfter = (await call(adminList, null, { admin: ADMIN, method: 'GET' })).data.requests.filter((r: { id: string }) => [...openIds, ...doneIds].includes(r.id));
assert.ok(openAfter.length === 4 && openAfter.every((r: { account: string; termsVersion: unknown }) => r.account === 'closed' && r.termsVersion === null));
for (const id of openIds) {
    const answer = await patch(id, { status: 'done', note: 'dana note at the end' });
    assert.deepEqual([answer.data.details, answer.data.note, answer.data.email, answer.data.account], [null, null, null, 'closed']);
    assertBare(id);
    await patch(id, { note: 'dana note after' });
    assertBare(id);
}
for (const id of others) assert.deepEqual(rowOf(id), beforeClosing[id]);
ok('closing: an open request stays until it is completed, then it is cleared the same way; other people are not touched');

// A wrong code leaves a failure count under the address; closing removes that too, confirmed address or not.
const failures = (email: string) => count('login_attempt WHERE key LIKE ?', `%${email}`);
const leaving = [findOrCreateByEmail('gone@example.invalid').user, (await person('req-gone', 'gone-too@example.invalid')).user];
for (const u of [...leaving, bob.user]) recordLoginFailure(requests.throttleKey(u.email), '');
for (const u of leaving) { assert.equal(failures(u.email), 1); assert.ok('deletedAt' in await deleteAccount(u.id)); assert.equal(failures(u.email), 0, u.email); }
assert.equal(failures(bob.user.email), 1);
ok('closing: the failure count of the request form goes too');

// Sent by code from the address of an account that never confirmed it: cleared with that account all the same.
const frank = await person('req-frank', 'frank@example.invalid');
const byFrank = [send({ email: 'frank@example.invalid' }, 'refund'), send({ email: 'frank@example.invalid' }, 'export')];
const stranger = send({ email: 'no-account@example.invalid' }, 'refund');
for (const id of [byFrank[0], stranger]) await patch(id, { status: 'done', note: 'dana note' });
await patch(byFrank[1], { status: 'processing', note: 'dana note' });
const strangerBefore = rowOf(stranger);
for (const id of byFrank) beforeClosing[id] = rowOf(id);
assert.ok('deletedAt' in await deleteAccount(frank.user.id));
const clean = (id: string) => {
    const { kind, createdAt } = beforeClosing[id], { doneAt, ...rest } = rowOf(id);
    assert.ok(doneAt);
    assert.deepEqual(rest, { id, userId: 'closed', email: null, emailVerified: 0, kind, details: null, status: 'done', note: null, createdAt });
};
clean(byFrank[0]);
assert.deepEqual(rowOf(byFrank[1]), { ...beforeClosing[byFrank[1]], userId: 'closed' });
await patch(byFrank[1], { status: 'done' });
clean(byFrank[1]);
assert.deepEqual(rowOf(stranger), strangerBefore, 'a request from an address without an account keeps its three years');
ok('closing: requests from the same address are cleared whether or not the account confirmed it');

// An address the account never confirmed is copied too, marked as such, and is nobody else's request.
const erin = await person('req-erin', 'erin@example.invalid');
const noMail = findOrCreateByPhone('13800007399').user;
const [erinOpen, noMailOpen] = [send({ userId: erin.user.id }, 'export'), send({ userId: noMail.id }, 'export')];
const noMailBefore = rowOf(noMailOpen);
const lines = { dangerOpenRequest: 'by email', dangerOpenRequestNoEmail: 'no email' };
assert.deepEqual([erin.user, noMail].map(u => requests.openRequestNotice(u, lines)), ['by email', 'no email']);
for (const u of [erin.user, noMail]) assert.ok('deletedAt' in await deleteAccount(u.id));
assert.deepEqual([rowOf(erinOpen).email, rowOf(erinOpen).emailVerified, rowOf(erinOpen).userId], ['erin@example.invalid', 0, erin.user.id]);
assert.deepEqual(rowOf(noMailOpen), noMailBefore, 'an account without an address: nothing to copy');
const shown = (await call(one(erinOpen).GET, null, { admin: ADMIN, method: 'GET' })).data;
assert.deepEqual([shown.email, shown.emailVerified, shown.account], ['erin@example.invalid', 0, 'closed']);
const newOwner = findOrCreateByEmail('erin@example.invalid').user;
assert.deepEqual(requests.listOwnRequests(newOwner), []);
assert.equal(requests.openRequestNotice(newOwner, lines), '');
assert.equal(requests.openRequestNotice({ ...alice.user, id: 'nobody', email: '' }, lines), '');
assert.notEqual(send({ email: 'erin@example.invalid' }, 'export'), erinOpen);
await patch(erinOpen, { status: 'done' });
assert.deepEqual([rowOf(erinOpen).email, rowOf(erinOpen).emailVerified, rowOf(erinOpen).userId, rowOf(erinOpen).details], [null, 0, 'closed', null]);
ok('closing: the address goes into open requests, marked when it was never confirmed, and is cleared on completion');

// The closing dialog says so only to people with an open request.
{
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { ClosingFacts } = await import('@/app/[lang]/account/ClosingFacts');
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dictionaries');
    for (const f of fs.readdirSync(dir)) {
        const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).accountPage;
        const html = (line: string) => renderToStaticMarkup(createElement(ClosingFacts, { facts: ['fact'], openRequest: line }));
        assert.equal(html('').split('<li').length, 2, f);
        for (const line of [t.dangerOpenRequest, t.dangerOpenRequestNoEmail]) { assert.ok(line.includes('3'), f); assert.equal(html(line).split('<li').length, 3, f); }
        assert.ok(t.dangerOpenRequest.length > t.dangerOpenRequestNoEmail.length, f);
    }
    const page = fs.readFileSync(path.join(dir, '..', 'app/[lang]/account/page.tsx'), 'utf8');
    assert.match(page, /<DangerZoneSection[^>]*openRequest=\{openRequestNotice\(user, ta\)\}/);
    ok('the closing dialog has the extra line only with an open request, in every language');
}

// ---- Keeping time ----
const { keepYears } = requests;
assert.equal(keepYears({}), 3);
assert.equal(keepYears({ ACCOUNT_REQUEST_RETENTION_YEARS: '5' }), 5);
for (const value of ['0', '-5', 'abc', '1.5']) assert.equal(keepYears({ ACCOUNT_REQUEST_RETENTION_YEARS: value }), null, value);
db.exec('DELETE FROM account_request');
const put = (id: string, status: string, doneAt: string | null) => db.prepare("INSERT INTO account_request(id,userId,kind,status,createdAt,doneAt) VALUES(?,'x','other',?,'2020-01-01T00:00:00.000Z',?)").run(id, status, doneAt);
put('leap', 'done', '2028-02-29T12:00:00.000Z'); put('plain', 'done', '2028-02-28T12:00:00.000Z'); put('open', 'processing', null); put('broken', 'done', '1');
const left = () => (db.prepare('SELECT id FROM account_request ORDER BY id').all() as { id: string }[]).map(r => r.id);
const purge = (now: string, years?: string) => requests.purgeFinishedRequests(new Date(now), { ACCOUNT_REQUEST_RETENTION_YEARS: years });
assert.equal(purge('2040-01-01T00:00:00.000Z', 'abc'), 0, 'a value that cannot be read removes nothing');
assert.equal(purge('2031-02-28T11:59:59.999Z'), 0);
assert.equal(purge('2031-02-28T12:00:00.000Z'), 1);
assert.deepEqual(left(), ['broken', 'leap', 'open']);
assert.equal(purge('2031-03-01T11:59:59.999Z'), 0, 'completed on 29 February: not a day early');
assert.equal(purge('2031-03-01T12:00:00.000Z'), 1);
assert.equal(purge('2099-01-01T00:00:00.000Z'), 0);
assert.deepEqual(left(), ['broken', 'open']);
ok('completed requests are removed after three years, never early, open ones never');

// ---- The daily count ----
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'open-requests.mjs');
const daily = (cwd = process.cwd()) => { const r = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
db.prepare("UPDATE account_request SET userId='secret-account', details='secret text', note='secret note', createdAt='2026-12-27T17:00:00.000Z' WHERE id='open'").run();
db.prepare("INSERT INTO account_request(id,email,kind,createdAt) VALUES('secret-id','secret@example.invalid','refund','2026-12-29T00:00:00.000Z')").run();
const stateBefore = JSON.stringify(db.prepare('SELECT * FROM account_request').all());
assert.deepEqual(daily(), { code: 0, out: '未办结 2 件，最早一件提交于 2026-12-28。\n', err: '' }, 'date in Beijing time, nothing else printed');
for (const bad of ['', '1', '2026-13-45T00:00:00.000Z']) {
    db.prepare("UPDATE account_request SET createdAt=? WHERE id='open'").run(bad);
    assert.deepEqual(daily(), { code: 0, out: '未办结 2 件，最早一件提交于 2026-12-29，另有 1 件日期未知。\n', err: '' }, bad);
}
db.exec("UPDATE account_request SET status='done' WHERE id='secret-id'; UPDATE account_request SET createdAt='bad' WHERE id='open'");
assert.deepEqual(daily(), { code: 0, out: '未办结 1 件，提交日期未知。\n', err: '' });
db.exec("UPDATE account_request SET status='received' WHERE id='secret-id'");
db.exec("UPDATE account_request SET createdAt='2026-12-27T17:00:00.000Z' WHERE id='open'");
assert.equal(JSON.stringify(db.prepare('SELECT * FROM account_request').all()), stateBefore);
db.exec("UPDATE account_request SET status='done'");
assert.deepEqual(daily(), { code: 0, out: '未办结 0 件。\n', err: '' });
fs.mkdirSync('elsewhere');
const missing = daily(path.resolve('elsewhere'));
assert.equal(missing.code, 1);
assert.ok(missing.err && !missing.out && fs.readdirSync('elsewhere').length === 0, 'fails loudly without a database and creates none');
ok('the daily script prints only the count and the earliest date, and changes nothing');

console.log(`PASS ${intl ? 'intl' : 'cn'}: ${passed} account-request groups`);
