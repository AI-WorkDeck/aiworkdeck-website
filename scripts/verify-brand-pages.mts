// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads the main pages of a running build and looks for texts that broke because the brand lacks something: empty
// brackets, a dangling "and", unreplaced tokens. Visible text only.
// A page the brand has must answer, and a page it leaves out must be a 404. Reads the values of the last `npm run brand`.
//   npx tsx scripts/verify-brand-pages.mts http://127.0.0.1:3000 [zh en ...]
import assert from 'node:assert/strict';
import generated from '../lib/brand.generated.json';
import legal from '../lib/brand-legal.generated.json';
import { isOffered } from '../lib/features';

const [base, ...langs] = process.argv.slice(2);
const PAGES = ['', '/start', '/account', '/pricing', '/faq', '/marketplace', '/marketplace/plugins', '/plugins/submit', '/plugins/develop',
  '/community', '/community/chat', '/quiz', '/membership', '/deployment', '/workspace', '/about', '/legal/privacy', '/legal/terms', '/legal/mobile-privacy',
  '/legal/mobile-account-deletion', '/legal/transcription-names', '/get-app', '/admin', '/updates', '/articles', '/videos', '/transparency', '/contributors'];
const site = process.env.NEXT_PUBLIC_AWD_SITE === 'intl' ? 'intl' : 'cn';
const exists = (page: string) => isOffered(page) && (page !== '/legal/mobile-privacy' || !!(legal as Record<string, Record<string, string[]>>)[site]?.['mobile-privacy']?.length);
const BROKEN: [RegExp, string][] = [
  [/\[\[[a-z.:]+\]\]/, 'unreplaced token'], [/(?<!\w)[（(]\s*[)）]/, 'empty brackets'], [/[（(]\s+(?:and|or)\b|[（(]\s*[和與与及][\s)）]/, 'dangling "and"'],
  [/\b(?:and|or)\s*(?:[)）]|\.(?=\s|$))|\b(?:and|or)\s+[,;]/, 'dangling "and"'], [/[和与與]\s*[。，；）]/, 'dangling "and"'], [/[^\s.。!?][ \u00a0]{2,}\S/, 'double space'],
  [/\b(?:undefined|null|NaN)\b/, 'missing value'],
];
// The patterns must find what happens without the guards, and must accept ordinary text.
const broken = (text: string) => BROKEN.some(([re]) => re.test(text));
for (const text of ['the international site ().', '国际站（）与美国站（）共用', 'international (example.test and ).', 'Everyone else uses , or  in the US.', '使用 [[brand]] 时']) assert.ok(broken(text), text);
for (const text of ['call awd.ui.openWorkspace() first', 'opens .txt and .md files', 'conditions and, where enabled, records', 'proceed collectively.  If you', 'PowerPoint (or their WPS equivalents)']) assert.ok(!broken(text), text);
let failed = 0; let read = 0;
const links = new Map<string, string>(); // address without language: the first page that links to it
for (const lang of langs.length ? langs : generated.locales.filter(l => l === 'zh' || l === 'en')) {
  for (const page of PAGES) {
    const url = `${base}/${lang}${page}`;
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) brand-check' }, redirect: 'follow' });
    if (!exists(page)) {
      if (res.status !== 404) { failed += 1; console.error(`FAIL  ${lang}${page}: HTTP ${res.status}, but the brand leaves this page out`); }
      continue;
    }
    if (!res.ok) { failed += 1; console.error(`FAIL  ${lang}${page}: HTTP ${res.status}`); continue; }
    read += 1;
    const source = await res.text();
    for (const [, href] of source.matchAll(/<a\b[^>]*?\shref="(\/(?!\/|api\/)[^"?#]*)/g)) if (!links.has(href)) links.set(href, `${lang}${page}`);
    const html = source.replace(/<(script|style|pre|code)\b[\s\S]*?<\/\1\s*>/gi, '\n');
    // One text node at a time: a gap between two elements is layout, not a broken sentence.
    for (const node of html.split(/<[^>]*>/)) {
      const text = node.replace(/&#x27;|&quot;/g, "'").replace(/&amp;/g, '&').replace(/\s*\n\s*/g, ' ').trim();
      for (const [re, why] of BROKEN) if (re.test(text)) { failed += 1; console.error(`FAIL  ${lang}${page}: ${why}: ${text.slice(0, 220)}`); }
    }
  }
}
// Links inside the site lead to pages that exist.
for (const [href, from] of links) {
  const res = await fetch(base + href, { redirect: 'follow' });
  const body = await res.text();
  if (!res.ok) { failed += 1; console.error(`FAIL  ${from}: links to ${href}: HTTP ${res.status}`); continue; }
  if ((href === '/web' || href === '/web/') && !/<html\b/i.test(body)) { failed += 1; console.error(`FAIL  ${from}: links to ${href}: expected HTML document`); }
}
console.log(`${read} pages read, ${links.size} links followed, ${failed} problem(s)`);
process.exit(failed ? 1 : 0);
