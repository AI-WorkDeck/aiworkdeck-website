// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Locale } from '@/i18n-config';
import { brandTexts } from '@/lib/brand-text';
import { CN_PRIVACY_NEW_DATE, SITE_ID, SITE_LEGAL_EFFECTIVE_DATE } from '@/lib/site-config';
import { mobileAssistantPrivacy } from './mobile-assistant-privacy';
import { fillOpen, requireFilled } from './open-values';
import { withCnMobileRecords } from './records-cn';
import faqChanges from '../faq/mainland/changes.json';
import { aiModels } from './ai-models-cn';
import type { LegalBlock, LegalDocument } from './types';

/**
 * 国内站隐私政策新文字的另外几处：平台代采服务的返回内容短时保存；境外访问直连北京，不再经新加坡缓存节点；第九条的补救与通知。
 * 每项是 [条, 现行文字, 新文字]，新文字为空就是删去；`summaryLead` 和 `highlights` 是摘要。只改新版，`/current` 不变。
 */
export const RETURNED_CONTENT: Partial<Record<Locale, [string, string, string][]>> = brandTexts({
    zh: [
        ['collect', '用户名、邮箱、密码、显示名称、个人简介（选填）', '用户名、手机号、邮箱、密码、显示名称、个人简介（选填）'],
        ['collect', '创建并识别账户、找回账户、展示公开主页', '创建并识别账户、接收验证码、找回账户、展示公开主页'],
        ['highlights', '北京接入不代表全部推理在境内。处理地域取决于所选模型的部署说明，部分模型使用中国弹性区，可能在中国境外处理。', '平台 AI 的模型分两类。第一类只在中国内地处理。第二类可能在中国内地以外处理，经你单独同意后才会使用。各模型由谁处理、在哪里处理，见[《平台 AI 模型与接收方名单》](/zh/legal/ai-models)。'],
        ['third-parties', '百炼及实际推理供应商适用各自的留存、训练和处理地域政策；我们的网关规则不构成第三方零留存承诺。模型部署说明：https://help.aliyun.com/zh/model-studio/beijing-access-information', '阿里云百炼和运行模型的公司各有自己的保存和训练规则；我们的网关规则不构成第三方零留存承诺。各模型由谁处理、在哪里处理，见[《平台 AI 模型与接收方名单》](/zh/legal/ai-models)。'],
        ['third-parties', '北京接入；实际处理地域依模型部署说明，可能在中国境外', '第一类模型：中国内地。第二类模型：可能在中国内地以外，见名单'],
        ['third-parties', '北京接入不代表全部推理在境内。处理地域取决于所选模型的部署说明，部分模型使用中国弹性区，可能在中国境外处理。', '模型分两类，处理地点不同，见第七条。'],
        ['cross-border', '北京接入不代表全部推理在境内。处理地域取决于所选模型的部署说明，部分模型使用中国弹性区，可能在中国境外处理。', '你单独同意并使用第二类模型时，本次提问、必要的历史对话、文件片段及图片可能在中国内地以外处理。接收方有两种：一是阿里云，它说明这类模型会在北京、中国香港和新加坡之间调度；二是自己运行模型的公司，它们没有确认处理地点，我们按可能出境对待。具体模型、公司、地点和联系方式见[《平台 AI 模型与接收方名单》](/zh/legal/ai-models)；'],
        ['cross-border', '请以实际模型的部署说明判断处理地域。', '平台 AI 各模型的处理地点以名单为准。'],
        ['cross-border', '你可以随时撤回该同意，撤回后我们将停止相应的出境传输，但这会导致对应功能不可用。', '你可以随时撤回该同意，撤回后我们将停止相应的出境传输。对平台 AI 来说，第二类模型随之停用，第一类模型照常可用；但 0.99.0 以前的桌面版不能分开处理，撤回后平台 AI 会全部停用。'],
        ['highlights', '其中只有会议录音的音频会在我们这里临时存放，转写完成即删除。', '其中会议录音的音频会在我们这里临时存放，转写结果取回后删除，没有取回的由程序自动清理；文字识别、联网搜索、企业工商信息、证券财务数据和法律法规检索的返回结果，为断网后重试短时保存，几分钟内自动清空。'],
        ['collect', '以及一条不含内容的账务流水（服务名、计量、金额、时间）', '以及账务信息（服务名、计量、金额、时间）；文字识别、联网搜索、企业工商信息、证券财务数据和法律法规检索的返回内容另在数据库中短时保存，只为网络中断后的重试，并在几分钟内自动清空。'],
        ['not-collect', '除会议录音的音频临时存放外，我们不留存这些内容（见第六、八条）；', '会议录音音频按第八条临时保存；文字识别、联网搜索、企业工商信息、证券财务数据和法律法规检索的返回内容另在数据库中短时保存，只为网络中断后的重试，并在几分钟内自动清空（见第六、八条）；'],
        ['third-parties', '转发的内容我们不写日志、不入库、不用于训练任何模型；唯一的例外是会议录音的音频文件会在我们的对象存储中临时存放以供转写读取，完成后即删除（见第八条）。', '我们不将转发的内容用于训练模型；文字识别、联网搜索、企业工商信息、证券财务数据和法律法规检索的返回内容另在数据库中短时保存，只为网络中断后的重试，并在几分钟内自动清空，账务信息另行保留。会议录音的音频文件在我们的对象存储中临时存放以供转写读取，转写结果取回后删除，没有取回的由程序自动清理（见第八条）。'],
        ['retention', '不留存。仅在该次调用发生时经过我们的服务器', '文字识别、联网搜索、企业工商信息、证券财务数据和法律法规检索的返回内容仅为网络中断后的重试短时保存在数据库中，并在几分钟内自动清空；账务信息另按本条“订单、账本与发票相关记录”的期限保留。'],
        ['highlights', '海外网站访问仍经过新加坡缓存节点。', '从中国境外访问本网站时，请求直接连接北京服务器。'],
        ['third-parties', '中国境内 + 新加坡节点', '中国境内'],
        ['third-parties', '海外网站访问仍经过新加坡缓存节点。', '从中国境外访问本网站时，请求直接连接北京服务器。'],
        ['cross-border', '海外网站访问仍经过新加坡缓存节点。', ''],
        ['cross-border', '在中国境外访问本网站时，请求由位于新加坡的缓存节点响应，该节点回源至北京的服务器。', ''],
        ['cross-border', '上面列出的四项才是全部的出境情形。', '本条列示上述六项出境情形。'],
        ['collect', '代你向供应商发起调用并按用量计费', '代你调用供应商、计量计费，并为网络中断后的重试短时保留上述五项服务的返回内容'],
        ['retention', '平台代采转发的调用内容', '服务返回内容的短时重试缓存'],
        ['retention', '转写完成或任务失败后由程序即时删除；对象存储另设 24 小时生命周期规则兜底清理。', '电脑请求取回转写结果或任务失败结果时，程序删除音频；一直未取回的，在预扣款四小时有效期届满后由清理任务删除。另有存储空间的到期规则兜底，通常不超过 72 小时。'],
        ['security', '若发生可能危害你权益的个人信息泄露、篡改或丢失，我们将立即采取补救措施，并按法律要求告知你与主管部门。', '发生或者可能发生个人信息泄露、篡改、丢失时，我们将立即采取补救措施，并依法通知履行个人信息保护职责的部门和个人；采取措施能够有效避免危害、依法可以不通知个人的，从其规定。'],
        ['summaryLead', '桌面端的文档、项目和记录保存在本机；只有你主动使用平台 AI、Office/WPS 插件等联网功能时，必要内容才会经我们的服务器发出。', '桌面文档、项目和工作记录默认保存在设备上；登录后会自动上传项目名称、类型等目录信息及电脑名称，目前没有关闭该上传的开关。其他联网功能按各自说明处理。'],
        ['highlights', '桌面端文档、项目及工作记录保存在本机。', '桌面文档、项目和工作记录默认保存在设备上；登录后会自动上传项目名称、类型等目录信息及电脑名称，目前没有关闭该上传的开关。其他联网功能按各自说明处理。'],
        ['not-collect', '以下关于文档与 AI 对话的说明适用于桌面端本地使用；Office/WPS 插件需要经托管后端处理正文和会话，详见第六、八条。除此之外，我们不主动收集下列信息：', '以下文档及 AI 对话说明只涉及纯本地使用；登录后，项目目录信息及电脑名称会自动上传，目前没有关闭该上传的开关。其他联网功能按各自说明处理。除此之外，我们不主动收集下列信息：'],
        ['not-collect', '你的文档、案卷、项目文件及其内容——桌面端本地优先，这些留在你的设备上。', '你的文档、案卷、项目文件及其内容默认保存在设备上；你使用上述联网功能时，相关内容及记录会按各功能说明发送、保存和删除。'],
        ['not-collect', '插件的会话保存及删除规则见第六、八条。', '插件的会话保存及删除规则见第六、八条。发送反馈时随附的日志除外，其中可能含有最近的 AI 回答。'],
        ['third-parties', '主机托管、网络加速', '主机托管、安装包下载加速'],
        ['retention', '账户存续期间；注销后 30 日内删除或匿名化', '注销后 30 日内删除或匿名化，本表另有规定的除外。云端插件服务器上的文件和对话，注销时暂不会一并删除，可以先在插件里删除或向我们提出删除请求'],
        ['third-parties', '下载安装包时的网络请求信息', '改从 GitHub 下载时的网络请求信息；你选择连接 GitHub 时，仓库地址、文件路径、访问令牌和当次调用内容中该功能所需的部分'],
        ['third-parties', '托管安装包与开源代码', '国内下载源读不到安装包清单，或更新源连不上、下载过慢时，提供安装包和更新文件；提供你选择的 GitHub 功能'],
        ['third-parties', '隔离实例（设了 AWD_HOME 等）不检查更新。', '隔离实例（设了 AWD_HOME 等）不检查更新。更新包从官网下载过慢时，也会改从 GitHub 下载。组件包先从官网下载，失败时改从国际站 [[web.intl]] 下载；请求只取文件，对方会看到你的 IP 地址和请求时间。'],
        ['cross-border', '你从网站下载桌面端安装包时，请求指向位于美国的 GitHub, Inc.；', '你从网站下载桌面端安装包，通常经阿里云 CDN；只有读不到安装包清单时，请求才转到位于美国的 GitHub, Inc.；'],
        ['cross-border', '官网更新源连不上时，桌面应用会改从位于美国的 GitHub, Inc. 获取同一份签名更新文件；', '官网更新源连不上或下载过慢时，桌面应用会改从位于美国的 GitHub, Inc. 获取同一份签名更新文件；'],
        ['cross-border', '安装包仍由 GitHub 分发。', '安装包通常经阿里云 CDN 分发。'],
        ['collect', '访问时间、请求路径、状态码、IP 地址', '访问时间、请求路径、状态码、IP 地址、传输字节数；服务器运行日志，2026 年 12 月 24 日以前的可能含有部分提问、AI 回答和对话标题，见第八条；网站错误日志，在「AI 帮写 Skill」的结果未通过校验或中途中断时，含回答开头最多 200 个字。你在手机端或 Office/WPS 插件中注册或登录、索取验证码、获取图片验证码或重置密码时，请求由我们的云端服务器转交官网，并可能附上你的 IP 地址，官网只用它限制尝试和发送次数、防止滥用。'],
        ['retention', '删除云端会话不反向删除桌面副本。', '删除云端会话不反向删除桌面副本。删除会话不会同时删除 2026 年 12 月 24 日以前写入服务器运行日志的提问、AI 回答和对话标题；这部分按本条“服务器日志”行处理。'],
        ['retention', '参考材料的原始转发载荷不写应用日志，', '参考材料的原始转发载荷不写应用日志；提问和 AI 回答曾写入，其中可能引用参考材料，见本条“服务器日志”行。'],
        ['retention', '6 个月（《网络安全法》第二十一条要求不少于 6 个月）', '运行日志和错误日志保存 28 天，访问日志保存 184 天。2026 年 12 月 24 日以前写入服务器运行日志的提问、AI 回答、对话标题等文字，限制访问，核查结束后清除，依法须继续保留的除外。'],
        ['collect', '**关于遥测：**', '**关于桌面端遥测：**'],
        ['collect', '因此我们无法从遥测数据反查到具体的人。', '因此单凭桌面端遥测数据，我们无法识别具体的人。你发送反馈时会附带同一安装标识；反馈内容能识别你的，两者有可能对应。'],
        ['highlights', '**桌面端遥测是匿名的**', '**桌面端遥测不含账户信息**'],
        ['use', '基于匿名遥测的聚合统计', '基于桌面端遥测和云端每日合计的聚合统计'],
        ['retention', '匿名遥测', '桌面端遥测'],
        ['security', '访问控制：生产环境的运维权限限于必要人员；', '访问控制：生产访问权限须按具体运维、开发或技术支持任务核定人员、范围及期限，并在任务结束或不再需要时撤销；'],
    ],
    en: [
        ['collect', 'Username, email, password, display name, bio (optional)', 'Username, phone number, email, password, display name, bio (optional)'],
        ['collect', 'Create and identify your account, account recovery, public profile', 'Create and identify your account, receive verification codes, account recovery, public profile'],
        ['highlights', 'Beijing access does not mean all inference occurs in mainland China. Processing follows the selected model\'s deployment information; China Elastic Zone models may process data outside mainland China.', 'Platform AI models fall into two groups. Group 1 is processed only in mainland China. Group 2 may be processed outside mainland China and is used only after your separate consent. For who processes each model, and where, see the [Platform AI models and recipients](/en/legal/ai-models) list.'],
        ['third-parties', 'Model Studio and inference providers apply their own retention, training and processing-location policies; our gateway rules do not promise third-party zero retention. Model deployment information: https://help.aliyun.com/zh/model-studio/beijing-access-information', 'Alibaba Cloud Model Studio and the companies running the models have their own retention and training rules; our gateway rules do not promise third-party zero retention. For who processes each model, and where, see the [Platform AI models and recipients](/en/legal/ai-models) list.'],
        ['third-parties', 'Beijing access; actual processing follows model deployment and may occur outside mainland China', 'Group 1 models: mainland China. Group 2 models: possibly outside mainland China, see the list'],
        ['third-parties', 'Beijing access does not mean all inference occurs in mainland China. Processing follows the selected model\'s deployment information; China Elastic Zone models may process data outside mainland China.', 'Models fall into two groups with different places of processing; see clause 7.'],
        ['cross-border', 'Beijing access does not mean all inference occurs in mainland China. Processing follows the selected model\'s deployment information; China Elastic Zone models may process data outside mainland China.', 'When you use a Group 2 model after giving separate consent, your current question, necessary conversation history, file excerpts and images may be processed outside mainland China. There are two kinds of recipient: Alibaba Cloud, which states that such models run across Beijing, Hong Kong (China) and Singapore; and companies that run their own models, which have not confirmed the place, so we treat it as possibly outside mainland China. For the models, companies, places and contact details, see the [Platform AI models and recipients](/en/legal/ai-models) list;'],
        ['cross-border', 'Consult the actual model\'s deployment information for processing locations.', 'For platform AI, the list states where each model is processed.'],
        ['cross-border', 'You may withdraw that consent at any time; we will then stop the corresponding transfer, though the related features will no longer work.', 'You may withdraw that consent at any time; we will then stop the corresponding transfer. For platform AI, Group 2 models stop working and Group 1 models remain available. Desktop versions before 0.99.0 cannot separate the groups, so there platform AI stops altogether.'],
        ['highlights', 'Only meeting audio is held briefly on our side, and it is deleted once transcription finishes.', 'Meeting audio is held briefly on our side and deleted once the transcript has been fetched; audio whose transcript is not fetched is cleared automatically. Results returned by text recognition, web search, company information, securities data and legal-regulation search are kept briefly so that a dropped connection can be retried, and are cleared automatically within minutes.'],
        ['collect', 'plus one ledger entry containing no content (service, quantity, amount, timestamp)', 'and billing information (service, quantity, amount and timestamp); returned content from text recognition, web search, company information, securities data and legal-regulation search is separately kept briefly in the database only to retry after a dropped connection and is cleared automatically within minutes.'],
        ['not-collect', 'Apart from meeting audio held briefly, we retain none of it (see clauses 6 and 8);', 'Meeting audio is held temporarily under clause 8; returned content from text recognition, web search, company information, securities data and legal-regulation search is separately kept briefly in the database only to retry after a dropped connection and is cleared automatically within minutes (see clauses 6 and 8);'],
        ['third-parties', 'We do not log, store or train on what we relay; the sole exception is meeting audio, which is held briefly in our object storage so the transcription service can read it and is deleted once that finishes (see clause 8).', 'We do not use relayed content to train models; returned content from text recognition, web search, company information, securities data and legal-regulation search is separately kept briefly in the database only to retry after a dropped connection and is cleared automatically within minutes, while billing information is retained separately. Meeting audio is held briefly in our object storage so the transcription service can read it and is deleted once the transcript has been fetched; audio whose transcript is not fetched is cleared automatically (see clause 8).'],
        ['retention', 'Not retained. It passes through our servers only while that call is being made', 'Returned content from text recognition, web search, company information, securities data and legal-regulation search is kept briefly in the database only to retry after a dropped connection and is cleared automatically within minutes; billing information follows the separate retention period for “Orders, ledger and invoicing records” in this clause.'],
        ['highlights', 'Overseas website access still uses a Singapore cache node.', 'When you visit this site from outside mainland China, requests connect directly to our servers in Beijing.'],
        ['third-parties', 'Mainland China + Singapore node', 'Mainland China'],
        ['third-parties', 'Overseas website access still uses a Singapore cache node.', 'When you visit this site from outside mainland China, requests connect directly to our servers in Beijing.'],
        ['cross-border', ' Overseas website access still uses a Singapore cache node.', ''],
        ['cross-border', 'Visitors outside mainland China are served by a cache node in Singapore, which fetches from the origin server in Beijing.', ''],
        ['cross-border', 'The four cases listed above are the complete set of transfers.', 'This clause lists the six cross-border transfer scenarios above.'],
        ['collect', 'Call the vendor on your behalf and meter the usage', 'Call the vendor on your behalf, meter and bill usage, and briefly retain returned content from the five services above for retries after a dropped connection'],
        ['retention', 'Content relayed for platform-sourced calls', 'Brief retry cache of returned service content'],
        ['retention', 'Deleted by the program as soon as transcription finishes or the task fails; a 24-hour lifecycle rule on the object storage clears anything missed.', 'When your computer requests the transcript or the task-failure result, the program deletes the audio. If neither is fetched, the cleanup job deletes the audio after the four-hour pre-charge hold expires. Audio whose transcript is not fetched is cleared automatically, with an expiry rule on the storage as a backstop, normally within 72 hours.'],
        ['security', 'If personal information is leaked, altered or lost in a way that may harm you, we will take remedial action immediately and notify you and the competent authorities as the law requires.', 'If personal information is or may have been leaked, altered or lost, we will immediately take remedial measures and notify the authorities responsible for personal information protection and the individuals concerned as required by law; where measures can effectively prevent harm and the law permits us not to notify individuals, that exception applies.'],
        ['summaryLead', 'Desktop documents, projects and work history stay on your device; necessary content leaves it through our servers only when you use online features such as platform AI or the Office/WPS add-in.', 'Desktop documents, projects and work records stay on your device by default. After sign-in, catalogue information including project names and types, and the computer name, is uploaded automatically, with no switch currently available to turn off that upload. Other online features are handled as described for each.'],
        ['highlights', 'Desktop documents, projects and work history stay on your device.', 'Desktop documents, projects and work records stay on your device by default. After sign-in, catalogue information including project names and types, and the computer name, is uploaded automatically, with no switch currently available to turn off that upload. Other online features are handled as described for each.'],
        ['not-collect', 'The document and AI-conversation statements below concern local desktop use. The Office/WPS add-in processes documents and conversations through our hosted backend, as explained in clauses 6 and 8. Otherwise, we do not actively collect the following:', 'The document and AI-conversation statements below concern purely local use. After sign-in, project-catalogue information and the computer name are uploaded automatically, with no switch currently available to turn off that upload. Other online features are handled as described for each. Otherwise, we do not actively collect the following:'],
        ['not-collect', 'Your documents, case files or project files and their contents — the desktop application is local-first and these stay on your device.', 'Your documents, case files, project files and their contents stay on your device by default; when you use the online features above, the relevant content and records are sent, retained and deleted under the respective feature descriptions.'],
        ['not-collect', 'Add-in conversation retention and deletion follow clauses 6 and 8.', 'Add-in conversation retention and deletion follow clauses 6 and 8. This does not apply to logs attached to feedback, which may include recent AI answers.'],
        ['third-parties', 'Hosting and network acceleration', 'Hosting and faster downloads of installation packages'],
        ['retention', 'While the account exists; deleted or anonymised within 30 days of closure', 'deleted or anonymised within 30 days after account closure, except as otherwise stated in this table. Files and conversations on the cloud plugin server are not yet deleted when you close your account; you can delete them in the add-in first or ask us to delete them'],
        ['third-parties', 'Network request data when downloading installers', 'Network request data when files are downloaded from GitHub instead; when you choose to connect to GitHub, whichever of the repository address, file paths, access token and content of that call the feature needs'],
        ['third-parties', 'Host installers and open-source code', 'Provide installers when the mainland installer list cannot be read, and update files when our update source cannot be reached or is too slow; provide the GitHub features you choose'],
        ['third-parties', 'Clean builds use only the update source stamped into the installer, and isolated instances (for example with AWD_HOME set) do not check for updates.', 'Clean builds use only the update source stamped into the installer, and isolated instances (for example with AWD_HOME set) do not check for updates. Update packages are also downloaded from GitHub if our site is too slow. Component packages are downloaded from our site first and, if that fails, from the international site [[web.intl]]; the request only fetches files, and the other side sees your IP address and the time of the request.'],
        ['cross-border', 'Downloading a desktop installer sends your request to GitHub, Inc. in the United States;', 'Desktop installers downloaded from the website normally come through Alibaba Cloud CDN; only if the installer list cannot be read does your request go to GitHub, Inc. in the United States;'],
        ['cross-border', 'When our update source cannot be reached, the desktop app fetches the same signed update files from GitHub, Inc. in the United States;', 'When our update source cannot be reached or is too slow, the desktop app fetches the same signed update files from GitHub, Inc. in the United States;'],
        ['cross-border', 'Installers remain distributed through GitHub.', 'Installers are normally distributed through Alibaba Cloud CDN.'],
        ['collect', 'Timestamp, request path, status code, IP address', 'Timestamp, request path, status code, IP address, bytes transferred; server operating logs, which before 24 December 2026 may contain some questions, AI answers and conversation titles, see clause 8; the website error log, which contains up to the first 200 characters of the answer when an "AI-assisted Skill drafting" result fails validation or is interrupted. When you sign up or sign in, request a verification code or an image challenge, or reset your password in the mobile app or the Office/WPS add-in, our cloud server passes the request to our website and may include your IP address, which the website uses only to limit attempts and how often codes are sent, and to prevent abuse.'],
        ['retention', 'this is not a promise of retrospective erasure of every copy.', 'this is not a promise of retrospective erasure of every copy. Raw forwarded payloads of reference material are not written to application logs. Questions and AI answers were, and may quote reference material; see the “Server logs” row in this clause. Deleting a conversation does not remove questions, AI answers and conversation titles written to server operating logs before 24 December 2026; these follow the “Server logs” row in this clause.'],
        ['retention', '6 months (Article 21 of the Cybersecurity Law requires no less than 6 months)', 'Running and error logs are kept for 28 days and access logs for 184 days. Questions, AI answers, conversation titles and similar text written to server operating logs before 24 December 2026 are kept under restricted access and will be deleted once the review is complete, unless the law requires them to be kept longer.'],
        ['collect', '**About telemetry:**', '**About desktop telemetry:**'],
        ['collect', ', so we cannot trace telemetry back to a person.', ', so desktop telemetry alone does not let us identify a person. Feedback you send carries the same install identifier; if the feedback identifies you, the two could be matched.'],
        ['highlights', '**Desktop telemetry is anonymous**', '**Desktop telemetry carries no account information**'],
        ['use', 'aggregate statistics from anonymous telemetry', 'aggregate statistics from desktop telemetry and cloud daily totals'],
        ['retention', 'Anonymous telemetry', 'Desktop telemetry'],
        ['security', 'Access control: production access is limited to those who need it;', 'Access control: production access must be assigned to specified personnel, with its scope and duration set for the relevant operations, development or technical-support task, and withdrawn when the task ends or access is no longer needed;'],
    ],
}, 'zh');

