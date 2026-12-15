// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 首页产品截图「放大探索」的纯计算（所有者 2026-12-11：鼠标放上去可以缩放、左右移动看界面）。
 * 与 DOM 无关，便于脚本测试：普通滚轮绝不被拦（页面照常滚动），只有 ctrl+滚轮 / 触控板捏合才缩放。
 */
export type View = { s: number; tx: number; ty: number };
export const IDENTITY: View = { s: 1, tx: 0, ty: 0 };
export const MAX_SCALE = 3;
/** 悬停放大（V09，所有者 2026-12-13：太快太大）：指针停稳 600 毫秒后才放大；1.35 倍时左右两栏仍大半可见 */
export const HOVER_DELAY_MS = 600;
export const HOVER_SCALE = 1.35;
/** 与 CSS .gx-zoom-layer.is-calm 的过渡时长一致 */
export const HOVER_EASE_MS = 900;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 平移夹在画面内：放大后的图永远盖满框，不露白边 */
export function clampView(v: View, w: number, h: number, max = MAX_SCALE): View {
    const s = clamp(v.s, 1, max);
    return { s, tx: clamp(v.tx, w - w * s, 0), ty: clamp(v.ty, h - h * s, 0) };
}

/** 悬停跟随：指针在框内的相对位置 (fx, fy) 决定看哪一块，指向左上看左上，指向右下看右下 */
export function followPointer(s: number, fx: number, fy: number, w: number, h: number, max = MAX_SCALE): View {
    const sc = clamp(s, 1, max);
    return clampView({ s: sc, tx: -(sc - 1) * clamp(fx, 0, 1) * w, ty: -(sc - 1) * clamp(fy, 0, 1) * h }, w, h, max);
}

/** 以框内一点 (px, py) 为锚点缩放到 s2：锚点下的内容不动（捏合、ctrl+滚轮、双击都用它） */
export function zoomAt(v: View, s2: number, px: number, py: number, w: number, h: number, max = MAX_SCALE): View {
    const s = clamp(s2, 1, max);
    const cx = (px - v.tx) / v.s;
    const cy = (py - v.ty) / v.s;
    return clampView({ s, tx: px - cx * s, ty: py - cy * s }, w, h, max);
}

/**
 * 滚轮：只有 ctrlKey（ctrl+滚轮，或 macOS 触控板捏合，浏览器都报成 ctrl+wheel）才缩放并拦截；
 * 普通滚轮返回 null —— 调用方不得 preventDefault，页面照常滚动。
 */
export function wheelZoom(e: { ctrlKey: boolean; deltaY: number }, s: number, max = MAX_SCALE): number | null {
    if (!e.ctrlKey) return null;
    return clamp(s * Math.exp(-e.deltaY * 0.01), 1, max);
}

/** 单指拖动是否由我们接管：只有已放大时才接管，未放大时一律交还页面滚动 */
export function ownsOneFingerDrag(s: number): boolean {
    return s > 1.001;
}
