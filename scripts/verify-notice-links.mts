// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Mails about comments and badges link to the site that sent them. Posts, profiles and certificates are stored per site;
 * the other site answers 404. The mail about a request sent through the website form carries a number and a link to the
 * admin page, not what the person wrote. Run in an empty folder, once per NEXT_PUBLIC_AWD_SITE. No mail is sent.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const serverOnly = req.resolve('server-only');
req.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {} } as unknown as NodeJS.Module;

// The inbox of the website form; everything else goes to the fake mail service.
let inbox = '', answer: () => Response = () => Response.json({ code: 0, data: { id: 4711 } });
globalThis.fetch = (async (to: unknown, init: RequestInit) => {
  assert.match(String(to), /\/api\/feedback\/ingest$/);
  inbox = String((init.body as FormData).get('payload'));
  return answer();
}) as typeof fetch;
const { fakeMail } = await import('./fake-mail.mjs');
const { mails, attempts, leaks, replies } = await fakeMail();

const { siteConfig } = await import('@/lib/site-config');
const { createUser } = await import('@/lib/users');
const { addPost, addPostComment } = await import('@/lib/forum');
const { addComment } = await import('@/lib/profile-comments');
const { createSkill } = await import('@/lib/skills-store');
const { evaluateUserBadges, listAwards } = await import('@/lib/badges');

const user = async (name: string) => {
  const { user, error } = await createUser({ username: name, email: `${name}@example.test`, password: 'test-only-password', displayName: name });
  assert.ok(user, error);
  return user;
};
const author = await user('notice-author');
const reader = await user('notice-reader');

const { post, error } = addPost({ type: 'thread', title: 'Title', content: 'Text of the post', tag: 'practice', authorUserId: author.id });
assert.ok(post, error);
assert.ok(addPostComment({ postId: post.id, authorUserId: reader.id, content: 'A comment' }).comment);
assert.ok(addComment({ profileUserId: author.id, authorUserId: reader.id, content: 'A comment' }).comment);
const skill = createSkill({ id: 'notice-skill', name: 'Skill', description: 'A skill for this test', triggers: ['contract'], prompt: 'Read the contract and list the risks in a table, with the clause number.' }, author.id);
assert.ok(skill.skill, skill.error);
const awards = evaluateUserBadges(author.id);
assert.ok(awards.length && listAwards(author.id).length === awards.length);

for (let i = 0; i < 50 && mails.length < 2 + awards.length; i += 1) await new Promise(done => setTimeout(done, 100));
assert.equal(mails.length, 2 + awards.length, 'one mail for each comment and badge');
const links = mails.flatMap(m => m.text.match(/https:\/\/\S+/g) ?? []);
const { origin, defaultLocale } = siteConfig;
const expected = new Set([
  `${origin}/${defaultLocale}/community/post/${post.id}`, `${origin}/${defaultLocale}/u/${author.username}`,
  ...awards.flatMap(a => [`${origin}/zh/cert/${a.id}`, `${origin}/en/cert/${a.id}`]),
]);
assert.deepEqual(new Set(links), expected);
assert.deepEqual(leaks, []);
console.log(`PASS ${siteConfig.id}: ${links.length} links in ${mails.length} mails lead to ${origin}`);

// ---- The website form: the inbox gets everything, the mail and the log get nothing the person wrote ----
process.env.AWD_FEATURE_REQUEST_NOTIFY_TO = 'maintainer@example.test';
const { POST } = await import('@/app/api/feature-request/route');
const { NextRequest } = await import('next/server');
const written = { text: 'request-title-marker\nrequest-body-marker, please add this', contact: 'contact-marker@example.test' };
const markers = ['request-title-marker', 'request-body-marker', 'contact-marker'];
let sent: typeof mails = [];
const logged: string[] = [];
const real = { warn: console.warn, error: console.error };
let visitor = 0;
// The limits count in hours and days; only this process moves its clock, and only forward.
const minute = 60_000, hour = 60 * minute, realNow = Date.now;
let ahead = 0;
Date.now = () => realNow() + ahead;
const wait = (ms: number) => { ahead += ms; };
// Each request comes from its own address unless one is given: the form itself takes 5 an hour from one address.
const submit = async (address = `203.0.113.${visitor += 1}`) => {
  const before = mails.length; inbox = ''; logged.length = 0;
  console.warn = console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
  try {
    const res = await POST(new NextRequest(`${origin}/api/feature-request`, { method: 'POST', headers: { 'x-real-ip': address }, body: JSON.stringify({ ...written, lang: 'zh' }) }));
    return { status: res.status, body: await res.json() };
  } finally { Object.assign(console, real); sent = mails.slice(before); }
};
const clean = (what: string) => { for (const m of markers) assert.ok(!what.includes(m), `${m} in: ${what}`); };

assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
for (const m of markers) assert.ok(inbox.includes(m), 'the inbox still gets the whole request');
assert.equal(sent.length, 1);
clean(JSON.stringify(sent)); clean(logged.join('\n'));
assert.deepEqual(sent[0].to, ['maintainer@example.test']);
for (const w of [/#4711/, new RegExp(`站点：${siteConfig.id}\\b`), /类型：需求/, /时间：\d{4}-\d\d-\d\d \d\d:\d\d（北京时间）/, /https:\/\/www\.aiworkdeck\.com\/zh\/admin\?tab=feedback&fb=4711(\s|$)/]) assert.match(`${sent[0].subject}\n${sent[0].text}`, w);

answer = () => new Response('', { status: 503 });
assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
assert.equal(sent.length, 1);
clean(JSON.stringify(sent)); clean(logged.join('\n'));
assert.match(sent[0].text, /feature-requests-fallback\.jsonl/, 'says where to read it when the inbox did not get it');
assert.match(sent[0].text, /不可达/);
assert.doesNotMatch(sent[0].text, /限流/);
const file = 'data/feature-requests-fallback.jsonl';
const copies = () => fs.readFileSync(file, 'utf8').trim().split('\n');
assert.equal(copies().length, 1);
for (const m of markers) assert.ok(copies()[0].includes(m), 'the local copy still has the whole request');

// The inbox takes no more for now (429): kept here and mailed as well, and the mail gives that reason
wait(30 * minute);
answer = () => new Response('', { status: 429 });
assert.deepEqual(await submit(), { status: 200, body: { ok: true } }, 'the inbox answers 429');
assert.equal(sent.length, 1);
clean(JSON.stringify(sent)); clean(logged.join('\n'));
assert.match(sent[0].text, /限流/);
assert.doesNotMatch(sent[0].text, /不可达/);
assert.match(sent[0].text, /feature-requests-fallback\.jsonl/);
assert.match(logged.join('\n'), /限流: status=429/, 'the log says so too');
assert.equal(copies().length, 2);
for (const m of markers) assert.ok(copies()[1].includes(m), 'the local copy has the whole request');

// Nothing kept anywhere: never say it was received. A folder in place of the file makes the write fail.
fs.renameSync(file, `${file}.aside`); fs.mkdirSync(file);
for (const status of [429, 503]) {
  answer = () => new Response('', { status });
  assert.deepEqual(await submit(), { status: 500, body: { ok: false, error: 'server' } }, `the inbox answers ${status} and the local copy fails`);
  assert.equal(sent.length, 0, 'no mail that points to a copy that is not there');
  clean(logged.join('\n'));
}
fs.rmdirSync(file); fs.renameSync(`${file}.aside`, file);

// The form's own limit is unchanged: the sixth request in an hour from one address is refused and not kept
for (let i = 0; i < 5; i += 1) assert.equal((await submit('198.51.100.1')).status, 200);
const keptBefore = copies().length;
assert.deepEqual(await submit('198.51.100.1'), { status: 429, body: { ok: false, error: 'rate_limited' } });
assert.equal(inbox, ''); assert.equal(sent.length, 0); assert.equal(copies().length, keptBefore);

// One mail in 30 minutes about local copies, for the whole site; the copies themselves are all kept
answer = () => new Response('', { status: 429 });
wait(30 * minute);
for (const [after, mailed] of [[0, 1], [0, 0], [29 * minute, 0], [minute, 1]]) {
  wait(after);
  const kept = copies().length;
  assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
  assert.equal(sent.length, mailed, `${after / minute} minutes later`);
  assert.equal(copies().length, kept + 1, 'kept with or without a mail');
  if (mailed) assert.match(sent[0].text, /30 分钟内/, 'the mail says that more may follow without one');
  else assert.match(logged.join('\n'), /不发邮件/);
  clean(JSON.stringify(sent)); clean(logged.join('\n'));
}
// Two at the same moment are one mail as well
wait(30 * minute);
const mailsBefore = mails.length;
await Promise.all([submit(), submit()]);
assert.equal(mails.length, mailsBefore + 1);

// Mails about requests in the inbox have no such pause, and one without a number is not called unreachable
answer = () => Response.json({ code: 0, data: {} });
for (let i = 0; i < 2; i += 1) {
  const kept = copies().length;
  assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /编号：（无）/);
  assert.doesNotMatch(sent[0].text, /不可达|限流|fallback/);
  assert.equal(copies().length, kept, 'the inbox has it, so nothing is kept here');
}

// Kept, but the mail fails: still received. For 5 minutes nothing more is tried, then one mail is
answer = () => new Response('', { status: 503 });
wait(30 * minute);
replies.push('no');
const keptWithoutMail = copies().length;
assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
assert.equal(sent.length, 0);
assert.equal(copies().length, keptWithoutMail + 1);
for (const m of markers) assert.ok(copies().at(-1)!.includes(m));
clean(logged.join('\n'));
for (const after of [0, 4 * minute]) {
  wait(after);
  const kept = copies().length, tried = attempts.length;
  assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
  assert.equal(attempts.length, tried, 'no try within 5 minutes of a failed one');
  assert.equal(copies().length, kept + 1);
  assert.equal(logged.filter(line => line.includes('不发邮件')).length, 1);
  clean(logged.join('\n'));
}
wait(minute);
const triedByThen = attempts.length;
assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
assert.equal(sent.length, 1, 'tried again 5 minutes after a failed one');
assert.equal(attempts.length, triedByThen + 1);
wait(29 * minute);
await submit();
assert.equal(sent.length, 0, 'and once sent, the pause is 30 minutes again');

// The file stops at 5 MB: nothing is added, nothing is mailed, and the visitor is told
const whole = fs.readFileSync(file);
const limit = 5 * 1024 * 1024;
wait(30 * minute);
for (const status of [429, 503]) {
  answer = () => new Response('', { status });
  fs.truncateSync(file, limit);
  assert.deepEqual(await submit(), { status: 500, body: { ok: false, error: 'server' } });
  assert.equal(fs.statSync(file).size, limit);
  assert.equal(sent.length, 0);
  assert.match(logged.join('\n'), /5 MB/);
  clean(logged.join('\n'));
}
fs.truncateSync(file, limit - 1);
assert.equal((await submit()).status, 200, 'one byte below it still takes one');
fs.writeFileSync(file, whole);

// One address: 20 in 24 hours, whether the inbox takes them or not
answer = () => Response.json({ code: 0, data: { id: 4711 } });
delete process.env.AWD_FEATURE_REQUEST_NOTIFY_TO;
wait(24 * hour);
for (let i = 0; i < 20; i += 1) {
  if (i && i % 5 === 0) wait(hour);
  assert.equal((await submit('198.51.100.2')).status, 200, `request ${i + 1} of the day`);
}
wait(hour);
assert.deepEqual(await submit('198.51.100.2'), { status: 429, body: { ok: false, error: 'quota' } });
assert.equal(inbox, '', 'not sent on');
assert.equal((await submit()).status, 200, 'other addresses are not affected');
wait(20 * hour);
assert.equal((await submit('198.51.100.2')).status, 200, '24 hours after the first ones');

// The whole site: 200 local copies in 24 hours; what the inbox takes is not counted
answer = () => new Response('', { status: 429 });
wait(24 * hour);
const keptByThen = copies().length;
for (let i = 0; i < 200; i += 1) assert.equal((await submit(`2001:db8::${i}`)).status, 200, `copy ${i + 1} of the day`);
assert.equal(copies().length, keptByThen + 200);
assert.deepEqual(await submit(), { status: 500, body: { ok: false, error: 'server' } });
assert.equal(copies().length, keptByThen + 200);
assert.match(logged.join('\n'), /200/);
clean(logged.join('\n'));
answer = () => Response.json({ code: 0, data: { id: 4711 } });
assert.equal((await submit()).status, 200, 'the inbox still takes requests');
answer = () => new Response('', { status: 429 });
wait(24 * hour);
assert.equal((await submit()).status, 200, 'a day later there is room again');
process.env.AWD_FEATURE_REQUEST_NOTIFY_TO = 'maintainer@example.test';

answer = () => Response.json({ code: 1, message: `not accepted: ${written.text}` });
assert.equal((await submit()).status, 400);
assert.equal(sent.length, 0);
clean(logged.join('\n'));
assert.deepEqual(leaks, []);
console.log(`PASS ${siteConfig.id}: the mail about a website request has its number, site, type, time and link only`);