/** 国内站服务条款要改的几句：[现行文字, 新文字]，本地优先、第三方服务和开头提示各一句。生效日与隐私政策相同。 */
export const CN_TERMS_CHANGES: Partial<Record<Locale, [string, string][]>> = {
    zh: [
        ['桌面端软件采用本地优先设计：你的文档、项目与工作记录默认保存在你自己的设备上，我们不上传、不留存、不访问。',
        '桌面端软件采用本地优先设计：你的文档、项目与工作记录默认保存在你自己的设备上；除登录后自动上传的项目目录信息和电脑名称，以及使用联网或云端功能、发送反馈时按隐私政策处理的内容外，我们不上传、不留存、不访问。'],
        ['OpenRouter 转发模型调用', '阿里云百炼及其接入的模型公司处理模型调用'],
        ['使用平台 AI 通道时，你输入的内容会被发送至境外的模型服务商处理。', '使用平台 AI 通道时，你输入的内容会发送给模型服务商处理；使用第二类模型时，可能在中国内地以外处理（见《隐私政策》第七条）。'],
    ],
    en: [
        ['The desktop application is local-first: your documents, projects and work history stay on your own device by default. We do not upload, retain or access them.',
        'The desktop application is local-first: your documents, projects and work records are stored on your own device by default. Except for project-catalogue information and the computer name uploaded automatically after sign-in, and content handled under the Privacy Policy when you use online or cloud features or send feedback, we do not upload, retain or access them.'],
        ['OpenRouter for model routing', 'Alibaba Cloud Model Studio and the model companies connected to it for AI processing'],
        ['When you use the platform AI channel, your input is transmitted to a model provider outside mainland China.', 'When you use the platform AI channel, your input is sent to a model provider; with Group 2 models it may be processed outside mainland China (see clause 7 of the Privacy Policy).'],
    ],
};

