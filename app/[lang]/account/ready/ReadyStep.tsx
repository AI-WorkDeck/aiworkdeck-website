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

export function ReadyStep({ t, updateNote, webUrl, phoneUrl, assetOrigin = '', prefetchUrls, releasesUrl, mac, win }: {
    t: Record<string, string>; updateNote: { wait: string; quit: string }; webUrl: string; phoneUrl: string; assetOrigin?: string; prefetchUrls?: readonly string[]; releasesUrl?: string;
    /** Size and requirements of the installer; null when this release has none. */
    mac: string | null; win: string | null;
}) {
    const device = useSyncExternalStore<Device | null>(noChange, detectDevice, () => null);
    const [downloading, setDownloading] = useState(false);
    // An iPad looks like a Mac to the server, so it is sent on from here; phones never get this far
    useEffect(() => { if (device === 'phone') window.location.replace(phoneUrl); }, [device, phoneUrl]);
    if (!device || device === 'phone') return <div className="mt-10 h-32" aria-hidden />;

    // The app runs on Mac and Windows. On another computer (Linux) offer both, for the machine it will run on
    const installers = [
        { target: 'mac', label: t.downloadMac, note: mac },
        { target: 'win', label: t.downloadWin, note: win },
    ].filter(i => i.note && (device === 'other' || device === i.target));
    const download = (target: string) => {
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
            <div className="flex flex-col gap-6">
                {installers.map(i => (
                    <div key={i.target}>
                        <Button size="lg" variant={downloading ? 'outline' : 'default'} className="w-full font-bold" onClick={() => download(i.target)}>{i.label}</Button>
                        <p className="mt-3 text-sm text-neutral-gray-medium">{i.note}</p>
                    </div>
                ))}
                {/* This release has no installer for this computer, or the list could not be read */}
                {installers.length === 0 && releasesUrl && (
                    <Button size="lg" className="w-full font-bold" onClick={() => window.location.assign(releasesUrl)}>{t.downloadOther}</Button>
                )}
            </div>
            {(installers.length > 0 || releasesUrl) && (
                <p className="mt-3 text-sm text-neutral-gray-medium">{updateNote.wait}<br />{updateNote.quit}</p>
            )}
            <p className="mt-8 text-sm">
                <WebVersionLink href={webUrl} assetOrigin={assetOrigin} prefetchUrls={prefetchUrls} className="font-semibold text-king-forest underline underline-offset-4">{t.web}</WebVersionLink>
                <span className="mt-1 block text-neutral-gray-medium">{t.webNote}</span>
            </p>
        </div>
    );
}
