import type { VersionLink } from '@/content/legal/version-links';

/** 放在法律文本页顶部链接栏里，样式跟着外层。 */
export function VersionLinks({ links }: { links: VersionLink[] }) {
    return <>{links.map(l => <a key={l.href} className="underline" href={l.href}>{l.label}</a>)}</>;
}