export function withCnTerms(doc: LegalDocument, lang: Locale): LegalDocument {
    const changes = CN_TERMS_CHANGES[lang];
    if (SITE_ID !== 'cn' || !changes) return doc;
    const change = (text: string) => changes.reduce((t, [from, to]) => t.replace(from, () => to), text);
    return {
        ...doc,
        effectiveLabel: doc.effectiveLabel.replace(SITE_LEGAL_EFFECTIVE_DATE, CN_PRIVACY_NEW_DATE),
        highlights: doc.highlights.map(change),
        sections: doc.sections.map(section => ({ ...section, blocks: section.blocks.map(b => 'text' in b ? { ...b, text: change(b.text) } : b) })),
    };
}

/** 国内站常见问题「对话还会保存在别的地方吗」的答案。 */
export const CN_FAQ_RETENTION: Partial<Record<Locale, string>> = {
    zh: '桌面端的对话保存在你自己的电脑上，不会存到我们的服务器；使用平台 AI 时，对话内容会经我们的服务器转发给模型服务商。桌面端的日志也留在本机，只有你发送反馈时才会附上，其中可能含有最近的 AI 回答。以上只说桌面端。下列云端功能会把对话内容保存在服务器上：云端 Office/WPS 插件（提问和回答）、官网「AI 帮写 Skill」（整段对话）、手机端的云端个人助理（提问和回答），以及团队共享记忆（你存入的内容）。网页版的对话和文件保存在你的浏览器里，不存到我们的服务器；使用 AI 时，内容经我们的服务器转发给模型服务商，服务器只留不含正文的计费记录；注销账户不会清除浏览器里的内容，请自行清除。2026 年 12 月 24 日以前，Office 插件和接口调用的部分提问、AI 回答和对话标题还曾写入服务器日志，当日起已停止；已记下的尚未删除，按日志期限删除（因必要核查暂时保留的除外）。仍有少数情形会写入，将陆续停止，详见隐私政策的更正说明。使用联网检索、文字识别等服务时，返回结果只为断网重试短时保存，几分钟内自动清空。详见隐私政策。\n\n模型服务商是否保留请求、在哪里处理，各模型不同，见《平台 AI 模型与接收方名单》。使用百炼不等于零数据留存。',
    en: 'Desktop conversations are kept on your own computer and are not stored on our servers. When you use the platform AI, what you send passes through our servers to the model provider. Desktop logs stay on your computer too, and are attached only when you send feedback; they may include recent AI answers. This describes the desktop app only. The following cloud features store conversation content on our servers: the cloud Office/WPS add-in (questions and answers), "AI-assisted Skill drafting" on the website (whole conversations), the cloud personal assistant on your phone (questions and answers) and shared team memory (what you save to it). The web version keeps your conversations and files in your browser, not on our servers; when you use AI there, the content passes through our servers to the model provider and we keep only billing records without the content; closing your account does not clear what is in your browser, so please clear it yourself. Before 24 December 2026, some questions, AI answers and conversation titles from the Office add-in and API calls were also written to server logs; this stopped on that date. Entries already recorded have not been deleted and will be deleted under the log retention periods, except those kept temporarily for a necessary review. A few cases are still recorded and will be stopped one by one; see the corrections in the Privacy Policy. When you use online search, text recognition and similar services, the results are kept briefly only to retry after a dropped connection and are cleared automatically within minutes. See the Privacy Policy for details.\n\nWhether a provider keeps requests, and where it processes them, differs by model; see the Platform AI models and recipients list. Using Model Studio does not mean zero retention.',
};

