// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { toBaseLocale, type Locale } from '@/i18n-config';
import { brandText, brandTexts } from '@/lib/brand-text';
import { withModelCheckList } from './model-check-cn';
import type { LegalBlock } from './types';

/**
 * 国内站平台 AI 的公开名单：每个模型由谁处理、在哪里处理。隐私政策、服务条款、常见问题和勾选文字都指到这一页。
 * 第一类须是阿里云书面确认只在中国内地推理的模型。增加第二类模型、接收方或地点之前，先改这里和同意告知，再重新征得同意。
 */
export const AI_MODELS_MAINLAND = ['qwen3.8-max', 'qwen4-max', 'deepseek-v4-pro-0813', 'glm-5.3', 'qwen3.8-flash', 'qwen3.8-omni-flash', 'qwen-image-3.0'];
export const AI_MODELS_ABROAD = ['deepseek-v4.1-flash-1017', 'kimi/kimi-k3.1-pro', 'MiniMax/MiniMax-M3.1-Flash'];

export { aiModelsPath } from './ai-models-path';

const PAGE: Record<'zh' | 'en', { title: string; updated: string; blocks: LegalBlock[] }> = {
    zh: {
        title: '平台 AI 模型与接收方名单',
        updated: '更新日期：2026 年 12 月 29 日',
        blocks: [
            { type: 'p', text: '适用于 [[brand]] 国内站的平台 AI。由[[company]]负责，联系邮箱 [[support.main]]。' },
            { type: 'p', text: '**发送什么：** 你的提问、必要的历史对话、文件片段、图片和听写录音，其中可能有你和他人的个人信息。用途是生成回答、转写和计费。请求经我们的国内服务器发送至阿里云百炼的北京接入点。' },
            { type: 'p', text: '**第一类：内容留在中国内地。** qwen3.8-max、qwen4-max、deepseek-v4-pro-0813、glm-5.3、qwen3.8-flash、qwen3.8-omni-flash、qwen-image-3.0。阿里云已书面确认，这些模型只在中国内地推理。' },
            {
                type: 'table', head: ['显示名', '模型编号', '用在哪里', '接收方'], rows: [
                    ['Qwen3.8-Max', 'qwen3.8-max', '对话，默认模型；自动写作审读', '阿里云计算有限公司'],
                    ['Qwen4-Max', 'qwen4-max', '对话，可自选，不会自动选用', '阿里云计算有限公司'],
                    ['DeepSeek-V4-Pro-0813', 'deepseek-v4-pro-0813', '对话', '阿里云计算有限公司'],
                    ['GLM-5.3', 'glm-5.3', '对话', '阿里云计算有限公司'],
                    ['Qwen3.8-Flash', 'qwen3.8-flash', '网页版；手机采集整理；自动写作审读。不在菜单里', '阿里云计算有限公司'],
                    ['Qwen3.8-Omni-Flash', 'qwen3.8-omni-flash', '语音听写。不在菜单里', '阿里云计算有限公司'],
                    ['Qwen-Image-3.0', 'qwen-image-3.0', '生成图片', '阿里云计算有限公司'],
                ],
            },
            { type: 'p', text: '**第二类：内容可能离开中国内地。** 经你单独同意后才会使用。' },
            { type: 'ul', items: [
            '**deepseek-v4.1-flash-1017**。接收方：阿里云计算有限公司，浙江省杭州市西湖区三墩镇灯彩街1008号云谷园区1-2-A06室，客服电话 400-80-13260。地点：北京、中国香港或新加坡，由阿里云调度。阿里云没有说明香港和新加坡的节点由哪家公司运行。出处：https://help.aliyun.com/zh/model-studio/beijing-access-information 和 https://terms.aliyun.com/legal-agreement/terms/suit_bu1_ali_cloud/suit_bu1_ali_cloud201902141711_54837.html',
            '**kimi/kimi-k3.1-pro**。接收方：北京月之暗面科技股份有限公司及关联公司，北京市海淀区知春路76号京东科技大厦1栋13层，support@moonshot.cn。地点：没有向我们确认。该公司的开放平台隐私政策写明个人信息存储于中国境内，但没有说明经阿里云发送的请求在哪里处理。出处：https://platform.kimi.com/docs/agreement/modeluse 和 https://platform.kimi.com/docs/agreement/userprivacy',
            '**MiniMax/MiniMax-M3.1-Flash**。接收方：上海稀宇科技有限公司（阿里云公布的服务销售方）；MiniMax 开放平台由上海稀宇极智科技有限公司运营，api@minimaxi.com。地点：没有向我们确认。其开放平台隐私政策写明个人信息存储于中国境内；也写明去标识化后的输入和输出可能用于模型训练，可以写信撤回授权。该政策是否适用于经阿里云发送的请求，没有向我们确认。出处：https://platform.minimax.cn/protocol/privacy-policy 和 https://platform.minimax.cn/protocol/user-agreement',
            ] },
            { type: 'p', text: '后两家公司作为服务销售方，见阿里云《三方模型服务协议和使用条款清单》：https://terms.alicdn.com/legal-agreement/terms/common_product_agreement/20260207131114217/20260207131114217.html' },
            { type: 'p', text: '**保存多久：** 这三个模型的接收方没有公布适用于这些请求的具体期限。我们自己的保存期限见《隐私政策》第八条。' },
            { type: 'p', text: '**你的权利：** 你可以要求查阅、复制、更正或删除接收方处理的你的个人信息。写信到 [[support.main]]，我们在十五个工作日内答复，并把请求转给接收方；你也可以直接联系接收方。同意可以随时撤回。' },
            { type: 'p', text: '**变更：** 增加第二类模型、接收方或处理地点之前，我们会更新这份名单和同意告知，并重新征得你的同意。' },
        ],
    },
    en: {
        title: 'Platform AI models and recipients',
        updated: 'Updated 29 December 2026',
        blocks: [
            { type: 'p', text: `This list covers platform AI on the China site of [[brand]]. ${brandText('[[company]]', 'zh')} ([[company]]) is responsible. Contact: [[support.main]].` },
            { type: 'p', text: '**What is sent:** your question, necessary conversation history, file excerpts, images and dictation audio, which may include personal information about you and others. It is used to generate answers and transcripts and for billing. Requests go through our server in China to the Beijing endpoint of Alibaba Cloud Model Studio.' },
            { type: 'p', text: '**Group 1: content stays in mainland China.** qwen3.8-max, qwen4-max, deepseek-v4-pro-0813, glm-5.3, qwen3.8-flash, qwen3.8-omni-flash, qwen-image-3.0. Alibaba Cloud has confirmed in writing that these models run only in mainland China.' },
            {
                type: 'table', head: ['Name', 'Model ID', 'Used for', 'Recipient'], rows: [
                    ['Qwen3.8-Max', 'qwen3.8-max', 'Chat (default model); review of automatic writing', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                    ['Qwen4-Max', 'qwen4-max', 'Chat; can be chosen, never selected automatically', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                    ['DeepSeek-V4-Pro-0813', 'deepseek-v4-pro-0813', 'Chat', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                    ['GLM-5.3', 'glm-5.3', 'Chat', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                    ['Qwen3.8-Flash', 'qwen3.8-flash', 'Web version; sorting of phone captures; review of automatic writing. Not in the menu', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                    ['Qwen3.8-Omni-Flash', 'qwen3.8-omni-flash', 'Dictation. Not in the menu', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                    ['Qwen-Image-3.0', 'qwen-image-3.0', 'Image generation', '阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.)'],
                ],
            },
            { type: 'p', text: '**Group 2: content may leave mainland China.** Used only after your separate consent.' },
            { type: 'ul', items: [
            '**deepseek-v4.1-flash-1017**. Recipient: 阿里云计算有限公司 (Alibaba Cloud Computing Co., Ltd.), 1-2-A06, Yungu Park, 1008 Dengcai Street, Sandun Town, Xihu District, Hangzhou, Zhejiang; customer service 400-80-13260. Place: Beijing, Hong Kong (China) or Singapore, as Alibaba Cloud allocates. Alibaba Cloud has not said which company runs the nodes in Hong Kong and Singapore. Sources: https://help.aliyun.com/zh/model-studio/beijing-access-information and https://terms.aliyun.com/legal-agreement/terms/suit_bu1_ali_cloud/suit_bu1_ali_cloud201902141711_54837.html',
            '**kimi/kimi-k3.1-pro**. Recipient: 北京月之暗面科技股份有限公司 (Moonshot AI) and affiliates, 13/F, Building 1, JD Technology Tower, 76 Zhichun Road, Haidian District, Beijing; support@moonshot.cn. Place: not confirmed to us. The privacy policy of its own platform says personal information is stored in China, but does not say where requests sent through Alibaba Cloud are processed. Sources: https://platform.kimi.com/docs/agreement/modeluse and https://platform.kimi.com/docs/agreement/userprivacy',
            '**MiniMax/MiniMax-M3.1-Flash**. Recipient: 上海稀宇科技有限公司 (the seller named by Alibaba Cloud); the MiniMax open platform is run by 上海稀宇极智科技有限公司; api@minimaxi.com. Place: not confirmed to us. The privacy policy of its own platform says personal information is stored in China. It also says that de-identified input and output may be used for model training, and that you can withdraw this authorisation by writing to them. Whether that policy covers requests sent through Alibaba Cloud has not been confirmed to us. Sources: https://platform.minimax.cn/protocol/privacy-policy and https://platform.minimax.cn/protocol/user-agreement',
            ] },
            { type: 'p', text: 'Alibaba Cloud lists the last two companies as sellers of the service: https://terms.alicdn.com/legal-agreement/terms/common_product_agreement/20260207131114217/20260207131114217.html' },
            { type: 'p', text: '**How long it is kept:** the recipients of these three models have published no specific period for these requests. Our own periods are in clause 8 of the Privacy Policy.' },
            { type: 'p', text: '**Your rights:** you may ask to access, copy, correct or delete your personal information held by a recipient. Write to [[support.main]]; we reply within fifteen working days and pass the request on. You may also contact the recipient directly. You can withdraw consent at any time.' },
            { type: 'p', text: '**Changes:** before adding a Group 2 model, a recipient or a place of processing, we will update this list and the consent notice and ask for your consent again.' },
        ],
    },
};

/** 只有中英文；繁体显示简体，其他语言显示英文。 */
export function aiModels(lang: Locale): { title: string; updated: string; textLang: 'zh' | 'en'; blocks: LegalBlock[] } {
    const textLang = toBaseLocale(lang) === 'zh' ? 'zh' : 'en';
    return { ...brandTexts(withModelCheckList(PAGE[textLang], textLang), textLang), textLang };
}
