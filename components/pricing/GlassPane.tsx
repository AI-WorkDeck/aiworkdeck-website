'use client';

import type { PointerEvent, ReactNode } from 'react';

const follow = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - box.top}px`);
};

/** 一块玻璃，鼠标所在的地方亮一点。 */
export function GlassPane({ className = '', labelledBy, children }: { className?: string; labelledBy: string; children: ReactNode }) {
    return <article className={`gp-pane gp-rise ${className}`} aria-labelledby={labelledBy} onPointerMove={follow}>{children}</article>;
}