/** 国内站常见问题「案件文件和聊天记录存在哪里」里的一句：[原文字, 新文字]。 */
export const CN_FAQ_LOCAL: Partial<Record<Locale, [string, string]>> = {
    zh: ['这些文件不会存到我们的服务器上。', '这些文件不会存到我们的服务器上，但有几种例外：登录后会自动上传项目名称、类型和电脑名称；发送反馈时会附上日志末尾一段；你使用云端功能时，相应内容会按隐私政策经过或保存在服务器上。'],
    en: ['None of this is stored on our servers.', 'None of this is stored on our servers, with a few exceptions: after sign-in, project names and types and the computer name are uploaded automatically; the end of the log is attached when you send feedback; and when you use cloud features, the content involved passes through or is stored on our servers as described in the Privacy Policy.'],
};

/** 国内站常见问题「会拿我的案件材料训练模型吗」里的两处：[原文字, 新文字]。 */
export const CN_FAQ_TRAINING: Partial<Record<Locale, [string, string][]>> = brandTexts({
    zh: [
        ['不会。[[brand]] 调用的是现成的大模型', '我们不会。[[brand]] 调用的是现成的大模型'],
        ['国内版平台模型请求经 [[brand]] 服务器转发至阿里云百炼；国际版使用 OpenRouter。模型服务商按各自的隐私政策处理请求，具体处理地域以所选模型的服务说明为准。', '平台 AI 的请求经 [[brand]] 服务器转发至阿里云百炼。阿里云说明不会用你的数据训练模型；MiniMax 公布的隐私政策写明，去标识化后的输入和输出可能用于训练。一部分模型可能在中国内地以外处理，使用前会单独征得你同意。各模型的情况见《平台 AI 模型与接收方名单》。'],
    ],
    en: [
        ['No. [[brand]] uses existing AI models', 'We do not. [[brand]] uses existing AI models'],
        ['On the mainland China site, platform AI requests pass through [[brand]] servers to Alibaba Cloud Model Studio (Bailian); on the international sites, platform AI uses OpenRouter. Each service handles requests under its own privacy policy and model-specific processing-region terms.', 'Platform AI requests pass through [[brand]] servers to Alibaba Cloud Model Studio (Bailian). Alibaba Cloud states that it does not train models on your data; MiniMax\'s published privacy policy says that de-identified input and output may be used for training. Some models may be processed outside mainland China, and we ask for your separate consent before using them. For each model, see the Platform AI models and recipients list.'],
    ],
}, 'zh');

