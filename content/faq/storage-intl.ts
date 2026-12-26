// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { SITE_ID } from '@/lib/site-config';
import changes from './international/changes.json';

/** 国际站常见问题「对话还会保存在别的地方吗」的第一段；其他语言在 international/changes.json。 */
const INTL_FAQ_RETENTION: Partial<Record<Locale, string>> = {
    zh: '桌面端的对话保存在你自己的电脑上，不会存到我们的服务器。使用平台 AI 时，桌面端把内容直接发送给 OpenRouter，不经过我们的服务器。桌面端的日志也留在本机，只有你发送反馈时才会附上末尾一段，其中可能含有最近的 AI 回答。以上只说桌面端。下列云端功能会把对话内容保存在服务器上：云端 Office/WPS 插件（提问和回答）、官网「AI 帮写 Skill」（整段对话）、手机端的云端个人助理（提问和回答），以及团队共享记忆（你存入的内容）。网页版的对话和文件保存在你的浏览器里，不存到我们的服务器；使用 AI 时，内容经我们的服务器转发给模型服务商，服务器只留不含正文的计费记录；注销账户不会清除浏览器里的内容，请自行清除。2026 年 12 月 24 日以前，Office 插件和接口调用的部分提问、AI 回答和对话标题还曾写入服务器日志，当日起已停止；已记下的尚未删除，按日志期限删除（因必要核查暂时保留的除外）。仍有少数情形会写入，将陆续停止，详见更正说明。使用联网检索时，返回结果只为断网重试短时保存，几分钟内自动清空。详见隐私政策。',
    en: 'Desktop conversations are kept on your own computer and are not stored on our servers. When you use the platform AI, the desktop app sends your content directly to OpenRouter, without passing through our servers. Desktop logs stay on your computer too; the end of the log is attached only when you send feedback, and it may include recent AI answers. This describes the desktop app only. The following cloud features store conversation content on our servers: the cloud Office/WPS add-in (questions and answers), "AI-assisted Skill drafting" on the website (whole conversations), the cloud personal assistant on your phone (questions and answers) and shared team memory (what you save to it). The web version keeps your conversations and files in your browser, not on our servers; when you use AI there, the content passes through our servers to the model provider and we keep only billing records without the content; closing your account does not clear what is in your browser, so please clear it yourself. Before 24 December 2026, some questions, AI answers and conversation titles from the Office add-in and API calls were also written to server logs; this stopped on that date. Entries already recorded have not been deleted and will be deleted under the log retention periods, except those kept temporarily for a necessary review. A few cases are still recorded and will be stopped one by one; see the corrections. When you use online search, the results are kept briefly only to retry after a dropped connection and are cleared automatically within minutes. See the Privacy Policy for details.',
};

/** 国际站常见问题「案件文件和聊天记录存在哪里」里的一句：[原文字, 新文字]。 */
const INTL_FAQ_LOCAL: Partial<Record<Locale, [string, string]>> = {
    zh: ['这些文件不会存到我们的服务器上。', '这些文件不会存到我们的服务器上，但有几种例外：登录后会自动上传项目名称、类型和电脑名称；发送反馈时会附上日志末尾一段；你使用云端功能时，相应内容会按隐私政策经过或保存在服务器上。'],
    en: ['None of this is stored on our servers.', 'None of this is stored on our servers, with a few exceptions: after sign-in, project names and types and the computer name are uploaded automatically; the end of the log is attached when you send feedback; and when you use cloud features, the content involved passes through or is stored on our servers as described in the Privacy Policy.'],
};

export function withIntlStorage<T extends { sections: { items: { id: string; a: string }[] }[] }>(content: T, lang: Locale): T {
    if (SITE_ID !== 'intl') return content;
    const other = (changes as unknown as Record<string, { local: [string, string]; retention: string }>)[lang];
    const retention = INTL_FAQ_RETENTION[lang] ?? other.retention, [from, to] = INTL_FAQ_LOCAL[lang] ?? other.local;
    const answer = (id: string, a: string) =>
        id === 'retention' ? [retention, ...a.split('\n\n').slice(1)].join('\n\n') : id === 'local-storage' ? a.replace(from, () => to) : a;
    return { ...content, sections: content.sections.map(s => ({ ...s, items: s.items.map(i => ({ ...i, a: answer(i.id, i.a) })) })) };
}
