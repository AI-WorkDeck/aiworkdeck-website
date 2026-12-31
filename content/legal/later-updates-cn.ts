// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { longDate } from '@/lib/long-date';
import { addDays, CLIENT_VERSION_FROM, FREE_CREDIT_RULE_DATE, WECHAT_PAY_DATE } from '@/lib/site-config';
import { aiLabelUpdate } from './ai-label-cn';
import { labelChoiceUpdate } from './label-choice-cn';
import { modelCheckUpdate } from './model-check-cn';
import { legalShownIn } from './shown-language';
import type { LegalDocument } from './types';
import { updatePhase, type LaterUpdate } from './update-dates-cn';
import type { LegalPage } from './version-links';

/**
 * 2026 年 12 月之后的各次更新合在一起显示。各次日期互不相干，公告期可以重叠：
 * 新版 = 已发布的全部更新；旧版在公告期内是此刻适用的文本，都生效后是最后一次生效之前的文本。
 */
const UPDATES: LaterUpdate[] = [aiLabelUpdate, modelCheckUpdate, labelChoiceUpdate];

const TEXT = {
    zh: {
        dates: '更新日期：{published}；生效日期：{effective}。', until: '生效前适用[现行版本]({current})。', inForceUntil: '生效前适用现行版本。',
        currentLink: '现行版本（适用至 {date}，含当日）', previousLink: '上一版本（适用至 {date}，含当日）',
    },
    en: {
        dates: 'Updated: {published}. Effective: {effective}. ', until: ' The [current version]({current}) applies until then.', inForceUntil: ' The current versions apply until then.',
        currentLink: 'Current version (applies up to and including {date})', previousLink: 'Previous version (applied up to and including {date})',
    },
};

/** 已发布的更新，先发布的在前。 */
const publishedFor = (page?: LegalPage): LaterUpdate[] => UPDATES
    .filter(u => updatePhase(u.dates) !== 'off' && (!page || u.pages.includes(page)))
    .sort((a, b) => a.dates.published.localeCompare(b.dates.published));

/** 新旧两版在哪天换：公告期内是最近要到的生效日，都生效后是最后一个生效日。 */
function turn(page: LegalPage | undefined): { date: string; ahead: boolean } | null {
    const mine = page ? publishedFor(page) : [], ahead = mine.filter(u => updatePhase(u.dates) === 'notice').map(u => u.dates.effective).sort();
    return mine.length === 0 ? null : ahead.length ? { date: ahead[0], ahead: true } : { date: mine.map(u => u.dates.effective).sort().at(-1)!, ahead: false };
}

/** 这份文本这时有没有 12 月之后的更新。 */
export const laterUpdateOn = (page: LegalPage): boolean => turn(page) !== null;

export function withLaterUpdates(page: LegalPage, doc: LegalDocument, lang: 'zh' | 'en', version: 'new' | 'current'): LegalDocument {
    const { date } = turn(page) ?? {};
    const mine = publishedFor(page).filter(u => version === 'new' || u.dates.effective < date!);
    if (mine.length === 0) return doc;
    // 各文本此前最后一次更新已写上的日期（free-credit-rule.ts、wechat-pay.ts、client-version.ts）；不管哪次在后，都写最后的生效日
    // before 须等于页首现在写着的生效日期：靠它找到原文再换成新日期。以后隐私政策在 CN_MODEL_CHECK 之前再加别的更新，privacy 要跟着换成那次的日期，否则填了 CN_MODEL_CHECK 页首也不会变
    const before = { terms: FREE_CREDIT_RULE_DATE, 'mobile-privacy': WECHAT_PAY_DATE, privacy: CLIENT_VERSION_FROM }[page];
    const effective = [before, ...mine.map(u => u.dates.effective)].sort().at(-1)!;
    return mine.reduce((d, u) => u.apply(page, d, lang), { ...doc, effectiveLabel: doc.effectiveLabel.replace(before, effective) });
}

const dated = (text: string, u: LaterUpdate, lang: 'zh' | 'en') => text.replace('{published}', longDate(u.dates.published, lang)).replace('{effective}', longDate(u.dates.effective, lang));

/** 页顶的更新说明，后发布的在前；生效后不再说旧版仍适用。 */
export function laterNote(page: LegalPage, lang: 'zh' | 'en', current: string): string | undefined {
    return publishedFor(page).reverse().map(u => dated(TEXT[lang].dates, u, lang) + u.note(page, lang) + (updatePhase(u.dates) === 'notice' ? TEXT[lang].until.replace('{current}', current) : '')).join('\n\n') || undefined;
}

/** 旧版链接的文字；日期是旧版适用的最后一天，都生效后叫「上一版本」。 */
export function laterVersionLabel(page: LegalPage | undefined, lang: 'zh' | 'en'): string | undefined {
    const t = turn(page);
    return t ? (t.ahead ? TEXT[lang].currentLink : TEXT[lang].previousLink).replace('{date}', addDays(t.date, -1)) : undefined;
}

/** /updates 页的公告，发布日起显示，后发布的在前。 */
export function cnAnnouncements(lang: Locale): { title: string; date: string; textLang: 'zh' | 'en'; paragraphs: string[] }[] {
    const textLang = legalShownIn(lang) ?? (lang === 'zh' ? 'zh' : 'en');
    return publishedFor().reverse().map(u => ({
        title: u.title[textLang], date: u.dates.published, textLang,
        paragraphs: [dated(u.announcement[textLang], u, textLang).replaceAll('{lang}', lang) + (updatePhase(u.dates) === 'notice' ? TEXT[textLang].inForceUntil : '')],
    }));
}
