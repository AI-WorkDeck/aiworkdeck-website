// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { longDate } from '@/lib/long-date';
import { CLIENT_VERSION_FROM, CN_MODEL_CHECK, MATTER_MEMORY_DATE, SITE_ID } from '@/lib/site-config';
import type { LegalBlock, LegalDocument } from './types';
import { checkUpdateDates, editSections, updatePhase, type LaterUpdate } from './update-dates-cn';

/**
 * 国内站的一次隐私政策更新（dev-board#3046）：手机端个人助理的提问先按规则检查，规则没有拦下的提问和全部回答由平台使用的大模型判断是否违法。
 * 写的是 lib/platform-ai/content-check.ts 和云后端实际做的事，改了代码要一起改这里。项目摘要不送模型判断。
 * 日期在 lib/site-config.ts 的 CN_MODEL_CHECK。
 */
interface ModelCheck {
    /** [条, 现行文字, 新文字] */
    privacy: [string, string, string][];
    mobile: [string, string, string][];
    note: string; mobileNote: string;
    /** 《平台 AI 模型与接收方名单》：「发送什么」之后加一段，所用模型的用途加一项。 */
    list: string; listUse: [string, string]; listUpdated: string;
}

const TEXT: Record<'zh' | 'en', ModelCheck> = {
    zh: {
        privacy: [
            ['collect', '会话和请求编号、处置结果', '会话和请求编号、回答的内容编号（如有）、处置结果'],
            ['collect', '规则版本、正文的哈希值', '规则版本、由规则还是模型作出判断、正文的哈希值'],
            ['collect', '提问或回答命中规则时，会被自动拦截，', '提问先按规则检查，规则已能确定应当拦截的直接拦截；其余提问和助理的全部回答，我们会将该条正文经阿里云百炼发送给平台使用的大模型，由其判断是否违法，不另外附带历史对话、账户信息、项目资料或文件。提问命中规则，或提问、回答经平台使用的大模型判断为违法内容时，会被自动拦截，'],
            ['use', '第二条所述的安全检查只按规则处理单条内容，不用于评价你个人。', '第二条所述的安全检查只处理单条内容：提问先按规则、再由大模型判断，规则已能确定应当拦截的不再交给大模型；回答由大模型判断。检查不用于评价你个人。'],
            ['third-parties', '本次提问、必要的历史对话、文件片段及图片', '本次提问、必要的历史对话、文件片段及图片；判断个人助理内容是否违法时，为该条提问或回答的正文'],
            ['third-parties', '模型推理、用量计量及结算', '模型推理（包括生成回答，以及判断个人助理的提问和回答是否违法）、用量计量及结算'],
            ['retention', '收件箱连不上时，「提交需求」', '收件箱连不上或暂时限制接收时，「提交需求」'],
        ],
        mobile: [
            ['assistant', '必要查询内容会发送至企查查或北大法宝。', '必要查询内容会发送至企查查或北大法宝。为履行法定的内容安全义务，我们还会将你的当次提问和助理的该条回答的正文分别发送至阿里云百炼，由平台使用的大模型判断是否违法，不另外附带历史对话、账户信息、项目摘要或文件；提问按规则已能确定应当拦截的不再发送。'],
        ],
        note: '本次更新第二条、第五条、第六条和第八条：写明自生效日起，个人助理的提问除按规则检查外，提问和回答还会经阿里云百炼由平台使用的大模型判断是否违法，并写明发送的内容范围；检查日志自生效日起增加回答的内容编号（如有），以及由规则还是模型作出判断；第八条写明自生效日起，反馈收件箱暂时限制接收时，「提交需求」表单的内容和联系方式也会先存在网站服务器的备用文件中。其他内容不变。',
        mobileNote: '本次更新第八条：写明自生效日起，为履行内容安全义务，个人助理的提问和回答还会经阿里云百炼由平台使用的大模型判断是否违法，并写明发送的内容范围。其他内容不变。',
        list: '**个人助理的内容检查：** 自 {effective}起，你在手机端使用个人助理时，我们还会将你的提问和助理的回答逐条发送至下列第一类模型中的 Qwen3.8-Flash，判断是否违法。只发送该条正文，不另外附带历史对话、账户信息、项目资料或文件；提问按规则已能确定应当拦截的不发送。',
        listUse: ['网页版；手机采集整理；自动写作审读。不在菜单里', '网页版；手机采集整理；自动写作审读；个人助理内容检查（自 {effective}起）。不在菜单里'],
        listUpdated: '更新日期：{published}',
    },
    en: {
        privacy: [
            ['collect', 'conversation and request identifiers, outcome', 'conversation and request identifiers, the content number of the answer (if it has one), outcome'],
            ['collect', 'rule version, a hash of the text', 'rule version, whether a rule or a model decided, a hash of the text'],
            ['collect', 'Questions or answers that match a rule are blocked automatically and', 'Questions are first checked by rules, and a question the rules already settle must be blocked is blocked directly. We send the text of every other question and of every answer through Alibaba Cloud Model Studio to the large language model used by the platform, which judges whether it is illegal; we do not attach conversation history, account information, project materials or files. Questions that match a rule, and questions or answers that this model judges to be illegal, are blocked automatically and'],
            ['use', 'The safety checks described in clause 2 apply rules to individual messages only and are not used to evaluate you personally.', 'The safety checks described in clause 2 look at individual messages only: a question first by rules and then by a large language model, unless the rules already settle that it must be blocked; an answer by the model. The checks are not used to evaluate you personally.'],
            ['third-parties', 'Current question, necessary conversation history, file excerpts and images', 'Current question, necessary conversation history, file excerpts and images; to judge whether personal assistant content is illegal, the text of that question or answer'],
            ['third-parties', 'Model inference, usage metering and settlement', 'Model inference (including generating answers and judging whether questions and answers of the personal assistant are illegal), usage metering and settlement'],
            ['retention', 'If the feedback inbox cannot be reached, the content', 'If the feedback inbox cannot be reached or is limiting submissions, the content'],
        ],
        mobile: [
            ['assistant', 'Necessary search queries may reach Qichacha or PKULaw.', 'Necessary search queries may reach Qichacha or PKULaw. To meet our legal content-safety obligations, we also send the text of your current question and, separately, the text of the assistant\'s answer to Alibaba Cloud Model Studio, where the large language model used by the platform judges whether it is illegal. We do not attach conversation history, account information, project summaries or files, and we do not send a question that the rules already settle must be blocked.'],
        ],
        note: 'This update changes clauses 2, 5, 6 and 8. It states that questions to the personal assistant are checked by rules, that from the effective date a large language model on Alibaba Cloud Model Studio also judges whether questions and answers are illegal, and what is sent for this. From the same date, the check logs also record the content number of the answer (if it has one) and whether a rule or a model decided. Clause 8 states that, from the effective date, when the feedback inbox is limiting submissions, the content and contact details from the "Request a feature" form are also first kept in a fallback file on the website server. Nothing else changes.',
        mobileNote: 'This update changes section 8. It states that, from the effective date, to meet content-safety obligations, a large language model on Alibaba Cloud Model Studio also judges whether questions and answers of the personal assistant are illegal, and what is sent for this. Nothing else changes.',
        list: '**Content checks of the personal assistant:** from {effective}, when you use the personal assistant on the phone, we also send each of your questions and each answer to Qwen3.8-Flash, a Group 1 model below, to judge whether it is illegal. We send only the text of that question or answer and do not attach conversation history, account information, project materials or files; a question that the rules already settle must be blocked is not sent.',
        listUse: ['Web version; sorting of phone captures; review of automatic writing. Not in the menu', 'Web version; sorting of phone captures; review of automatic writing; content checks of the personal assistant (from {effective}). Not in the menu'],
        listUpdated: 'Updated {published}',
    },
};

