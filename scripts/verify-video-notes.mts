// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The text under a video: the approved three paragraphs on the Chinese pages of ep-start-05, no text anywhere else.
// Reads the text of the real episode page, for every episode in every language.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { i18n, type Locale } from '@/i18n-config';
import { EPISODES } from '@/lib/videos';

const require = createRequire(import.meta.url);
const serverOnly = require.resolve('server-only');
require.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {} } as unknown as NodeJS.Module;
const { default: EpisodePage } = await import('@/app/[lang]/videos/[id]/page');

/** Word for word the approved text; heading and paragraph in turn. */
const ZH = [
    '接受和忽略是什么意思',
    '草稿已经保存在电脑的“AI 助手文件/交办”里。接受，表示你看过并认可，之后不能撤销；忽略，表示这次先不用，草稿还在，可以撤销。',
    '电脑关着的时候，到点的交办怎么办',
    '电脑关着，到点的交办不会运行。下次打开电脑后，它会补跑一次；中间错过几次，也只补这一次，之后照原来的时间继续。日期已经过去的一次性交办不再补跑。',
    '它读了哪些材料',
    '每份草稿的标题下面有一行「已看」，写着这次读了哪些文件。核对草稿时，先看这一行。',
];

type Node = { type?: unknown; props?: { className?: string; children?: unknown } };
const flat = (n: unknown): Node[] => Array.isArray(n) ? n.flatMap(flat) : n && typeof n === 'object' ? [n as Node, ...flat((n as Node).props?.children)] : [];
const text = (n: unknown): string => Array.isArray(n) ? n.map(text).join('') : typeof n === 'string' || typeof n === 'number' ? String(n) : n && typeof n === 'object' ? text((n as Node).props?.children) : '';

/** Everything between the player and the previous/next links. */
async function underPlayer(lang: Locale, id: string): Promise<{ block: string[]; all: string }> {
    const page = await EpisodePage({ params: Promise.resolve({ lang, id }) });
    const holder = flat(page).find(n => n.props?.className?.includes('ide-videos-promo'));
    const parts = (holder?.props?.children as Node[]).filter(Boolean);
    const [player, ...rest] = parts;
    assert.equal(player.props?.className, 'ide-window', `${lang} ${id}: the player comes first`);
    assert.equal(rest.at(-1)?.type, 'nav', `${lang} ${id}: the previous/next links come last`);
    return { block: flat(rest.slice(0, -1)).filter(n => n.type === 'h2' || n.type === 'p').map(text), all: text(page) };
}

const zh = await underPlayer('zh', 'ep-start-05');
assert.deepEqual(zh.block, ZH, 'zh: the three approved paragraphs, in order and word for word');
const hant = await underPlayer('zh-hant', 'ep-start-05');
assert.equal(hant.block.length, ZH.length, 'zh-hant: the same three paragraphs');

for (const lang of i18n.locales) for (const e of EPISODES) {
    const { block, all } = await underPlayer(lang, e.id);
    if (e.id !== 'ep-start-05' || !['zh', 'zh-hant'].includes(lang)) assert.deepEqual(block, [], `${lang} ${e.id}: no text under the player`);
    // The notes for reviewers (sources, status, line numbers) stay out
    for (const bad of ['依据（', '依據（', '状态：', '未验证', 'msg_', '.java', '.vue', 'dev-board', 'awd-week-range', '第 1 段']) assert.ok(!all.includes(bad), `${lang} ${e.id}: "${bad}" is on the page`);
}
console.log(`PASS video notes: three paragraphs on the zh and zh-hant pages of ep-start-05, none on the other pages (${i18n.locales.length} languages × ${EPISODES.length} episodes)`);
