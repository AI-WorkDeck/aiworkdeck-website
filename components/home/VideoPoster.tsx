'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Loader2, Play, RotateCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface VideoPosterCopy {
    closeLabel: string;
    /** 缓冲中的提示，如「正在加载视频…」 */
    loading: string;
    /** 加载失败的说明 */
    error: string;
    retry: string;
}

interface VideoPosterProps {
    /** /api/video?id=… —— 点播放时才请求，服务端现签 CDN 链接 */
    src: string;
    /** 播放按钮文字，如「观看宣传片」 */
    label: string;
    /** 时长，如 2:13 */
    duration: string;
    videoLabel: string;
    copy: VideoPosterCopy;
    /** 未播放时的画面（截图或封面） */
    children: ReactNode;
    className?: string;
    /** 播放按钮样式：hero 大按钮，card 小圆钮 */
    variant?: 'hero' | 'card';
}

type Status = 'idle' | 'loading' | 'playing' | 'error';

/** 同页只播一个：开始播放时广播，其他播放器收起 */
const START_EVENT = 'awd-video-start';

/** 会滚动页面的按键：关播后用户按这些键就由用户接手位置 */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab']);

/**
 * 点击才加载的视频：不预载、不自动播放，未点击前只是一张图，不占首屏流量。
 * 在视频专用弹层中播放；原生控件留在画面下方，避免遮挡烧录字幕。
 * Escape（焦点在播放器内时）或关闭按钮回到封面，焦点还给播放按钮。
 */
