import { getThresholds } from './gateway/config';
import { exactUnitPrice, findPricing } from './gateway/pricing';
import { CONTRACT_REVIEW_CENTS, TOP_UP_EXAMPLE_CENTS } from './saas-pricing';
import { formatSiteAmount, SITE_ID, siteConfig } from './site-config';

/** What the services charged by use cost today, from the price list. A service that is switched off is left out. */
export interface ServicePrices {
    title: string;
    rows: { label: string; price: string }[];
    note: string;
    /** "¥10 is about …", one sentence each */
    examples: string[];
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
    const row = (label: string, unit: string, value: number | null, from = false) => value === null ? [] : [{ label, price: unit.replace('{price}', from ? t.use.fromPrice.replace('{price}', money(value)) : money(value)) }];
    const whole = (value: number) => formatSiteAmount(value).replace(/\.00$/, '');
    const contracts = (budget: number) => {
        const cost = CONTRACT_REVIEW_CENTS[SITE_ID], count = cost ? Math.floor(budget / cost) : 0;
        return count > 0 ? [t.openSource.perk1.replace('{amount}', whole(budget)).replace('{count}', String(count))] : [];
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
            ...(law ? [t.openSource.perk2.replace('{amount}', whole(TOP_UP_EXAMPLE_CENTS)).replace('{count}', String(Math.floor(TOP_UP_EXAMPLE_CENTS / law)))] : []),
        ],
        gift: contracts(gift)[0] ?? null,
    };
}
