// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { SITE_ID } from '@/lib/site-config';

/**
 * 法律文本里要等事实确定才能填的地方，两站都在这里：[正文里的占位, 填入的文字]，null 是还没定。
 * 正文保留占位，显示时换成这里的文字。还有没填的，草稿里照样显示【】，正式构建直接失败。
 */
const VALUES: [string, string | null][] = [
    // 元典（国际站隐私政策第六条）
    ['元典【运营公司和国家待核实】', '元典开放平台（中国）'],
    ['Yuandian 【operating company and country to be verified】', 'the Yuandian open platform (China)'],
    // 使用统计的清理
    ['【发布前填入实际清理结果、仍留必要范围及清理日期】.', 'collection stopped on 25 December 2026, and what was collected earlier will be cleared.'],
    ['【发布前填入实际清理结果、仍留必要范围及清理日期】', '2026 年 12 月 25 日起已停止收集；此前收集的将清除'],
    // 反馈邮件不再带原文的日期
    ['【停止日期】', ' 2026 年 12 月 25 日'],
    ['【stop date】', '25 December 2026'],
    // 反馈邮件的收件邮箱
    ['【收件邮箱服务商和所在国家】', '（Google，美国）'],
    ['【mailbox provider and country】', '(Google, United States)'],
    // 已经发出的反馈邮件：2026-12-25 从邮箱删除
    ['【二选一：邮箱中的这些邮件已于【日期】删除。／邮箱中的这些邮件保存至相应反馈提交之日起满 24 个月，届时删除。】', '邮箱中的这些邮件已于 2026 年 12 月 25 日删除。'],
    ['【choose one: These emails were deleted from the mailbox on 【date】. / These emails will be kept in the mailbox until 24 months from submission of the feedback concerned, then deleted.】', 'These emails were deleted from the mailbox on 25 December 2026.'],
    // 表格搜索文字和查找词：2026-12-24 起与其他内容一起停止记录，不再单列
    ['除表格搜索文字和查找替换中的查找词（将于【表格及查找词停止日】停止）外，', ''],
    ['Apart from spreadsheet search terms and find-and-replace search terms (until 【spreadsheet and find terms stop date】), recording of', 'Recording of'],
    ['Apart from spreadsheet search terms and find-and-replace search terms (until 【spreadsheet and find terms stop date】), this', 'This'],
    // 「AI 帮写 Skill」：2026-12-25 停止，公布时已经是过去的事
    ['仍有三处：', '另有三处：'],
    ['回答前 200 字仍会进入出错日志，将于【帮写停止日】停止', '回答前 200 字曾进入出错日志，已于 2026 年 12 月 25 日停止'],
    ['Three exceptions remain.', 'There are three exceptions.'],
    ['the first 200 characters of the answer still go into the error log, until 【Skill drafting stop date】', 'the first 200 characters of the answer went into the error log until 25 December 2026'],
    // 工具参数：国际站 2026-12-25、国内站 2026-12-26 停止，公布时已经是过去的事
    ['会把参数的前 200 字写入日志，将于【工具参数停止日】停止', `曾把参数的前 200 字写入日志，已于 2026 年 12 月 ${SITE_ID === 'cn' ? 26 : 25} 日停止`],
    ['the first 200 characters of the parameters are written to the log, until 【tool parameters stop date】', `the first 200 characters of the parameters were written to the log until ${SITE_ID === 'cn' ? 26 : 25} December 2026`],
    // 国际站发往国内邮箱的邮件改用新账号的日期
    ['【邮件账号改用时间】', ' 2026 年 12 月 26 日'],
    ['【mail account change time】', '26 December 2026'],
    // 工具调用记录目前的处理
    ['【通知日的继续记录／停止状态及既有记录处理结果，发布前核实填写】.', 'they are still kept, for 180 days.'],
    ['【通知日的继续记录／停止状态及既有记录处理结果，发布前核实填写】', '目前仍在保存，保存期限为 180 天'],
    // 其他历史备份
    ['的范围、存放地点及清除标准为【核实后填入】', '将在核查结束后清除'],
    ['the scope, locations and removal criteria of other historical copies are 【核实后填入】', 'other historical copies will be cleared once the review is complete'],
    // 第七条的跨境依据
    ['【按本行实际路径核实后填写；分别说明托管、远程访问和后续传输】.', 'no ready-made transfer mechanism is in place at present. Once the EU publishes new standard contractual clauses for this situation, we will adopt them.'],
    ['【按本行实际路径核实后填写；分别说明托管、远程访问和后续传输】', '目前没有现成的传输保障机制；欧盟发布适用于这种情形的新标准合同条款后，我们会改用该条款'],
    // 国内站 2026-12-30 起用 AI 归类反馈；这是前一天，当天及以前提交的不交给 AI
    ['【启用日】', ' 2026 年 12 月 29 日'],
    ['【start date】', '29 December 2026'],
    // hi@workdeck.ai 的邮箱
    ['【核实后填写】', '中国内地'],
    ['【complete after verification】', 'mainland China'],
];

/** 要先做到、核实过，国际站的文字才能公布的事；做到一项删一项。 */
export const WAITING_INTL: string[] = ['search-results', 'request-form'];

/** 把正文里的占位换成已经确定的文字。 */
export function fillOpen<T>(content: T): T {
    if (content === undefined) return content;
    return JSON.parse(JSON.stringify(content), (_, v) => typeof v === 'string'
        ? VALUES.reduce((t, [blank, value]) => value === null ? t : t.replaceAll(blank, value), v).replaceAll('  ', ' ') : v);
}

/** 还没填的占位。 */
export const blanksIn = (content: unknown): string[] => [...new Set(JSON.stringify(content).match(/【[^【】]*】?/g) ?? [])];

/** 正式构建时检查；草稿和开发时不拦。 */
export function requireFilled(name: string, content: unknown, waiting: string[] = []): void {
    if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_AWD_DRAFT === '1') return;
    const open = [...blanksIn(content), ...waiting];
    if (open.length) throw new Error(`${name}还有没定的内容（content/legal/open-values.ts）：${open.join('、')}`);
}
