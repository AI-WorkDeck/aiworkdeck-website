// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { brand } from '@/lib/brand';
import { SHOP_PRODUCT_ID } from './appstore-catalog';

/**
 * Google Play Billing 消耗型商品目录与站点面值权威表。
 *
 * 与 App Store 同口径（见 appstore-catalog.ts）：
 * Google Play 返回的商品价格随买家地区货币变化，结算与发放 Credits 一律按本目录的
 * 站点币种面值（USD 分 / CNY 分）入账，绝不拿买家付款货币当站内面值。
 */

export const GOOGLEPLAY_CATALOG: Record<string, Readonly<Record<string, number>>> = {
  USD: brand.pricing.intl?.topUp?.products?.googleplay ?? {},
  CNY: brand.pricing.cn?.topUp?.products?.googleplay ?? {},
};

/**
 * 查询商品在指定站点币种下的面值（整数分）；非法的原型键（constructor 等）
 * 或未收录档位返回 null。
 */
export function googleplayFaceValue(currency: string, productId: string): number | null {
  if (!SHOP_PRODUCT_ID.test(productId) || !Object.prototype.hasOwnProperty.call(GOOGLEPLAY_CATALOG, currency)) return null;
  const table = GOOGLEPLAY_CATALOG[currency];
  if (!Object.prototype.hasOwnProperty.call(table, productId)) return null;
  return table[productId];
}
