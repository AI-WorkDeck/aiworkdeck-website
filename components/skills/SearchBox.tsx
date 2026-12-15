import { Search } from 'lucide-react';
import { Locale } from '@/i18n-config';

interface SearchBoxProps {
    lang: Locale;
    defaultValue?: string;
    activeSort: string;
    placeholder: string;
}

/** 广场搜索框：毛玻璃质感，占位提示静止不动（自动打字看起来像已有查询，所有者 2026-12-13 定）。 */
export function SearchBox({ lang, defaultValue, activeSort, placeholder }: SearchBoxProps) {
    return (
        <form action={`/${lang}/marketplace`} method="GET" className="relative max-w-xl">
            {activeSort !== 'newest' && <input type="hidden" name="sort" value={activeSort} />}
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-ink-muted pointer-events-none z-10" strokeWidth={1.75} />
            <input
                type="text"
                name="q"
                defaultValue={defaultValue || ''}
                placeholder={placeholder}
                aria-label={placeholder}
                className="gs-search w-full h-13 pl-13 pr-5 py-3.5 rounded-lg bg-neutral-white border border-neutral-gray-light text-ink placeholder:text-neutral-gray-faint focus:outline-none focus:border-pine focus:bg-white transition-colors duration-300"
            />
        </form>
    );
}
