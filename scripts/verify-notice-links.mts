// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Mails about comments and badges link to the site that sent them. Posts, profiles and certificates are stored per site;
 * the other site answers 404. Run in an empty folder, once per NEXT_PUBLIC_AWD_SITE. No mail is sent.
 */
import assert from 'node:assert/strict';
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