/** 国内站常见问题这三条在各语言里的改动；中英文在上面，其他语言在 content/faq/mainland/changes.json。 */
export interface CnFaq { training: [string, string][]; local: [string, string]; retention: string; list: string }

export function cnFaq(lang: Locale): CnFaq {
    const own = CN_FAQ_TRAINING[lang], local = CN_FAQ_LOCAL[lang], retention = CN_FAQ_RETENTION[lang];
    if (own && local && retention) return { training: own, local, retention, list: aiModels(lang).title };
    return brandTexts((faqChanges as unknown as Record<string, CnFaq>)[lang], lang);
}

interface CnAdded {
    /** 第二条收集表末尾加的行。 */
    collect: string[][];
    /** 第二条末尾、第六条「手机查看与处理交办回报」之前各加一段。 */
    catalogue: string;
    /** 第二条「关于桌面端遥测」后加的一段。 */
    cloudUsage: string;
    /** 第八条保存期限表末尾加的行。 */
    retention: [string, string][];
    /** 第六条接收方表：在这一行之后加的行。表中最后六行须是平台代采的供应商。 */
    recipients: Record<string, string[][]>;
    /** 接收方表后加的一段。 */
    afterRecipients: string;
    /** 第七条出境情形列表末尾加的几项。 */
    transfers: string[];
    /** 该列表后加的一段。 */
    afterTransfers: string;
}

