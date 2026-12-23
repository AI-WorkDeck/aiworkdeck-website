// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mobileAssistantPrivacy } from './mobile-assistant-privacy';
import type { Locale } from '@/i18n-config';
import { toBaseLocale } from '@/i18n-config';
import { siteConfig } from '@/lib/site-config';

export function mobilePrivacyLinks(lang: Locale) {
    return toBaseLocale(lang) === 'zh' ? {
        related: '相关隐私说明',
        deletion: '手机账户与数据删除',
        general: '网站及桌面端隐私政策',
        mobile: mobileAssistantPrivacy[lang].mobileTitle,
        other: `${siteConfig.otherSite?.labelZh}手机隐私政策`,
    } : {
        related: 'Related privacy resources',
        deletion: 'Mobile account and data deletion',
        general: 'Website and desktop Privacy Policy',
        mobile: mobileAssistantPrivacy[lang].mobileTitle,
        other: `${siteConfig.otherSite?.labelEn} mobile Privacy Policy`,
    };
}
