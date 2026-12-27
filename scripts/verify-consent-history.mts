// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Every consent and withdrawal is a row of its own (dev-board#2650): the move to the new table, the web answers, and what the desktop app sends. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';

assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), 'Run in an isolated directory');
process.env.NEXT_PUBLIC_AWD_SITE ||= 'cn';
process.env.AWD_KEY_ENCRYPTION_SECRET = Buffer.alloc(32, 7).toString('base64'); // made up
const intl = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
const { migrate, MIGRATIONS, getDb } = await import('@/lib/db');
type Row = { id: string; userId: string; answer: string; answeredAt: string; receivedAt: string; noticeVersion: string; source: string; kind: string };

// ---- existing rows are kept ----
const old = new Database(':memory:');
migrate(old, MIGRATIONS.filter(m => m.version < 74));
const put = old.prepare('INSERT INTO web_ai_consent(userId,noticeVersion,consentAt,withdrawnAt) VALUES (?,?,?,?)');
put.run('agreed', '2026-10-29', '2026-12-24T01:00:00.000Z', null);
put.run('withdrew', '2026-10-28', '2026-12-24T01:00:00.000Z', '2026-12-24T02:00:00.000Z');
migrate(old);
const moved = (id: string) => (old.prepare('SELECT * FROM web_ai_consent WHERE userId=? ORDER BY rowid').all(id) as Row[]).map(({ id: key, ...r }) => { assert.match(key, /^[0-9a-f]{32}$/); return r; });
const was = { noticeVersion: '2026-10-29', source: 'web', kind: 'live' };
assert.deepEqual(moved('agreed'), [{ ...was, userId: 'agreed', answer: 'yes', answeredAt: '2026-12-24T01:00:00.000Z', receivedAt: '2026-12-24T01:00:00.000Z' }]);
assert.deepEqual(moved('withdrew').map(r => [r.answer, r.answeredAt, r.noticeVersion]), [['yes', '2026-12-24T01:00:00.000Z', '2026-10-28'], ['no', '2026-12-24T02:00:00.000Z', '2026-10-28']]);
assert.equal((old.prepare('SELECT COUNT(*) n FROM web_ai_consent').get() as { n: number }).n, 3);
console.log('ok existing rows: one row for each answer, times and versions unchanged');

const { createUser } = await import('@/lib/users');
const { issueLoginKey } = await import('@/lib/api-keys');
const { POST } = await import('@/app/api/account/ai-consent/route');
const { giveConsent, withdrawConsent, consentState, NOTICE_VERSION } = await import('@/lib/web-ai/consent');
const person = async (name: string) => { const { user } = await createUser({ username: name, email: `${name}@example.test`, password: 'test-password-only', displayName: name }); return { id: user!.id, key: issueLoginKey(user!.id, 'test').plaintextKey }; };
const rows = (id: string) => getDb().prepare('SELECT * FROM web_ai_consent WHERE userId=? ORDER BY rowid').all(id) as Row[];
const a = await person('first'), b = await person('second');
const send = async (body: unknown, key: string | null = a.key) => { const r = await POST(new NextRequest('http://localhost/api/account/ai-consent', { method: 'POST', headers: key ? { authorization: `Bearer ${key}` } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) })); return [r.status, await r.json()]; };
const answer = (o: object = {}) => ({ id: randomUUID(), answer: 'yes', answeredAt: '2026-11-01T08:00:00.123Z', noticeVersion: '2026-10-29', kind: 'backfill', ...o });

if (intl) {
    assert.deepEqual(await send(answer()), [200, { recorded: false, duplicate: false }]);
    giveConsent(a.id); withdrawConsent(a.id);
    assert.deepEqual(rows(a.id), []);
    console.log('ok international site: nothing is stored');
    process.exit(0);
}

