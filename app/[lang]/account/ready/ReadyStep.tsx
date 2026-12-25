'use client';

import { useEffect, useSyncExternalStore, useState } from 'react';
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

export function ReadyStep({ t, webUrl, phoneUrl, releasesUrl, mac, win }: {
    t: Record<string, string>; webUrl: string; phoneUrl: string; releasesUrl: string;
    /** Size and requirements of the installer; null when this release has none. */
    mac: string | null; win: string | null;
}) {
    const device = useSyncExternalStore<Device | null>(noChange, detectDevice, () => null);
    const [downloading, setDownloading] = useState(false);
    // An iPad looks like a Mac to the server, so it is sent on from here; phones never get this far
    useEffect(() => { if (device === 'phone') window.location.replace(phoneUrl); }, [device, phoneUrl]);
    if (!device || device === 'phone') return <div className="mt-10 h-32" aria-hidden />;

    const target = device === 'mac' && mac ? 'mac' : device === 'win' && win ? 'win' : null;
    const note = target === 'mac' ? mac : target === 'win' ? win : null;
    const label = target === 'mac' ? t.downloadMac : target === 'win' ? t.downloadWin : t.downloadOther;
    const download = () => {
        if (!target) { window.location.assign(releasesUrl); return; }
        setDownloading(true);
        window.location.assign(`/api/download?target=${target}`);
    };

    return (
        <div className="mt-10">
            {downloading && (
                <div role="status" className="mb-6">
                    <p className="text-lg font-semibold text-neutral-dark-bg">{t.downloading}</p>
                    <p className="mt-2 text-base leading-relaxed text-neutral-gray-dark">{t.downloadingNext}</p>
                </div>
            )}
            {/* Stays after the click: a download can be cancelled or fail */}
            <Button size="lg" variant={downloading ? 'outline' : 'default'} className="w-full font-bold" onClick={download}>{label}</Button>
            {note && <p className="mt-3 text-sm text-neutral-gray-medium">{note}</p>}
            <p className="mt-8 text-sm">
                <WebVersionLink href={webUrl} className="font-semibold text-king-forest underline underline-offset-4">{t.web}</WebVersionLink>
                <span className="mt-1 block text-neutral-gray-medium">{t.webNote}</span>
            </p>
        </div>
    );
}
