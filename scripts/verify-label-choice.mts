// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Requests not to add the visible AI label, and their withdrawals (dev-board#3062): what the desktop app sends, and the clean-up 184 days after they end. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';

assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), 'Run in an isolated directory');
process.env.NEXT_PUBLIC_AWD_SITE ||= 'cn';
process.env.AWD_KEY_ENCRYPTION_SECRET = Buffer.alloc(32, 7).toString('base64'); // made up
process.env.AWD_ADMIN_TOKEN = 'synthetic-admin-token';
const intl = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
const { CN_LABEL_CHOICE, CN_LABEL_CHOICE_EARLIER } = await import('@/lib/site-config');
const { getDb } = await import('@/lib/db');
const { createUser } = await import('@/lib/users');
const { issueLoginKey } = await import('@/lib/api-keys');
const { deleteAccount } = await import('@/lib/account-deletion');
const { GET, POST } = await import('@/app/api/account/ai-label/route');
const { LABEL_REQUEST_KEEP_DAYS, labelRequestNotice, purgeLabelRequests, recordLabelRequest } = await import('@/lib/label-request');
type Row = { id: string; userId: string; answer: string; answeredAt: string; receivedAt: string; termsVersion: string };

const person = async (name: string) => { const { user } = await createUser({ username: name, email: `${name}@example.test`, password: 'test-password-only', displayName: name }); return { id: user!.id, key: issueLoginKey(user!.id, 'test').plaintextKey }; };
const rows = (id: string) => getDb().prepare('SELECT * FROM visible_label_request WHERE userId=? ORDER BY rowid').all(id) as Row[];
const a = await person('first'), b = await person('second');
const send = async (body: unknown, key: string | null = a.key) => { const r = await POST(new NextRequest('http://localhost/api/account/ai-label', { method: 'POST', headers: key ? { authorization: `Bearer ${key}` } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) })); return [r.status, await r.json()]; };
const V = '2027-01-14', answer = (o: object = {}) => ({ id: randomUUID(), answer: 'off', answeredAt: '2027-01-15T08:00:00.123Z', termsVersion: V, ...o });

// ---- the version of the terms: asked without a key, and only once they are in force ----
const real = { ...CN_LABEL_CHOICE }, realNow = Date.now;
const version = async (iso: string) => { Date.now = () => Date.parse(iso); try { const r = await GET(); assert.equal(r.status, 200); return await r.json(); } finally { Date.now = realNow; } };
Object.assign(CN_LABEL_CHOICE, { published: '', effective: '' });
assert.deepEqual(await version('2030-01-01T00:00:00Z'), { termsVersion: null }, 'no dates');
Object.assign(CN_LABEL_CHOICE, { published: '2027-01-06', effective: V });
assert.deepEqual(await version('2027-01-13T15:59:59.999Z'), { termsVersion: null }, 'not before 0:00 in Beijing on that day');
assert.deepEqual(await version('2027-01-13T16:00:00Z'), { termsVersion: intl ? null : V });
Object.assign(CN_LABEL_CHOICE, real);
console.log('ok the version of the terms');

// ---- the line in the closing dialog ----
{
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { ClosingFacts } = await import('@/app/[lang]/account/ClosingFacts');
    const root = path.join(import.meta.dirname, '..'), langs = fs.readdirSync(path.join(root, 'dictionaries')), seen = new Set<string>();
    const html = (labelRequest?: string) => renderToStaticMarkup(createElement(ClosingFacts, { facts: ['fact'], labelRequest, openRequest: 'open' }));
    for (const f of langs) {
        const t = JSON.parse(fs.readFileSync(path.join(root, 'dictionaries', f), 'utf8')).accountPage, line: string = t.dangerFactLabelRequest;
        assert.ok(line.includes(String(LABEL_REQUEST_KEEP_DAYS)) && !t.dangerFacts.includes(line), f);
        seen.add(line);
        const at = (now: string, dates: object) => { Object.assign(CN_LABEL_CHOICE, dates); Date.now = () => Date.parse(now); try { return labelRequestNotice(t); } finally { Date.now = realNow; Object.assign(CN_LABEL_CHOICE, real); } };
        const dates = { published: '2027-01-06', effective: V };
        assert.equal(html(at('2030-01-01T00:00:00Z', { published: '', effective: '' })), html(), `${f}: no dates, nothing changes`);
        assert.equal(at('2027-01-13T15:59:59.999Z', dates), '', f);
        assert.equal(at('2027-01-13T16:00:00Z', dates), intl ? '' : line, f);
        assert.equal(html(line).split('<li').length, 4, f);
    }
    assert.equal(langs.length, 20);
    assert.equal(seen.size, 20, 'each language has its own text');
    assert.equal(html().split('<li').length, 3);
    assert.match(fs.readFileSync(path.join(root, 'app/[lang]/account/page.tsx'), 'utf8'), /<DangerZoneSection[^>]*labelRequest=\{labelRequestNotice\(ta\)\}/);
    assert.match(fs.readFileSync(path.join(root, 'app/[lang]/account/DangerZoneSection.tsx'), 'utf8'), /<ClosingFacts[^>]*labelRequest=\{labelRequest\}/);
    console.log('ok the closing dialog says it in every language, and only once the terms are in force');
}

