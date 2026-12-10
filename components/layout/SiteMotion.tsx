'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * 全站玻璃动效（首页由 GlassMotion 负责，这里跳过 .gx 页）：
 * - main 里最外层的 section：首屏之下的元素先轻微下沉透明，进入视口时弹起（.gs-pre → .gs-in）；
 *   首屏内的元素不动，内容永远不会因脚本失败而隐藏（未加 .gs-pre 即可见）。
 * - 减少动态时什么都不做。客户端换页时按新页面重新挂一次。
 */

export function SiteMotion() {
    const pathname = usePathname();
    useEffect(() => {
        if (document.querySelector('.gx')) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const vh = window.innerHeight;
        const els = Array.from(document.querySelectorAll<HTMLElement>('main section:not(.page-hero)'))
            .filter(el => !el.parentElement?.closest('main section') && el.getBoundingClientRect().top > vh * 0.92);
        const io = new IntersectionObserver(entries => {
            for (const e of entries) {
                if (!e.isIntersecting) continue;
                e.target.classList.add('gs-in');
                io.unobserve(e.target);
            }
        }, { rootMargin: '0px 0px -6% 0px' });
        for (const el of els) { el.classList.add('gs-pre'); io.observe(el); }
        return () => {
            io.disconnect();
            for (const el of els) el.classList.remove('gs-pre', 'gs-in');
        };
    }, [pathname]);
    return null;
}