/**
 * 隐私政策第十二条：处理目的等实质性变更在生效前公告，所以生效日最早是发布次日。
 * 发布日还要晚于案件记忆那次更新（privacy-additions.ts）：页顶从发布日起只写这一次更新，同一天或更早就会漏掉那一次。
 * 也要晚于软件版本那次更新的生效日（client-version.ts）：否则会顶掉它的生效前公告。
 */
export function checkModelCheckDates(dates = CN_MODEL_CHECK, matterMemory = MATTER_MEMORY_DATE): void {
    if (dates.published && dates.effective && dates.published <= matterMemory) {
        throw new Error(`CN_MODEL_CHECK 的发布日（${dates.published}）不能早于或等于 MATTER_MEMORY_DATE（${matterMemory}），至少晚一天；两处都在 lib/site-config.ts。`);
    }
    checkUpdateDates('CN_MODEL_CHECK', dates, 1, '生效日须晚于发布日（隐私政策第十二条：生效前公告）。');
    if (dates.published && dates.published <= CLIENT_VERSION_FROM) {
        throw new Error(`CN_MODEL_CHECK 的发布日（${dates.published}）不能早于或等于 CLIENT_VERSION_FROM（${CLIENT_VERSION_FROM}），至少晚一天；两处都在 lib/site-config.ts。`);
    }
}
if (SITE_ID === 'cn') checkModelCheckDates();

