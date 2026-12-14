// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// 首页截图「放大探索」：普通滚轮与未放大的单指滑动绝不被拦（页面照常滚动）；放大后画面始终盖满框；
// 锚点缩放时锚点下内容不动；减少动态时无缩放动画。运行：npx tsx --tsconfig tsconfig.json scripts/verify-zoom-explore.mts
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { wheelZoom, ownsOneFingerDrag, followPointer, zoomAt, clampView, IDENTITY, HOVER_DELAY_MS, HOVER_SCALE, HOVER_EASE_MS } = await import('@/components/home/zoom-math');

// 1. plain wheel never zooms (caller must not preventDefault); ctrl+wheel / trackpad pinch does
for (const deltaY of [-120, -3, 0, 3, 120]) assert.equal(wheelZoom({ ctrlKey: false, deltaY }, 1.9), null, 'plain wheel must scroll the page');
assert.ok(wheelZoom({ ctrlKey: true, deltaY: -100 }, 1.9)! > 1.9);
assert.ok(wheelZoom({ ctrlKey: true, deltaY: 100 }, 1.9)! < 1.9);
assert.equal(wheelZoom({ ctrlKey: true, deltaY: -10000 }, 2), 3, 'capped at 3x');
assert.equal(wheelZoom({ ctrlKey: true, deltaY: 10000 }, 2), 1, 'never below 1x');

// 2. one-finger drag belongs to the page unless zoomed
assert.equal(ownsOneFingerDrag(1), false);
assert.equal(ownsOneFingerDrag(1.5), true);

// 3. zoomed image always covers the frame (no blank edge), in every corner
const W = 1240, H = 775;
for (const [fx, fy] of [[0, 0], [1, 1], [0.5, 0.5], [-1, 2]]) {
    const v = followPointer(1.9, fx, fy, W, H);
    assert.ok(v.tx <= 0 && v.tx >= W - W * v.s && v.ty <= 0 && v.ty >= H - H * v.s, `covers frame at ${fx},${fy}`);
}
assert.deepEqual(followPointer(1.9, 0, 0, W, H), { s: 1.9, tx: -0, ty: -0 });
assert.deepEqual(clampView({ s: 0.5, tx: 50, ty: 50 }, W, H), IDENTITY);

// 4. anchor zoom keeps the content under the finger/cursor still
const v0 = followPointer(1.5, 0.3, 0.6, W, H);
const px = 400, py = 300;
const before = { x: (px - v0.tx) / v0.s, y: (py - v0.ty) / v0.s };
const v1 = zoomAt(v0, 2.2, px, py, W, H);
assert.ok(Math.abs((px - v1.tx) / v1.s - before.x) < 1e-6 && Math.abs((py - v1.ty) / v1.s - before.y) < 1e-6);

// 5. reduced motion: the zoom layer has no transition
const css = fs.readFileSync('app/glass-home.css', 'utf8');
const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
assert.match(rm.slice(0, rm.indexOf('\n}')), /\.gx-zoom-layer[^{]*\{[^}]*transition: none/, 'reduced motion: no animated zoom');

// 6. ZoomFrame only cancels the wheel after wheelZoom said "zoom"
const src = fs.readFileSync('components/home/ZoomFrame.tsx', 'utf8');
assert.match(src, /const s2 = wheelZoom\(e, v\.s, maxScale\);\s*if \(s2 === null\) return;\s*e\.preventDefault\(\);/, 'wheel handler returns before preventDefault on a plain wheel');

// 7. the frame cancels native image drag (otherwise the browser fires pointercancel and the locked-zoom pan stops after a few px)
assert.match(src, /onDragStart=\{\(e\) => e\.preventDefault\(\)\}/, 'ZoomFrame must cancel dragstart');

// 8. hover zoom is calm: only after the pointer rests, small, eased; passing over never zooms; none under reduced motion
assert.ok(HOVER_DELAY_MS >= 500 && HOVER_SCALE <= 1.4, 'hover zoom waits and stays small');
assert.ok(css.includes(`.gx-zoom-layer { position: relative; transform-origin: 0 0; transition: transform ${HOVER_EASE_MS / 1000}s`), 'CSS ease matches HOVER_EASE_MS');
assert.match(src, /if \(reduce\.matches \|\| [^\n]*return;\s*clearTimeout\(dwell\);[\s\S]*?dwell = setTimeout\([\s\S]*?HOVER_DELAY_MS\);/, 'hover zoom starts from the dwell timer');
assert.match(src, /const onLeave = [^\n]*stopDwell\(\)/, 'leaving cancels a pending zoom');

console.log('PASS zoom explore: calm hover, plain wheel and unzoomed swipe left to the page, frame always covered, anchor zoom, reduced motion, no native image drag');
