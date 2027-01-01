// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { isDate, longDate } from '@/lib/long-date';
import { addDays, gongfuCanMove, INTL_LAUNCH_DATE, INTL_PREVIOUS_SWITCH, SITE_ID, siteConfigOf } from '@/lib/site-config';
import corrections from './corrections-intl.json';
import { fillOpen, requireFilled, WAITING_INTL } from './open-values';
import type { LegalBlock, LegalDocument } from './types';

/**
 * 国际站换运营公司之前的两版原文本，供没有点「同意换约」的老账户查阅：`hk` 是香港公司版，`gongfu` 是其后的境内公司版。
 * `previous-intl/<版本>/<语言>.json` 是各版三份文本的固定副本，不再修改，也不随公司资料、日期或译文变化。
 */
export const PREVIOUS_VERSIONS = ['hk', 'gongfu'] as const;
export type PreviousVersion = (typeof PREVIOUS_VERSIONS)[number];
export type PreviousTexts = Record<'terms' | 'privacy' | 'mobile-privacy', LegalDocument>;

/** 老账户的原签约方是哪一版，按注册时间算。 */
export function previousVersionOf(createdAt: string): PreviousVersion {
    return Date.parse(createdAt) < Date.parse(`${INTL_PREVIOUS_SWITCH.replace(' ', 'T')}:00+08:00`) ? 'hk' : 'gongfu';
}

/** 各版的签约方名称。 */
export const PREVIOUS_COMPANY: Record<PreviousVersion, { zh: string; en: string }> = {
    hk: { zh: '真善美承澤有限公司', en: 'Zhen Shan Mei Grace Legacy Limited' }, // brand-ok: only the default brand has operator-change.ts
    gongfu: { zh: siteConfigOf('cn').legalEntity.nameZh, en: siteConfigOf('cn').legalEntity.nameEn },
};

export async function loadPreviousTexts(version: PreviousVersion, lang: Locale): Promise<PreviousTexts> {
    const { mobile, ...texts } = (await import(`./previous-intl/${version}/${lang}.json`)).default;
    return { ...texts, 'mobile-privacy': mobile };
}

/** 文字里的 {占位} 由 `fill` 填；没有译文的语言用英文。 */
type Copy<T> = { zh: T; en: T } & Partial<Record<Locale, T>>;

/** 入口页的标题，也是链接到它的文字。 */
const PREVIOUS_TITLE: Copy<string> = { zh: '此前适用文本', en: 'Previously applicable texts' };

/** 更正说明页的标题，也是链接到它的文字。 */
const CORRECTIONS_TITLE: Copy<string> = { zh: '更正说明', en: 'Corrections' };

/** 入口页和各版每页顶部的说明。 */
const PREVIOUS_NOTE: Copy<string> = {
    zh: '{launch} 21:00（北京时间）以前注册、没有点「同意换约」的账户，仍适用下列原文本及其更正：2026 年 11 月 17 日以前注册的，看香港公司版本；该日起注册的，看北京公富版本。', // brand-ok: only the default brand has operator-change.ts
    en: 'Accounts registered before 21:00 on {launch} (Beijing time) that have not selected "Agree to move" remain under the original texts below and their corrections. If you registered before 17 November 2026, see the Hong Kong company version; if you registered on or after that date, see the Beijing Gongfu version.', // brand-ok: only the default brand has operator-change.ts
};

/** 香港公司版各页另加的一句。 */
const HK_HISTORY: Copy<string> = {
    zh: '2026 年 8 月 8 日至 11 月 13 日间本页文字有过修改；你注册时适用的版本，可在账户页点「提交请求」索取。',
    en: 'The wording of this page changed between 8 August and 13 November 2026. To obtain the version that applied when you registered, use "Submit a request" on your account page.',
};

/** 原隐私政策的更正说明，全文在 corrections-intl.json。境内公司的老账户暂不能换约时，它那一版有两处另写。 */
const CORRECTIONS = fillOpen(corrections) as Record<'both' | 'gongfuStay', Copy<LegalBlock[]>>;

if (SITE_ID === 'intl' && process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_AWD_DRAFT !== '1') {
    if (!isDate(INTL_LAUNCH_DATE)) throw new Error('国际站上线日期 INTL_LAUNCH_DATE（lib/site-config.ts）还没有填写。');
    requireFilled('国际站的更正说明', CORRECTIONS, WAITING_INTL);
}

const own = <T,>(copy: Copy<T>, lang: Locale): T => copy[lang] ?? copy.en;

/** 访问日志的新保存期限对没有同意换约的账户，从通知发出满 30 天起适用。 */
const accessLogsDate = addDays(INTL_LAUNCH_DATE, 30);

/** 上面这一天的 21:00 起，写进正文的说法。 */
export function accessLogsFrom(lang: 'zh' | 'en'): string {
    const day = longDate(accessLogsDate, lang);
    return lang === 'zh' ? ` ${day} 21:00（北京时间）` : `21:00 on ${day} (Beijing time)`;
}

/** 日期格式跟着文字的语言走。 */
function fill<T>(copy: Copy<T>, lang: Locale): T {
    const dateLang = copy[lang] ? lang : 'en';
    const values: Record<string, string> = {
        launch: longDate(INTL_LAUNCH_DATE, dateLang),
        published: longDate(INTL_LAUNCH_DATE, dateLang),
        accessLogs: accessLogsFrom(dateLang === 'zh' ? 'zh' : 'en'),
    };
    return JSON.parse(JSON.stringify(own(copy, lang)), (_, v) => typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (_m, key: string) => values[key]) : v);
}

export const previousTitle = (lang: Locale): string => own(PREVIOUS_TITLE, lang);
export const correctionsTitle = (lang: Locale): string => own(CORRECTIONS_TITLE, lang);
export const previousNote = (lang: Locale, version?: PreviousVersion): string =>
    [fill(PREVIOUS_NOTE, lang), ...(version === 'hk' ? [own(HK_HISTORY, lang)] : [])].join(lang === 'zh' ? '' : ' ');
export const correctionsBlocks = (version: PreviousVersion, lang: Locale): LegalBlock[] =>
    fill(CORRECTIONS[version === 'gongfu' && !gongfuCanMove() ? 'gongfuStay' : 'both'], lang);