export const modelCheckUpdate: LaterUpdate = {
    dates: CN_MODEL_CHECK,
    pages: ['privacy', 'mobile-privacy'],
    apply: (page, doc, lang): LegalDocument => editSections(doc, page === 'privacy' ? TEXT[lang].privacy : TEXT[lang].mobile),
    note: (page, lang) => page === 'privacy' ? TEXT[lang].note : TEXT[lang].mobileNote,
    title: { zh: '《隐私政策》和《移动端隐私政策》更新', en: 'Updated Privacy Policy and Mobile Privacy Policy' },
    announcement: {
        zh: '[《隐私政策》](/{lang}/legal/privacy)和[《移动端隐私政策》](/{lang}/legal/mobile-privacy)写明：自 {effective}起，手机端个人助理的提问除按规则检查外，提问和回答还会经阿里云百炼由平台使用的大模型判断是否违法。只发送该条提问或回答的正文，不另外附带历史对话、账户信息、项目资料或文件。所用模型见[《平台 AI 模型与接收方名单》](/{lang}/legal/ai-models)。《隐私政策》还写明：自同日起，反馈收件箱暂时限制接收时，网站「提交需求」表单的内容和联系方式也会先存在网站服务器的备用文件中。新文本同日生效。',
        en: 'The [Privacy Policy](/{lang}/legal/privacy) and the [Mobile Privacy Policy](/{lang}/legal/mobile-privacy) now state that questions to the personal assistant on the phone are checked by rules, and that from {effective} a large language model on Alibaba Cloud Model Studio also judges whether questions and answers are illegal. We send only the text of that question or answer and do not attach conversation history, account information, project materials or files. For the models, see [Platform AI models and recipients](/{lang}/legal/ai-models). The Privacy Policy also states that, from the same date, when the feedback inbox is limiting submissions, the content and contact details from the "Request a feature" form on the website are also first kept in a fallback file on the website server. The new texts take effect on the same day.',
    },
};

/** 模型名单加上这项用途；文字自带起始日期，公告期内也不会误解。 */
export function withModelCheckList<T extends { updated: string; blocks: LegalBlock[] }>(page: T, lang: 'zh' | 'en'): T {
    if (updatePhase(CN_MODEL_CHECK) === 'off') return page;
    const text = TEXT[lang], [first, sent, ...rest] = page.blocks, from = (t: string) => t.replace('{effective}', longDate(CN_MODEL_CHECK.effective, lang));
    return {
        ...page,
        updated: text.listUpdated.replace('{published}', longDate(CN_MODEL_CHECK.published, lang)),
        blocks: [first, sent, { type: 'p', text: from(text.list) },
            ...rest.map(b => b.type === 'table' ? { ...b, rows: b.rows.map(row => row.map(cell => cell === text.listUse[0] ? from(text.listUse[1]) : cell)) } : b)],
    };
}
