// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';

/** 国际站：第二条「安全检查和工具调用记录」段末的哈希值说明。改成 false 即去掉。 */
const SHOW_HASH_NOTE = true;

const HASH_NOTE: Partial<Record<Locale, string>> = {
    zh: '对较短的正文或参数，哈希值有可能被用来推出原文。',
    en: ' For short texts or parameters, it may be possible to work out the original from the hash.',
};

export function hashNote(lang: Locale): string {
    return SHOW_HASH_NOTE ? HASH_NOTE[lang] ?? '' : '';
}

/** 「手机与助理对话、查看交办」一段末尾，隐私政策和手机隐私政策共用。 */
const RELAY_NOTE: Partial<Record<Locale, string>> = {
    zh: '本段说的是在你电脑上运行的助理。云端个人助理不同：对话保存在你的云端账户中，安全检查记录见本站隐私政策第二条。',
    en: ' This paragraph is about assistants that run on your computer. The cloud personal assistant is different: its conversations are saved to your cloud account, and its safety-check records are described in clause 2 of this site\'s Privacy Policy.',
};

export function relayNote(lang: Locale): string {
    return RELAY_NOTE[lang] ?? '';
}

/** 手机隐私政策：第二条「项目与文件访问」加项目目录一句，第五条「账户与手机服务记录」末尾加注销范围一句，内容举报改一句。 */
export const INTL_MOBILE_ADDED: Record<'zh' | 'en', { catalogue: string; closing: string; report: [string, string] }> = {
    zh: {
        catalogue: '登录后，桌面端会自动将项目名称、类型、标识及目录关联信息和电脑名称上传到所用站点的服务器，供手机读取、选择项目并识别对应电脑；目前没有关闭这项上传的开关。该目录不含项目文件正文，其保存和删除按项目目录规则办理。',
        closing: '注销结束你本人的账户及访问权限。涉及客户工作空间或他人共同使用的资料，按本站隐私政策第八条分别处理，不因共享就当然免于删除。唯一管理员的移交请联系我们协助；移交安排不得无理由拖延你的注销请求。',
        report: ['启用自动分类时，必要说明可能交由已配置的 AI 服务处理。', '举报内容由人工查看，不交给 AI 处理。'],
    },
    en: {
        catalogue: ' After you sign in, the desktop app automatically uploads project names, types, identifiers, catalogue associations and the computer name to the servers of the site you use, so the phone can list and select projects and identify the corresponding computer; there is currently no switch to turn off this upload. The catalogue does not contain project-file contents, and its retention and deletion follow the project-catalogue rules.',
        closing: ' Closure ends your account and access. Customer-workspace and shared materials are handled separately under clause 8 of this site\'s Privacy Policy; sharing does not automatically exempt them from deletion. Contact us for help transferring a sole administrator\'s role; that process must not unreasonably delay your closure request.',
        report: ['They support investigation and, where automated triage is enabled, may be processed by configured AI services.', 'They support investigation, are read by people and are not passed to AI.'],
    },
};

/** 手机隐私政策第八条首句：写明是个人助理。只有英文原文没有写明。 */
export function intlMobileProcessing(processing: string): string {
    return processing.replace('The assistant requires an active subscription', 'The personal assistant requires an active subscription');
}

/** 国际站手机隐私政策第八条：加在 `after` 这句之后。没有译文的语言先不加。 */
const MOBILE: Partial<Record<Locale, { after: string; text: string }>> = {
    zh: {
        after: '新建对话不会删除旧记录。',
        text: '云端个人助理的安全检查及系统复核记录（含正文的哈希值、来源 IP 地址和客户端 User-Agent 信息；检查日志不含正文，复核单不自动附入聊天正文）另行保存：检查日志 180 天；复核单自处理完毕起 180 天，处理完毕前一直保存。关闭个人助理或注销账户不会自动提前删除，但依法应提前删除的除外。这类记录的详情、工具调用记录和备份规则，见本站隐私政策第二条和第八条。',
    },
    en: {
        after: 'Starting a new conversation does not delete old records.',
        text: ' Safety-check and system-generated review records for the cloud personal assistant (including a hash of the text, source IP address and the client\'s User-Agent string; check logs do not contain the text, and chat text is not automatically attached to review tickets) are kept separately: check logs for 180 days, and review tickets while open and for 180 days after review is completed. Turning off the assistant or closing your account does not automatically shorten this, unless earlier deletion is required by law. For details of these records, tool-call records and backups, see clauses 2 and 8 of this site\'s Privacy Policy.',
    },
};

export function withIntlMobileRecords(retention: string, lang: Locale): string {
    const add = MOBILE[lang];
    return add ? retention.replace(add.after, () => add.after + add.text) : retention;
}
