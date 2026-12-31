// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { pickLocale, type Locale } from '@/i18n-config';
import { brand } from '@/lib/brand';
import { isDate, longDate } from '@/lib/long-date';
import { versionLinks } from './version-links';
import {
    CLIENT_VERSION_FROM, CLIENT_VERSION_PUBLISHED_DATE, INTL_LAUNCH_DATE, INTL_NOTICE_DATE, SITE_ID, WECHAT_PAY_DATE, WECHAT_PAY_PUBLISHED_DATE, type SiteId,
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
        date: CLIENT_VERSION_PUBLISHED_DATE,
        text: {
            zh: '{published}发布公告：[《移动端隐私政策》]({base}/mobile-privacy)有更新，{effective}生效。更新写明：在大陆版 Android 应用内用微信支付时，会调用微信 Open SDK 并检查手机是否安装了微信；同时补充使用微信支付时处理的信息和接收方。{versionPublished}发布公告：[《隐私政策》]({base}/privacy)有更新，{versionEffective}生效。更新写明：桌面端连接账户或使用平台 AI 时，服务器会在账户 Key 上记下最近一次的软件版本，用于排查问题、提醒升级；只存最新一次，随该 Key 吊销或账户注销删除。',
            en: 'Announcement of {published}: the [Mobile Privacy Policy]({base}/mobile-privacy) has been updated, effective {effective}. It now says that paying with WeChat Pay in the mainland China version for Android uses the WeChat Open SDK and checks whether WeChat is installed on the phone, and lists the data processed and the recipient when you use WeChat Pay. Announcement of {versionPublished}: the [Privacy Policy]({base}/privacy) has been updated, effective {versionEffective}. It now says that when the desktop app connects to your account or uses the platform AI, our server records the latest software version on the account key, for troubleshooting and upgrade reminders; only the latest is kept, and it is deleted when that key is revoked or the account is closed.',
        },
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
    published: WECHAT_PAY_PUBLISHED_DATE,
    effective: WECHAT_PAY_DATE,
    versionPublished: CLIENT_VERSION_PUBLISHED_DATE,
    versionEffective: CLIENT_VERSION_FROM,
};

// 有公告就必须有日期：正式构建里没填，或者国内站的生效日不晚于公告发布日，直接失败，不悄悄少一条公告。
if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_AWD_DRAFT !== '1' && PRIVACY_NOTICES[SITE_ID].text.zh) {
    const needed = SITE_ID === 'cn' ? [WECHAT_PAY_PUBLISHED_DATE, WECHAT_PAY_DATE, CLIENT_VERSION_PUBLISHED_DATE, ...(brand.isDefault ? [CLIENT_VERSION_FROM] : [])] : [INTL_LAUNCH_DATE, INTL_NOTICE_DATE];
    if (!needed.every(isDate)) throw new Error('隐私政策更新公告的日期（lib/site-config.ts）还没有填写。');
    // 这一句链接到此前适用文本
    if (SITE_ID === 'intl' && versionLinks('privacy', 'zh').length === 0) throw new Error('国际站页顶一句提到的此前适用文本还没有放上网站。');
    if (SITE_ID === 'cn' && WECHAT_PAY_DATE <= WECHAT_PAY_PUBLISHED_DATE) {
        throw new Error('WECHAT_PAY_DATE 必须晚于 WECHAT_PAY_PUBLISHED_DATE（lib/site-config.ts）。');
    }
    if (SITE_ID === 'cn' && CLIENT_VERSION_FROM && CLIENT_VERSION_FROM <= CLIENT_VERSION_PUBLISHED_DATE) {
        throw new Error('CLIENT_VERSION_FROM 必须晚于 CLIENT_VERSION_PUBLISHED_DATE（lib/site-config.ts）。');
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