/** 现行版本没有对应文字的内容：产品反馈、项目目录、出境同意记录。 */
export const CN_ADDED: Partial<Record<Locale, CnAdded>> = brandTexts({
    zh: {
        collect: [
            ['产品反馈', '你填写的正文、选择附上的文件、截图或语音、软件版本与安装标识；发送时随附运行环境、所在页面等诊断信息、最近的界面报错及桌面端日志末尾，日志可能含有最近的 AI 回答。', '定位问题、修复问题、给你回复。我们可能用 AI 协助归类和概括反馈。交给 AI 之前，程序会去掉日志、附件和安装标识，并遮盖识别到的邮箱、电话、证件号码、网址和文件路径。姓名、公司名称和案情无法可靠遮盖，可能随反馈文字一并交给 AI，请不要在反馈中填写。AI 写出概括后，程序会去除其中识别到的人名、公司名称和案情，但不能保证没有遗漏。AI 内容举报、来自国际站或来源不明的反馈，以及【启用日】当天及以前提交的反馈，不交给 AI，由人工查看。', '你的同意'],
            ['出境单独同意的记录', '账户编号、每次同意或撤回的内容和时间、告知版本及记录来源', '证明依法取得同意', '履行法定义务（证明已依法取得同意）'],
        ],
        catalogue: '登录后，桌面端会自动将项目名称、类型、标识及目录关联信息和电脑名称上传到所用站点的服务器，供手机读取、选择项目并识别对应电脑；目前没有关闭这项上传的开关。该目录不含项目文件正文，其保存和删除按项目目录规则办理。',
        cloudUsage: '**关于云端使用记录：** 你使用云端功能（如 Office/WPS 插件、网页版和云端个人助理）时，我们的服务器会记录使用情况：时间，功能和操作名称，所用的 AI 服务商、模型、工具、Skill 和插件，是否成功，耗时，次数和 token 用量等数字，软件版本，法律事务类型（按所用 Skill 判断，或由 AI 按会话的第一条提问判断），以及由会话编号换算的代码；不含账户编号、提问和回答的原文或文件名。该代码结合我们持有的会话记录，有可能对应到你的账户，因此这些明细不是匿名信息。明细用于排查故障、保障功能正常运行，为履行合同所必需，保存 90 天后删除，注销账户不会使其提前删除，但依法应提前删除的除外；每日合计不含该代码和账户信息，用于了解功能使用情况和改进产品，保存 24 个月。',
        retention: [
            ['产品反馈（含随附日志）', '自提交之日起 24 个月，或直至所报告的问题关闭且对你的回复已发出（以较晚者为准）；你可随时要求提前删除。交给阿里云百炼归类的反馈内容，由其按法律法规和自身规则留存，具体期限未公布；其公开说明表示不会将数据用于模型训练。收件箱连不上时，「提交需求」表单的内容和联系方式先存在网站服务器的备用文件中，按本行同一期限保存和删除。'],
            ['项目目录', '登录后，桌面端会自动将项目名称、类型、标识及目录关联信息和电脑名称上传到所用站点的服务器，供手机读取、选择项目并识别对应电脑；目前没有关闭这项上传的开关。该清单不含项目文件正文，不随手机媒体取件删除，也不适用媒体中转30天期限，目前没有定时到期清理。电脑删除项目并将删除请求同步到服务器后，移除对应目录项；账户注销另按账户删除规则处理，依法提出的删除请求也不以先在电脑删除项目为唯一条件。'],
            ['出境单独同意的记录（账户编号、每次同意或撤回的内容和时间、告知版本及记录来源）', '注销后保留 3 年，用于证明依法取得同意，期满删除'],
        ],
        recipients: {
            '阿里云百炼及实际模型供应商': [['阿里云百炼（受我们委托处理）', '去掉日志、附件和安装标识，并遮盖识别到的邮箱、电话、证件号码、网址和文件路径后的反馈文字及语音转写（可能仍含姓名、公司名称和案情），软件版本、平台和所在页面', '协助归类和概括产品反馈', '北京']],
            'GitHub, Inc.': [['国际站服务器（[[web.intl]]）', '下载组件包时的 IP 地址和请求时间', '官网下载失败时提供组件包', '新加坡'], ['阿里云（短信服务）', '手机号和验证码', '发送注册、登录、找回密码和绑定手机号的验证码', '中国境内'], ['阿里云（邮件推送）', '邮箱地址与邮件内容（评论和回复通知含评论全文，帖子通知另含标题；插件、资源包审核通知含名称和驳回原因）', '发送验证码和通知；评论通知发给帖子作者或主页主人以及被回复的人，审核结果发给提交人', '中国境内']],
        },
        afterRecipients: '反馈归类所用模型为阿里云百炼北京接入点提供的模型；按阿里云公布的说明，该模型在中国内地完成推理。',
        transfers: [
            '你主动使用下列功能时，会连接位于美国的 GitHub, Inc.：粘贴 GitHub 链接安装能力包（发送仓库地址）；在 Office/WPS 插件中关联 GitHub 仓库（由我们的服务器发送你提供的访问令牌、仓库地址、分支和文件路径）；在外部连接中选用 GitHub（发送你的访问令牌和当次调用内容）；',
            '你在桌面端启用 Tavily、Notion 或 CourtListener 外部连接时，你的密钥或授权令牌、AI 填写的查询和内容（可能含有对话或文件文字）及 IP 地址，会从你的电脑直接发送给美国的 AlphaAI Technologies Inc.（Tavily）、Notion Labs, Inc. 或 Free Law Project（CourtListener）；这些连接默认关闭；',
            '桌面应用下载组件包，官网失败时，改从位于新加坡的国际站 [[web.intl]] 下载；请求只取文件，对方会看到你的 IP 地址和请求时间。',
        ],
        afterTransfers: '**平台 AI 的两类模型。** 第一类是阿里云书面确认只在中国内地推理的模型，其余都是第二类，没有确认处理地点的也归入第二类。',
    },
    en: {
        collect: [
            ['Product feedback', 'The text you write, any files, screenshots or voice recordings you choose to attach, app version and installation identifier; sent with them are diagnostics such as runtime environment and current page, recent interface errors, and the end of the desktop log, which may include recent AI answers.', 'Diagnose the problem, fix it, and reply to you. We may use AI to help classify and summarise feedback. Before anything is passed to the AI, a program removes logs, attachments and the installation identifier, and masks the email addresses, phone numbers, ID numbers, URLs and file paths it detects. Personal names, company names and case facts cannot be reliably masked and may be passed to the AI with the feedback text, so please do not include them. After the AI writes the summary, a program removes the personal names, company names and case facts it detects in it, but cannot guarantee that none are missed. Reports about AI content, feedback from the international site or of unknown origin, and feedback submitted on or before 【start date】 are not passed to AI; people read them.', 'Your consent'],
            ['Records of separate consent to cross-border transfer', 'Account ID, each consent or withdrawal and its time, notice version and how it was recorded', 'Show that consent was lawfully obtained', 'Compliance with a legal obligation (to show that consent was lawfully obtained)'],
        ],
        catalogue: 'After you sign in, the desktop app automatically uploads project names, types, identifiers, catalogue associations and the computer name to the servers of the site you use, so the phone can list and select projects and identify the corresponding computer; there is currently no switch to turn off this upload. The catalogue does not contain project-file contents, and its retention and deletion follow the project-catalogue rules.',
        cloudUsage: '**About cloud usage records:** When you use cloud features (such as the Office/WPS add-in, the web version and the cloud personal assistant), our servers record how they are used: the time; the feature and action name; the AI provider, model, tool, Skill and plugin used; whether it succeeded; how long it took; figures such as counts and token usage; the software version; the type of legal matter (taken from the Skill used, or determined by AI from the first question in the conversation); and a code derived from the conversation identifier. These records do not contain your account ID, the text of your questions or answers, or file names. Combined with the conversation records we hold, the code could be matched to your account, so these detailed records are not anonymous. We use detailed records to diagnose faults and keep features working, which is necessary to perform the contract, and delete them after 90 days; closing your account does not delete them sooner, except where the law requires earlier deletion. Daily totals contain neither the code nor account information; we use them to understand how features are used and to improve the product, and keep them for 24 months.',
        retention: [
            ['Product feedback (including attached logs)', '24 months from submission, or until the reported issue is closed and any reply to you is sent, whichever is later; you may ask us to delete it earlier at any time. Feedback content passed to Alibaba Cloud Bailian for classification is kept by it as required by law and under its own rules; it has not published a specific period. Its public statement says the data is not used to train models. If the feedback inbox cannot be reached, the content and contact details from the "Request a feature" form are first kept in a fallback file on the website server, for the same period as this row, then deleted.'],
            ['Project catalogue', 'After you sign in, the desktop app automatically uploads project names, types, identifiers, catalogue associations and the computer name to the servers of the site you use, so the phone can list and select projects and identify the corresponding computer; there is currently no switch to turn off this upload. The catalogue does not contain the project-file contents, is not deleted when phone media is collected, is outside the 30-day media-relay period and currently has no scheduled expiry. The corresponding catalogue entry is removed after the computer deletes the project and synchronises that deletion with the server; account closure follows the account-deletion rules, and a lawful erasure request is not conditional solely on first deleting the project on the computer.'],
            ['Records of separate consent to cross-border transfer (account ID, each consent or withdrawal and its time, notice version and how it was recorded)', 'Kept for 3 years after account closure to show that consent was lawfully obtained, then deleted'],
        ],
        recipients: {
            'Alibaba Cloud Model Studio and actual model providers': [['Alibaba Cloud Bailian (processing on our behalf)', 'Feedback text and voice transcript, after logs, attachments and the installation identifier are removed and detected email addresses, phone numbers, ID numbers, URLs and file paths are masked (may still contain personal names, company names and case facts); app version, platform and current page', 'Helping to classify and summarise product feedback', 'Beijing']],
            'GitHub, Inc.': [['International site servers ([[web.intl]])', 'IP address and request time when component packages are downloaded', 'Provide component packages when our mainland site fails', 'Singapore'], ['Alibaba Cloud (SMS)', 'Phone number and verification code', 'Send verification codes for registration, sign-in, password reset and linking a phone number', 'Mainland China'], ['Alibaba Cloud (Direct Mail)', 'Email address and message (comment and reply notices contain the full comment, and post notices also the title; plugin and resource-pack review notices contain the name and reason for rejection)', 'Send verification codes and notices; comment notices go to the post author or page owner and the person replied to, and review results to the submitter', 'Mainland China']],
        },
        afterRecipients: 'The model used to classify feedback is provided through the Beijing access point of Alibaba Cloud Bailian; according to information published by Alibaba Cloud, it runs in mainland China.',
        transfers: [
            'When you choose to use the following features, a connection is made to GitHub, Inc. in the United States: installing a capability pack from a pasted GitHub link (sends the repository address); linking a GitHub repository in the Office/WPS add-in (our server sends the access token you provide, the repository address, branch and file paths); using GitHub in external connections (sends your access token and the content of that call);',
            'When you enable the Tavily, Notion or CourtListener external connection in the desktop app, your key or authorisation token, the queries and content filled in by the AI (which may contain text from your conversations or files) and your IP address are sent directly from your computer to AlphaAI Technologies Inc. (Tavily), Notion Labs, Inc. or Free Law Project (CourtListener) in the United States; these connections are off by default;',
            'When the desktop app downloads component packages and our site fails, it downloads them from the international site [[web.intl]] in Singapore; the request only fetches files, and the other side sees your IP address and the time of the request.',
        ],
        afterTransfers: '**The two groups of platform AI models.** Group 1 consists of models that Alibaba Cloud has confirmed in writing run only in mainland China. All others are Group 2, including any whose place of processing is not confirmed.',
    },
}, 'zh');