if (intl) {
    CN_LABEL_CHOICE_EARLIER.push(V);
    assert.deepEqual(await send(answer()), [200, { recorded: false, duplicate: false }]);
    assert.deepEqual(rows(a.id), []);
    console.log('ok international site: nothing is stored');
    process.exit(0);
}

// ---- only versions of the terms that have been in force ----
const dated = (o: object) => Object.assign(CN_LABEL_CHOICE, o), CURRENT = '2026-06-09';
for (const dates of [{ published: '', effective: '' }, { published: '2026-06-01', effective: '2099-01-14' }]) {
    dated(dates);
    for (const termsVersion of [V, '2099-01-14']) for (const a of ['off', 'on']) assert.deepEqual(await send(answer({ termsVersion, answer: a })), [200, { recorded: false, duplicate: false }], 'not in force yet');
}
dated({ published: '2026-06-01', effective: CURRENT });
const realWarn = console.warn, warned: unknown[][] = [];
console.warn = (...line: unknown[]) => { warned.push(line); };
const unknown = [400, { error: 'unknown_terms_version' }];
for (const termsVersion of ['2099-01-01', '2026-06-01', '2026-06-10', V]) for (const a of ['off', 'on']) {
    assert.deepEqual(await send(answer({ termsVersion, answer: a })), unknown, termsVersion);
    assert.deepEqual(warned.splice(0), [['[label] unknown_terms_version', termsVersion, a]], 'one line in the log, nothing about the person');
}
assert.deepEqual(rows(a.id), []);
CN_LABEL_CHOICE_EARLIER.push(V); // from here on V has been replaced by CURRENT; what was answered offline under it still arrives
const c = await person('third');
for (const termsVersion of [V, CURRENT]) for (const a of ['off', 'on']) assert.deepEqual(await send(answer({ termsVersion, answer: a }), c.key), [200, { recorded: true, duplicate: false }], termsVersion);
assert.deepEqual(rows(c.id).map(r => [r.termsVersion, r.answer]), [[V, 'off'], [V, 'on'], [CURRENT, 'off'], [CURRENT, 'on']]);
dated({ published: '', effective: '' });
assert.equal((await send(answer({ answer: 'on' }), c.key))[1].recorded, true, 'an earlier version, whatever the current dates');
// The list of earlier versions was not filled in: a withdrawal still arrives when that person asked under the same version, before and after the new one takes effect.
CN_LABEL_CHOICE_EARLIER.length = 0;
const d = await person('fourth');
dated({ published: '2026-06-01', effective: CURRENT });
assert.equal((await send(answer({ termsVersion: CURRENT }), d.key))[1].recorded, true);
for (const [dates, refused] of [[{ published: '2026-06-01', effective: '2099-01-14' }, [200, { recorded: false, duplicate: false }]], [{ published: '2026-07-01', effective: '2026-07-09' }, unknown]] as const) {
    dated(dates);
    const withdrawal = answer({ termsVersion: CURRENT, answer: 'on' });
    assert.deepEqual(await send(withdrawal, d.key), [200, { recorded: true, duplicate: false }], 'the withdrawal is stored');
    assert.deepEqual(await send(withdrawal, d.key), [200, { recorded: false, duplicate: true }]);
    assert.deepEqual(await send(answer({ termsVersion: CURRENT }), d.key), refused, 'a new request is not');
    assert.deepEqual(await send(answer({ termsVersion: V, answer: 'on' }), d.key), refused, 'another version');
    assert.deepEqual(await send(answer({ termsVersion: CURRENT, answer: 'on' })), refused, 'another person');
}
assert.deepEqual(rows(d.id).map(r => r.answer), ['off', 'on', 'on']);
assert.deepEqual(rows(a.id), []);
getDb().prepare("INSERT INTO visible_label_request(id,userId,answer,answeredAt,receivedAt,termsVersion) VALUES('only-on',?,'on','','2026-06-10T00:00:00.000Z','2026-06-10')").run(d.id);
assert.deepEqual(await send(answer({ termsVersion: '2026-06-10', answer: 'on' }), d.key), unknown, 'an earlier withdrawal is not a request');
console.warn = realWarn;
CN_LABEL_CHOICE_EARLIER.push(V);
dated({ published: '2026-06-01', effective: CURRENT });
console.log('ok only versions that have been in force are stored, earlier ones included');

