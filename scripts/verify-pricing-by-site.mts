/** Each site's pricing page offers only what a visitor there can buy, without internal jargon. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const repo = path.dirname(path.dirname(self));
const site = process.argv[2];
if (!site) {
    for (const s of ['cn', 'intl']) {
        execFileSync(path.join(repo, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), self, s], { cwd: repo, env: { ...process.env, NEXT_PUBLIC_AWD_SITE: s }, stdio: 'inherit' });
    }
} else {
    // Rendering server components outside Next: let the 'server-only' marker import resolve to nothing.
    const { createRequire } = await import('node:module');
    const req = createRequire(path.join(repo, 'package.json'));
    const marker = req.resolve('server-only');
    req.cache[marker] = { id: marker, filename: marker, loaded: true, exports: {} } as unknown as NodeJS.Module;
    // Client components read the router; outside Next there is none, so give them an inert one.
    const nav = req.resolve('next/navigation');
    const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
    req.cache[nav] = { id: nav, filename: nav, loaded: true, exports: { useRouter: () => router, usePathname: () => '/en/pricing', useSearchParams: () => new URLSearchParams(), useParams: () => ({}) } } as unknown as NodeJS.Module;
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { PricingPageView } = await import('@/components/pricing/PricingPageView');
    const { SubscriptionSection } = await import('@/app/[lang]/account/SubscriptionSection');
    const fs = await import('node:fs');
    // get-dictionary is server-only; the page reads the same JSON.
    const getDictionary = async (lang: string) => JSON.parse(fs.readFileSync(path.join(repo, 'dictionaries', `${lang}.json`), 'utf8'));
    for (const lang of ['en', 'zh', 'ja'] as const) {
        const dict = await getDictionary(lang);
        const html = renderToStaticMarkup(React.createElement(PricingPageView, { lang, t: dict.pricingPage, unlocks: 'unlocks', grantLabels: dict.common?.grant }));
        const text = html.replace(/<[^>]+>/g, ' ');
        // An account that cannot pay on the website: the sentence instead of the two buttons, the same prices.
        const closed = renderToStaticMarkup(React.createElement(PricingPageView, { lang, t: dict.pricingPage, unlocks: 'unlocks', grantLabels: dict.common?.grant, paymentClosed: React.createElement('p', null, 'CLOSED-SENTENCE') }));
        const panes = (page: string) => page.slice(page.indexOf('gp-panes'), page.indexOf('gp-fold'));
        const count = (page: string, part: RegExp) => (panes(page).match(part) ?? []).length;
        assert.deepEqual([count(html, /<button/g), count(html, /recharge=1/g), count(html, /CLOSED-SENTENCE/g)], [1, 1, 0], `${site}/${lang}: everybody else has both buttons`);
        assert.deepEqual([count(closed, /<button/g), count(closed, /recharge=1/g), count(closed, /CLOSED-SENTENCE/g)], [0, 0, 2], `${site}/${lang}: the sentence stands in both panes`);
        assert.deepEqual(panes(closed).match(/[$¥][\d.,]+/g), panes(html).match(/[$¥][\d.,]+/g), `${site}/${lang}: the prices stay`);
        // The Pro card on the account page: no price for such an account, the usual price for everybody else.
        const card = (props: object) => renderToStaticMarkup(React.createElement(SubscriptionSection, { lang, dict, entitlement: null, paymentChannel: site === 'intl' ? 'stripe' : 'wxpay', purchaseEnabled: true, ...props }));
        assert.match(card({}), site === 'intl' ? /\$1\.99[\s\S]*<button/ : /¥9\.9[\s\S]*<button/, `${site}/${lang}: price and button`);
        const closedCard = card({ paymentClosed: React.createElement('p', null, 'CLOSED-SENTENCE') });
        assert.match(closedCard, /CLOSED-SENTENCE[\s\S]*href="[^"]*\/pricing"/, `${site}/${lang}: the sentence and the link to the plan`);
        assert.doesNotMatch(closedCard, /[$¥]\d|<button/, `${site}/${lang}: no price and no button`);
        for (const jargon of ['MARKETPLACE-TERMS', '×1.2', 'counsel', '法务书面确认', 'gross×split', 'ARR']) {
            assert.ok(!text.includes(jargon), `${site}/${lang}: no internal jargon "${jargon}"`);
        }
        if (site === 'intl') {
            assert.ok(!text.includes('¥'), `intl/${lang}: no yuan prices`);
            assert.ok(text.includes(dict.pricingPage.pro.ctaSecondary), `intl/${lang}: Pro shown`);
            assert.ok(!/iPhone/.test(text.slice(0, text.indexOf(dict.pricingPage.team.title))), `intl/${lang}: Pro is not sold on iPhone here`);
            const contracts: string | Record<string, string> = dict.pricingPage.panes.contracts;
            for (const form of typeof contracts === 'string' ? [contracts] : Object.values(contracts)) {
                assert.ok(!text.includes(form.split(/\{count\}|\*/).sort((a, b) => b.length - a.length)[0].trim()), `intl/${lang}: no number of contracts until it is measured`);
            }
            assert.ok(text.includes('$1.99') && text.includes('$19.99'), `intl/${lang}: USD Pro intro and standard prices`);
        } else {
            assert.ok(text.includes(dict.pricingPage.pro.iphone), `cn/${lang}: bought on iPhone it renews`);
            assert.ok(text.includes('¥149') && text.includes('¥9.9'), `cn/${lang}: CNY Pro price stays`);
        }
    }
    // Home-page teaser (POLISH W4): its price line follows the site's currency in every locale.
    const { PricingTeaser } = await import('@/components/sections/PricingTeaser');
    for (const file of fs.readdirSync(path.join(repo, 'dictionaries')).filter(f => f.endsWith('.json'))) {
        const lang = file.replace(/\.json$/, '');
        const dict = await getDictionary(lang);
        // What Pro includes, on the page and in its answer: with the week where there is a weekly limit, without it elsewhere.
        const page = renderToStaticMarkup(React.createElement(PricingPageView, { lang: lang as 'en', t: dict.pricingPage, unlocks: 'unlocks', grantLabels: dict.common?.grant })).replace(/<[^>]+>/g, '\n').replace(/[\u2066\u2069]/g, '');
        const amounts = (page.match(/[$¥][\d.,]*\d/g) ?? []);
        const named = (amount: string) => amounts.filter(a => a === amount).length;
        const week = dict.pricingPage.panes.weekly.replace('{weekly}', site === 'intl' ? '$20' : '¥200');
        // Amounts stand in their own tags, so compare the sentence without white space.
        const flat = (s: string) => s.replace(/\s+/g, '');
        const namesWeek = flat(page).includes(flat(week));
        if (site === 'intl') {
            assert.deepEqual([named('$20'), named('$100'), named('$27'), namesWeek], [2, 0, 0, false], `intl/${lang}: $20 for 30 days, no weekly limit`);
        } else {
            assert.deepEqual([named('¥745'), named('¥200'), namesWeek], [2, 2, true], `cn/${lang}: ¥745 for 30 days, ¥200 a week`);
        }
        const text = renderToStaticMarkup(React.createElement(PricingTeaser, { lang: lang as 'en', dict })).replace(/<[^>]+>/g, ' ');
        if (site === 'intl') {
            assert.ok(!/¥|CNY|R\$|元|يوان|юан|หยวน|위안|NDT/.test(text), `intl/${lang}: home teaser has no yuan price`);
            assert.ok(text.includes('$19.99') && text.includes('$1.99'), `intl/${lang}: home teaser shows USD Pro price and intro`);
        } else {
            assert.ok(text.includes('¥149') && text.includes('¥9.9'), `cn/${lang}: home teaser shows CNY Pro price and intro`);
        }
    }
    console.log(`PASS ${site}: pricing page shows only what this site sells, no internal jargon`);
}
