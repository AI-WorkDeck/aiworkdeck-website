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

process.env.AWD_MAIL_RESEND_KEY = 're_test_fixture';
process.env.AWD_MAIL_FROM = 'AI WorkDeck <no-reply@example.test>';
const mails: string[] = [];
globalThis.fetch = (async (_: unknown, init: RequestInit) => {
  mails.push(JSON.parse(String(init.body)).text);
  return new Response('{"id":"x"}', { status: 200 });
}) as typeof fetch;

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
const links = mails.flatMap(text => text.match(/https:\/\/\S+/g) ?? []);
const { origin, defaultLocale } = siteConfig;
const expected = new Set([
  `${origin}/${defaultLocale}/community/post/${post.id}`, `${origin}/${defaultLocale}/u/${author.username}`,
  ...awards.flatMap(a => [`${origin}/zh/cert/${a.id}`, `${origin}/en/cert/${a.id}`]),
]);
assert.deepEqual(new Set(links), expected);
console.log(`PASS ${siteConfig.id}: ${links.length} links in ${mails.length} mails lead to ${origin}`);

// ---- The website form: the inbox gets everything, the mail and the log get nothing the person wrote ----
process.env.AWD_FEATURE_REQUEST_NOTIFY_TO = 'maintainer@example.test';
const { POST } = await import('@/app/api/feature-request/route');
const { NextRequest } = await import('next/server');
const written = { text: 'request-title-marker\nrequest-body-marker, please add this', contact: 'contact-marker@example.test' };
const markers = ['request-title-marker', 'request-body-marker', 'contact-marker'];
type Mail = { to: string[]; subject: string; text: string };
let sent: Mail[] = [], inbox = '', answer: () => Response = () => Response.json({ code: 0, data: { id: 4711 } });
globalThis.fetch = (async (to: unknown, init: RequestInit) => {
  if (String(to).includes('resend')) { sent.push(JSON.parse(String(init.body))); return new Response('{"id":"x"}', { status: 200 }); }
  assert.match(String(to), /\/api\/feedback\/ingest$/);
  inbox = String((init.body as FormData).get('payload'));
  return answer();
}) as typeof fetch;
const logged: string[] = [];
const real = { warn: console.warn, error: console.error };
const submit = async () => {
  sent = []; inbox = ''; logged.length = 0;
  console.warn = console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
  try {
    const res = await POST(new NextRequest(`${origin}/api/feature-request`, { method: 'POST', body: JSON.stringify({ ...written, lang: 'zh' }) }));
    return { status: res.status, body: await res.json() };
  } finally { Object.assign(console, real); }
};
const clean = (what: string) => { for (const m of markers) assert.ok(!what.includes(m), `${m} in: ${what}`); };

assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
for (const m of markers) assert.ok(inbox.includes(m), 'the inbox still gets the whole request');
assert.equal(sent.length, 1);
clean(JSON.stringify(sent)); clean(logged.join('\n'));
assert.deepEqual(sent[0].to, ['maintainer@example.test']);
for (const w of [/#4711/, new RegExp(`站点：${siteConfig.id}\\b`), /类型：需求/, /时间：\d{4}-\d\d-\d\d \d\d:\d\d（北京时间）/, /https:\/\/www\.aiworkdeck\.com\/zh\/admin\?tab=feedback&fb=4711\s/]) assert.match(`${sent[0].subject}\n${sent[0].text}`, w);

answer = () => new Response('', { status: 503 });
assert.deepEqual(await submit(), { status: 200, body: { ok: true } });
assert.equal(sent.length, 1);
clean(JSON.stringify(sent)); clean(logged.join('\n'));
assert.match(sent[0].text, /feature-requests-fallback\.jsonl/, 'says where to read it when the inbox did not get it');
const kept = fs.readFileSync('data/feature-requests-fallback.jsonl', 'utf8');
for (const m of markers) assert.ok(kept.includes(m), 'the local copy still has the whole request');

answer = () => Response.json({ code: 1, message: `not accepted: ${written.text}` });
assert.equal((await submit()).status, 400);
assert.equal(sent.length, 0);
clean(logged.join('\n'));
console.log(`PASS ${siteConfig.id}: the mail about a website request has its number, site, type, time and link only`);
