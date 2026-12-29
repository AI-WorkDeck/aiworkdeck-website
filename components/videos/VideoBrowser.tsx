// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { VideoPoster, type VideoPosterCopy } from '@/components/home/VideoPoster';
import { searchVideos, type SearchableVideo } from '@/lib/video-search';
import { episodePath, posterThumbSrc, videoSrc } from '@/lib/videos';

interface VideoCard extends SearchableVideo { meta: string; duration: string }
export interface VideoGroup { series: string; name: string; count: string; note: string | null; videos: VideoCard[] }

interface Props {
    lang: string;
    groups: VideoGroup[];
    copy: { title: string; play: string; placeholder: string; empty: string; clear: string; poster: VideoPosterCopy };
    /** Heading of the page, above the search field */
    children: ReactNode;
    /** Shown after the guides */
    after: ReactNode;
}

/** The guides with a search field. While something is typed, the matching videos take the place of the groups. */
export function VideoBrowser({ lang, groups, copy, children, after }: Props) {
    const [query, setQuery] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);
    const statusId = useId();
    const searching = query.trim() !== '';
    const found = searching ? searchVideos(groups.flatMap(g => g.videos), query, lang) : [];

    const list = (videos: VideoCard[]) => (
        <ul className="ide-episodes">
            {videos.map(v => (
                <li key={v.id}>
                    <VideoPoster src={videoSrc(v.id)} label={`${copy.play} · ${v.title}`} duration={v.duration} videoLabel={v.title} copy={copy.poster} variant="card" className="ide-episode-media">
                        {/* eslint-disable-next-line @next/next/no-img-element -- 已是压好的小图 */}
                        <img src={posterThumbSrc(v.id)} alt="" loading="lazy" width={800} height={450} />
                    </VideoPoster>
                    <p className="ide-episode-meta">{v.meta}</p>
                    <p className="ide-episode-title"><Link href={episodePath(lang, v.id)}>{v.title}</Link></p>
                </li>
            ))}
        </ul>
    );

    return (
        <>
            <section className="ide-hero ide-videos-hero">
                <div className="ide-wrap">
                    {children}
                    <div className="ide-video-search" role="search">
                        <Search aria-hidden size={18} />
                        <input
                            ref={inputRef}
                            type="text"
                            inputMode="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }}
                            placeholder={copy.placeholder}
                            aria-label={copy.placeholder}
                            aria-describedby={statusId}
                        />
                        {query && <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus(); }}>{copy.clear}</button>}
                    </div>
                    <p id={statusId} role="status" className={searching && !found.length ? 'ide-note' : 'sr-only'}>
                        {searching ? (found.length ? String(found.length) : copy.empty) : ''}
                    </p>
                    {!searching && (
                        <nav className="ide-series-nav" aria-label={copy.title}>
                            {groups.map(g => <Link key={g.series} href={`#${g.series}`} className="ide-text-link">{g.name}</Link>)}
                        </nav>
                    )}
                </div>
                {found.length > 0 && <div className="ide-wrap">{list(found)}</div>}
            </section>

            {!searching && groups.map(g => (
                <section key={g.series} id={g.series} className="ide-section ide-series">
                    <div className="ide-wrap">
                        <div className="ide-section-head">
                            <h2 className="ide-display ide-h3">{g.name}</h2>
                            <span className="ide-episode-meta">{g.count}</span>
                        </div>
                        {g.note && <p className="ide-note ide-series-note">{g.note}</p>}
                        {list(g.videos)}
                    </div>
                </section>
            ))}
            {!searching && after}
        </>
    );
}
