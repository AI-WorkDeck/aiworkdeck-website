// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Browser regression for dev-board#2369: close a video in landscape, rotate back to portrait,
// and the list must show that episode again (play button and title in view), unless the user
// scrolled after closing. Also checks the no-rotation path, desktop and the series anchors.
// Requires Playwright; run against a preview build:
// node scripts/verify-video-rotate-restore.mjs http://127.0.0.1:3000
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const [base] = process.argv.slice(2);
if (!base) throw Error('Provide the preview URL');
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
const PORTRAIT = { width: 390, height: 844 }, LANDSCAPE = { width: 844, height: 390 };
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); console.log(ok ? 'ok  ' : 'FAIL', msg); };

async function open(lang, viewport, mobile, reducedMotion = 'no-preference') {
    const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion });
    // count programmatic scrolls, so a user who scrolled can be shown to keep the position
    await context.addInitScript(() => {
        window.__scrolls = 0;
        const wrap = (o, k) => { const f = o[k]; o[k] = function (...a) { window.__scrolls++; return f.apply(this, a); }; };
        wrap(Element.prototype, 'scrollIntoView'); wrap(window, 'scrollTo'); wrap(window, 'scrollBy');
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/${lang}/videos#nonlit`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    return { context, page, errors };
}
async function playAndClose(page, ep, how, mobile, { rotate = true } = {}) {
    const btn = page.locator('#nonlit button.ide-play').nth(ep - 1);
    await btn.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(200);
    mobile ? await btn.tap() : await btn.click();
    await page.locator('dialog[open]').waitFor();
    // the bug needs a playing video (a player that never loads does not show it); this needs the real media mapping
    await page.waitForFunction(() => { const v = document.querySelector('dialog[open] video'); return v && v.readyState >= 2 && v.currentTime > 0.1; }, null, { timeout: 120000 });
    if (rotate) { await page.setViewportSize(LANDSCAPE); await page.waitForTimeout(300); }
    if (how === 'button') mobile ? await page.locator('.ide-video-close').tap() : await page.locator('.ide-video-close').click();
    else { await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); }
    await page.waitForTimeout(400);
    assert.equal(await page.locator('dialog[open]').count(), 0, 'player closed');
    assert.equal(await page.locator('video').count(), 0, 'video element gone, so the sound has stopped');
    return btn;
}
const state = btn => btn.evaluate(e => {
    const li = e.closest('li'), r = li.getBoundingClientRect(), t = li.querySelector('.ide-episode-title').getBoundingClientRect(), b = e.getBoundingClientRect();
    // visible = below the fixed site header and above the bottom edge; series = the section at the middle of the screen
    const head = Math.max(0, document.querySelector('[data-site-header]')?.getBoundingClientRect().bottom ?? 0);
    const mid = [...document.querySelectorAll('section[id]')].find(s => { const q = s.getBoundingClientRect(); return q.top <= innerHeight / 2 && q.bottom >= innerHeight / 2; });
    return { y: Math.round(scrollY), inView: b.top >= head && b.bottom <= innerHeight && t.top >= head && t.bottom <= innerHeight, focus: document.activeElement === e, series: mid?.id, cardTop: Math.round(r.top) };
});

for (const lang of ['zh', 'en']) {
    for (const ep of [1, 4]) {
        for (const [how, motion] of [['button', 'no-preference'], ['escape', 'no-preference'], ['escape', 'reduce']]) {
            const { context, page, errors } = await open(lang, PORTRAIT, true, motion);
            const btn = await playAndClose(page, ep, how, true);
            await page.waitForTimeout(300);
            const land = await state(btn);
            check(land.inView, `${lang} ep${ep} ${how} ${motion}: right after closing in landscape the episode is in view (${JSON.stringify(land)})`);
            await page.setViewportSize(PORTRAIT);
            await page.waitForTimeout(600);
            const s = await state(btn);
            check(s.inView && s.focus && s.series === 'nonlit', `${lang} ep${ep} ${how} ${motion}: after rotating back the episode is in view (${JSON.stringify(s)})`);
            check(errors.length === 0, `${lang} ep${ep} ${how} ${motion}: no page errors ${errors.join('; ')}`);
            await context.close();
        }
    }
    // the user scrolls after closing: rotating back must not take the position
    {
        const { context, page } = await open(lang, PORTRAIT, true);
        const btn = await playAndClose(page, 1, 'button', true);
        await page.mouse.wheel(0, -600);
        await page.waitForTimeout(300);
        const before = await page.evaluate(() => window.__scrolls);
        await page.setViewportSize(PORTRAIT);
        await page.waitForTimeout(600);
        const after = await page.evaluate(() => window.__scrolls);
        check(after === before, `${lang}: after the user scrolled, rotating back makes no scroll call (${before} -> ${after})`);
        await context.close();
    }
    // no rotation, and desktop: closing does not move the page
    for (const [viewport, mobile, label] of [[PORTRAIT, true, 'phone'], [{ width: 1280, height: 720 }, false, 'desktop']]) {
        const { context, page } = await open(lang, viewport, mobile);
        const btn = page.locator('#nonlit button.ide-play').nth(3);
        await btn.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.waitForTimeout(200);
        const y0 = await page.evaluate(() => scrollY);
        await playAndClose(page, 4, 'escape', mobile, { rotate: false });
        const s = await state(btn);
        check(s.y === y0 && s.focus && s.inView, `${lang} ${label}: no-rotation close keeps the position and focus (${y0} -> ${s.y})`);
        await context.close();
    }
    // series anchors still land on their heading
    for (const id of ['nonlit', 'lit']) {
        const { context, page } = await open(lang, PORTRAIT, true);
        await page.goto(`${base}/${lang}/videos#${id}`, { waitUntil: 'load' });
        await page.waitForTimeout(1500);
        const top = await page.locator(`#${id} h2`).evaluate(h => Math.round(h.getBoundingClientRect().top));
        check(top >= 0 && top < 300, `${lang} #${id}: anchor heading near the top (${top})`);
        await context.close();
    }
}
await browser.close();
if (failures.length) { console.error(`${failures.length} failed`); process.exit(1); }
console.log('all passed');
