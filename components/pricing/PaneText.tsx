import { Fragment } from 'react';
import type { Locale } from '@/i18n-config';
import { plural } from '@/lib/plural';
import type { ServiceCount } from '@/lib/saas-pricing';

/** 「*或*查 {count} 次法规」：占位符换成粗体数字，星号里的字加重。数字用 bdi 隔开，阿拉伯语里不会倒过来。 */
export function PaneText({ text, values }: { text: string; values: Record<string, string> }) {
    return text.split(/(\{\w+\}|\*[^*]+\*)/).map((part, i) => {
        if (part.startsWith('*')) return <i key={i}>{part.slice(1, -1)}</i>;
        const value = part.startsWith('{') ? values[part.slice(1, -1)] : undefined;
        return value === undefined ? <Fragment key={i}>{part}</Fragment> : <b key={i}><bdi>{value}</bdi></b>;
    });
}

/** One span per sentence, so that a phone breaks the line between two sentences */
export function SentenceSpans({ text }: { text: string }) {
    return text.split(/(?<=[.。।])\s*(?!\d)/).filter(Boolean).map(part => <Fragment key={part}><span>{part}</span>{!part.endsWith('。') && ' '}</Fragment>);
}

/** What an amount is good for, one line each, in the plural form the language needs for that number */
export function CountLines({ lang, counts }: { lang: Locale; counts: ServiceCount[] }) {
    return <ul className="gp-lines">{counts.map((line, i) => <li key={i}><PaneText text={plural(lang, line.count, line.text, '{count}')} values={{ count: String(line.count) }} /></li>)}</ul>;
}
