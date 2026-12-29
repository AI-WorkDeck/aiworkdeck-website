'use client';

import { useEffect, useRef } from 'react';
import { resolvePrefetchUrls, shouldPrefetchWebEngine } from '@/lib/web-engine-prefetch';

let started = false;
function prefetchEngine(assetOrigin: string, prefetchUrls?: readonly string[]) {
    if (started) return;
    const urls = resolvePrefetchUrls(assetOrigin, prefetchUrls);
    if (!urls.length) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!shouldPrefetchWebEngine(connection, assetOrigin)) return;
    started = true;
    for (const href of urls) {
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = href;
        document.head.appendChild(link);
    }
}

/** The /start page's "open the web version" link; it starts fetching the editor engine once the visitor shows interest. */
export function WebVersionLink({
    href,
    assetOrigin = '',
    prefetchUrls,
    className,
    children,
}: {
    href: string;
    assetOrigin?: string;
    prefetchUrls?: readonly string[];
    className?: string;
    children: React.ReactNode;
}) {
    const ref = useRef<HTMLAnchorElement>(null);
    const enabled = !assetOrigin && resolvePrefetchUrls(assetOrigin, prefetchUrls).length > 0;
    useEffect(() => {
        if (!enabled) return;
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) {
                observer.disconnect();
                const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
                if (idle) idle(() => prefetchEngine(assetOrigin, prefetchUrls));
                else setTimeout(() => prefetchEngine(assetOrigin, prefetchUrls), 1500);
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [enabled, assetOrigin, prefetchUrls]);
    return (
        <a
            ref={ref}
            href={href}
            className={className}
            onPointerEnter={enabled ? () => prefetchEngine(assetOrigin, prefetchUrls) : undefined}
            onFocus={enabled ? () => prefetchEngine(assetOrigin, prefetchUrls) : undefined}
        >
            {children}
        </a>
    );
}
