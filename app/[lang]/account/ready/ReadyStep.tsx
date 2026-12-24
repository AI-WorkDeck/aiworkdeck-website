'use client';

import { useSyncExternalStore, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WebVersionLink } from '@/components/WebVersionLink';

type Device = 'mac' | 'win' | 'phone' | 'other';

function detectDevice(): Device {
    const ua = window.navigator.userAgent || '';
    // iPadOS reports itself as a Mac; a Mac has no touch screen
    if (/iPhone|iPad|Android|Mobile/i.test(ua) || (/Macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1)) return 'phone';
    if (/Windows/i.test(ua)) return 'win';
    if (/Macintosh|Mac OS/i.test(ua)) return 'mac';
    return 'other';
}
const noChange = () => () => {};

export function ReadyStep({ t, webUrl, startUrl, releasesUrl, hasMac, hasWin }: {
    t: Record<string, string>; webUrl: string; startUrl: string; releasesUrl: string; hasMac: boolean; hasWin: boolean;
}) {
    const device = useSyncExternalStore<Device | null>(noChange, detectDevice, () => null);
    const [downloading, setDownloading] = useState(false);
    if (!device) return <div className="mt-10 h-32" aria-hidden />;

    if (device === 'phone') {
        return <p className="mt-8 text-base leading-relaxed text-neutral-gray-dark">{t.mobile.replace('{url}', startUrl)}</p>;
    }

    const target = device === 'mac' && hasMac ? 'mac' : device === 'win' && hasWin ? 'win' : null;
    const download = () => {
        if (!target) { window.location.assign(releasesUrl); return; }
        setDownloading(true);
        window.location.assign(`/api/download?target=${target}`);
    };

    return (
        <div className="mt-10">
            {downloading ? (
                <div role="status">
                    <p className="text-lg font-semibold text-neutral-dark-bg">{t.downloading}</p>
                    <p className="mt-2 text-base leading-relaxed text-neutral-gray-dark">{t.downloadingNext}</p>
                </div>
            ) : (
                <Button size="lg" className="w-full font-bold" onClick={download}>
                    {target === 'mac' ? t.downloadMac : target === 'win' ? t.downloadWin : t.downloadOther}
                </Button>
            )}
            <p className="mt-8 text-sm">
                <WebVersionLink href={webUrl} className="font-semibold text-king-forest underline underline-offset-4">{t.web}</WebVersionLink>
                <span className="mt-1 block text-neutral-gray-medium">{t.webNote}</span>
            </p>
        </div>
    );
}