export function withCnReturnedContent(doc: LegalDocument, lang: Locale): LegalDocument {
    const changes = RETURNED_CONTENT[lang], added = fillOpen(CN_ADDED[lang]);
    if (SITE_ID !== 'cn' || !changes || !added) return doc;
    const relayInbox = mobileAssistantPrivacy[lang].relayInbox;
    const change = (where: string, text: string) =>
        changes.reduce((t, [section, from, to]) => section === where ? t.replace(from, () => to) : t, text);
    return {
        ...doc,
        summaryLead: doc.summaryLead && change('summaryLead', doc.summaryLead),
        highlights: doc.highlights.map(h => change('highlights', h)),
        sections: doc.sections.map(section => {
            const of = (text: string) => change(section.id, text);
            const rows = section.id === 'collect' || section.id === 'retention' ? added[section.id] : [];
            const catalogue: LegalBlock = { type: 'p', text: added.catalogue };
            const cloudUsage: LegalBlock[] = section.id === 'collect' ? [{ type: 'p', text: added.cloudUsage }] : [];
            const recipient = (row: string[]) => [row, ...(section.id === 'third-parties' ? added.recipients[row[0]] ?? [] : [])];
            const afterTable: LegalBlock[] = section.id === 'third-parties' ? [{ type: 'p', text: added.afterRecipients }] : [];
            const transfers = section.id === 'cross-border' ? added.transfers : [];
            const afterList: LegalBlock[] = section.id === 'cross-border' ? [{ type: 'p', text: added.afterTransfers }] : [];
            const blocks = section.blocks.flatMap((block): LegalBlock[] =>
                block.type === 'table' ? [{ ...block, rows: [...block.rows.map(row => row.map(of)).flatMap(recipient), ...rows] }, ...afterTable]
                    : block.type === 'ul' ? [{ ...block, items: [...block.items.map(of).filter(Boolean), ...transfers] }, ...afterList]
                        : [...(section.id === 'third-parties' && block.text === relayInbox ? [catalogue] : []), { ...block, text: of(block.text) }, ...(block.type === 'callout' ? cloudUsage : [])]);
            return { ...section, blocks: section.id === 'collect' ? [...blocks, catalogue] : blocks };
        }),
    };
}

