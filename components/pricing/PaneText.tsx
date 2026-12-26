import { Fragment } from 'react';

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
