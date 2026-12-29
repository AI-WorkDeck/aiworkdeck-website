// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { addDays, CN_AI_LABEL, CN_PRIVACY_NEW_DATE, SITE_ID, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import { aiLabelOn, aiLabelPhase, aiLabelPreviousLink } from './ai-label-cn';
import { mobileAssistantPrivacy } from './mobile-assistant-privacy';
import type { LegalBlock, LegalDocument } from './types';
import type { LegalPage } from './version-links';

/**
 * 国内站隐私政策的新文字，写成对现行版本的补充，不另存整份政策：
 * 原地址显示补充后的新版，`/current` 显示现行版本。
 */

/** 第二条「安全检查和工具调用记录」段末的哈希值说明。改成 false 即去掉。 */
const SHOW_HASH_NOTE = true;

interface CnRecords {
    /** 第二条最后加一段。 */
    paragraph: string;
    hashNote: string;
    /** 第八条的表，「服务器日志」之后加两行。 */
    rows: string[][];
    /** 表后加一段。 */
    afterTable: string;
    serverLogs: string;
    /** 第五条，加在 `after` 这句之后。 */
    use: { after: string; text: string };
    /** 「手机与助理对话、查看交办」一段末尾，隐私政策和手机隐私政策共用。 */
    relayNote: string;
    /** 手机隐私政策第八条首句的更正，只有英文需要。 */
    mobileProcessing?: [string, string];
    /** 手机隐私政策第八条，加在 `after` 这句之后。 */
    mobile: { after: string; text: string };
    mobileEffective: string;
    currentLink: string;
}

/** 没有译文的语言先不加，仍显示现行版本。 */
const RECORDS: Partial<Record<Locale, CnRecords>> = {
    zh: {
        paragraph: '**安全检查和工具调用记录。** 你使用云端个人助理（即手机端的「个人助理」，在我们的云端运行，对话保存在你的云端账户中）时，为履行法定义务和保障安全，我们会检查提问和回答的内容安全，并留存与你账户关联的检查日志，包括时间、输入或输出阶段、会话和请求编号、处置结果、风险类别、规则版本、正文的哈希值、人工复核单编号（如有）、来源 IP 地址和端口，以及客户端 User-Agent 信息；这些检查日志不含提问和回答的正文。提问或回答命中规则时，会被自动拦截，并在需要时转人工复核：提问被拦截时不生成回答，回答被拦截时不予展示。需要人工复核时，系统会自动生成复核单，保存相关检查标识和结果，以及处理人、时间、经过、结论、措施、证据引用和答复，不自动附入聊天正文。对经我们服务器执行的部分工具调用（包括 AI、MCP 和插件界面调用），为保障安全和排查故障，我们会记录账户、时间、项目编号（如有）、工具名称、插件标识（如有）、调用来源、访问类型、耗时、是否成功和参数的哈希值，不含参数原文、提问正文或文件名。',
        hashNote: '对较短的正文或参数，哈希值有可能被用来推出原文。',
        rows: [
            ['个人助理安全检查及系统复核记录', '检查日志 184 天；复核单自处理完毕起 184 天，处理完毕前一直保存。关闭个人助理或注销账户不提前删除'],
            ['工具调用记录', '180 天；注销账户时一并删除'],
        ],
        afterTable: '个人助理安全检查及系统复核记录和工具调用记录的上述保存期限和注销删除安排，指在线数据库中的记录。',
        serverLogs: '服务器日志',
        use: {
            after: '差别定价。',
            text: '第二条所述的安全检查只按规则处理单条内容，不用于评价你个人。',
        },
        relayNote: '本段说的是在你电脑上运行的助理。云端个人助理不同：对话保存在你的云端账户中，安全检查记录见本站隐私政策第二条。',
        mobile: {
            after: '新建对话不会删除旧记录。',
            text: '云端个人助理的安全检查及系统复核记录（含正文的哈希值、来源 IP 地址和客户端 User-Agent 信息；检查日志不含正文，复核单不自动附入聊天正文）另行保存：检查日志 184 天；复核单自处理完毕起 184 天，处理完毕前一直保存。关闭个人助理或注销账户不提前删除。上述保存期限和注销删除安排指在线数据库中的记录。这类记录的详情和工具调用记录，见本站隐私政策第二条和第八条。',
        },
        mobileEffective: '生效日期：{date}',
        currentLink: '现行版本（适用至 {date}，含当日）',
    },
    en: {
        paragraph: '**Safety-check and tool-call records.** When you use the cloud personal assistant (the "personal assistant" in our mobile apps, which runs in our cloud and saves its conversations to your cloud account), we check questions and answers for content safety, to meet legal obligations and keep the service secure, and keep check logs linked to your account: time, input or output stage, conversation and request identifiers, outcome, risk category, rule version, a hash of the text, a human-review ticket identifier where applicable, source IP address and port, and the client\'s User-Agent string. These check logs do not contain the text of your questions or answers. Questions or answers that match a rule are blocked automatically and referred for human review where needed. A blocked question is not answered; a blocked answer is not shown. Where human review is needed, the system automatically creates a ticket with the relevant check identifiers and results, and the reviewer, time, progress, findings, actions, evidence references and response; chat text is not automatically attached. For some tool calls executed through our servers (including calls from AI, MCP and plugin interfaces), we record the account, time, project identifier where applicable, tool name, plugin identifier where applicable, call source, access type, duration, whether the call succeeded and a hash of the parameters, to keep the service secure and diagnose faults; these records do not contain the raw parameters, question text or file names.',
        hashNote: ' For short texts or parameters, it may be possible to work out the original from the hash.',
        rows: [
            ['Personal assistant safety-check and system-generated review records', 'Check logs: 184 days. Review tickets: while open and for 184 days after review is completed. Turning off the assistant or closing your account does not shorten this'],
            ['Tool-call records', '180 days; deleted when you close your account'],
        ],
        afterTable: 'For personal assistant safety-check and system-generated review records and for tool-call records, the retention periods and deletion arrangements above apply to records in the online database.',
        serverLogs: 'Server logs',
        use: {
            after: 'differential pricing.',
            text: ' The safety checks described in clause 2 apply rules to individual messages only and are not used to evaluate you personally.',
        },
        relayNote: ' This paragraph is about assistants that run on your computer. The cloud personal assistant is different: its conversations are saved to your cloud account, and its safety-check records are described in clause 2 of this site\'s Privacy Policy.',
        mobileProcessing: ['The assistant requires an active subscription', 'The personal assistant requires an active subscription'],
        mobile: {
            after: 'Starting a new conversation does not delete old records.',
            text: ' Safety-check and system-generated review records for the cloud personal assistant (including a hash of the text, source IP address and the client\'s User-Agent string; check logs do not contain the text, and chat text is not automatically attached to review tickets) are kept separately: check logs for 184 days, and review tickets while open and for 184 days after review is completed. Turning off the assistant or closing your account does not shorten this. These retention periods and deletion arrangements on account closure apply to records in the online database. For details of these records and of tool-call records, see clauses 2 and 8 of this site\'s Privacy Policy.',
        },
        mobileEffective: 'Effective {date}',
        currentLink: 'Current version (applies up to and including {date})',
    },
};

