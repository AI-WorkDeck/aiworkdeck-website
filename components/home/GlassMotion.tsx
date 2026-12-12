'use client';

import { useEffect } from 'react';

/**
 * 首页动效（玻璃展示版）：
 * - [data-reveal] 进入视口时加 .is-in（首屏内的元素挂载当帧就加，不闪）；
 * - [data-hero-stage] 写入 --hp（0→1）：真实界面随滚动从倾斜升起到正面；
 * - [data-shine] 写入 --mx/--my：玻璃控件上的高光跟随指针；
 * - [data-tour] 写入 data-step（-1 总览，0 卷宗，1 文书，2 AI）；分段控件按钮 [data-tour-go] 滚到对应一步。
 * 只写 CSS 变量与属性，位移缩放都交给合成层；滚动监听经 rAF 合并。减少动态时：直接正面、无过渡。
 */
const TOUR_TARGETS = [0.28, 0.56, 0.86];

function stepFor(p: number) {
    if (p < 0.14) return -1;
    if (p < 0.42) return 0;
    if (p < 0.71) return 1;
    return 2;
}

export function GlassMotion() {
    useEffect(() => {
        const root = document.querySelector<HTMLElement>('.gx');
        if (!root) return;
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

        const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
        const vh = window.innerHeight;
        for (const el of els) if (el.getBoundingClientRect().top < vh * 0.94) el.classList.add('is-in');
        document.documentElement.classList.add('gx-js');
        const io = new IntersectionObserver(entries => {
            for (const e of entries) {
                if (!e.isIntersecting) continue;
                e.target.classList.add('is-in');
                io.unobserve(e.target);
            }
        }, { rootMargin: '0px 0px -8% 0px' });
        for (const el of els) if (!el.classList.contains('is-in')) io.observe(el);

        // 首屏光场离开视口即暂停漂移，滚动时不再让玻璃层每帧重算模糊
        const aurora = root.querySelector<HTMLElement>('[data-aurora]');
        const auroraIo = aurora ? new IntersectionObserver(([e]) => aurora.classList.toggle('is-paused', !e.isIntersecting)) : null;
        if (aurora && auroraIo) auroraIo.observe(aurora);

        const stage = root.querySelector<HTMLElement>('[data-hero-stage]');
        const tour = root.querySelector<HTMLElement>('[data-tour]');
        const buttons = tour ? Array.from(tour.querySelectorAll<HTMLButtonElement>('[data-tour-go]')) : [];
        let raf = 0;
        let lastHp = -1;
        let lastStep = -2;

        const update = () => {
            raf = 0;
            if (stage) {
                const hp = reduce.matches ? 1 : Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.55)));
                const r = Math.round(hp * 1000) / 1000;
                if (r !== lastHp) { stage.style.setProperty('--hp', String(r)); lastHp = r; }
            }
            if (tour) {
                const rect = tour.getBoundingClientRect();
                const range = rect.height - window.innerHeight;
                const p = range > 0 ? -rect.top / range : 0;
                const step = stepFor(p);
                if (step !== lastStep) {
                    tour.dataset.step = String(step);
                    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === step)));
                    // 镜头换到下一块时，放大探索复原（ZoomFrame）
                    tour.querySelector('[data-zoom]')?.dispatchEvent(new Event('zoomframe:reset'));
                    lastStep = step;
                }
            }
        };
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };

        const go = (i: number) => {
            if (!tour) return;
            const rect = tour.getBoundingClientRect();
            const range = rect.height - window.innerHeight;
            window.scrollTo({ top: window.scrollY + rect.top + range * TOUR_TARGETS[i], behavior: reduce.matches ? 'auto' : 'smooth' });
        };
        const clicks = buttons.map((b, i) => {
            const h = () => go(i);
            b.addEventListener('click', h);
            return () => b.removeEventListener('click', h);
        });

        // 玻璃高光跟随指针（只在可悬停的精确指针上；减少动态时不做）
        const shine = (e: PointerEvent) => {
            if (reduce.matches) return;
            const el = (e.target as HTMLElement).closest<HTMLElement>('[data-shine]');
            if (!el) return;
            const r = el.getBoundingClientRect();
            el.style.setProperty('--mx', `${e.clientX - r.left}px`);
            el.style.setProperty('--my', `${e.clientY - r.top}px`);
        };
        const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        if (finePointer) document.addEventListener('pointermove', shine, { passive: true });

        update();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        reduce.addEventListener('change', onScroll);
        return () => {
            io.disconnect();
            auroraIo?.disconnect();
            if (raf) cancelAnimationFrame(raf);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
            reduce.removeEventListener('change', onScroll);
            clicks.forEach(off => off());
            document.removeEventListener('pointermove', shine);
            document.documentElement.classList.remove('gx-js');
        };
    }, []);
    return null;
}