export function VideoPoster({ src, label, duration, videoLabel, copy, children, className, variant = 'hero' }: VideoPosterProps) {
    const [status, setStatus] = useState<Status>('idle');
    const [attempt, setAttempt] = useState(0);
    const videoRef = useRef<HTMLVideoElement>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const instanceId = useId();
    const open = status !== 'idle';

    const rootRef = useRef<HTMLDivElement>(null);
    const stopKeepRef = useRef<(() => void) | null>(null);

    /**
     * 关播后焦点回到播放按钮，按钮在当时的布局里可见。若随后转屏（横屏看完再竖回来），
     * 页面高度变了而 scrollY 不变，列表会停在别处（dev-board#2369）。所以关播后等布局稳定，
     * 原集的播放按钮或片名不在视口里，就把这一段移回视口中间；用户一旦自己滚动、点按或按键就不再干预。
     */
    const keepCardInView = () => {
        stopKeepRef.current?.();
        let timer = 0;
        const settle = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                const root = rootRef.current;
                const button = buttonRef.current;
                if (!root || !button) return;
                // 要看见的是播放按钮到片名这一段；横屏时整张卡可能比视口还高，所以只把这一段居中
                const title = (root.closest('li') ?? root).querySelector('.ide-episode-title, .gx-episode-title');
                const rects = [button, title].flatMap(el => (el ? [el.getBoundingClientRect()] : []));
                const top = Math.min(...rects.map(r => r.top));
                const bottom = Math.max(...rects.map(r => r.bottom));
                // 顶部固定导航盖住的部分不算可见
                const head = Math.max(0, document.querySelector('[data-site-header]')?.getBoundingClientRect().bottom ?? 0);
                const vh = window.innerHeight;
                if (top >= head && bottom <= vh) return;
                const room = vh - head;
                const delta = bottom - top <= room ? (top + bottom - head - vh) / 2 : top - head - 16;
                window.scrollBy({ top: delta, behavior: 'instant' });
            }, 150);
        };
        // 用户自己的滚动、点按或会滚动页面的按键才算接手；再按一次 Esc（退全屏后关播常见）不算
        const userEvents = ['wheel', 'touchmove', 'pointerdown'] as const;
        const onKey = (e: KeyboardEvent) => { if (SCROLL_KEYS.has(e.key)) stop(); };
        const stop = () => {
            window.clearTimeout(timer);
            window.removeEventListener('resize', settle);
            window.removeEventListener('keydown', onKey, true);
            userEvents.forEach(t => window.removeEventListener(t, stop, true));
            if (stopKeepRef.current === stop) stopKeepRef.current = null;
        };
        window.addEventListener('resize', settle);
        window.addEventListener('keydown', onKey, true);
        userEvents.forEach(t => window.addEventListener(t, stop, { capture: true, passive: true }));
        stopKeepRef.current = stop;
        settle(); // 退出全屏后浏览器可能稍后再挪动页面，关播时也核对一次
    };

    const close = () => {
        videoRef.current?.pause();
        setStatus('idle');
        requestAnimationFrame(() => {
            // 不让 focus 自己滚（页面是平滑滚动，会和下面的复位抢位置），位置统一由 keepCardInView 定
            buttonRef.current?.focus({ preventScroll: true });
            keepCardInView();
        });
    };

    const start = () => {
        stopKeepRef.current?.();
        setStatus('loading');
        window.dispatchEvent(new CustomEvent(START_EVENT, { detail: instanceId }));
    };

    useEffect(() => {
        const onOtherStart = (e: Event) => {
            if ((e as CustomEvent<string>).detail !== instanceId) {
                videoRef.current?.pause();
                setStatus('idle');
            }
        };
        window.addEventListener(START_EVENT, onOtherStart);
        return () => {
            window.removeEventListener(START_EVENT, onOtherStart);
            stopKeepRef.current?.();
        };
    }, [instanceId]);

    // 新挂载的 <video> 上 autoPlay 在 iOS Safari 不一定生效，显式 play() 更可靠；被拒就停在控件上等用户点
    useEffect(() => {
        if (status !== 'loading') return;
        const v = videoRef.current;
        if (!v) return;
        if (!dialogRef.current?.open) dialogRef.current?.showModal();
        v.focus();
        v.play().catch(() => undefined);
    }, [status, attempt]);

    return (
        <div ref={rootRef} className={cn('ide-video', className)}>
            {open && (
                <dialog ref={dialogRef} className="ide-video-dialog" aria-label={videoLabel} onCancel={e => {
                    e.preventDefault();
                    if (document.fullscreenElement) {
                        void document.exitFullscreen();
                        return;
                    }
                    close();
                }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
                    <div className="ide-video-toolbar">
                        <p>{videoLabel}</p>
                        <button type="button" className="ide-video-close" aria-label={copy.closeLabel} onClick={close}>
                            <X aria-hidden size={18} />
                        </button>
                    </div>
                    <div className="ide-video-screen">
                        <video
                            key={attempt}
                            ref={videoRef}
                            src={src}
                            controls
                            playsInline
                            tabIndex={-1}
                            aria-label={videoLabel}
                            className="ide-video-el"
                            onPlaying={() => setStatus('playing')}
                            onError={() => setStatus('error')}
                        />
                        <div className="ide-video-status" aria-live="polite">
                            {status === 'loading' && (
                                <span className="ide-video-loading"><Loader2 aria-hidden size={18} className="animate-spin motion-reduce:animate-none" />{copy.loading}</span>
                            )}
                            {status === 'error' && (
                                <span className="ide-video-error" role="alert">
                                    {copy.error}
                                    <button type="button" onClick={() => { setAttempt(a => a + 1); setStatus('loading'); }}>
                                        <RotateCw aria-hidden size={15} />{copy.retry}
                                    </button>
                                </span>
                            )}
                        </div>
                    </div>
                </dialog>
            )}
            {/* 整张封面都能点开播放；可放大的截图除外（单击、双击归放大用）。键盘与读屏走下面的按钮 */}
            <div className="ide-video-cover" onClick={e => { if (!(e.target as Element).closest('[data-zoom]')) start(); }}>{children}</div>
            <button ref={buttonRef} type="button" className={cn('ide-play', variant === 'card' && 'ide-play-card')} onClick={start}>
                <span className="ide-play-icon"><Play aria-hidden size={variant === 'card' ? 14 : 16} fill="currentColor" /></span>
                {variant === 'hero' ? <span>{label}<span className="ide-play-time">{duration}</span></span> : <span className="sr-only">{label}</span>}
            </button>
        </div>
    );
}
