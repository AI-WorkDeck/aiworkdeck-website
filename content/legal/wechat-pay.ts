// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { DELETED_BACKUPS_DATE, SITE_ID, WECHAT_PAY_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

/**
 * 国内站手机隐私政策：在应用内用微信支付时处理的信息和接收方（与隐私政策第一、七条的写法一致），以及大陆版 Android 用的微信 Open SDK。
 * SDK 的部分按代码和腾讯的规则写（规则更新日期 2024-10-10，2026-12-31 读取）；iOS、鸿蒙和国际版 Android 没有这个组件。
 */
export const WECHAT_PAY: Record<'zh' | 'en', { row: string[]; recipients: [string, string] }> = {
    zh: {
        row: ['充值与付款（使用微信支付时）', '订单号、微信支付交易单号、支付者的微信 openid、金额、状态、时间', '完成收款、对账、处理退款与纠纷'],
        recipients: [
            '**微信支付。** 你用微信支付付款时，我们向财付通支付科技有限公司（微信支付）提供订单号、金额、商品说明，用于收款、退款、对账；所在地：中国境内。',
            '**微信支付组件（仅大陆版 Android）。** 你在应用内用微信支付充值或购买会员时，应用会调用微信 Open SDK 打开微信付款，它由深圳市腾讯计算机系统有限公司提供。这时会检查手机是否安装了微信，把本次支付的订单标识传给微信，并把支付是否成功的结果传回应用。支付服务由财付通支付科技有限公司提供。组件规则见《微信Open SDK个人信息处理规则》：https://support.weixin.qq.com/cgi-bin/mmsupportacctnodeweb-bin/pages/RYiYJkLOrQwu0nb8',
        ],
    },
    en: {
        row: ['Top-ups and payments (when you use WeChat Pay)', 'Order number, WeChat Pay transaction ID, payer WeChat openid, amount, status, timestamps', 'Take payment, reconcile, handle refunds and disputes'],
        recipients: [
            '**WeChat Pay.** When you pay with WeChat Pay, we provide Tenpay Payment Technology Co., Ltd. (WeChat Pay) with the order number, amount, item description. Purpose: collect payment, refunds, reconciliation. Location: mainland China.',
            '**WeChat Pay component (mainland China version for Android only).** When you top up or buy a membership in the app with WeChat Pay, the app uses the WeChat Open SDK, provided by Shenzhen Tencent Computer Systems Company Limited, to open WeChat for the payment. At that point it checks whether WeChat is installed on the phone, passes the order identifier for this payment to WeChat, and passes back to the app whether the payment succeeded. The payment service is provided by Tenpay Payment Technology Co., Ltd. The rules for the SDK are in "微信Open SDK个人信息处理规则" (in Chinese): https://support.weixin.qq.com/cgi-bin/mmsupportacctnodeweb-bin/pages/RYiYJkLOrQwu0nb8',
        ],
    },
};

/** 用在手机隐私政策的其他改动之后。 */
export function withWechatPay(doc: LegalDocument, lang: Locale): LegalDocument {
    if (SITE_ID !== 'cn' || (lang !== 'zh' && lang !== 'en')) return doc;
    const { row, recipients } = WECHAT_PAY[lang];
    return {
        ...doc,
        effectiveLabel: doc.effectiveLabel.replace(DELETED_BACKUPS_DATE, WECHAT_PAY_DATE),
        sections: doc.sections.map(section => {
            if (section.id === 'data') return { ...section, blocks: section.blocks.map(b => b.type === 'table' ? { ...b, rows: [...b.rows, row] } : b) };
            if (section.id !== 'recipients') return section;
            const [first, ...rest] = section.blocks;
            return { ...section, blocks: [first, ...recipients.map(text => ({ type: 'p' as const, text })), ...rest] };
        }),
    };
}
