// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { CN_PRIVACY_NEW_DATE, FREE_CREDIT_RULE_DATE, INTL_LAUNCH_DATE, SITE_ID } from '@/lib/site-config';
import type { LegalDocument } from './types';

/**
 * 默认品牌服务条款的补充，生效日期 FREE_CREDIT_RULE_DATE：注册时送的 Credits 只能用于按量计费的服务（dev-board#2796）。
 * 正文在品牌文件夹，这里只在讲扣减次序的那一段里加两句、改日期；两站相同。
 */
export const FREE_CREDIT_RULE: Record<'zh' | 'en', { before: string; text: string }> = {
    zh: {
        before: '你的账户页会显示两类各自的余额',
        text: `新用户注册时赠送的 Credits 只用于 AI 等按用量计费的服务，不能买功能、Skill 或插件；${FREE_CREDIT_RULE_DATE} 前已送出的不受此限。`,
    },
    en: {
        before: 'Your account page shows both balances',
        text: `Credits given at sign-up are only for the AI and other services charged by use; they do not buy features, Skills or plugins. Credits given before ${FREE_CREDIT_RULE_DATE} are not affected. `,
    },
};

/** 用在国内站其他改动之后。 */
export function withFreeCreditRule(doc: LegalDocument, lang: Locale): LegalDocument {
    if (lang !== 'zh' && lang !== 'en') return doc;
    const { before, text } = FREE_CREDIT_RULE[lang];
    return {
        ...doc,
        // 只换第一个日期；后面的「公司信息更新」日期不动
        effectiveLabel: doc.effectiveLabel.replace(SITE_ID === 'cn' ? CN_PRIVACY_NEW_DATE : INTL_LAUNCH_DATE, FREE_CREDIT_RULE_DATE),
        sections: doc.sections.map(section => ({ ...section, blocks: section.blocks.map(b => 'text' in b ? { ...b, text: b.text.replace(before, () => text + before) } : b) })),
    };
}
