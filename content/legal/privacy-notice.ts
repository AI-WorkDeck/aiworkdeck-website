// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { pickLocale, type Locale } from '@/i18n-config';
import { isDate, longDate } from '@/lib/long-date';
import { versionLinks } from './version-links';
import {
    CN_LEGAL_PUBLISHED_DATE, CN_PRIVACY_NEW_DATE, INTL_LAUNCH_DATE, INTL_NOTICE_DATE, SITE_ID, type SiteId,
} from '@/lib/site-config';

interface PrivacyNotice {
    /** 更新页那一条显示的日期。 */
    date: string;
    /** 公告文字；日期写成 {占位}，从 lib/site-config.ts 的常量取。留空则不显示公告。 */
    text: { zh: string; en: string } & Partial<Record<Locale, string>>;
}

/** 法律文本页顶部的说明。国内站的一条也显示在更新页；国际站的更新页显示完整公告（announcement-intl.ts）。 */
export const PRIVACY_NOTICES: Record<SiteId, PrivacyNotice> = {
    cn: {
        date: CN_PRIVACY_NEW_DATE,
        text: { zh: '', en: '' },
    },
    intl: {
        date: INTL_NOTICE_DATE,
        text: {
            zh: '本文本自 {launch} 21:00（北京时间）起适用于新注册账户；原有账户自点「同意换约」时起适用；未点的仍适用[此前适用文本]({base}/previous)。',
            en: 'This text applies to new accounts from 21:00 on {launch} (Beijing time), and to existing accounts from when they select "Agree to move". Other existing accounts remain under the [previously applicable texts]({base}/previous).',
        },
    },
};

const DATES: Record<string, string> = {
    launch: INTL_LAUNCH_DATE,
    effective: CN_PRIVACY_NEW_DATE,
};

// 有公告就必须有日期：正式构建里没填，或者国内站的生效日不晚于公告发布日，直接失败，不悄悄少一条公告。
if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_AWD_DRAFT !== '1' && PRIVACY_NOTICES[SITE_ID].text.zh) {
    const needed = SITE_ID === 'cn' ? [CN_LEGAL_PUBLISHED_DATE, CN_PRIVACY_NEW_DATE] : [INTL_LAUNCH_DATE, INTL_NOTICE_DATE];
    if (!needed.every(isDate)) throw new Error('隐私政策更新公告的日期（lib/site-config.ts）还没有填写。');
    // 这一句链接到此前适用文本
    if (SITE_ID === 'intl' && versionLinks('privacy', 'zh').length === 0) throw new Error('国际站页顶一句提到的此前适用文本还没有放上网站。');
    if (SITE_ID === 'cn' && CN_PRIVACY_NEW_DATE <= CN_LEGAL_PUBLISHED_DATE) {
        throw new Error('CN_PRIVACY_NEW_DATE 必须晚于 CN_LEGAL_PUBLISHED_DATE（lib/site-config.ts）。');
    }
}

/** 本站的说明；没有要显示的就返回 null。`base`：网站是 `/{lang}/legal`，应用内打开的是 `/mobile-account/{lang}`。 */
export function privacyNotice(lang: Locale, base = `/${lang}/legal`): { text: string; date: string } | null {
    const { date, text } = PRIVACY_NOTICES[SITE_ID];
    const copy = pickLocale(text, lang);
    // 没有译文的语言用英文（繁体用简体），日期格式跟着文字走
    const copyLang = text[lang] ? lang : lang === 'zh-hant' ? 'zh' : 'en';
    return copy ? { text: copy.replace(/\{(\w+)\}/g, (_, key: string) => key === 'base' ? base : longDate(DATES[key], copyLang)), date } : null;
}
