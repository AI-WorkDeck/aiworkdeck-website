import { getThresholds } from './gateway/config';
import { exactUnitPrice, findPricing } from './gateway/pricing';
import { CONTRACT_REVIEW_CENTS, fillAmounts, QUESTIONS_PER_EXAMPLE, shortAmount, TOP_UP_EXAMPLE_CENTS } from './saas-pricing';
import { formatSiteAmount, SITE_ID, siteConfig } from './site-config';

/** What the services charged by use cost today, from the price list. A service that is switched off is left out. */
export interface ServicePrices {
    title: string;
    rows: { label: string; price: string }[];
    note: string;
    /** "¥10 is about …", one sentence each */
    examples: string[];
    /** The same as short lines with the number apart: dict.pricingPage.panes key and count */
    counts: { text: string; count: number }[];
    /** The same for the gift at sign-up; null without a measured cost or without a gift */
    gift: string | null;
}

const cents = (service: string, op = '*'): number | null => {
    const row = findPricing(service, op);
    return row?.enabled ? (row.exactPrice ? exactUnitPrice(row) : row.creditsPerUnit) : null;
};
const money = (value: number) => formatSiteAmount(Math.max(1, Math.round(value)));

/** `t` = dict.pricingPage */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function servicePrices(t: any): ServicePrices {
    const law = cents('pkulaw'), page = cents('ocr', 'recognize'), minute = cents('asr', 'transcribe'), company = cents('qichacha'), fullRecord = cents('qichacha', 'eci_info');
    const row = (label: string, unit: string, value: number | null, from = false) => value === null ? [] : [{ label, price: fillAmounts(unit, { price: from ? fillAmounts(t.use.fromPrice, { price: money(value) }) : money(value) }) }];
    const contractCount = (budget: number) => {
        const cost = CONTRACT_REVIEW_CENTS[SITE_ID];
        return cost ? Math.floor(budget / cost) : 0;
    };
    const lawExact = law ? Math.floor(TOP_UP_EXAMPLE_CENTS / law) : 0;
    const lawCount = lawExact >= 100 ? lawExact - lawExact % 10 : lawExact; // 「大约」：上百的数取整到十
    const contracts = (budget: number) => {
        const count = contractCount(budget);
        return count > 0 ? [fillAmounts(t.openSource.perk1, { amount: shortAmount(budget), count: String(count) })] : [];
    };
    const gift = getThresholds().signupGrantCents;
    return {
        title: t.use.title,
        rows: [
            ...row(t.use.law, t.use.perCall, law),
            ...row(t.use.ocr, t.use.perPage, page),
            ...row(t.use.asr, t.use.perHour, minute === null ? null : minute * 60),
            ...row(t.use.company, t.use.perCall, company, (fullRecord ?? 0) > (company ?? 0)),
        ],
        note: siteConfig.currency === 'USD' ? `${t.use.ai} ${t.use.rounded}` : t.use.ai,
        examples: [
            ...contracts(TOP_UP_EXAMPLE_CENTS),
            ...(lawCount ? [fillAmounts(t.openSource.perk2, { amount: shortAmount(TOP_UP_EXAMPLE_CENTS), count: String(lawCount) })] : []),
        ],
        counts: [
            { text: t.panes.questions, count: QUESTIONS_PER_EXAMPLE[SITE_ID] },
            { text: t.panes.law, count: lawCount },
            { text: t.panes.contracts, count: contractCount(TOP_UP_EXAMPLE_CENTS) },
        ].filter(line => line.count > 0),
        gift: contracts(gift)[0] ?? null,
    };
}
