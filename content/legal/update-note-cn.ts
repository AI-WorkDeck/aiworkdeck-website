// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { isDate, longDate } from '@/lib/long-date';
import { aiLabelNote, aiLabelOn } from './ai-label-cn';
import { fillOpen, requireFilled } from './open-values';
import { CLIENT_VERSION_FROM, CLIENT_VERSION_PUBLISHED_DATE, CN_LEGAL_PUBLISHED_DATE, CN_MAIL_MOVED_DATE, CN_PRIVACY_NEW_DATE, DELETED_BACKUPS_DATE, FREE_CREDIT_RULE_DATE, MATTER_MEMORY_DATE, SITE_ID, WECHAT_PAY_DATE, WECHAT_PAY_PUBLISHED_DATE } from '@/lib/site-config';
import { legalShownIn } from './shown-language';
import type { LegalSection } from './types';
import type { LegalPage } from './version-links';
import { currentVersionPath } from './version-links-cn';

/**
 * 国内站法律文本更新：页顶一段更新说明，隐私政策末尾一节「更正说明」。
 * 日期写成 {占位}，从 lib/site-config.ts 取；【】是要等事实确定才能填的内容，都在 open-values.ts。
 */
const TEXT: Record<'zh' | 'en', { note: string; title: string; corrections: string[] }> = {
    zh: {
        note: '更新日期：{published}；生效日期：{effective}。本次更正了服务器日志、联网服务返回结果、产品反馈处理和出境情形的说明，补充了云端使用记录的说明，补充了保存期限，并写明自生效日起用 AI 协助归类产品反馈；详见[更正说明]({corrections})，生效前适用[此前版本]({current})。',
        title: '更正说明',
        corrections: [
            '{published}更正：2026 年 12 月 24 日以前，你使用 Office 插件或通过接口（API）调用云端 AI 时，部分提问、AI 回答和对话标题的文字曾写入我们的服务器运行日志，表格搜索文字和查找词也可能曾写入；删除会话时，日志里的这些文字没有同时删除。案件库自动标签功能的部分 AI 结果也曾写入。除表格搜索文字和查找替换中的查找词（将于【表格及查找词停止日】停止）外，2026 年 12 月 24 日起已停止记录这些内容；此前已记下的尚未删除，按日志期限删除，因必要核查暂时保留的除外，见隐私政策第八条。仍有三处：官网「AI 帮写 Skill」的结果未通过检查或中途中断时，回答前 200 字仍会进入出错日志，将于【帮写停止日】停止。工具参数格式出错时，会把参数的前 200 字写入日志，将于【工具参数停止日】停止。桌面版写在你电脑上的日志，自 0.98.0 版起不再记录提问和 AI 回答，旧版本不变。',
            '{published}更正：2026 年 8 月 8 日至 9 月 16 日，我们曾把最多 10 条产品反馈交给 AI 服务，协助归类和处理产品反馈（包括据以修改程序）。内容可能包括反馈正文、语音转写，以及随附日志的末尾一段。12 月 21 日至 23 日，我们又用 AI 服务读取了一批反馈，均为测试或无效内容，没有随附日志。这些服务由美国的 OpenRouter（其转接的模型供应商可能位于美国或其他国家和地区）和美国的 Anthropic 提供，没有数据处理协议，隐私政策也没有说明这一做法。这一做法已经停止。你可以要求我们删除你的反馈，方式见隐私政策的联系条款。',
            '{published}更正：2026 年 8 月 8 日至【停止日期】，我们曾把产品反馈用邮件发给维护人员处理。其中 8 月 8 日至 12 月 4 日的邮件包括反馈正文、语音转写、所在页面、软件版本和平台，以及程序所写的概括，附有你在网站「提交需求」表单中填写的联系方式；除第一封经阿里云邮件推送发出外，都经美国的 Resend 发到维护人员的 Gmail 邮箱（Google，美国）。另外，每次有人提交网站「提交需求」表单，填写的全文和联系方式也会经 Resend 发到维护人员的邮箱【收件邮箱服务商和所在国家】。我们的隐私政策没有说明这些做法。自【停止日期】起，邮件只含编号、站点、类型、时间和后台链接，不再包含反馈内容和联系方式。【二选一：邮箱中的这些邮件已于【日期】删除。／邮箱中的这些邮件保存至相应反馈提交之日起满 24 个月，届时删除。】你可以要求我们删除你的反馈，方式见隐私政策的联系条款。',
            '更正：{mailMoved}以前，国内站发出的验证码、评论通知、插件审核结果、「提交需求」提醒、徽章、下载链接和告警等邮件（发往 QQ、163 等国内邮箱的云端邮件除外），曾经由美国的 Resend 发送，Resend 会收到收件邮箱和邮件内容；其中评论通知含评论全文，「提交需求」提醒含用户填写的内容和联系方式。我们的隐私政策此前没有说明上述发送和出境。自该日起已改由境内的阿里云邮件推送发送，不再经过 Resend。',
        ],
    },
    en: {
        note: 'Updated: {published}. Effective: {effective}. This update corrects how we describe server logs, results returned by online services, the handling of product feedback and cross-border transfers, describes cloud usage records, adds retention periods, and states that AI will help classify product feedback from the effective date. See the [corrections]({corrections}); the [earlier version]({current}) applied until then.',
        title: 'Corrections',
        corrections: [
            'Correction dated {published}: before 24 December 2026, when you used the Office add-in or called our cloud AI through the API, the text of some questions, AI answers and conversation titles was written to our server operating logs, and spreadsheet search and find terms may also have been written there. Deleting a conversation did not remove that text from the logs. Some AI results from automatic tagging in the case library were also written to the logs. Apart from spreadsheet search terms and find-and-replace search terms (until 【spreadsheet and find terms stop date】), this stopped on 24 December 2026. Entries already recorded have not been deleted and will be deleted under the log retention periods, except those kept temporarily for a necessary review; see clause 8 of the Privacy Policy. Three exceptions remain. When a result from "AI-assisted Skill drafting" on the website fails checks or is interrupted, the first 200 characters of the answer still go into the error log, until 【Skill drafting stop date】. When a tool\'s parameters are malformed, the first 200 characters of the parameters are written to the log, until 【tool parameters stop date】. The desktop app\'s logs on your own computer stop recording questions and AI answers from version 0.98.0; older versions are unchanged.',
            'Correction dated {published}: between 8 August and 16 September 2026 we passed at most 10 items of product feedback to AI services to help classify and act on product feedback (including making code changes). The content may have included the feedback text, voice transcripts and the end of attached logs. From 21 to 23 December, we again used an AI service to read a batch of feedback, all of it test or junk submissions with no logs attached. The services were provided by OpenRouter, a US company (the model providers it routes to may be in the United States or elsewhere), and Anthropic, in the United States. There was no data-processing agreement, and our Privacy Policy did not describe this. We have stopped doing this. You can ask us to delete your feedback; see the contact clause of the Privacy Policy.',
            'Correction dated {published}: between 8 August 2026 and 【stop date】 we emailed product feedback to our maintainer for handling. Emails from 8 August to 4 December contained the feedback text, voice transcripts, the page you were on, app version and platform, and a summary written by a program, together with contact details you entered in the "Request a feature" form on the website. Apart from the first, which went through Alibaba Cloud Direct Mail, they were sent through Resend (United States) to our maintainer\'s Gmail account (Google, United States). In addition, each time someone submitted the "Request a feature" form on the website, the full text and contact details entered were also sent through Resend to our maintainer\'s mailbox 【mailbox provider and country】. Our Privacy Policy did not describe this. From 【stop date】, these emails contain only a reference number, the site, type, time and an admin link, not the feedback or contact details. 【choose one: These emails were deleted from the mailbox on 【date】. / These emails will be kept in the mailbox until 24 months from submission of the feedback concerned, then deleted.】 You can ask us to delete your feedback; see the contact clause of the Privacy Policy.',
            'Correction: before {mailMoved}, emails sent by the China site, including verification codes, comment notices, plugin review results, "Request a feature" reminders, badges, download links and alerts (except cloud email to QQ, 163 and other mainland mailboxes), were sent through Resend in the United States. Resend received the recipient\'s email address and the message; comment notices contained the full comment, and "Request a feature" reminders contained what the user entered and their contact details. Our Privacy Policy did not previously describe this sending or the transfer outside mainland China. From that date, these emails are sent through Alibaba Cloud Direct Mail in mainland China and no longer pass through Resend.',
        ],
    },
};

