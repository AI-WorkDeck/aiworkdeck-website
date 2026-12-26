// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';

export interface VideoNote { heading: string; body: string }

/** 单集页播放器下方的补充说明。成片是中文的，只在中文页显示；没有说明的集不列。 */
const VIDEO_NOTES: Record<string, Partial<Record<Locale, VideoNote[]>>> = {
    'ep-start-05': {
        zh: [
            {
                heading: '接受和忽略是什么意思',
                body: '草稿已经保存在电脑的“AI 助手文件/交办”里。接受，表示你看过并认可，之后不能撤销；忽略，表示这次先不用，草稿还在，可以撤销。',
            },
            {
                heading: '电脑关着的时候，到点的交办怎么办',
                body: '电脑关着，到点的交办不会运行。下次打开电脑后，它会补跑一次；中间错过几次，也只补这一次，之后照原来的时间继续。日期已经过去的一次性交办不再补跑。',
            },
            {
                heading: '它读了哪些材料',
                body: '每份草稿的标题下面有一行「已看」，写着这次读了哪些文件。核对草稿时，先看这一行。',
            },
        ],
        'zh-hant': [
            {
                heading: '接受和忽略是什麼意思',
                body: '草稿已經儲存在電腦的「AI 助手檔案/交辦」裡。接受，表示你看過並認可，之後不能復原；忽略，表示這次先不用，草稿還在，可以復原。',
            },
            {
                heading: '電腦關著的時候，到點的交辦怎麼辦',
                body: '電腦關著，到點的交辦不會執行。下次打開電腦後，它會補跑一次；中間錯過幾次，也只補這一次，之後照原來的時間繼續。日期已經過去的一次性交辦不再補跑。',
            },
            {
                heading: '它讀了哪些材料',
                body: '每份草稿的標題下面有一行「已看」，寫著這次讀了哪些檔案。核對草稿時，先看這一行。',
            },
        ],
    },
};

export function videoNotes(id: string, lang: Locale): VideoNote[] {
    return VIDEO_NOTES[id]?.[lang] ?? [];
}