// ---- records from the desktop app ----
const first = answer(), before = Date.now();
assert.deepEqual(await send(first, b.key), [200, { recorded: true, duplicate: false }]);
assert.deepEqual(await send(first, b.key), [200, { recorded: false, duplicate: true }]);
const [stored] = rows(b.id);
assert.equal(rows(b.id).length, 1);
assert.deepEqual({ ...stored, receivedAt: '' }, { ...first, userId: b.id, receivedAt: '' }, 'the four fields, the account and our own time, nothing else');
assert.ok(Date.parse(stored.receivedAt) >= before, 'received time is ours');
for (const other of [{ answer: 'on' }, { answeredAt: '2027-01-15T08:00:00.124Z' }, { termsVersion: '2027-01-15' }]) assert.deepEqual(await send({ ...first, ...other }, b.key), [409, { error: 'id_conflict' }]);
assert.deepEqual(await send(first), [409, { error: 'id_conflict' }], 'another account');
assert.equal((await send(answer(), null))[0], 401);
for (const bad of ['{', '[]', 'null', { ...answer(), file: 'x.docx' }, { ...answer(), exportedAt: '2027-01-15T08:00:00.123Z' }, answer({ id: 'MAC-01' }), answer({ id: randomUUID().toUpperCase() }), answer({ answer: 'yes' }), answer({ answer: true }), answer({ answeredAt: 'yesterday' }), answer({ answeredAt: '2027-02-30T00:00:00.000Z' }), answer({ answeredAt: '2027-01-15T08:00:00Z' }), answer({ termsVersion: 'v1' }), answer({ termsVersion: '2027-99-99' }), { id: randomUUID(), answer: 'off', termsVersion: V }])
    assert.deepEqual(await send(bad), [400, { error: 'invalid_body' }], JSON.stringify(bad));
assert.equal(rows(a.id).length, 0);
for (let i = 0; i < 200; i++) assert.equal((await send(answer()))[0], 200);
assert.deepEqual(await send(answer()), [429, { error: 'too_many' }]);
assert.equal((await send(answer({ answer: 'on' }), b.key))[0], 200, 'one account does not block another');
assert.throws(() => getDb().prepare("UPDATE visible_label_request SET answer='on' WHERE id=?").run(first.id), /never changed/);
console.log('ok desktop: stored once with its own time and ours, only the agreed fields');

// ---- closing the account ----
const kept = rows(b.id), closed = await deleteAccount(b.id, 'zh');
assert.ok('deletedAt' in closed && closed.notes.some(n => /不加 AI 可见标识.*184 天/.test(n)), JSON.stringify(closed));
const none = await deleteAccount((await person('none')).id, 'zh');
assert.ok('deletedAt' in none && !none.notes.some(n => /可见标识/.test(n)), 'nothing is said to someone without such a record');
assert.deepEqual(rows(b.id), kept, 'closing the account keeps every row');
assert.equal((await send(answer(), b.key))[0], 401);
assert.equal(recordLabelRequest(b.id, answer() as never), 'closed');
assert.deepEqual(rows(b.id), kept);
console.log('ok closing: the rows stay, nothing more is accepted, and the person is told');

