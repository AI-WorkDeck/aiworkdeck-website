// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import zh from '../dictionaries/zh.json';
import en from '../dictionaries/en.json';
const require = createRequire(import.meta.url);
const { SubscriptionSection } = require('../app/[lang]/account/SubscriptionSection') as typeof import('../app/[lang]/account/SubscriptionSection');
const { AppRouterContext } = require('next/dist/shared/lib/app-router-context.shared-runtime');
const entitlement = { feature: 'pro', expiresAt: '2099-01-15T12:00:00Z', createdAt: '2026-01-01T00:00:00Z', orderId: 'fixture' };
const render = (props = {}) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} },
    createElement(SubscriptionSection, { lang: 'zh', dict: zh, entitlement: null, paymentChannel: 'wxpay', purchaseEnabled: true, ...props })));
const fresh = render();
assert.match(fresh, /id="subscription"/);
assert.match(fresh, /尚未开通/);
assert.match(fresh, /<button[^>]*>开通 Pro<\/button>/);
assert.match(fresh, /¥9\.9/);
assert.match(fresh, /¥149/);
assert.match(fresh, /3GB/);
assert.match(fresh, /微信扫码支付/);
assert.match(fresh, /不自动扣款。在 iPhone 上买的会自动续费/);
const exhausted = render({
    introOffer: { eligible: false, priceCents: 990, standardPriceCents: 14900, totalMonths: 3, usedMonths: 3, remainingMonths: 0 },
});
assert.match(exhausted, /¥149/);
assert.doesNotMatch(exhausted, /¥9\.9/);
const active = render({ entitlement });
assert.match(active, /续订个人 Pro/);
assert.match(active, /有效期至 2099年1月15日/);
assert.match(render({ entitlement: { ...entitlement, expiresAt: null } }), /长期有效/);
const disabled = render({ purchaseEnabled: false });
assert.match(disabled, /disabled=""/);
assert.match(disabled, /Pro 购买暂未开放/);
assert.doesNotMatch(disabled, /微信扫码支付/);
// International site: the same Subscribe button, paid by card through Stripe Checkout (prices are the site's constants).
const international = render({ paymentChannel: 'stripe' });
assert.match(international, /<button[^>]*>开通 Pro<\/button>/);
assert.match(international, /通过 Stripe 用银行卡付款/);
assert.doesNotMatch(international, /国际站暂未开放|微信扫码支付/);
assert.match(international, /href="\/zh\/pricing"/);
assert.match(render({ paymentChannel: 'stripe', lang: 'en', dict: en }), /Pay by card via Stripe/);
const english = render({ lang: 'en', dict: en, entitlement });
assert.match(english, /Renew Personal Pro/);
assert.match(english, /Valid until January 15, 2099/);

// An account that cannot pay on the website: the sentence stands where the Pro price and the buttons were, and there is no amount to choose.
const sentence = 'CLOSED-SENTENCE';
const paymentClosed = createElement('p', null, sentence);
for (const props of [{ entitlement: null }, { entitlement }]) {
    const closed = render({ paymentChannel: 'stripe', lang: 'en', dict: en, paymentClosed, ...props });
    assert.match(closed, /CLOSED-SENTENCE/);
    assert.doesNotMatch(closed, /<button|Stripe|[$¥]\d/);
    assert.doesNotMatch(closed, new RegExp(en.accountPage.subscription.introEligible.split('{')[0]));
    assert.match(closed, /View plan and benefits/);
    assert.match(closed, props.entitlement ? /Active<[\s\S]*Valid until January 15, 2099/ : /Not active</, 'status and end date stay');
}
const dialogPath = require.resolve('../components/ui/dialog');
const plain = ({ children }: { children?: unknown }) => createElement('div', null, children as string);
require.cache[dialogPath] = { id: dialogPath, filename: dialogPath, loaded: true, exports: { Dialog: plain, DialogContent: plain, DialogHeader: plain, DialogTitle: plain } } as unknown as NodeJS.Module;
const { RechargeDialog } = require('../app/[lang]/account/RechargeDialog') as typeof import('../app/[lang]/account/RechargeDialog');
const { WalletSection } = require('../app/[lang]/account/WalletSection') as typeof import('../app/[lang]/account/WalletSection');
const { servicePrices } = require('../lib/service-prices') as typeof import('../lib/service-prices');
const prices = servicePrices(en.pricingPage, 'en');
const wallet = (props = {}) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} }, createElement(WalletSection, { lang: 'en', dict: en, prices, ...props })));
const topUp = (props = {}) => renderToStaticMarkup(createElement(RechargeDialog, { lang: 'en', prices, open: true, onOpenChange: () => {}, dict: en, onPaid: () => {}, ...props }));
const topUpButton = new RegExp(`<button[^>]*>${en.accountPage.recharge}</button>`);
assert.match(wallet(), topUpButton);
assert.match(topUp(), /id="recharge-amount"/);
assert.ok((topUp().match(/<button/g) ?? []).length >= 4, 'three amounts and the payment button');
assert.match(wallet({ paymentClosed }), /CLOSED-SENTENCE/);
assert.doesNotMatch(wallet({ paymentClosed }), topUpButton);
assert.match(topUp({ paymentClosed }), /CLOSED-SENTENCE/);
assert.doesNotMatch(topUp({ paymentClosed }), /<button|<input|Stripe/);
// A merge can drop the property without a conflict or a type error.
const page = readFileSync(new URL('../app/[lang]/account/page.tsx', import.meta.url), 'utf8');
for (const section of ['WalletSection', 'SubscriptionSection']) assert.match(page.split(`<${section}`)[1].split('/>')[0], /paymentClosed=\{paymentClosed\}/, section);
assert.match(readFileSync(new URL('../app/[lang]/pricing/page.tsx', import.meta.url), 'utf8'), /<PricingPageView[^\n]*paymentClosed=\{paymentClosedNote\(await getSessionUser\(\), lang, dict\.accountPage\.paymentClosed\)\}/, 'the pricing page asks for the signed-in account');
console.log('Account subscription: new, active, permanent, disabled, international, English and closed-payment states passed');
