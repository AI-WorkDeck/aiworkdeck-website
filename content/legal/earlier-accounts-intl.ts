// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { SITE_ID } from '@/lib/site-config';
import { previousTextsPath } from './previous-link';
import { versionLinks } from './version-links';

// 第一条和账户页卡片都写明两版原文本的查阅位置，正式构建时那一页必须在
if (SITE_ID === 'intl' && process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_AWD_DRAFT !== '1' && versionLinks('privacy', 'zh').length === 0) {
    throw new Error('隐私政策第一条提到的两版原文本还没有放上网站。');
}

/** 国际站手机隐私政策第一条，公司身份之后：此前注册的账户同意换约后才适用。没有译文的语言用英文。 */
const TEXT: { en: string } & Partial<Record<Locale, string>> = {
    zh: '本政策说明美国公司向新注册和已有效换约账户提供国际区手机服务时的数据处理；未换约旧账户的责任仍由其原签约方承担，网站和客服也仍由其运行，见[此前适用文本]({previousTexts})。',
    en: 'This policy describes processing when the US company provides international mobile services to new accounts and accounts that have validly changed contract. The original contracting party remains responsible for earlier accounts that have not changed contract; that party also continues to run the website and support; see [previously applicable texts]({previousTexts}).',
};

export function mobileEarlierAccounts(lang: Locale): string {
    return (TEXT[lang] ?? TEXT.en).replace('{previousTexts}', previousTextsPath(lang));
}

/** 国际站关于页：新服务的运营者，和老账户的原签约方在哪里看。 */
const OPERATOR = {
    zh: '新服务运营者：Zhen Shan Mei Grace Legacy US Limited。未换约旧账户的原签约方及处理安排见[此前适用文本]({previous})。',
    en: 'New-service operator: Zhen Shan Mei Grace Legacy US Limited. See [previously applicable texts]({previous}) for the original parties and arrangements for earlier accounts that have not changed contract.',
};

export const operatorLine = (lang: Locale): string => OPERATOR[lang === 'zh' ? 'zh' : 'en'].replace('{previous}', previousTextsPath(lang));