if (SITE_ID === 'cn' && process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_AWD_DRAFT !== '1') {
    requireFilled('国内站的更正说明', fillOpen(TEXT));
    if (!isDate(CN_MAIL_MOVED_DATE)) throw new Error('国内站邮件改由阿里云发送的日期 CN_MAIL_MOVED_DATE（lib/site-config.ts）还没有填写。');
    if (!isDate(CN_LEGAL_PUBLISHED_DATE) || !isDate(CN_PRIVACY_NEW_DATE) || CN_PRIVACY_NEW_DATE <= CN_LEGAL_PUBLISHED_DATE) {
        throw new Error('国内站新文本的生效日期必须晚于更新日期（lib/site-config.ts）。');
    }
}

/** 隐私政策之后的一次更新（privacy-additions.ts），接在说明后面。 */
const MATTER_MEMORY_LATER: Record<'zh' | 'en', (date: string) => string> = {
    zh: date => `${date}又更新：写明 AI 在案件里记住的内容存在哪里。`,
    en: date => ` Updated again on ${date}: it now says where the things the AI remembers in a matter are stored.`,
};

/** 隐私政策和手机隐私政策之后的一次更新（deleted-backups.ts），接在说明后面。 */
const DELETED_BACKUPS_LATER: Record<'zh' | 'en', (date: string) => string> = {
    zh: date => `${date}又更新：写明电脑把文件的删除同步到云端后，云端副本最多再保留 30 天。`,
    en: date => ` Updated again on ${date}: it now says that after your computer syncs a file's deletion to the cloud, the cloud copy is kept for up to 30 more days.`,
};

