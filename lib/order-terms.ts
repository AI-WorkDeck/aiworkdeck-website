// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * What an order sold, written down when it is made. The price list decides about new orders only: settlement, renewal
 * and recovery read this record, so a customer who pays gets what was ordered, whatever has changed since. Amount,
 * currency, channel and SKU are columns of the order itself.
 */
import type { Order, OrderKind } from './orders';
import { getProProduct, isProSku, isProTestSku, isLegacyProSku } from './pro-products';
import { parsePluginSubSku } from './plugin-subscriptions';
import { getSkill } from './skills-store';
import { getPlugin } from './plugins-store';
import { SUBSCRIPTION_LIMITS, SUBSCRIPTION_LIMITS_BEFORE_TERMS } from './saas-pricing';
import { SITE_ID, type SiteId } from './site-config';
import { brand } from './brand';
import { AUTHOR_PERCENT } from './features';

/** The author's share of a paid skill or plugin, in percent (pricing.json). */
export { AUTHOR_PERCENT };
/** Orders and subscriptions without a record of their terms were sold by the default brand; any other brand did not sell them. */
export const SOLD_BEFORE_TERMS = { brand: brand.isDefault ? brand.id : '(not recorded)' }; // no brand can have this id: the schema allows a-z, 0-9 and "-"

export interface OrderTerms {
  brand: string;
  site: SiteId;
  product: 'pro' | 'plugin-pass' | 'top-up' | 'skill' | 'plugin' | 'feature' | 'support' | 'unknown';
  /** Pro and plugin passes */
  plan?: string;
  days?: number;
  pluginId?: string;
  /** Pro: the credits of one period, in minor units */
  credits?: { monthlyCents: number; weeklyCents: number };
  /** Skills and plugins */
  authorId?: string;
  authorPercent?: number;
  /** The product in the app shop */
  shopProductId?: string;
}

/** The terms of an order made now, from today's price list. */
export function currentTerms({ kind, skuId, shopProductId }: { kind: OrderKind; skuId?: string | null; shopProductId?: string }): OrderTerms {
  const base = { brand: brand.id, site: SITE_ID, ...(shopProductId ? { shopProductId } : {}) };
  if (kind === 'support') return { ...base, product: 'support' };
  if (kind === 'recharge') return { ...base, product: 'top-up' };
  if ((kind === 'subscription' && (isProSku(skuId) || isProTestSku(skuId))) || (kind === 'purchase' && isLegacyProSku(skuId))) {
    const product = getProProduct(skuId)!;
    const { monthlyCents, weeklyCents } = SUBSCRIPTION_LIMITS;
    return { ...base, product: 'pro', plan: product.plan, days: product.days, credits: { monthlyCents, weeklyCents } };
  }
  const pass = kind === 'subscription' ? parsePluginSubSku(skuId) : null;
  if (pass) return { ...base, product: 'plugin-pass', pluginId: pass.pluginId, plan: pass.period, days: pass.days };
  const [type, id] = kind === 'purchase' && skuId ? [skuId.split(':', 1)[0], skuId.slice(skuId.indexOf(':') + 1)] : [];
  if (type === 'skill' || type === 'plugin') {
    const authorId = (type === 'skill' ? getSkill(id!) : getPlugin(id!))?.authorId;
    return { ...base, product: type, ...(authorId ? { authorId } : {}), authorPercent: AUTHOR_PERCENT };
  }
  return { ...base, product: type === 'feature' ? 'feature' : 'unknown' };
}

/** Orders from before this record are the default brand's, sold on the site whose database holds them. */
export function termsOf(order: Order): OrderTerms {
  if (order.terms) return order.terms;
  const terms = { ...currentTerms({ kind: order.kind, skuId: order.skuId }), ...SOLD_BEFORE_TERMS };
  return terms.credits ? { ...terms, credits: { ...SUBSCRIPTION_LIMITS_BEFORE_TERMS } } : terms;
}

/** false: another brand or site sold it, for example when a database was copied. It is reported and never given out here. */
export const soldHere = (terms: Pick<OrderTerms, 'brand' | 'site'>): boolean => terms.brand === brand.id && terms.site === SITE_ID;

/** Ask before a payment is offered again for an order that exists: settlement would refuse the money of any other. */
export const payableHere = (order: Order, by: { id: string; currency: string }): boolean =>
  soldHere(termsOf(order)) && order.channel === by.id && order.currency === by.currency;