// ---- web answers ----
giveConsent(a.id, '2026-12-28T01:00:00.000Z'); giveConsent(a.id, '2026-12-28T02:00:00.000Z');
withdrawConsent(a.id, '2026-12-28T03:00:00.000Z'); withdrawConsent(a.id, '2026-12-28T04:00:00.000Z');
giveConsent(a.id, '2026-12-28T00:30:00.000Z'); // the clock was set back
assert.deepEqual(rows(a.id).map(r => [r.answer, r.answeredAt.slice(11, 16)]), [['yes', '01:00'], ['no', '03:00'], ['yes', '00:30']]);
assert.equal(consentState(a.id)?.required, false, 'the last answer counts, whatever the clock says');
withdrawConsent(b.id); assert.deepEqual(rows(b.id), [], 'nothing to withdraw');
console.log('ok web: each consent and withdrawal is added, a second click is not');

// ---- answers from the desktop app ----
const first = answer(), before = Date.now();
assert.deepEqual(await send(first, b.key), [200, { recorded: true, duplicate: false }]);
assert.deepEqual(await send({ ...first, kind: 'retry' }, b.key), [200, { recorded: false, duplicate: true }]);
const [stored] = rows(b.id);
assert.equal(rows(b.id).length, 1);
assert.deepEqual({ ...stored, receivedAt: '' }, { id: first.id, userId: b.id, answer: 'yes', answeredAt: '2026-11-01T08:00:00.123Z', receivedAt: '', noticeVersion: '2026-10-29', source: 'desktop', kind: 'backfill' });
assert.ok(Date.parse(stored.receivedAt) >= before, 'received time is ours');
assert.equal(consentState(b.id)?.required, true, 'a consent given in the desktop app does not count on the web');
giveConsent(b.id); await send(answer({ answer: 'no', kind: 'live', answeredAt: '2030-01-01T00:00:00.000Z' }), b.key);
assert.equal(consentState(b.id)?.required, false, 'nor does a withdrawal there');
assert.deepEqual(await send({ ...first, answer: 'no' }, b.key), [409, { error: 'id_conflict' }]);
assert.deepEqual(await send(first), [409, { error: 'id_conflict' }], 'another account');
assert.deepEqual(await send({ ...answer(), id: rows(b.id).find(r => r.source === 'web')!.id }, b.key), [409, { error: 'id_conflict' }]);
assert.equal((await send(answer(), null))[0], 401);
const n = rows(a.id).length;
for (const bad of ['{', '[]', 'null', { ...answer(), ip: '1.2.3.4' }, { ...answer(), computer: 'x' }, answer({ id: 'MAC-01' }), answer({ answer: 'maybe' }), answer({ kind: 'fresh' }), answer({ answeredAt: 'yesterday' }), answer({ answeredAt: '2026-13-01T00:00:00.000Z' }), answer({ answeredAt: '2026-02-30T00:00:00.000Z' }), answer({ answeredAt: '2026-11-01T08:00:00.123456Z' }), answer({ noticeVersion: 'v1' }), answer({ noticeVersion: '2026-99-99' }), answer({ answer: true })])
    assert.deepEqual(await send(bad), [400, { error: 'invalid_body' }], JSON.stringify(bad));
assert.equal(rows(a.id).length, n);
for (let i = 0; i < 200; i++) assert.equal((await send(answer()))[0], 200);
assert.equal((await send(answer()))[0], 429);
assert.equal((await send(answer(), b.key))[0], 200, 'one account does not block another');
const { deleteAccount } = await import('@/lib/account-deletion');
const { recordDesktopAnswer } = await import('@/lib/web-ai/consent');
const kept = rows(b.id);
assert.ok('deletedAt' in await deleteAccount(b.id));
assert.deepEqual(rows(b.id), kept, 'closing the account keeps every row');
assert.equal((await send(answer({ kind: 'retry' }), b.key))[0], 401);
assert.equal(recordDesktopAnswer(b.id, answer({ kind: 'retry' }) as never), 'closed');
assert.deepEqual(rows(b.id), kept);
assert.equal(NOTICE_VERSION, '2026-10-29');
console.log('ok desktop: stored once with its own time and ours, only the agreed fields, never counted for the web');
