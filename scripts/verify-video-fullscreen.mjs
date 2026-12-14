// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real native controls in landscape/fullscreen; requires Playwright and an isolated media preview.
// node scripts/verify-video-fullscreen.mjs http://127.0.0.1:3000 /absolute/evidence-directory
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [base, output] = process.argv.slice(2);
if (!base || !output) throw Error('Provide preview URL and evidence directory');
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
const results = [];
async function run(lang, width, height) {
    const out = path.join(output, `${lang}-${width}`);
    fs.mkdirSync(out, { recursive: true });
    const mobile = width < 1000;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', recordVideo: { dir: out, size: { width, height } } });
    const row = { lang, width, height, mobileEmulation: mobile, realDevice: false, episodes: [], errors: [] };
    try {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        page.on('pageerror', e => row.errors.push(e.message));
        for (let i = 1; i <= 4; i++) {
            await page.goto(`${base}/${lang}`, { waitUntil: 'networkidle' });
            const button = page.locator(`#video-ep-nonlit-0${i} .ide-play`);
            await button.click();
            const video = page.locator('dialog video');
            await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .5);
            const initial = await video.boundingBox();
            const click = (x, y) => mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
            await click(initial.x + initial.width - 72, initial.y + initial.height - 48);
            await page.waitForFunction(() => document.fullscreenElement?.tagName === 'VIDEO');
            const style = await video.evaluate(v => ({ viewBox: getComputedStyle(v).objectViewBox, fit: getComputedStyle(v).objectFit, width: v.videoWidth, height: v.videoHeight }));
            assert.notEqual(style.viewBox, 'none', 'Fullscreen has no reserved control area');
            assert.equal(style.fit, 'contain');
            assert.equal(style.width / style.height, 16 / 9);
            // Real touch/mouse timeline drag, not a synthetic currentTime assignment.
            const y = height - 22;
            if (mobile) {
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 25, y }] });
                for (let step = 1; step <= 12; step++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 25 + (width * .6 - 25) * step / 12, y }] });
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            } else {
                await page.mouse.move(25, y); await page.mouse.down();
                await page.mouse.move(width * .6, y, { steps: 12 }); await page.mouse.up();
            }
            await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > 10);
            const draggedTo = await video.evaluate(v => v.currentTime);
            const time = [79, 72, 60, 64][i - 1];
            await video.evaluate((v, time) => { v.currentTime = time; v.pause(); }, time);
            await page.waitForFunction(() => !document.querySelector('dialog video').seeking);
            await page.mouse.move(width - 100, height - 48);
            await page.waitForTimeout(3100);
            await page.screenshot({ path: path.join(out, `${i}-paused-controls.png`) });
            // Native play/pause toggle while the controls remain exposed.
            await click(24, height - 48);
            await page.waitForFunction(() => !document.querySelector('dialog video').paused);
            await page.waitForTimeout(250);
            await page.screenshot({ path: path.join(out, `${i}-playing-controls.png`) });
            await click(24, height - 48);
            await page.waitForFunction(() => document.querySelector('dialog video').paused);
            const position = await video.evaluate(v => v.currentTime);
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.fullscreenElement);
            assert.equal(await page.locator('dialog[open]').count(), 1);
            assert(Math.abs(await video.evaluate(v => v.currentTime) - position) < 1);
            await video.evaluate(v => v.play());
            const retained = await video.elementHandle();
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.querySelector('dialog[open]'));
            assert(await retained.evaluate(v => v.paused));
            await page.waitForFunction(el => document.activeElement === el, await button.elementHandle());
            await button.click();
            await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .5);
            const again = await video.boundingBox();
            await click(again.x + again.width - 72, again.y + again.height - 48);
            await page.waitForFunction(() => !!document.fullscreenElement);
            await video.evaluate(v => { v.currentTime = v.duration - .5; return v.play(); });
            await page.waitForFunction(() => document.querySelector('dialog video').ended);
            await page.mouse.move(width - 100, height - 48);
            await page.screenshot({ path: path.join(out, `${i}-ended-controls.png`) });
            await click(width - 72, height - 48);
            await page.waitForFunction(() => !document.fullscreenElement);
            await page.locator('.ide-video-close').click();
            row.episodes.push({ id: i, style, draggedTo, readingPosition: position, firstEscapePreserved: true, secondEscapeStoppedAndFocused: true, nativeExit: true, ended: true });
        }
        assert.deepEqual(row.errors, []);
        row.status = 'passed';
    } catch (error) { row.status = 'failed'; row.error = error.stack; }
    finally { await context.close(); row.contextClosed = true; fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(row, null, 2)); results.push(row); console.log(lang, width, row.status, row.error || ''); }
}
try { for (const lang of ['zh', 'en']) await Promise.all([[568, 320], [844, 390], [1280, 720]].map(([width, height]) => run(lang, width, height))); }
finally { await browser.close(); fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2)); }
if (results.some(row => row.status !== 'passed')) process.exitCode = 1;