/** 服务条款之后的一次更新（free-credit-rule.ts），接在说明后面。 */
const FREE_CREDIT_LATER: Record<'zh' | 'en', (date: string) => string> = {
    zh: date => `${date}又更新：写明新用户注册时赠送的 Credits 只用于 AI 等按用量计费的服务。`,
    en: date => ` Updated again on ${date}: it now says that Credits given to new users at sign-up are only for the AI and other services charged by use.`,
};

/** 手机隐私政策最近的一次更新（wechat-pay.ts），单独一段放在最前面。 */
const WECHAT_PAY_FIRST: Record<'zh' | 'en', (published: string, effective: string) => string> = {
    zh: (published, effective) => `${published}发布、${effective}生效的更新：写明在大陆版 Android 应用内用微信支付时，会调用微信 Open SDK 并检查手机是否安装了微信；补充使用微信支付时处理的信息和接收方。生效前，本页其余内容照常适用。\n`,
    en: (published, effective) => `Update published on ${published}, effective ${effective}: it now says that paying with WeChat Pay in the mainland China version for Android uses the WeChat Open SDK and checks whether WeChat is installed on the phone, and lists the data processed and the recipient when you use WeChat Pay. Until then, the rest of this page applies as before.\n`,
};

/** 隐私政策最近的一次更新（client-version.ts），单独一段放在最前面。 */
const CLIENT_VERSION_FIRST: Record<'zh' | 'en', (published: string, effective: string) => string> = {
    zh: (published, effective) => `${published}发布、${effective}生效的更新：写明桌面端连接账户或使用平台 AI 时，服务器会在账户 Key 上记下最近一次的软件版本，用于排查问题、提醒升级；只存最新一次，随该 Key 吊销或账户注销删除。生效前不记录，本页其余内容照常适用。\n`,
    en: (published, effective) => `Update published on ${published}, effective ${effective}: it now says that when the desktop app connects to your account or uses the platform AI, our server records the latest software version on the account key, for troubleshooting and upgrade reminders. Only the latest is kept, and it is deleted when that key is revoked or the account is closed. Nothing is recorded before then, and the rest of this page applies as before.\n`,
};

const shown = (lang: Locale): 'zh' | 'en' => legalShownIn(lang) ?? (lang === 'zh' ? 'zh' : 'en');
const dates = (text: string, lang: 'zh' | 'en') => text.replaceAll('{published}', longDate(CN_LEGAL_PUBLISHED_DATE, lang)).replaceAll('{effective}', longDate(CN_PRIVACY_NEW_DATE, lang)).replaceAll('{mailMoved}', longDate(CN_MAIL_MOVED_DATE, lang));

/** 页顶的更新说明；国际站没有。`base` 同 versionLinks。 */
export function cnUpdateNote(page: LegalPage, lang: Locale, base = `/${lang}/legal`): string | undefined {
    if (SITE_ID !== 'cn') return undefined;
    const as = shown(lang);
    if ((page === 'terms' || page === 'mobile-privacy') && aiLabelOn(page)) return aiLabelNote(page, as, currentVersionPath(page, base));
    const corrections = base.startsWith('/mobile-account/') ? `${base}/privacy?scope=general#corrections` : `${base}/privacy#corrections`;
    const matterLater = page === 'privacy' ? MATTER_MEMORY_LATER[as](longDate(MATTER_MEMORY_DATE, as)) : '';
    const lastLater = page === 'terms' ? FREE_CREDIT_LATER[as](longDate(FREE_CREDIT_RULE_DATE, as)) : DELETED_BACKUPS_LATER[as](longDate(DELETED_BACKUPS_DATE, as));
    const first = page === 'mobile-privacy' ? WECHAT_PAY_FIRST[as](longDate(WECHAT_PAY_PUBLISHED_DATE, as), longDate(WECHAT_PAY_DATE, as))
        : page === 'privacy' ? CLIENT_VERSION_FIRST[as](longDate(CLIENT_VERSION_PUBLISHED_DATE, as), longDate(CLIENT_VERSION_FROM, as)) : '';
    return first + dates(TEXT[as].note, as).replace('{corrections}', corrections).replace('{current}', currentVersionPath(page, base)) + matterLater + lastLater;
}

export function cnCorrections(lang: 'zh' | 'en'): LegalSection {
    return { id: 'corrections', title: TEXT[lang].title, blocks: fillOpen(TEXT[lang].corrections).map(text => ({ type: 'p', text: dates(text, lang) })) };
}