// ---- the clean-up ----
const db = getDb(), DAY = 86_400_000;
db.prepare('DELETE FROM visible_label_request').run();
const put = (id: string, userId: string, a: 'off' | 'on', receivedAt: string, termsVersion = V, answeredAt = receivedAt) => db.prepare('INSERT INTO visible_label_request(id,userId,answer,answeredAt,receivedAt,termsVersion) VALUES(?,?,?,?,?,?)').run(id, userId, a, answeredAt, receivedAt, termsVersion);
const ids = Object.fromEntries(await Promise.all(['open', 'withdrew', 'two', 'versions', 'again', 'clock', 'left', 'leftLate', 'unclear', 'dispute'].map(async n => [n, (await person(`clean-${n.toLowerCase()}`)).id])));
const start = '2027-02-01T10:00:00.000Z', end = '2027-03-01T10:00:00.000Z', due = new Date(Date.parse(end) + 184 * DAY), early = new Date(due.getTime() - 1);
put('open', ids.open, 'off', start);
put('withdrew-off', ids.withdrew, 'off', start); put('withdrew-on', ids.withdrew, 'on', end);
// Two computers, one withdrawal: one request is still in effect.
put('two-first', ids.two, 'off', start); put('two-second', ids.two, 'off', '2027-02-02T10:00:00.000Z'); put('two-on', ids.two, 'on', end);
// The withdrawal names the version the request was made under.
put('versions-old', ids.versions, 'off', start, '2027-01-14'); put('versions-new', ids.versions, 'off', '2027-02-02T10:00:00.000Z', '2027-02-02'); put('versions-on', ids.versions, 'on', end, '2027-01-14');
put('again-off', ids.again, 'off', start); put('again-on', ids.again, 'on', end); put('again-off2', ids.again, 'off', '2027-03-02T10:00:00.000Z');
// A computer with the wrong date: our own time counts.
put('clock-off', ids.clock, 'off', start, V, '2020-01-01T00:00:00.000Z'); put('clock-on', ids.clock, 'on', '2027-03-20T10:00:00.000Z', V, '2020-02-01T00:00:00.000Z');
put('left', ids.left, 'off', start); put('unclear', ids.unclear, 'off', start); put('nobody', 'no-such-account', 'off', start);
put('leftLate-off', ids.leftLate, 'off', start); put('leftLate-on', ids.leftLate, 'on', end);
put('dispute-off', ids.dispute, 'off', start); put('dispute-on', ids.dispute, 'on', end);
for (const n of ['left', 'leftLate', 'unclear']) assert.ok('deletedAt' in await deleteAccount(ids[n]));
const closedAt = (n: string, at: string) => fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: { id: string }) => u.id === ids[n] ? { ...u, deletedAt: at } : u)));
closedAt('left', end); closedAt('leftLate', '2027-04-01T10:00:00.000Z'); closedAt('unclear', '0 not a time');
const left = () => (db.prepare('SELECT id FROM visible_label_request ORDER BY id').all() as { id: string }[]).map(r => r.id);
const everything = left(), without = (from: string[], ...gone: string[]) => from.filter(x => !gone.includes(x));
assert.equal(purgeLabelRequests(early), 0);
assert.deepEqual(left(), everything, 'nothing goes before the 184 days are over');
fs.writeFileSync('data/consent-hold.txt', '*\n');
assert.equal(purgeLabelRequests(due), 0);
fs.writeFileSync('data/consent-hold.txt', `${ids.dispute} 投诉处理中`);
assert.throws(() => purgeLabelRequests(due), /not an account id/);
fs.rmSync('data/consent-hold.txt'); fs.mkdirSync('data/consent-hold.txt');
assert.throws(() => purgeLabelRequests(due));
fs.rmdirSync('data/consent-hold.txt');
assert.deepEqual(left(), everything, 'nothing goes while the list of accounts on hold cannot be read');
fs.writeFileSync('data/consent-hold.txt', `${ids.dispute.toUpperCase()} # 2027-08 投诉\n`);
assert.equal(purgeLabelRequests(due), 11);
const rest = without(everything, 'withdrew-off', 'withdrew-on', 'two-second', 'two-on', 'versions-old', 'versions-on', 'again-off', 'again-on', 'left', 'leftLate-off', 'leftLate-on');
assert.deepEqual(left(), rest, 'the request and its withdrawal go together; a request still in effect stays');
fs.rmSync('data/consent-hold.txt');
assert.equal(purgeLabelRequests(due), 2, 'off hold');
const last = without(rest, 'dispute-off', 'dispute-on');
assert.equal(purgeLabelRequests(new Date(Date.parse('2027-03-20T10:00:00.000Z') + 184 * DAY - 1)), 0);
assert.equal(purgeLabelRequests(new Date(Date.parse('2027-03-20T10:00:00.000Z') + 184 * DAY)), 2);
assert.equal(purgeLabelRequests(new Date('2090-01-01T00:00:00.000Z')), 0);
assert.deepEqual(left(), without(last, 'clock-off', 'clock-on'), 'requests in effect stay, and so do rows without a usable closing time');
assert.deepEqual(left(), ['again-off2', 'nobody', 'open', 'two-first', 'unclear', 'versions-new']);
console.log('ok clean-up: 184 days after we received the withdrawal, or after closing');

// ---- where it runs ----
closedAt('unclear', new Date(Date.now() - 185 * DAY).toISOString());
put('old', ids.unclear, 'off', new Date(Date.now() - 200 * DAY).toISOString());
const { POST: reconcile } = await import('@/app/api/admin/ai/reconcile/route');
const body = await (await reconcile(new NextRequest('http://localhost/x', { method: 'POST', headers: { 'x-awd-admin-token': 'synthetic-admin-token' } }))).json();
assert.equal(body.oldLabelRequests, 2, JSON.stringify(body));
const timers = fs.readFileSync(path.join(import.meta.dirname, '..', 'instrumentation.ts'), 'utf8').split('setInterval(').slice(1).filter(t => t.includes('purgeLabelRequests('));
assert.equal(timers.length, 1);
assert.match(timers[0], /\}, 3_600_000\)\.unref\(\)/, 'once an hour');
console.log('ok the hourly job and the site process both run it');
