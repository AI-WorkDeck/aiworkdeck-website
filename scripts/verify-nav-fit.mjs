// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Browser check for dev-board#2842: from 1024 to 1536 px the top navigation fits in every language, signed out and
// signed in. Download and the account entry stay fully visible, nothing wraps or overlaps, the page never scrolls sideways.
// Requires Playwright; give one preview build per site (NEXT_PUBLIC_AWD_SITE=cn / intl):
// node scripts/verify-nav-fit.mjs http://127.0.0.1:3000 http://127.0.0.1:3001
// NAV_FIT_STEP=8 also walks every 8th width; NAV_FIT_SELFTEST=1 widens a label and must fail.
import fs from 'node:fs';
import { chromium } from 'playwright';

const bases = process.argv.slice(2);
if (!bases.length) throw Error('Provide at least one preview URL');
const locales = fs.readdirSync('dictionaries').filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
if (locales.length !== 20) throw Error(`Expected 20 locales, found ${locales.length}`);
const widths = new Set([1024, 1152, 1280, 1366, 1440, 1279, 1439, 1535, 1536]);
const step = Number(process.env.NAV_FIT_STEP || 0);
if (step) for (let w = 1024; w <= 1536; w += step) widths.add(w);
const sizes = [...widths].sort((a, b) => a - b);
const user = { id: 'nav-fit', username: 'nav-fit', displayName: 'Nav Fit' };

// Runs in the page.
function inspect() {
    const problems = [], vw = document.documentElement.clientWidth;
    const bar = document.querySelector('[data-site-header] > div');
    if (document.documentElement.scrollWidth > vw) problems.push(`page is ${document.documentElement.scrollWidth - vw}px too wide`);
    if (bar.scrollWidth > bar.clientWidth) problems.push(`bar is ${bar.scrollWidth - bar.clientWidth}px too wide`);
    const shown = [...bar.querySelectorAll('a, button, :scope > span')].filter(e => e.getClientRects().length);
    const name = e => (e.textContent.trim() || e.getAttribute('aria-label') || e.tagName).slice(0, 30);
    const boxes = shown.map(e => [name(e), e.getBoundingClientRect()]);
    for (const [n, r] of boxes) if (r.left < -0.5 || r.right > vw + 0.5) problems.push(`"${n}" is cut off`);
    boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, q]) => {
        if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 0.5) problems.push(`"${a}" overlaps "${b}"`);
    }));
    const text = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
    while (text.nextNode()) {
        const range = document.createRange(); range.selectNodeContents(text.currentNode);
        const tops = [...range.getClientRects()].filter(r => r.width).map(r => Math.round(r.top));
        if (tops.length && Math.max(...tops) - Math.min(...tops) > 6) problems.push(`"${text.currentNode.textContent}" wraps`);
    }
    if (shown.filter(e => e.matches('a[href$="/start"]')).length !== 1) problems.push('Download is not shown exactly once');
    if (shown.filter(e => e.matches('a[href$="/account"]')).length !== 1) problems.push('the account entry is not shown exactly once');
    return problems;
}

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'], ...(executablePath ? { executablePath } : {}) });
const jobs = bases.flatMap(base => locales.flatMap(lang => [null, user].map(account => ({ base, lang, account }))));
const failures = [];
let checks = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
    for (let job; (job = jobs.shift());) {
        const { base, lang, account } = job;
        const context = await browser.newContext({ viewport: { width: 1024, height: 800 } });
        const page = await context.newPage();
        await page.route('**/api/auth/me', r => r.fulfill({ json: { user: account } }));
        await page.route('**/api/github-stars', r => r.fulfill({ json: { stars: 12345 } }));
        await page.goto(`${base}/${lang}`, { waitUntil: 'load' });
        await page.locator('[data-site-header] > div a[href$="/account"]').waitFor({ state: 'attached' });
        await page.locator('[data-site-header] a[target="_blank"] span').waitFor({ state: 'attached' });
        await page.evaluate(() => document.fonts.ready);
        if (process.env.NAV_FIT_SELFTEST) await page.evaluate(() => { document.querySelectorAll('[data-site-header] > div a[href$="/start"]').forEach(e => { e.textContent = 'Download '.repeat(60); }); });
        for (const width of sizes) {
            await page.setViewportSize({ width, height: 800 });
            await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
            checks++;
            for (const p of await page.evaluate(inspect)) failures.push(`${base} ${lang} ${width} ${account ? 'signed in' : 'signed out'}: ${p}`);
        }
        await context.close();
    }
}));
await browser.close();
if (failures.length) { console.error(failures.slice(0, 60).join('\n')); console.error(`${failures.length} problems in ${checks} checks`); process.exit(1); }
console.log(`Navigation fits: ${checks} checks (${bases.length} site(s), ${locales.length} languages, ${sizes.length} widths, signed out and in).`);
