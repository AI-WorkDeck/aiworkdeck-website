// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { toBaseLocale, type Locale } from '@/i18n-config';
import { TERMS_CHANGED } from '@/lib/site-config';

/** 国际站注销确认框的几句：接在原有各条之后；`replaced` 是原有各条里要换的 [原文字, 新文字]；讲交易记录的一条（`record`）整条换成 `financial`。 */
const FACTS = {
    zh: {
        replaced: ['需先来信申请退还', '需先在账户页点「提交请求」申请退还'] as const,
        record: /^交易记录/,
        financial: '注销后，我们仅保留履行适用财税义务及依法处理相关争议所必需的财务记录，删除无关的账户资料。法定原始记录中为证明交易所必需的姓名、开票信息或其他身份信息可能仍需保留；这些记录限制访问，不用于营销或恢复账户，期满且无继续保留依据后依法删除。',
        added: [
            '注销结束你本人的账户及访问权限。涉及客户工作空间或他人共同使用的资料，按本站隐私政策第八条分别处理，不因共享就当然免于删除。唯一管理员的移交请联系我们协助；移交安排不得无理由拖延你的注销请求。',
            '如果你负责的项目还有其他人参与，请先在软件里为每个项目指定一位案件管理员。注销后你将无法再管理这些项目；项目其他成员可以联系我们指定新的管理员。',
            '你同意换约的记录会在注销后保留 6 年，用于证明合同，期满删除。',
        ],
    },
    en: {
        replaced: ['email us to arrange the refund first', 'use "Submit a request" on your account page to arrange the refund first'] as const,
        record: /^Transaction records/,
        financial: 'After closure, we retain only financial records needed to meet applicable tax and accounting duties or lawfully address related disputes, and delete unrelated account details. Names, invoice details or other identifying information needed to evidence the transaction may remain in required original records. Access is restricted; the records are not used for marketing or to restore your account, and are lawfully deleted when retention expires and no further basis remains.',
        added: [
            'Closure ends your account and access. Customer-workspace and shared materials are handled separately under clause 8 of this site\'s Privacy Policy; sharing does not automatically exempt them from deletion. Contact us for help transferring a sole administrator\'s role; that process must not unreasonably delay your closure request.',
            'If other people work in projects you own, please first name a Case Admin for each project in the app. After you close your account you can no longer manage these projects; other project members can contact us to have a new manager appointed.',
            'The record of your agreement to change contract is kept for 6 years after closure as evidence of the contract, then deleted.',
        ],
    },
};

export function closingFacts(facts: string[], lang: Locale): string[] {
    if (!TERMS_CHANGED) return facts;
    const { replaced, record, financial, added } = FACTS[toBaseLocale(lang) === 'zh' ? 'zh' : 'en'];
    return [...facts.map(f => record.test(f) ? financial : f.replace(replaced[0], replaced[1])), ...added];
}
