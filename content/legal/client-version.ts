// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { CLIENT_VERSION_FROM, DELETED_BACKUPS_DATE, SITE_ID } from '@/lib/site-config';
import type { LegalDocument } from './types';

/** 国内站隐私政策：账户 Key 上记的桌面端版本（lib/api-keys.ts 的 recordClient），收集表和保存期限表各加一行。 */
export const CLIENT_VERSION: Record<'zh' | 'en', { collect: string[]; retention: string[] }> = {
    zh: {
        collect: ['软件版本', '桌面端用你的账户 Key 连接账户或使用平台 AI 时，请求中带有的软件版本号和请求类别（AI 或账户）、电脑系统类型（请求中带有时），以及时间；每个账户 Key 只记最新一次', '排查问题、提醒升级', '履行合同所必需'],
        retention: ['软件版本（账户 Key 上的）', '只保存最新一次，不留历史；该账户 Key 吊销或账户注销时删除'],
    },
    en: {
        collect: ['Software version', 'When the desktop app uses your account key to connect to your account or to use the platform AI: the software version and request type (AI or account) sent with the request, the type of computer system (when sent), and the time; only the latest is recorded for each account key', 'Troubleshooting, upgrade reminders', 'Necessary to perform the contract'],
        retention: ['Software version (on account keys)', 'Only the latest is kept, with no history; deleted when that account key is revoked or the account is closed'],
    },
};

/** 用在隐私政策的其他改动之后。 */
export function withClientVersion(doc: LegalDocument, lang: Locale): LegalDocument {
    if (SITE_ID !== 'cn' || (lang !== 'zh' && lang !== 'en')) return doc;
    const added: Record<string, string[] | undefined> = CLIENT_VERSION[lang];
    return {
        ...doc,
        effectiveLabel: doc.effectiveLabel.replace(DELETED_BACKUPS_DATE, CLIENT_VERSION_FROM),
        sections: doc.sections.map(section => {
            const row = added[section.id];
            return row ? { ...section, blocks: section.blocks.map(b => b.type === 'table' ? { ...b, rows: [...b.rows, row] } : b) } : section;
        }),
    };
}
