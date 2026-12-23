'use client';
// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { HOVER_DELAY_MS, HOVER_EASE_MS, HOVER_SCALE, IDENTITY, MAX_SCALE, clampView, followPointer, ownsOneFingerDrag, wheelZoom, zoomAt, type View } from './zoom-math';

/**
 * 首页产品截图「放大探索」（所有者 2026-12-11）。
 * - 鼠标：指针停稳 HOVER_DELAY_MS 后才缓缓放大到 HOVER_SCALE 并随指针平移，路过不放大（V09）；减少动态时悬停不放大；ctrl+滚轮 / 触控板捏合放大到 3 倍；移出或 Esc 复原。普通滚轮不拦。
 * - lockable（导览图）：单击锁定放大到 lockScale，拖动平移，再单击或 Esc 解锁。首屏图单击仍是播放影片，不做锁定。
 * - 触屏：左下角「放大 / 还原」按钮，双指捏合缩放、已放大时单指拖动、双击放大/复原；未放大时单指交还页面滚动。
 * - 键盘：聚焦后 + / − 缩放，方向键平移，Esc 或 0 复原。
 * - 清晰：首次交互才加载原图（hiResSrc，3200×2000），首屏加载不变。
 * - 减少动态：无过渡动画（CSS），功能照常。
 */
const neverChanges = () => () => {};

export interface ZoomFrameCopy {
    /** 鼠标与键盘的操作说明 */
    label: string;
    /** 触屏的操作说明 */
    labelTouch: string;
    zoomIn: string;
    zoomOut: string;
}