/** 手机隐私政策：第二条「项目与文件访问」加项目目录一句，第八条内容举报改一句。 */
const CN_MOBILE: Partial<Record<Locale, [string, string]>> = {
    zh: ['启用自动分类时，必要说明可能交由已配置的 AI 服务处理。', '举报内容由人工查看，不交给 AI 处理。'],
    en: ['They support investigation and, where automated triage is enabled, may be processed by configured AI services.', 'They support investigation, are read by people and are not passed to AI.'],
};

function withCnMobileContent<T extends { report: string }>(copy: T, lang: Locale): T {
    const add = CN_MOBILE[lang];
    if (SITE_ID !== 'cn' || !add) return copy;
    return { ...copy, report: copy.report.replace(add[0], () => add[1]) };
}

function cnMobileCatalogue(lang: Locale): string {
    return SITE_ID === 'cn' ? CN_ADDED[lang]?.catalogue ?? '' : '';
}

/** 手机隐私政策的新版。原文来自品牌文件夹，这里按整段换成新文字。 */
export function withCnMobile(doc: LegalDocument, lang: Locale): LegalDocument {
    const old = mobileAssistantPrivacy[lang], add = cnMobileCatalogue(lang);
    if (SITE_ID !== 'cn' || !add) return doc;
    const now = withCnMobileContent(withCnMobileRecords(old, lang), lang);
    const provider = (text: string) => text.replace('{provider}', old.providerCn);
    const changed = new Map((['retention', 'processing', 'relayAssistants', 'report'] as const).map(key => [provider(old[key]), provider(now[key])]));
    const [, revision] = doc.effectiveLabel.split(' · ');
    return {
        ...doc,
        effectiveLabel: `${now.effective} · ${revision}`,
        sections: doc.sections.map(section => ({
            ...section,
            blocks: section.blocks.map((block): LegalBlock => {
                if ('text' in block) return { ...block, text: changed.get(block.text) ?? block.text };
                if (section.id !== 'data' || block.type !== 'table') return block;
                // 「项目与文件访问」一行
                return { ...block, rows: block.rows.map((row, i) => i === 3 ? [row[0], row[1] + (lang === 'zh' ? add : ` ${add}`), ...row.slice(2)] : row) };
            }),
        })),
    };
}

if (SITE_ID === 'cn') requireFilled('国内站的新文字', fillOpen([RETURNED_CONTENT, CN_ADDED, CN_FAQ_RETENTION]));
