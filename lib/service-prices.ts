import { getThresholds } from './gateway/config';
import { exactUnitPrice, findPricing } from './gateway/pricing';
import { CONTRACT_REVIEW_CENTS, fillAmounts, QUESTIONS_PER_EXAMPLE, shortAmount, TOP_UP_EXAMPLE_CENTS, type ServiceCount, sentences } from './saas-pricing';
import { plural } from './plural';
import type { Locale } from '@/i18n-config';
import { formatSiteAmount, SITE_ID, siteConfig } from './site-config';

/** What the services charged by use cost today, from the price list. A service that is switched off is left out. */
export interface ServicePrices {
    title: string;
    /** `unit` is the sentence around the price, as in "{price} / page" */
    rows: { label: string; price: string; unit: string }[];
    note: string;
    /** What TOP_UP_EXAMPLE_CENTS is about good for, one short line each; countsFor() gives another amount */
    counts: ServiceCount[];
    /** What the gift at sign-up is about good for; null without a measured cost or without a gift */
    gift: string | null;
}

const cents = (service: string, op = '*'): number | null => {
    const row = findPricing(service, op);
    return row?.enabled ? (row.exactPrice ? exactUnitPrice(row) : row.creditsPerUnit) : null;
};
/** ¥0.6, ¥2; dollars keep both digits, as people write them */
const money = (value: number) => {
    const text = formatSiteAmount(Math.max(1, Math.round(value)));
    return siteConfig.currency === 'CNY' ? text.replace(/\.?0+$/, '') : text;
};

/** `t` = dict.pricingPage */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function servicePrices(t: any, lang: Locale): ServicePrices {
    const law = cents('pkulaw'), page = cents('ocr', 'recognize'), minute = cents('asr', 'transcribe'), company = cents('qichacha'), fullRecord = cents('qichacha', 'eci_info');
    const row = (label: string, unit: string, value: number | null, from = false) => value === null ? [] : [{ label, price: money(value), unit: from ? unit.replace('{price}', t.use.fromPrice) : unit }];
    const contractCount = (budget: number) => {
        const cost = CONTRACT_REVIEW_CENTS[SITE_ID];
        return cost ? Math.floor(budget / cost) : 0;
    };
    const lawExact = law ? Math.floor(TOP_UP_EXAMPLE_CENTS / law) : 0;
    const lawCount = lawExact >= 100 ? lawExact - lawExact % 10 : lawExact; // 「大约」：上百的数取整到十
    const contracts = (budget: number) => {
        const count = contractCount(budget);
        return count > 0 ? fillAmounts(plural(lang, count, t.openSource.perk1, '{count}'), { amount: shortAmount(budget), count: String(count) }) : undefined;
    };
    return {
        title: t.use.title,
        rows: [
            ...row(t.use.law, t.use.perCall, law),
            ...row(t.use.ocr, t.use.perPage, page),
            ...row(t.use.asr, t.use.perHour, minute === null ? null : minute * 60),
            ...row(t.use.company, t.use.perCall, company, (fullRecord ?? 0) > (company ?? 0)),
        ],
        note: sentences(t.use.ai, siteConfig.currency === 'USD' ? t.use.rounded : undefined),
        gift: contracts(getThresholds().signupGrantCents) ?? null,
        counts: [
            { text: t.panes.questions, count: QUESTIONS_PER_EXAMPLE[SITE_ID] },
            { text: t.panes.law, count: lawCount },
            { text: t.panes.contracts, count: contractCount(TOP_UP_EXAMPLE_CENTS) },
        ].filter(line => line.count > 0),
    };
}
