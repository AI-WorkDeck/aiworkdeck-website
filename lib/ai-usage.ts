import { captureServiceFunding, type ServiceFunding } from '@/lib/subscription';
import { withTransaction } from '@/lib/db';
import { getBalance, getSpendableBalance, spendCredits, InsufficientCreditsError } from '@/lib/credits';
import { addAiCharge, ceilCents, dec, displayCents, exactCents, toNumber, type Dec } from '@/lib/ai-carry';
import { getAiConfig, getExchangeRateInfo } from '@/lib/ai-config';
import { getUserMarginMultiplier } from '@/lib/circle-firms';

/**
 * 官网 AI 生成（Skill 帮写 / 对话式创建）的按量记账。
 *
 * 口径（用户 2026-08-30 拍板，dev-board#293）：**免费+限流，但账要算在明面上**——
 * 每轮生成按 OpenRouter 返回的真实成本折算成 Credits，能扣就真扣
 * （spendCredits 的 reward 优先规则天然先吃注册赠额），扣不动（余额不足）
 * 不拦人，本轮由平台承担，但界面上把这笔账原样亮出来。目的不是收钱，
 * 是让用户看见成本、感到被尊重，而不是「反正白嫖」。
 *
 * 折算：costUsd × marginMultiplier × exchangeRate 精确计，只扣整分，不足一分的留在账户上累计（lib/ai-carry.ts）。
 * 与站内 AI 额度同一套参数（lib/ai-config.ts），国际站汇率为 1。
 * 单轮实测量级：qwen3-max 约 $0.004 → 国内站约 4 分；kimi-k3 约 $0.08 → 约 70 分。
 *
 * ledgerKind 用现成的 `service_spend`（开放口，服务名进 meta.service，
 * 不动 kind 枚举就不用同步 contract-check/desktop-contract/词典三处，见 lib/credits.ts）。
 */
export interface AiUsageSettleInput {
  userId: string;
  funding?: ServiceFunding;
  /** OpenRouter usage.cost（美元）。流式响应 usage.include=true 时随最后一块给出。 */
  costUsd: number;
  costCny?: number | Dec;
  marginMultiplier?: number;
  nowIso?: string;
  model: string;
  /** 'skill_draft'（一句话生成）| 'skill_chat'（对话式创建） */
  service: 'skill_draft' | 'skill_chat';
  /** 对话式创建挂会话 id，方便对账 */
  conversationId?: string;
}

export interface AiUsageSettleResult {
  /** 本轮应计金额，取到最近的整分供展示（不为 0 时至少 1 分）。上游没给 usage 时为 0。 */
  costCents: number;
  /** true=已从余额实扣；false=余额不足，本轮平台承担（或金额为 0） */
  charged: boolean;
  /** 结算后的余额（分） */
  balanceCents: number;
}

export function settleAiUsage(input: AiUsageSettleInput): AiUsageSettleResult {
  const marginMultiplier = input.marginMultiplier ?? getUserMarginMultiplier(input.userId);
  const exchangeRate = input.costCny !== undefined ? 1 : getExchangeRateInfo().rate;
  const cost = input.costCny ?? input.costUsd;
  if (typeof cost === 'number' && !(Number.isFinite(cost) && cost > 0)) {
    return { costCents: 0, charged: false, balanceCents: getBalance(input.userId) };
  }
  const exact = exactCents(dec(cost), marginMultiplier, exchangeRate);
  const costCents = displayCents(exact);

  try {
    withTransaction(db => {
      const funding = input.funding ?? captureServiceFunding(input.userId, input.nowIso);
      // 准入口径不变：余额盖不住这一轮的整分金额就整轮由平台承担，也不留尾数
      const required = ceilCents(exact), available = getSpendableBalance(input.userId, input.nowIso, funding);
      if (available < required) throw new InsufficientCreditsError(available, required);
      const amountCents = addAiCharge(db, input.userId, exact);
      if (!amountCents) return;
      spendCredits(db, {
        userId: input.userId,
        nowIso: input.nowIso,
        funding,
        amountCents,
        ledgerKind: 'service_spend',
        meta: {
          service: input.service,
          model: input.model,
          usdCost: input.costUsd,
          ...(input.costCny !== undefined ? { costCny: toNumber(dec(input.costCny)), provider: 'bailian' } : {}),
          exchangeRate,
          ...(input.conversationId ? { conversationId: input.conversationId } : {}),
        },
      });
    });
    return { costCents, charged: true, balanceCents: getBalance(input.userId) };
  } catch (e) {
    if (e instanceof InsufficientCreditsError) {
      // 冷启动期不设门槛：扣不动就平台请客，但成本照样报给前端亮账
      return { costCents, charged: false, balanceCents: getBalance(input.userId) };
    }
    throw e;
  }
}
