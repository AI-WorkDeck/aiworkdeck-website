// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from '../db';
import { getAdapterForChannel } from './index';

/**
 * 注销前关掉还能关的待付订单。支付方确认关了才改本地状态；已经付了的、关不了的（应用商店、虚拟支付）保持
 * pending，付款之后到了由 settleOrderPaid 记下并转人工退款。任何一张失败都不影响注销。
 */
export async function cancelPendingCharges(userId: string): Promise<void> {
  const rows = getDb().prepare("SELECT outTradeNo, channel FROM orders WHERE userId = ? AND status = 'pending'").all(userId) as { outTradeNo: string; channel: string }[];
  await Promise.all(rows.map(async ({ outTradeNo, channel }) => {
    const adapter = getAdapterForChannel(channel);
    if (!adapter?.cancelCharge || !adapter.isConfigured()) return;
    try {
      await adapter.cancelCharge(outTradeNo);
      getDb().prepare("UPDATE orders SET status = 'closed' WHERE outTradeNo = ? AND status = 'pending'").run(outTradeNo);
    } catch (e) {
      console.warn(`[account] pending order ${outTradeNo} could not be cancelled:`, e instanceof Error ? e.message : e);
    }
  }));
}