/** 国内站这种语言有没有新文字。 */
export function hasCnRecords(lang: Locale): boolean {
    return SITE_ID === 'cn' && !!RECORDS[lang];
}

/** 旧版链接的文字；日期是旧版适用的最后一天。服务条款和手机隐私政策有标识那次更新时，按那次的生效日算，生效后叫「上一版本」。 */
export function cnCurrentVersionLabel(lang: Locale, page?: LegalPage): string | undefined {
    if (SITE_ID !== 'cn') return undefined;
    const as = lang === 'zh' || lang === 'zh-hant' ? 'zh' : 'en', later = aiLabelOn(page);
    if (later && aiLabelPhase() === 'effective') return aiLabelPreviousLink(as);
    return RECORDS[as]?.currentLink.replace('{date}', addDays(later ? CN_AI_LABEL.effective : CN_PRIVACY_NEW_DATE, -1));
}

const insertAfter = (text: string, add: { after: string; text: string }) => text.replace(add.after, () => add.after + add.text);

export function withCnRecords(doc: LegalDocument, lang: Locale): LegalDocument {
    const add = RECORDS[lang];
    if (SITE_ID !== 'cn' || !add) return doc;
    return {
        ...doc,
        effectiveLabel: doc.effectiveLabel.replace(SITE_PRIVACY_EFFECTIVE_DATE, CN_PRIVACY_NEW_DATE),
        sections: doc.sections.map(section => {
            if (section.id === 'use') {
                return { ...section, blocks: section.blocks.map(block => 'text' in block ? { ...block, text: insertAfter(block.text, add.use) } : block) };
            }
            if (section.id === 'third-parties') {
                const relay = mobileAssistantPrivacy[lang].relayAssistants;
                return { ...section, blocks: section.blocks.map(block => 'text' in block && block.text === relay ? { ...block, text: relay + add.relayNote } : block) };
            }
            if (section.id === 'collect') {
                return { ...section, blocks: [...section.blocks, { type: 'p' as const, text: add.paragraph + (SHOW_HASH_NOTE ? add.hashNote : '') }] };
            }
            if (section.id !== 'retention') return section;
            return {
                ...section,
                blocks: section.blocks.flatMap((block): LegalBlock[] => block.type !== 'table' ? [block] : [{
                    ...block,
                    rows: block.rows.flatMap(row => row[0] === add.serverLogs
                        ? [row, ...add.rows]
                        : [row]),
                }, { type: 'p', text: add.afterTable }]),
            };
        }),
    };
}

/** 手机隐私政策用到的字典文字，换成新版。 */
export function withCnMobileRecords<T extends { retention: string; processing: string; relayAssistants: string; effective: string }>(copy: T, lang: Locale): T {
    const add = RECORDS[lang];
    if (SITE_ID !== 'cn' || !add) return copy;
    return {
        ...copy,
        retention: insertAfter(copy.retention, add.mobile),
        processing: add.mobileProcessing ? copy.processing.replace(...add.mobileProcessing) : copy.processing,
        relayAssistants: copy.relayAssistants + add.relayNote,
        effective: add.mobileEffective.replace('{date}', CN_PRIVACY_NEW_DATE),
    };
}
