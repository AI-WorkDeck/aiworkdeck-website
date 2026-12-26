import { NextRequest, NextResponse } from 'next/server';
import { toBaseLocale } from '@/i18n-config';
import { resolveKeyUser } from '@/lib/account-auth';
import { getSessionUser } from '@/lib/sessions';
import { purchaseWithCredits, type CreditsPurchaseError } from '@/lib/purchases';
import { syncAiQuota } from '@/lib/ai-quota';
import { CONSENT_WITHDRAWN, consentWithdrawn } from '@/lib/terms-consent';
import { pickLangText, resolveRequestLocale } from '@/lib/api-locale';
import { formatSiteAmount } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

/**
 * 用 Credits 直接购买（Bearer 或 Cookie）。请求 `{ skuId }`，价格服务端自查。
 *
 * 状态码刻意避开 401/402/403：桌面端把 4xx 中的这几个判为凭据失效，
 * 401/403 会立刻清空已购权益缓存、verify-key 的 4xx 会抹掉 license.json。
 * 「Credits 不够」「已拥有」都用 409 + 语义 error 码表达。
 */
const STATUS: Record<CreditsPurchaseError, number> = {
    invalid_sku: 400,
    not_purchasable: 400,
    already_owned: 409,
    insufficient_credits: 409,
};

// 文案红线：不得含「登录」「未授权」「请先」——桌面 api.js 用这三个子串判掉线并清会话
const MESSAGE: Record<CreditsPurchaseError, string> = {
    invalid_sku: '商品不存在或已下架',
    not_purchasable: '该条目是免费的，无需购买',
    already_owned: '你已经拥有该条目了',
    insufficient_credits: 'Credits 余额不足，充值后再来',
};

const MESSAGE_EN: Record<CreditsPurchaseError, string> = {
    invalid_sku: 'Item not found or no longer available',
    not_purchasable: 'This item is free and does not require purchase',
    already_owned: 'You already own this item',
    insufficient_credits: 'Insufficient Credits balance. Please top up first.',
};

export async function POST(request: NextRequest) {
    const user = resolveKeyUser(request) ?? (await getSessionUser());
    if (!user) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    let body: { skuId?: unknown; lang?: unknown };
    let lang = resolveRequestLocale(request, undefined, 'zh');
    try {
        body = await request.json();
        lang = resolveRequestLocale(request, body?.lang, 'zh');
    } catch {
        const messages = toBaseLocale(lang) === 'en' ? MESSAGE_EN : MESSAGE;
        return NextResponse.json({ error: 'invalid_sku', message: messages.invalid_sku }, { status: 400 });
    }

    if (consentWithdrawn(user.id)) {
        return NextResponse.json({ error: CONSENT_WITHDRAWN.code, message: CONSENT_WITHDRAWN[toBaseLocale(lang) === 'en' ? 'en' : 'zh'] }, { status: 409 });
    }
    const result = purchaseWithCredits(user.id, body?.skuId);
    if ('error' in result) {
        const messages = toBaseLocale(lang) === 'en' ? MESSAGE_EN : MESSAGE;
        // 免费额度只能用于 AI。error 码不变：已发布的桌面端只认得 insufficient_credits，会据此给出充值按钮
        const free = result.topUpCents === undefined ? null : {
            freeCreditForAiOnly: true,
            topUpCents: result.topUpCents,
            message: pickLangText(lang,
                `新用户的免费额度用来试用 AI，不能购买功能。购买这一项，还需充值 ${formatSiteAmount(result.topUpCents)}。`,
                `Free credit is for trying the AI and can't buy features. To buy this one, top up ${formatSiteAmount(result.topUpCents)}.`),
        };
        return NextResponse.json(
            { error: result.error, message: messages[result.error], ...free },
            { status: STATUS[result.error] }
        );
    }

    // 花掉 Credits 后立刻把 AI 上限降下来，收窄「上限高于余额」的超支窗口。
    // 失败无妨：下一次同步会补上，钱只按真实用量扣。
    void syncAiQuota(user.id).catch(() => undefined);

    return NextResponse.json(result);
}
