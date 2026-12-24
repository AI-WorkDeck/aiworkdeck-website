// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The brand's content switches and its own emails. Run `npm run brand` first; the expected result depends on the brand. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NextRequest } from 'next/server';

const { brand } = await import('@/lib/brand');
const { isOffered, offeredLinks, DONATIONS } = await import('@/lib/features');
const { middleware } = await import('@/middleware');
const { siteConfig } = await import('@/lib/site-config');
const { brandMail } = await import('@/lib/mail-template');
const { features } = brand;

const status = (path: string) => middleware(new NextRequest(`${siteConfig.origin}/en${path}`))?.headers.get('x-middleware-rewrite')?.endsWith('/not-offered') ? 404 : 200;
const marketing = ['/articles', '/videos', '/videos/ep-lit-01', '/faq', '/updates', '/workspace', '/deployment'];
for (const path of marketing) assert.equal(status(path), features.marketingContent === 'default' ? 200 : 404, path);
for (const path of ['/contributors', '/transparency']) assert.equal(status(path), features.openSourceCards ? 200 : 404, path);
const sold = brand.pricing[siteConfig.id] ?? {};
assert.equal(status('/pricing'), sold.pro || sold.topUp || Object.keys(sold.unlocks ?? {}).length ? 200 : 404, '/pricing');
for (const [path, on] of [['/community', features.community], ['/community/post/1', features.community], ['/community/chat', features.chatRoom], ['/quiz', features.quiz], ['/membership', features.membershipTiers]] as const) assert.equal(status(path), on ? 200 : 404, path);
for (const path of ['', '/start', '/marketplace', '/legal/terms', '/faqs']) assert.equal(status(path), 200, path);
assert.equal(DONATIONS, !!features.donations);
assert.deepEqual(offeredLinks([{ href: '' }, { href: '/en/faq#pricing' }, { href: '/en/start' }, { href: 'https://example.org' }]).map(l => l.href),
  [...(isOffered('/faq') ? ['/en/faq#pricing'] : []), '/en/start', 'https://example.org']);

const own = JSON.parse(fs.readFileSync(new URL('../lib/brand-mail.generated.json', import.meta.url), 'utf8'));
const mail = brandMail({ name: 'sign-in-code', vars: { code: '<b>1</b>', minutes: '15' } });
assert.equal(!!mail, !!own['sign-in-code']);
if (mail) {
  assert.ok(mail.html.includes('&lt;b&gt;1&lt;/b&gt;') && !mail.html.includes('[['), 'values are escaped, tokens replaced');
  assert.ok(mail.text.includes('<b>1</b>') && !/<\/?p>/.test(mail.text), 'the text part has the value and no markup');
}
assert.equal(brandMail({ name: 'badge-awarded', vars: {} }), null, 'without a template the built-in text is sent');
console.log(`features and emails of ${brand.id}: OK`);
