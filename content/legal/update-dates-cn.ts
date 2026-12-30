// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { isDate } from '@/lib/long-date';
import { addDays, CN_PRIVACY_NEW_DATE, DELETED_BACKUPS_DATE, SITE_ID } from '@/lib/site-config';
import type { LegalPage } from './version-links';
import type { LegalDocument } from './types';

export interface UpdateDates { published: string; effective: string }

/** 国内站 2026 年 12 月之后的一次条款更新；怎样合到一起见 later-updates-cn.ts。 */
export interface LaterUpdate {
    /** lib/site-config.ts 里的日期，按北京时间从 0 点算；留空时什么都不显示。 */
    dates: UpdateDates;
    pages: LegalPage[];
    apply(page: LegalPage, doc: LegalDocument, lang: 'zh' | 'en'): LegalDocument;
    note(page: LegalPage, lang: 'zh' | 'en'): string;
    title: Record<'zh' | 'en', string>;
    /** /updates 页的公告；{lang}、{effective} 是占位。 */
    announcement: Record<'zh' | 'en', string>;
}

/** 某天北京时间 0 点。 */
const beijingMidnight = (date: string) => Date.parse(`${date}T00:00:00+08:00`);

/** 发布日 0 点前 `off`（与没有这次更新时一样），生效日 0 点前 `notice`，之后 `effective`。每次显示页面时现算，所以用到它的页面都不能静态生成。 */
export function updatePhase({ published, effective }: UpdateDates): 'off' | 'notice' | 'effective' {
    if (SITE_ID !== 'cn' || !published || !effective) return 'off';
    const now = Date.now();
    return now < beijingMidnight(published) ? 'off' : now < beijingMidnight(effective) ? 'notice' : 'effective';
}

/** 生效日最早是发布日之后第 `after` 天。 */
export function checkUpdateDates(name: string, { published, effective }: UpdateDates, after: number, rule: string): void {
    if (!published && !effective) return;
    if (!published || !effective) throw new Error(`${name}（lib/site-config.ts）的发布日和生效日须同时填写。`);
    if (!isDate(published) || !isDate(effective)) throw new Error(`${name}（lib/site-config.ts）的发布日和生效日须为有效的 YYYY-MM-DD 日期。`);
    if (published < CN_PRIVACY_NEW_DATE || published < DELETED_BACKUPS_DATE) throw new Error(`${name} 的发布日不能早于前两次更新的生效日 CN_PRIVACY_NEW_DATE 和 DELETED_BACKUPS_DATE。`);
    if (effective < addDays(published, after)) throw new Error(`${name} 的${rule}`);
}

/** 按 [条, 原文, 新文字] 改这几处，表格也算；其余文字不动。 */
export function editSections(doc: LegalDocument, edits: [string, string, string][]): LegalDocument {
    return {
        ...doc,
        sections: doc.sections.map(section => {
            const mine = edits.filter(([id]) => id === section.id);
            if (mine.length === 0) return section;
            const edit = (text: string) => mine.reduce((t, [, from, to]) => t.replace(from, () => to), text);
            return { ...section, blocks: section.blocks.map(b => 'text' in b ? { ...b, text: edit(b.text) } : b.type === 'table' ? { ...b, rows: b.rows.map(row => row.map(edit)) } : b) };
        }),
    };
}
