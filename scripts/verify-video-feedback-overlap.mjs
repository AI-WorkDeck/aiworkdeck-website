// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Browser regression for tutorial controls, floating UI and history restoration.
// Requires Playwright. Run against an isolated preview with real media mappings:
// node scripts/verify-video-feedback-overlap.mjs http://127.0.0.1:3000 /absolute/evidence-directory
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [base, output] = process.argv.slice(2);
if (!base || !output) throw Error('Provide the preview URL and evidence directory');
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
const results = [];
async function run(lang, width) {
    const name = `${lang}-${width}`;
    const out = path.join(output, name);
    fs.mkdirSync(out, { recursive: true });
    const context = await browser.newContext({ viewport: { width, height: width === 320 ? 568 : width === 390 ? 844 : 1000 }, isMobile: width < 500, hasTouch: width < 500, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const row = { name, mobileEmulation: width < 500, realDevice: false, entries: [], idleHits: [], errors: [] };
    page.on('pageerror', error => row.errors.push(error.message));
    const feedback = page.locator('button[data-feedback-float]');
    async function clickAtFormerOverlap(button, label) {
        await button.evaluate(el => { const r = el.getBoundingClientRect(); window.scrollBy(0, r.y + r.height / 2 - (innerHeight - 38)); });
        await page.waitForTimeout(100);
        const box = await button.boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.className, { x, y });
        assert(hit?.includes('ide-play'), `Play target intercepted at ${x},${y}: ${hit}`);
        row.idleHits.push({ label, x, y, hit, poster: await button.locator('..').boundingBox(), feedback: await feedback.boundingBox() });
        if (label.endsWith('04')) await page.screenshot({ path: path.join(out, `${label}-idle-overlap.png`) });
        if (width < 500) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
    }
    try {
        for (const entry of ['home', 'index', 'detail']) {
            for (let i = 1; i <= 4; i++) {
                const id = `ep-nonlit-0${i}`;
                const url = entry === 'home' ? `/${lang}` : entry === 'index' ? `/${lang}/videos#nonlit` : `/${lang}/videos/${id}`;
                await page.goto(base + url, { waitUntil: 'networkidle' });
                const container = entry === 'home' ? page.locator(`.gx-episodes li:has(a[href="/${lang}/videos/${id}"])`) : entry === 'index' ? page.locator(`#nonlit li:has(a[href="/${lang}/videos/${id}"])`) : page.locator('.ide-episode-hero');
                if (entry !== 'detail' && i === 1) {
                    const buttons = page.locator(entry === 'home' ? '.gx-episodes button.ide-play' : '.ide-series button.ide-play');
                    for (const button of await buttons.all()) {
                        await button.evaluate(el => { const r = el.getBoundingClientRect(); window.scrollBy(0, r.y + r.height / 2 - (innerHeight - 38)); });
                        await page.waitForTimeout(40);
                        const hit = await button.evaluate(el => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === el; });
                        assert(hit, 'An existing series play target was intercepted');
                        row.idleHits.push({ entry, hit });
                    }
                }
                await clickAtFormerOverlap(container.locator('button.ide-play'), `${entry}-${id}`);
                const dialog = page.locator('dialog[open]'), video = dialog.locator('video');
                await dialog.waitFor();
                await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > 0.5);
                const started = await video.evaluate(v => ({ src: v.getAttribute('src'), time: v.currentTime, frames: v.getVideoPlaybackQuality().totalVideoFrames, audio: v.webkitAudioDecodedByteCount, tracks: v.textTracks.length }));
                assert(started.audio > 0 && started.frames > 0 && started.tracks === 0);
                const vb = await video.boundingBox();
                const controlHit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, { x: vb.x + vb.width - 22, y: vb.y + vb.height - 22 });
                assert.equal(controlHit, 'VIDEO');
                await page.mouse.move(vb.x + 25, vb.y + vb.height - 22); await page.mouse.down();
                await page.mouse.move(vb.x + vb.width * .6, vb.y + vb.height - 22, { steps: 12 }); await page.mouse.up();
                await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > 10);
                const seekTime = await video.evaluate(v => v.currentTime);
                await video.evaluate((v, time) => { v.currentTime = time; v.pause(); }, [79, 72, 60, 64][i - 1]);
                await page.waitForFunction(() => !document.querySelector('dialog video')?.seeking);
                await dialog.screenshot({ path: path.join(out, `${entry}-${id}-paused-controls.png`) });
                if (i === 1) {
                    await page.mouse.click(vb.x + vb.width - 72, vb.y + vb.height - 48);
                    await page.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 5000 });
                    await page.waitForTimeout(300);
                    await page.screenshot({ path: path.join(out, `${entry}-fullscreen-controls.png`) });
                    await page.keyboard.press('Escape');
                    await page.waitForFunction(() => !document.fullscreenElement);
                    await dialog.waitFor();
                    const afterExit = await video.evaluate(v => v.currentTime);
                    assert(Math.abs(afterExit - [79, 72, 60, 64][i - 1]) < 1, 'Fullscreen exit lost the paused position');
                    await video.evaluate(v => v.play());
                    await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > 79.2);
                    const handle = await video.elementHandle();
                    await page.keyboard.press('Escape');
                    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
                    assert(await handle.evaluate(v => v.paused), 'Closed video still plays audio');
                    await page.waitForFunction(el => document.activeElement === el, await container.locator('button.ide-play').elementHandle(), { timeout: 2000 });
                    await container.locator('button.ide-play').click();
                    await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .5);
                    if (width < 500) {
                        const again = await video.boundingBox();
                        await page.touchscreen.tap(again.x + again.width - 72, again.y + again.height - 48);
                        await page.waitForFunction(() => !!document.fullscreenElement);
                        await page.touchscreen.tap(width - 72, page.viewportSize().height - 48);
                        await page.waitForFunction(() => !document.fullscreenElement);
                        await dialog.waitFor();
                    }
                }
                if (i === 1) {
                    const handle = await video.elementHandle();
                    await page.keyboard.press('Escape');
                    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
                    assert(await handle.evaluate(v => v.paused), 'Window Escape left audio playing');
                    await page.waitForFunction(el => document.activeElement === el, await container.locator('button.ide-play').elementHandle());
                    await container.locator('button.ide-play').click();
                    await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .5);
                }
                await video.evaluate(v => { v.currentTime = v.duration - .5; return v.play(); });
                await page.waitForFunction(() => document.querySelector('dialog video')?.ended);
                await dialog.locator('.ide-video-close').click();
                assert.equal(await page.locator('dialog[open]').count(), 0);
                // Leave the video area and confirm the existing feedback action still opens locally.
                // Below 1024 px the floating button is hidden and the same dialog opens from the menu.
                await page.evaluate(() => window.scrollTo(0, 0));
                if (width < 1024) {
                    await page.locator('[aria-controls="mobile-navigation"]').click();
                    await page.locator('#mobile-navigation button:has(svg.lucide-message-square-plus)').click();
                } else await feedback.click();
                await page.locator('#frw-text').waitFor();
                await page.keyboard.press('Escape');
                assert.equal(await page.locator('#frw-text').count(), 0);
                row.entries.push({ entry, id, started, seekTime, controlHit, end: true, close: true, feedbackRestored: true, ...(i === 1 ? { fullscreenEscapePreservedPosition: true, secondEscapePausedAndFocused: true, ordinaryEscapePausedAndFocused: true, repeatedOpen: true, touchFullscreenExit: width < 500 ? 'passed' : 'not_applicable' } : {}) });
                console.log(name, entry, id, 'passed');
            }
        }
        await page.goto(`${base}/${lang}`, { waitUntil: 'networkidle' });
        const card = page.locator('#video-ep-nonlit-04');
        await card.scrollIntoViewIfNeeded();
        await card.locator('a').click();
        await page.waitForURL('**/videos/ep-nonlit-04');
        await page.locator('.ide-episode-hero button.ide-play').click();
        await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .5);
        await page.reload({ waitUntil: 'networkidle' });
        await page.goBack({ waitUntil: 'networkidle' });
        await page.waitForURL(`**/${lang}`);
        await page.waitForTimeout(700);
        const cardBox = await card.boundingBox();
        assert(cardBox.y < page.viewportSize().height && cardBox.y + cardBox.height > 72, `Back lost the home card: ${cardBox.y}`);
        row.back = { url: page.url(), cardY: cardBox.y };
        await page.screenshot({ path: path.join(out, 'back-home-card.png') });
        assert.deepEqual(row.errors, []);
        row.status = 'passed';
    } catch (error) {
        row.status = 'failed'; row.error = error.stack;
        await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
    } finally {
        await context.close();
        row.contextClosed = true;
        fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(row, null, 2));
        results.push(row); console.log(name, row.status, row.error || '');
    }
}
try {
    for (const lang of ['zh', 'en']) await Promise.all([320, 390, 1440].map(width => run(lang, width)));
} finally {
    await browser.close();
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
}
if (results.some(row => row.status !== 'passed')) process.exitCode = 1;
