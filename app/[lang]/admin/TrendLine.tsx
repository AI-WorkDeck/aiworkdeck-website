'use client';

import { useState } from 'react';

export interface TrendPoint { label: string; value: number; detail: string }

/** 后台唯一的折线样式：一条松绿线，末端标数，停留或用方向键看每一点。 */
export function TrendLine({ points, title }: { points: TrendPoint[]; title: string }) {
    const [at, setAt] = useState<number | null>(null);
    const top = Math.max(4, Math.ceil(Math.max(...points.map(p => p.value)) / 4) * 4);
    const x = (i: number) => (i / (points.length - 1)) * 100;
    const y = (v: number) => 100 - (v / top) * 100;
    const last = points.length - 1;
    const shown = at ?? last;
    const pick = (clientX: number, box: DOMRect) =>
        setAt(Math.min(last, Math.max(0, Math.round(((clientX - box.left) / box.width) * last))));
    return (
        <div>
            <div
                role="slider"
                tabIndex={0}
                aria-label={title}
                aria-valuemin={0}
                aria-valuemax={last}
                aria-valuenow={shown}
                aria-valuetext={`${points[shown].label}，${points[shown].detail}`}
                className="relative me-3 ms-7 h-36 cursor-crosshair touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-king-forest sm:h-44"
                onPointerMove={e => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
                onPointerDown={e => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
                onPointerLeave={e => e.pointerType === 'mouse' && setAt(null)}
                onBlur={() => setAt(null)}
                onKeyDown={e => {
                    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                    if (!step) return;
                    e.preventDefault();
                    setAt(Math.min(last, Math.max(0, shown + step)));
                }}
            >
                {[0, top / 2, top].map(v => (
                    <span key={v} className="absolute inset-x-0 border-t border-neutral-gray-light/70" style={{ top: `${y(v)}%` }}>
                        <span className="absolute -start-7 -translate-y-1/2 text-xs tabular-nums text-neutral-gray-medium">{v}</span>
                    </span>
                ))}
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
                    <polyline
                        points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
                        fill="none" stroke="var(--king-forest)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
                    />
                </svg>
                {at !== null && <span className="absolute inset-y-0 w-px bg-king-forest/30" style={{ left: `${x(at)}%` }} />}
                <span
                    className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-king-forest ring-2 ring-white"
                    style={{ left: `${x(shown)}%`, top: `${y(points[shown].value)}%` }}
                />
                {at !== null && (
                    <span
                        className="pointer-events-none absolute -top-3 z-10 whitespace-nowrap rounded-lg bg-ink px-3 py-2 text-xs leading-relaxed text-white"
                        style={{ left: `${x(at)}%`, transform: `translateX(-${x(at)}%)` }}
                    >
                        <span className="block text-sm font-semibold">{points[at].detail}</span>
                        <span className="text-white/70">{points[at].label}</span>
                    </span>
                )}
            </div>
            <div className="me-3 ms-7 mt-3 flex justify-between text-xs tabular-nums text-neutral-gray-medium">
                <span>{points[0].label.split(' ')[0]}</span>
                <span>{points[last].label.split(' ').at(-1)}</span>
            </div>
        </div>
    );
}
