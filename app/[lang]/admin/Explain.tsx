'use client';

import { useId, useState, type ReactNode } from 'react';

/** 数字的名字。鼠标停留、键盘聚焦或手指点一下，说明它怎么算、什么时候算的。 */
export function Explain({ children, text, note }: { children: ReactNode; text: string; note?: string }) {
    const id = useId();
    const [open, setOpen] = useState(false);
    return (
        <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
            <button
                type="button"
                aria-describedby={open ? id : undefined}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onClick={() => setOpen(true)}
                onKeyDown={e => e.key === 'Escape' && setOpen(false)}
                className="cursor-help border-b border-dotted border-neutral-gray-medium/60 text-start focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-king-forest"
            >
                {children}
            </button>
            {open && (
                <span id={id} role="tooltip" className="absolute start-0 top-full z-20 block w-[min(20rem,calc(100vw-3rem))] pt-2">
                    <span className="block rounded-lg bg-ink px-4 py-3 text-start text-[13px] font-normal leading-relaxed text-white shadow-lg">
                        {text}
                        {note && <span className="mt-1.5 block text-white/70">{note}</span>}
                    </span>
                </span>
            )}
        </span>
    );
}
