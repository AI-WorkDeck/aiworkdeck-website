// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { CN_PRIVACY_NEW_DATE, DELETED_BACKUPS_DATE, INTL_LAUNCH_DATE, MATTER_MEMORY_DATE, SITE_ID } from '@/lib/site-config';
import type { LegalBlock, LegalDocument } from './types';

/**
 * 电脑把文件的删除同步到云端后，云端副本最多再保留 30 天（dev-board#3025）：隐私政策第八条加一段，手机隐私政策「持久云备份」一行改一句。
 * 与产品仓 brand/aiworkdeck/legal 的文字一字不差；brand-kit.lock 指到含这段的提交后，品牌正文已有，这里就不再加。
 */
export const DELETED_BACKUPS: Record<'zh' | 'en', { before: string; text: string; row: [string, string] }> = {
    zh: {
        before: '**云端备份中的项目历史。**',
        text: '**删除的备份文件。** 电脑把文件的删除同步到云端后，云端副本最多再保留 30 天，供误删时恢复。这期间手机上看不到它，也不计入你已用的云端空间；到期后开始清除，没清成会继续重试。关闭文件云端备份、删除整个项目或注销账户时不保留，直接进入清理。',
        row: ['进入清理流程；存储服务暂时失败时保留删除任务重试。', '进入清理流程；其中，电脑把单个文件的删除同步到云端后，云端副本最多再保留 30 天，供误删时恢复。存储服务暂时失败时保留删除任务重试。'],
    },
    en: {
        before: '**Project history in cloud backup.**',
        text: '**Deleted backup files.** After your computer syncs a file\'s deletion to the cloud, the cloud copy is kept for up to 30 more days in case it has to be recovered. During that time it is not shown on your phone and does not count toward the cloud space you have used; removal then begins, and is retried if it does not succeed. Turning off cloud file backup, deleting the whole project or deleting your account skips this period and starts cleanup at once.',
        row: ['queues cleanup; failed storage deletion is retried.', 'queues cleanup; after the computer syncs the deletion of a single file to the cloud, the cloud copy is kept for up to 30 more days in case it has to be recovered. Failed storage deletion is retried.'],
    },
};

/** 用在本站其他改动之后。国际站改一个字就要换条款版本，所以和那次换版同一天生效（INTL_TERMS_VERSION）。 */
export function withDeletedBackups(doc: LegalDocument, lang: Locale): LegalDocument {
    if (lang !== 'zh' && lang !== 'en') return doc;
    const { before, text, row: [from, to] } = DELETED_BACKUPS[lang];
    // 只换第一个日期；后面的「主体资料修订」日期不动
    const [effective, ...rest] = doc.effectiveLabel.split(' · ');
    const dated = SITE_ID === 'cn' ? effective.replace(CN_PRIVACY_NEW_DATE, DELETED_BACKUPS_DATE) : effective.replace(INTL_LAUNCH_DATE, MATTER_MEMORY_DATE);
    const has = doc.sections.some(s => s.blocks.some(b => 'text' in b && b.text === text));
    return {
        ...doc,
        effectiveLabel: [dated, ...rest].join(' · '),
        sections: doc.sections.map(section => ({
            ...section,
            blocks: section.blocks.flatMap((block): LegalBlock[] =>
                block.type === 'table' ? [{ ...block, rows: block.rows.map(cells => cells.map(cell => cell.replace(from, () => to))) }]
                    : !has && 'text' in block && block.text.startsWith(before) ? [{ type: 'p', text }, block] : [block]),
        })),
    };
}