export function ZoomFrame({ children, hiResSrc, copy, hint, lockable = false, lockScale = 1.6, maxScale = MAX_SCALE, className }: {
    children: ReactNode;
    hiResSrc?: string;
    copy: ZoomFrameCopy;
    hint?: string;
    lockable?: boolean;
    lockScale?: number;
    maxScale?: number;
    className?: string;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const layer = useRef<HTMLDivElement>(null);
    const [hiRes, setHiRes] = useState(false);
    const [locked, setLocked] = useState(false);
    const [zoomed, setZoomed] = useState(false);
    const touch = useSyncExternalStore(neverChanges, () => window.matchMedia('(hover: none)').matches, () => false);
    const toggleRef = useRef<() => void>(() => {});

    useEffect(() => {
        const el = ref.current;
        const ly = layer.current;
        if (!el || !ly) return;
        let v: View = IDENTITY;
        let hoverS = HOVER_SCALE;
        let dwell: ReturnType<typeof setTimeout> | undefined;
        let rest = { x: 0, y: 0 };
        let easeUntil = 0;
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        let isLocked = false;
        let drag: { x: number; y: number } | null = null;
        let moved = false;
        const size = () => el.getBoundingClientRect();
        // calm：只有悬停放大走慢速；移出、Esc、单击、键盘、双击保持原来的速度
        const apply = (n: View, instant = false, calm = false) => {
            v = n;
            ly.classList.toggle('is-calm', calm);
            ly.classList.toggle('is-instant', instant);
            ly.style.transform = `translate(${n.tx}px, ${n.ty}px) scale(${n.s})`;
            const z = n.s > 1.001;
            el.dataset.zoomed = String(z);
            setZoomed(z);
        };
        // 手机上底图是局部放大图，整张原图对不上，也不必下载
        const wake = () => { if (window.matchMedia('(min-width: 761px)').matches) setHiRes(true); };
        const stopDwell = () => { clearTimeout(dwell); dwell = undefined; };
        const reset = () => { isLocked = false; setLocked(false); stopDwell(); hoverS = HOVER_SCALE; apply(IDENTITY); };
        const local = (cx: number, cy: number) => { const r = size(); return { x: cx - r.left, y: cy - r.top, w: r.width, h: r.height }; };

        // ── 鼠标（精确指针） ──
        const onEnter = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; wake(); };
        const onMove = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse') return;
            const p = local(e.clientX, e.clientY);
            if (drag) {
                moved = moved || Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3;
                apply(clampView({ s: v.s, tx: v.tx + e.clientX - drag.x, ty: v.ty + e.clientY - drag.y }, p.w, p.h, maxScale), true);
                drag = { x: e.clientX, y: e.clientY };
                return;
            }
            if (isLocked) return;
            if (v.s > 1.001) {
                // 还在缓缓放大时，跟随也走同一段过渡，不跳到终点
                const easing = performance.now() <= easeUntil;
                apply(followPointer(hoverS, p.x / p.w, p.y / p.h, p.w, p.h, maxScale), !easing, easing);
                return;
            }
            if (reduce.matches || (dwell !== undefined && Math.hypot(e.clientX - rest.x, e.clientY - rest.y) < 4)) return;
            clearTimeout(dwell);
            rest = { x: e.clientX, y: e.clientY };
            dwell = setTimeout(() => {
                dwell = undefined;
                if (isLocked || v.s > 1.001) return;
                const q = local(rest.x, rest.y);
                easeUntil = performance.now() + HOVER_EASE_MS;
                apply(followPointer(hoverS, q.x / q.w, q.y / q.h, q.w, q.h, maxScale), false, true);
            }, HOVER_DELAY_MS);
        };
        const onLeave = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !isLocked) { stopDwell(); hoverS = HOVER_SCALE; apply(IDENTITY); } };
        const onDown = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse' || !lockable || e.button !== 0 || onButton(e)) return;
            moved = false;
            if (isLocked) { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); }
        };
        const onUp = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse' || !lockable || e.button !== 0 || onButton(e)) return;
            const wasDrag = drag && moved;
            drag = null;
            if (wasDrag) return;
            if (isLocked) { reset(); return; }
            stopDwell();
            isLocked = true; setLocked(true);
            if (v.s < lockScale) { const p = local(e.clientX, e.clientY); apply(followPointer(lockScale, p.x / p.w, p.y / p.h, p.w, p.h, maxScale)); }
        };
        // ctrl+滚轮 / 触控板捏合：缩放并拦截；普通滚轮直接放行（不 preventDefault）
        const onWheel = (e: WheelEvent) => {
            const s2 = wheelZoom(e, v.s, maxScale);
            if (s2 === null) return;
            e.preventDefault();
            stopDwell();
            wake();
            const p = local(e.clientX, e.clientY);
            hoverS = Math.max(s2, 1);
            apply(zoomAt(v, s2, p.x, p.y, p.w, p.h, maxScale), true);
        };

        // ── 触屏 ──
        let pinch: { d: number; s: number } | null = null;
        let pan: { x: number; y: number } | null = null;
        let lastTap = 0;
        const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
        const mid = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
        const onTouchStart = (e: TouchEvent) => {
            if (onButton(e)) return;
            if (e.touches.length === 2) { wake(); pinch = { d: dist(e.touches), s: v.s }; pan = null; e.preventDefault(); return; }
            if (e.touches.length === 1) {
                const t = e.touches[0];
                pan = ownsOneFingerDrag(v.s) ? { x: t.clientX, y: t.clientY } : null;
                moved = false;
            }
        };
        const onTouchMove = (e: TouchEvent) => {
            if (pinch && e.touches.length === 2) {
                e.preventDefault();
                const m = mid(e.touches); const p = local(m.x, m.y);
                apply(zoomAt(v, pinch.s * dist(e.touches) / pinch.d, p.x, p.y, p.w, p.h, maxScale), true);
                return;
            }
            if (pan && e.touches.length === 1 && ownsOneFingerDrag(v.s)) {
                e.preventDefault();
                const t = e.touches[0]; const r = size();
                moved = true;
                apply(clampView({ s: v.s, tx: v.tx + t.clientX - pan.x, ty: v.ty + t.clientY - pan.y }, r.width, r.height, maxScale), true);
                pan = { x: t.clientX, y: t.clientY };
            }
            // 未放大的单指滑动：什么也不做，页面照常滚动
        };
        const onTouchEnd = (e: TouchEvent) => {
            if (onButton(e)) return;
            if (e.touches.length < 2) pinch = null;
            if (e.touches.length === 0) {
                const now = Date.now();
                if (!moved && now - lastTap < 300 && e.changedTouches.length === 1) {
                    const t = e.changedTouches[0]; const p = local(t.clientX, t.clientY);
                    wake();
                    apply(v.s > 1.001 ? IDENTITY : zoomAt(v, 2, p.x, p.y, p.w, p.h, maxScale));
                    lastTap = 0;
                    e.preventDefault();
                } else lastTap = now;
                pan = null;
            }
        };

        toggleRef.current = () => {
            if (v.s > 1.001) { reset(); return; }
            wake();
            const r = size();
            apply(zoomAt(v, 2, r.width / 2, r.height / 2, r.width, r.height, maxScale));
        };
        const onButton = (e: Event) => (e.target as Element).closest('.gx-zoom-toggle') !== null;

        // ── 键盘 ──
        const onKey = (e: KeyboardEvent) => {
            const r = size(); const step = 0.1;
            let n: View | null = null;
            if (e.key === '+' || e.key === '=') n = zoomAt(v, v.s + 0.5, r.width / 2, r.height / 2, r.width, r.height, maxScale);
            else if (e.key === '-' || e.key === '_') n = zoomAt(v, v.s - 0.5, r.width / 2, r.height / 2, r.width, r.height, maxScale);
            else if (e.key === 'Escape' || e.key === '0') { if (v.s > 1.001 || isLocked) { reset(); e.preventDefault(); } return; }
            else if (v.s > 1.001 && e.key.startsWith('Arrow')) {
                const dx = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
                const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
                n = clampView({ s: v.s, tx: v.tx + dx * r.width * step, ty: v.ty + dy * r.height * step }, r.width, r.height, maxScale);
            }
            if (n) { e.preventDefault(); wake(); isLocked = n.s > 1.001; apply(n); }
        };
        const onBlur = (e: FocusEvent) => { if (!el.contains(e.relatedTarget as Node | null) && !el.matches(':hover')) reset(); };

        el.addEventListener('pointerenter', onEnter);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerleave', onLeave);
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('wheel', onWheel, { passive: false });
        el.addEventListener('touchstart', onTouchStart, { passive: false });
        el.addEventListener('touchmove', onTouchMove, { passive: false });
        el.addEventListener('touchend', onTouchEnd, { passive: false });
        el.addEventListener('keydown', onKey);
        el.addEventListener('focusout', onBlur);
        const onReset = () => reset();
        el.addEventListener('zoomframe:reset', onReset);
        return () => {
            stopDwell();
            el.removeEventListener('pointerenter', onEnter);
            el.removeEventListener('pointermove', onMove);
            el.removeEventListener('pointerleave', onLeave);
            el.removeEventListener('pointerdown', onDown);
            el.removeEventListener('pointerup', onUp);
            el.removeEventListener('wheel', onWheel);
            el.removeEventListener('touchstart', onTouchStart);
            el.removeEventListener('touchmove', onTouchMove);
            el.removeEventListener('touchend', onTouchEnd);
            el.removeEventListener('keydown', onKey);
            el.removeEventListener('focusout', onBlur);
            el.removeEventListener('zoomframe:reset', onReset);
        };
    }, [lockScale, lockable, maxScale]);

    return (
        <div
            ref={ref}
            className={`gx-zoom${lockable ? ' is-lockable' : ''}${locked ? ' is-locked' : ''}${className ? ` ${className}` : ''}`}
            tabIndex={0}
            role="group"
            aria-label={touch ? copy.labelTouch : copy.label}
            data-zoom
            data-zoomed="false"
            // 截图是 <img>：不拦的话浏览器会开始原生拖图并发 pointercancel，拖动平移走一下就停
            onDragStart={(e) => e.preventDefault()}
        >
            <div ref={layer} className="gx-zoom-layer">
                {children}
                {/* eslint-disable-next-line @next/next/no-img-element -- 原图按需加载，叠在原位，放大时文字清晰 */}
                {hiResSrc && hiRes && <img src={hiResSrc} alt="" aria-hidden className="gx-zoom-hires" decoding="async" />}
            </div>
            <button type="button" className="gx-zoom-toggle gx-glass" onClick={() => toggleRef.current()}>
                {zoomed ? <ZoomOut aria-hidden size={18} /> : <ZoomIn aria-hidden size={18} />}
                <span className="sr-only">{zoomed ? copy.zoomOut : copy.zoomIn}</span>
            </button>
            {hint && locked && zoomed && <span className="gx-zoom-hint gx-glass" aria-hidden>{hint}</span>}
        </div>
    );
}
