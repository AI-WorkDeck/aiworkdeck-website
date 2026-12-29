// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locale } from '@/i18n-config';
import { DELETED_BACKUPS_DATE, INTL_LAUNCH_DATE, MATTER_MEMORY_DATE, SITE_ID } from '@/lib/site-config';
import { mobileAssistantPrivacy } from './mobile-assistant-privacy';
import type { LegalBlock, LegalDocument } from './types';

/**
 * 默认品牌隐私政策的补充，生效日期 MATTER_MEMORY_DATE；正文在品牌文件夹，这里只插段落、改日期：
 * 两站都写明 AI 在案件里记住的内容存在哪里；国际站另外写明服务器怎样查出国家或地区（国内站不查，所以不写）。
 */
const REGION: Record<'zh' | 'en', { after: string; text: string }> = {
    zh: {
        after: '**AI 内容的流向需要特别说明。**',
        text: '**怎样决定可以提供哪些 AI 模型。** 有些 AI 模型不能在所有国家和地区提供。你通过 Word 插件、手机、聊天软件或律师为客户开设的问答助手使用我们的国际站服务器时，服务器会用请求的 IP 地址，在本机的数据库中查出所在的国家或地区。服务器只把国家代码连同你的账户编号和时间在内存中保留最多 6 小时，这样，回复聊天消息等不由你直接发起的请求也能按它判断。服务器向我们自己的官网服务器请求与你的 AI 密钥有关的内容时，会附上这个代码，官网不保存。我们不会为此保存完整的 IP 地址，也不会为此把地址或国家代码写入数据库或日志。',
    },
    en: {
        after: '**Where AI content actually goes deserves a note.**',
        text: '**How we decide which AI models to offer.** Some AI models cannot be offered in every country or region. When you use our international server through the Word add-in, the mobile app, a chat app or an assistant a lawyer has set up for clients, the server looks up the country or region from the IP address of the request, in a database on that server. It keeps only the country code, with your account number and the time, in memory for up to 6 hours, so that requests you do not start yourself, such as replies to chat messages, are judged by it too. When the server asks our own website server for something about your AI key, it includes this code; the website does not store it. We do not store the full IP address for this purpose, and we do not write the address or the country code to a database or log for it.',
    },
};

export function withPrivacyAdditions(doc: LegalDocument, lang: Locale): LegalDocument {
    if (lang !== 'zh' && lang !== 'en') return doc;
    const { assistantContext, matterMemory } = mobileAssistantPrivacy[lang], region = REGION[lang];
    const after = (block: LegalBlock): LegalBlock[] => {
        if (!('text' in block)) return [];
        if (block.text === assistantContext) return [{ type: 'p', text: matterMemory }];
        return SITE_ID === 'intl' && block.text.startsWith(region.after) ? [{ type: 'p', text: region.text }] : [];
    };
    return {
        ...doc,
        // 只换第一个日期；后面的「公司信息更新」日期不动
        effectiveLabel: doc.effectiveLabel.replace(SITE_ID === 'cn' ? DELETED_BACKUPS_DATE : INTL_LAUNCH_DATE, MATTER_MEMORY_DATE),
        sections: doc.sections.map(section => ({ ...section, blocks: section.blocks.flatMap(block => [block, ...after(block)]) })),
    };
}
