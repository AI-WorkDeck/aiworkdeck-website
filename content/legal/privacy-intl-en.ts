import dictionary from '@/dictionaries/en.json';
import { longDate } from '@/lib/long-date';
import { INTL_LAUNCH_DATE } from '@/lib/site-config';
import { previousTextsPath } from './previous-link';
import { fillOpen } from './open-values';
import { accessLogsFrom } from './previous-intl';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'en');

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import { hashNote, relayNote } from './records-intl';
import type { LegalDocument } from './types';

/**
 * 国际站（workdeck.ai）的隐私政策——英文版，本站的准据文本。
 *
 * 与境内版同构、同 section id。**`cross-border` 这个 id 不能改**：
 * `app/[lang]/skills/submit/SubmitForm.tsx` 有一个 `/legal/privacy#cross-border` 的锚点硬依赖。
 *
 * 法律框架换成 GDPR / UK GDPR / 香港 PDPO：法律依据、数据主体权利、国际传输、
 * 保留期限、向监管机构投诉的权利。主体信息一律从 siteConfig.legalEntity 插值。
 */

const E = siteConfig.legalEntity;
const MAINLAND = siteConfigOf('cn').legalEntity;

export const privacyIntlEn: LegalDocument = {
    eyebrow: 'Legal',
    title: 'Privacy Policy',
    effectiveLabel: `Effective ${SITE_PRIVACY_EFFECTIVE_DATE} · ${C.revision}`,
    summaryLead: 'Desktop documents, projects and work history stay on your own machine by default; content leaves it only when you choose to use online features such as AI or the Office/WPS add-in. We do not use your content to train models and we do not sell personal data.',
    intro: 'This policy describes processing by Zhen Shan Mei Grace Legacy US Limited for international-site visitors, new accounts and accounts that have validly changed contract; the original contracting parties remain responsible for earlier accounts that have not changed contract, as explained below. We suggest reading it in full; if you only want the gist, the summary below covers it.',
    highlightsTitle: 'The short version',
    highlights: [
        '**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.',
        '**The desktop application stores data locally by default.** Desktop documents, projects and work records stay on your device by default. After sign-in, catalogue information including project names and types, and the computer name, is uploaded automatically, with no switch currently available to turn off that upload. Document mirrors, file relay, cloud projects and other disclosed online features separately upload, retain and delete relevant content and records under their respective rules; see clauses 2, 6 and 8. The end of the desktop log is attached when you send feedback. We do not use your content to train models.',
        '**Cookies.** The site uses cookies only to keep you signed in and to remember your site and language. There are no analytics or advertising cookies; see clause 4.',
        '**Desktop usage statistics**: the international site does not currently accept usage statistics from the desktop application. A future version will ask you first and will send them only if you agree.',
        '**Your data may be processed outside the country you are in**, including in Singapore, the United States and mainland China; see clauses 6 and 7.',
        '**You can close your account from your account page.** Clause 8 explains what is deleted and what is kept after closure.',
        '**Your rights** — access, rectification, erasure, portability, restriction, objection, withdrawal of consent — are set out in clause 10. Use "Submit a request" on your account page; we respond within one month. You may also complain to the data protection authority where you live.',
        C.separateServices,
    ],
    tocTitle: 'Contents',
    sections: [
        {
            id: 'controller',
            title: '1. Who we are',
            blocks: [
                {
                    type: 'p',
                    text: C.controller,
                },
                {
                    type: 'p',
                    text: 'To exercise your rights, use "Submit a request" on your account page; if you cannot sign in or have no account, use "Submit a request" on the login page.',
                },
                {
                    type: 'p',
                    text: `This policy covers ${siteConfig.host}, the desktop application, the Office add-ins and related services.`,
                },
                {
                    type: 'callout',
                    text: C.separateServices,
                },
                {
                    type: 'p',
                    text: `For accounts registered before the switch, the previous contract remains in force until a valid change of contract, and the verified original contracting party remains responsible for account data. That party continues to run the website and support, and the US company does not take over these accounts. See [previously applicable texts](${previousTextsPath('en')}) for the original party. After a valid change, the US company processes the transferred data under this policy, while any records the previous company must lawfully retain remain subject to its respective duties.`,
                },
                {
                    type: 'p',
                    text: 'This policy exists in English and Chinese. In the event of any discrepancy, the English version prevails.',
                },
            ],
        },
        {
            id: 'collect',
            title: '2. What we collect, why, and on what legal basis',
            blocks: [
                {
                    type: 'p',
                    text: 'We collect on a "no more than needed" basis. The table sets out each category of personal data, what we use it for, and the legal basis we rely on under the GDPR and equivalent laws.',
                },
                {
                    type: 'table',
                    head: ['Context', 'Data', 'Purpose', 'Legal basis'],
                    rows: [
                        [
                            'Registration',
                            'Username, email, password, display name, bio (optional)',
                            'Create and identify your account, account recovery, public profile',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Staying signed in',
                            'Session token (in the awd_session cookie)',
                            'Maintain your session',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Password storage',
                            'Salted scrypt hash only',
                            'Verify your password',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Payments',
                            'Order number, Stripe payment identifier, amount, currency, tax status, country, payment status, timestamps',
                            'Take payment, calculate tax, reconcile, handle refunds and chargebacks',
                            'Payment processing is necessary for the contract. Later retention of necessary accounts and records for tax reviews and payment disputes relies on legitimate interests, subject to a balancing assessment. A legal-obligation basis under the EU GDPR must arise under applicable EU or Member State law; the UK GDPR must be assessed under the law applicable to it. A US legal requirement does not become such a basis merely by being stated in this policy.',
                        ],
                        [
                            'Wallet and transactions',
                            'Balance, ledger entries, purchases, entitlements, creator earnings',
                            'Accounting, entitlement checks, settlement',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Account keys',
                            'SHA-256 hash and prefix only; no plaintext retained',
                            'Authenticate the desktop application and Office add-ins',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'AI credit',
                            'Runtime key issued by the upstream model provider (stored encrypted), quota limit and usage totals',
                            'Provision and meter your AI credit',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Plaza submissions',
                            'The Skill or plugin you submit and your author identity',
                            'Review, publication, distribution, settlement',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Using AI, uploads, sharing or backup',
                            'The content you submit and the context the feature needs',
                            'Provide the feature you use',
                            'For data about you, performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Product feedback submitted by you',
                            'The text you write, any files, screenshots or voice recordings you choose to attach, app version and installation identifier; sent with them are diagnostics such as runtime environment and current page, recent interface errors, and the end of the desktop log, which may include recent AI answers',
                            'Diagnose the problem, fix it, and reply to you',
                            'Your consent, given by choosing to send it (Art. 6(1)(a))',
                        ],
                        [
                            'Desktop usage statistics',
                            'Random install identifier, date, app version and platform; usage counts by feature and by AI provider, model, tool, Skill and matter type; token usage, cost and active minutes. Detailed events must be turned on separately',
                            'Measure activity and feature use, diagnose crashes',
                            'Your consent (Art. 6(1)(a)). The international site does not accept them until a new version of the desktop application has asked for your consent; once given, you can switch them off at any time',
                        ],
                        [
                            'Server logs',
                            'IP address, access time, request URL (which may contain a username, device identifier, conversation identifier or order number), status code, response size, referring page and browser information; server operating logs, which before 24 December 2026 may contain some questions, AI answers and conversation titles, see clause 8; the website error log, which contains up to the first 200 characters of the answer when an "AI-assisted Skill drafting" result fails validation or is interrupted. When you sign up or sign in, request a verification code or an image challenge, or reset your password in the mobile app or the Office/WPS add-in, our cloud server passes the request to our website and may include your IP address, which the website uses only to limit attempts and how often codes are sent, and to prevent abuse.',
                            'Keep the service secure, mitigate attacks, diagnose faults',
                            'Our legitimate interest in operating a secure service (Art. 6(1)(f))',
                        ],
                        [
                            'Team/firm vault (Team Vault) sync',
                            'Markdown notes, attachments and file/folder names that members put in the team or firm vault; author account ID and time of every revision; folder locks',
                            'Sync the vault between team members, keep version history and allow reverting, enforce folder locks',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Collaboration usage statistics (optional)',
                            'Per member and day: active minutes, app starts, AI turns, AI tool calls, AI and manual edit counts, projects created, unassigned tasks; per project: minutes, AI turns and edits, with the project name only when the team shares project names (otherwise an anonymous code)',
                            'Let team or firm managers view collaboration usage statistics',
                            'Performance of a contract (Art. 6(1)(b))',
                        ],
                        [
                            'Records of agreement to change contract',
                            'Account ID, terms version, time of agreement, contracting company and how it was recorded',
                            'To show which company you contracted with and under which version of the terms',
                            'Our legitimate interest in evidencing the contract and handling disputes (Art. 6(1)(f))',
                        ],
                        [
                            'Requests you make through "Submit a request"',
                            'Request number, type, dates, status, account ID, email address, your description and our handling notes',
                            'To handle your request and show that it was handled lawfully',
                            'Compliance with a legal obligation (Art. 6(1)(c)); keeping the record after closure to show this, our legitimate interests (Art. 6(1)(f))',
                        ],
                    ],
                },
                {
                    type: 'callout',
                    text: '**About usage statistics:** The international site stopped collecting desktop usage statistics from the evening of 25 December 2026 (Beijing time), rather than only when this policy takes effect. The table above sets out what server logs record. A future version of the desktop application will first explain that we receive these statistics and why, and ask whether you want to turn them on. Once on, you can turn them off in settings at any time; nothing else about the product changes. We do not accept statistics accumulated before you make that choice. The statistics use a random install identifier, are not linked to your account and contain no document content.',
                },
                {
                    type: 'p',
                    text: '**About cloud usage records:** When you use cloud features (such as the Office/WPS add-in, the web version and the cloud personal assistant), our servers record how they are used: the time; the feature and action name; the AI provider, model, tool, Skill and plugin used; whether it succeeded; how long it took; figures such as counts and token usage; the software version; the type of legal matter (taken from the Skill used, or determined by AI from the first question in the conversation); and a code derived from the conversation identifier. These records do not contain your account ID, the text of your questions or answers, or file names. Combined with the conversation records we hold, the code could be matched to your account, so these detailed records are not anonymous. We delete detailed records after 90 days; closing your account does not delete them sooner, except where the law requires earlier deletion. Daily totals do not contain the code and are kept for 24 months. We use these records to diagnose faults, understand how features are used and improve the product, based on our legitimate interest in maintaining and improving the service (Art. 6(1)(f)).',
                },
                {
                    type: 'p',
                    text: '**Safety-check and tool-call records.** When you use the cloud personal assistant (the "personal assistant" in our mobile apps, which runs in our cloud and saves its conversations to your cloud account), we check questions and answers for content safety and keep check logs linked to your account: time, input or output stage, conversation and request identifiers, outcome, risk category, rule version, a hash of the text, a human-review ticket identifier where applicable, source IP address and port, and the client\'s User-Agent string. These check logs do not contain the text of your questions or answers. Questions or answers that match a rule are blocked automatically and referred for human review where needed. A blocked question is not answered; a blocked answer is not shown. Where human review is needed, the system automatically creates a ticket with the relevant check identifiers and results, and the reviewer, time, progress, findings, actions, evidence references and response; chat text is not automatically attached. For some tool calls executed through our servers (including calls from AI, MCP and plugin interfaces), we record the account, time, project identifier where applicable, tool name, plugin identifier where applicable, call source, access type, duration, whether the call succeeded and a hash of the parameters; these records do not contain the raw parameters, question text or file names. We use these records to keep the service secure and diagnose faults, based on our legitimate interest in operating a secure service (Art. 6(1)(f)).' + hashNote('en'),
                },
                {
                    type: 'p',
                    text: 'Where we rely on legitimate interests, the processing is limited to the purposes this policy states for it, and you may object at any time under clause 10.',
                },
                {
                    type: 'p',
                    text: 'You must provide the data needed to create and run an account. Data needed for other features is required only when you use them. Everything based on consent is optional.',
                },
            ],
        },
        {
            id: 'not-collect',
            title: '3. What we do not collect',
            blocks: [
                {
                    type: 'p',
                    text: 'The document and AI-conversation statements below concern local desktop use. The Office/WPS add-in processes documents and conversations through our hosted backend, as explained in clauses 6 and 8. Otherwise, we do not actively collect the following:',
                },
                {
                    type: 'ul',
                    items: [
                        'Your documents, case files or project files and their contents — these stay on your device by default, except for what you send when you use online features;',
                        'Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8. This does not apply to logs attached to feedback, which may include recent AI answers.',
                        'Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;',
                        'Government identifiers, payment card numbers (Stripe handles those and we never see them), location, contacts, call logs, messages or photo libraries (other than files you choose to upload);',
                        'Your browsing outside this service — we run no third-party analytics or advertising SDK, and we do not buy data about you from anyone.',
                    ],
                },
                {
                    type: 'p',
                    text: 'We do not use any of your content to train models, we do not sell personal data, and we do not carry out profiling or automated decision-making that produces legal or similarly significant effects for you.',
                },
            ],
        },
        {
            id: 'cookies',
            title: '4. Cookies',
            blocks: [
                { type: 'p', text: 'The site sets these cookies. You can block or delete them in your browser:' },
                {
                    type: 'table',
                    head: ['Name', 'Purpose', 'Attributes', 'Lifetime'],
                    rows: [
                        ['awd_session', 'Keeps you signed in', 'HttpOnly, SameSite=Lax, Secure', '30 days'],
                        ['awd_site', 'Remembers the site you choose', 'SameSite=Lax', '1 year'],
                        ['awd_lang', 'Remembers the language you choose', 'SameSite=Lax', '1 year'],
                    ],
                },
                {
                    type: 'p',
                    text: 'The site also keeps an unfinished Skill draft and a mark that you have installed the desktop application in your browser\'s local storage. Pages with human verification send your IP address and browser and device signals to Cloudflare, for verification and to improve its bot detection.',
                },
            ],
        },
        {
            id: 'use',
            title: '5. How we use it',
            blocks: [
                {
                    type: 'ul',
                    items: [
                        'Running the service: identifying accounts, checking entitlements, settling charges, delivering what you bought;',
                        'Security: spotting anomalous sign-ins and abuse, rate limiting, mitigating attacks, diagnosing faults;',
                        'Improving the product: aggregate data from usage statistics showing which features get used and where people drop off;',
                        'Handling your feedback: reading what you send, reproducing the problem, fixing it and replying to you;',
                        'Legal obligations: keeping the tax and accounting records the law requires;',
                        'Communicating with you: service changes, security incidents, changes to the terms.',
                    ],
                },
                {
                    type: 'p',
                    text: 'We do not use the data for anything else. If we ever need to, we will ask for your consent separately. We do not use personal data for targeted advertising or differential pricing, and we do not send marketing email unless you ask us to.',
                },
            ],
        },
        {
            id: 'third-parties',
            title: '6. Disclosure and third parties',
            blocks: [
                {
                    type: 'callout',
                    text: '**Recipients of add-in AI requests.** Official add-in requests reach the AI WorkDeck cloud backend, then **OpenRouter**, then the inference provider serving the selected model. Available model developers include DeepSeek, Z.ai, Moonshot AI, Alibaba/Qwen, Anthropic, Google, OpenAI and xAI. A model\'s developer and its inference host can differ depending on routing. Requests include the current question, necessary conversation history, the current document and references the user selects. OpenRouter and each inference provider have their own retention, training and processing-location policies; our transient processing rule does not promise third-party zero retention. See the OpenRouter provider list (https://openrouter.ai/providers/) and OpenRouter privacy policy (https://openrouter.ai/privacy/).',
                },
                {
                    type: 'p',
                    text: 'We do not provide your personal data to third parties except as follows.',
                },
                {
                    type: 'table',
                    head: ['Recipient', 'Data', 'Purpose', 'Location'],
                    rows: [
                        [
                            'Stripe',
                            'Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us',
                            'Take payment, calculate and collect tax, handle refunds and chargebacks',
                            'United States and other locations Stripe publishes',
                        ],
                        [
                            MAINLAND.nameEn,
                            'Data kept on the international site\'s servers and in its backups',
                            'Holds the server and backup storage accounts',
                            'Mainland China; the data is stored in Singapore',
                        ],
                        [
                            'Zhen Shan Mei Grace Legacy Limited (Hong Kong)',
                            'Files relayed through phone uploads',
                            'Holds the phone-upload storage account',
                            'Hong Kong; files stored in Singapore',
                        ],
                        [
                            'OpenRouter, Inc. and the actual inference provider for the selected model',
                            'Questions, documents and other content you send to the platform AI, and the AI answers, together with the quota key issued to you',
                            'Route model calls, meter usage',
                            'United States; the inference provider depends on the model',
                        ],
                        [
                            'GitHub, Inc.',
                            'Network request data when downloading installers',
                            'Host installers and open-source code',
                            'United States',
                        ],
                        [
                            'Alibaba Cloud',
                            'Data stored in the website, databases, backups and uploaded files',
                            'Hosting and storage',
                            'Singapore',
                        ],
                        [
                            'Resend',
                            'Email address and message (comment and reply notices contain the full comment, and post notices also the title; plugin and resource-pack review notices contain the name and reason for rejection)',
                            'Send verification codes and notices; comment notices go to the post author or page owner and the person replied to, and review results to the submitter',
                            'United States',
                        ],
                        [
                            'Beijing Gongfu (using Alibaba Cloud Direct Mail)',
                            'Recipient email address and message content, mainly verification codes and notices',
                            'Sending email to QQ, 163 and other mainland China mailboxes (email to other addresses still goes through Resend)',
                            'Mainland China',
                        ],
                        [
                            'Cloudflare',
                            'IP address, browser and device signals',
                            'Human verification',
                            'United States and its global network',
                        ],
                        [
                            'Bocha, Qichacha, Tushare, PKULaw',
                            'Search terms when you use search',
                            'Web, company, securities and legal search',
                            'Mainland China',
                        ],
                        [
                            'Alibaba Cloud OCR and Tingwu',
                            'Images or recordings you submit',
                            'Text recognition, transcription',
                            'Mainland China',
                        ],
                        [
                            'Google Play and its registered developer Zhen Shan Mei Grace Legacy Limited',
                            'Records of your store purchases',
                            'Handle store purchases',
                            'United States and Hong Kong',
                        ],
                        [
                            'Feedback inbox',
                            'Only the feedback you actively choose to send, with anything you attach to it',
                            'Diagnose and fix the problem you reported',
                            'Website feedback in mainland China; desktop feedback in Singapore, mainland China before version 0.93.0; all viewed by maintenance staff from mainland China',
                        ],
                    ],
                },
                {
                    type: 'callout',
                    text: '**Where AI content actually goes deserves a note.** The direct desktop connection described below does not apply to the Office/WPS add-in, which uses the hosted route set out in this clause. When you use the platform AI channel in the desktop application, your content goes **directly** from your machine to OpenRouter and never passes through our servers — we only issue the quota key and cannot see your conversations. This does not apply to logs attached when you send feedback, which may include recent AI answers. When you use the website\'s "AI-assisted Skill drafting", the brief you type is relayed to OpenRouter by our server. The content may be processed outside the country you are in. When the international site issues your platform AI key and model list, it looks up your country or region from your IP address in a database kept on our own server, to decide which models are available in your region; the lookup is not sent to any third party, neither your IP address nor the result is stored, and the code is cached only on your device for up to 24 hours.',
                },
                {
                    type: 'p',
                    text: `Website payments on the international site are collected by Zhen Shan Mei Grace Legacy US Limited through its Stripe account. From 21:00 on ${longDate(INTL_LAUNCH_DATE, 'en')} (Beijing time), payments are taken only from new accounts and accounts that have agreed to the change of contract. The change of contract does not release the original contracting party from its refund obligations for earlier payments. The amount and description shown at checkout govern.`,
                },
                {
                    type: 'p',
                    text: 'After you sign in, the desktop app automatically uploads project names, types, identifiers, catalogue associations and the computer name to the servers of the site you use, so the phone can list and select projects and identify the corresponding computer; there is currently no switch to turn off this upload. The catalogue does not contain project-file contents, and its retention and deletion follow the project-catalogue rules.',
                },
                {
                    type: 'p',
                    text: fillOpen('When you enable an external connection in the desktop app, your key or authorisation token, the queries and content filled in by the AI and your IP address are sent directly from your computer to the provider you choose: Tavily, GitHub, Notion and CourtListener in the United States, Qichacha and PKULaw in China, and Yuandian 【operating company and country to be verified】; these connections are off by default. When you link a GitHub repository in the Office/WPS add-in, our server sends the access token, repository address, branch and file paths to GitHub, Inc. in the United States.'),
                },
                {
                    type: 'p',
                    text: "**App update checks.** Once a site is chosen, the desktop app periodically downloads a signed update manifest and, when a newer version exists, the matching update package or installer. Everything downloaded is verified against the public key built into the app and the hashes in the manifest before use. These requests only fetch files; no document, project or account data is uploaded, and the server receives your IP address, the request time and the request URL. Hosts used: the update source www.aiworkdeck.com (operated by Beijing Gongfu, the /update/desktop/ path) and GitHub Release downloads on github.com (GitHub redirects to its own file-storage host to serve the file). The China site tries that update source first and GitHub second; the international site tries GitHub first and, **if GitHub cannot be reached (for example on a mainland-China network), falls back to that update source**, which serves the same signed files. Clean builds use only the update source stamped into the installer, and isolated instances (for example with AWD_HOME set) do not check for updates.",
                },
                {
                    type: 'p',
                    text: dictionary.mobileAssistantPrivacy.relayInboxIntl,
                },
                {
                    type: 'p',
                    text: dictionary.mobileAssistantPrivacy.relayAssistants + relayNote('en'),
                },
                {
                    type: 'p',
                    text: dictionary.mobileAssistantPrivacy.assistantContext,
                },
                {
                    type: 'p',
                    text: dictionary.mobileAssistantPrivacy.matterMemory,
                },
                {
                    type: 'p',
                    text: 'We may also disclose data where the law requires: complying with a binding order from a court or authority with jurisdiction over us, where necessary to protect the vital interests of any person, or where you have made the information public yourself. Where we are legally permitted to tell you about such a request, we will. In a merger, division or transfer of assets we would transfer personal data along with the business, telling you the recipient\'s name and contact details beforehand; the recipient must continue to honour this policy.',
                },
            ],
        },
        {
            id: 'cross-border',
            title: '7. International transfers',
            blocks: [
                {
                    type: 'p',
                    text: C.crossBorder,
                },
                {
                    type: 'p',
                    text: 'Product feedback is entirely optional. Do not include client material, case details or confidential information in it.',
                },
                {
                    type: 'p',
                    text: 'The desktop application can use Ollama running entirely on your own machine. When you use this local-only feature, AI content does not pass through the platform\'s OpenRouter channel.',
                },
            ],
        },
        {
            id: 'retention',
            title: '8. How long we keep it',
            blocks: [
                {
                    type: 'callout',
                    text: '**Add-in document and conversation retention.** Inline document bodies and raw tool arguments/results are used for the current turn and transient memory caches, not stored in the request queue or conversation history. The add-in does not automatically create durable conversation summaries. Queued input bodies expire after at most 30 minutes and may be evicted earlier or lost on restart; a new upload is then required. User messages, AI replies and reasoning remain as conversation history **until the user deletes the conversation, with no separate automatic expiry**. This includes document text pasted by the user or quoted by the AI. Conversation deletion also removes queue requests and derived summaries and clears document caches; billing usage records remain. Copies already mirrored to a desktop project follow that project\'s rules and are not remotely erased by deleting the cloud conversation. Earlier versions stored inline bodies in the queue and tool excerpts and summaries in conversation storage. Operational backups and material already sent to third parties are separate; this is not a promise of retrospective erasure of every copy. Raw forwarded payloads of reference material are not written to application logs. Questions and AI answers were, and may quote reference material; see the “Server logs” row in this clause. Deleting a conversation does not remove questions, AI answers and conversation titles written to server operating logs before 24 December 2026; these follow the “Server logs” row in this clause.',
                },
                {
                    type: 'table',
                    head: ['Category', 'Retention'],
                    rows: [
                        [
                            'Account information',
                            'While the account exists. After closure, we erase the personal data due for deletion from our online systems without undue delay and no later than 30 days, or sooner where required by law. This does not yet cover files and conversations on the cloud plugin server; see “On deletion”.',
                        ],
                        ['Session tokens', '30 days, then expire automatically'],
                        ['Account key hashes', 'Deleted on revocation or account closure'],
                        [
                            'Orders, ledger, tax and invoicing records',
                            C.financialRetention,
                        ],
                        ['Plaza submissions', 'Deleted within 90 days of removal; copies already distributed are unaffected'],
                        [
                            'Product feedback submitted by you',
                            'Product feedback is kept for 24 months from submission, or until the reported issue is closed and any reply to you is sent, whichever is later; you may ask us to delete it earlier at any time. Product feedback includes the end of the desktop log attached when feedback is sent, which may contain recent AI answers; that content follows the retention period and deletion rules in this row for the feedback. Identifiable feedback about an open issue is retained only while necessary and supported by a lawful basis, with periodic review. An open issue is not a reason to refuse erasure required by law. Absence of an account identifier does not make it anonymous; you may provide a feedback reference or other reasonable information to help locate it.',
                        ],
                        ['Desktop usage statistics', '24 months, then deleted on a rolling basis'],
                        ['Server logs', `Running and error logs are kept for 28 days and access logs for 184 days. For accounts that have not selected "Agree to move", the period beyond 90 days applies from ${accessLogsFrom('en')}. Specific records that must be kept by law or are under review follow the exceptions in this row. Questions, AI answers, conversation titles and similar text written to server operating logs before 24 December 2026 are kept under restricted access and will be cleared once a necessary review is complete, unless the law requires them to be kept longer.`],
                        [
                            'Personal assistant safety-check and system-generated review records',
                            'Check logs: 180 days. Review tickets: while open and for 180 days after review is completed. Turning off the assistant or closing your account does not automatically shorten this, unless earlier deletion is required by law; see clause 10. Copies in backups follow the backup rules in this clause',
                        ],
                        [
                            'Tool-call records',
                            'Deleted when they reach 180 days or within 30 days after you close your account, whichever is earlier. Copies in backups follow the backup rules in this clause',
                        ],
                        [
                            'Records of agreement to change contract (account ID, terms version, time of agreement, contracting company and how it was recorded)',
                            'kept while the account exists and for 6 years after account closure as evidence of the contract, then deleted.',
                        ],
                        [
                            'Requests you make through "Submit a request" and our records of handling them',
                            'kept for 3 years after the request is closed, to show that it was handled lawfully, then deleted. When you close your account, closed requests keep only the request number, type, dates and status, without your account ID, email address, your description or internal notes, and closed requests made with the same email address are treated the same way; open requests are treated the same way once closed. Requests made without an account, verified by an email code, have no account-closure step; they are kept for 3 years after closure, then deleted.',
                        ],
                        [
                            'Team/firm vault (Team Vault) sync',
                            'Kept while the team or firm exists; deleted files and earlier versions are kept as history so they can be restored; content a member wrote stays in the team vault after that member leaves. Contact us to delete a whole team or firm vault. Vault content is sent to AI models only when a member uses an AI feature that reads it (for example team memory in AI chat); we do not use it to train models',
                        ],
                        [
                            'Collaboration usage statistics (optional)',
                            'Nothing is accepted until a firm admin (for a team outside a firm: the team\'s admin) enables this collection; turning it on lets desktops send up to the last 30 days. Turning it off hides the data but keeps it. Kept while the team exists; a team that moves to another firm takes its history with it, and that firm\'s head-team admins can then see it. When a member closes their account, collaboration usage records relating to that member are handled under "Customer workspaces and shared content" in this clause. We delete personal information where there is no lawful basis to retain it. Aggregate information that can still identify a person follows the same rules. You may contact us to request deletion, and we will handle the request in accordance with applicable law.',
                        ],
                    ],
                },
                {
                    type: 'callout',
                    text: '**On deletion.** You can close your account yourself from your account page or in the mobile app. After closure, we erase the personal data due for deletion from our online systems without undue delay and no later than 30 days, or sooner where required by law. This covers your profile; AI conversations, personal memory and personal assistants held solely in your personal space; personal projects and files that only you use and that are not part of a customer workspace; your clipboard, web bookmarks, variables and meeting-sync records; and your phone uploads, calendar and cloud file backups. Files and conversations on the cloud plugin server are not yet deleted when you close your account; you can delete them in the add-in first or ask us to delete them. Customer workspaces and shared content are handled under the rules below.',
                },
                {
                    type: 'p',
                    text: '**Credentials.** When closure is completed, your sign-in credentials and account keys immediately stop working. We delete their hashes, session data, and personal AI keys held in our systems. The access token saved when you link a code repository in the Office/WPS add-in is not currently deleted automatically when you close your account or delete a project. Select “Unlink” first; you can also revoke the token on the code platform, or ask us to delete it through "Submit a request". Copies on your own devices do not disappear automatically when server copies are deleted, but can no longer be used to access the closed account.',
                },
                {
                    type: 'p',
                    text: '**Customer workspaces and shared content.** Materials you handle on a customer\'s behalf in a firm or team workspace are managed by the customer that actually determines their purpose. We process them under its lawful instructions and for the necessary period; a member\'s closure does not automatically delete the customer\'s matter files. For other shared content whose processing we determine ourselves, we retain only what is necessary to continue collaboration and only where a balancing assessment shows that your interests and rights do not override the legitimate interest relied on. We delete it when it is no longer necessary. Access to records required by law or necessary for establishing, exercising or defending legal claims is restricted. You may request erasure or object; we assess the request under applicable law and explain the outcome. Where the customer makes the decision, we promptly pass on the request and assist. Special-category and criminal-conviction data require the additional legal conditions applicable to them.',
                },
                {
                    type: 'p',
                    text: 'Hiding your name and account does not make the content anonymous. Retained content may still identify you and remains subject to personal data protection rules.',
                },
                {
                    type: 'p',
                    text: '**Financial records.** After closure, we retain only financial records needed to meet applicable tax and accounting duties or lawfully address related disputes, and delete unrelated account details. Names, invoice details or other identifying information needed to evidence the transaction may remain in required original records. Access is restricted; the records are not used for marketing or to restore your account, and are lawfully deleted when retention expires and no further basis remains.',
                },
                {
                    type: 'p',
                    text: 'Product feedback, server logs, personal assistant safety-check and system-generated review records, and tool-call records follow the table above. Copies in backups are covered below.',
                },
                {
                    type: 'p',
                    text: "**Project history in cloud backup.** Turning off a project's version history (deleting its history) or deleting the project also deletes that project's history copies from cloud backup (when offline, at the next connection); copies in server backups are covered by the next paragraph.",
                },
                {
                    type: 'p',
                    text: `**Copies in backups.** Copies in backups do not disappear at once when you delete content or close your account. Routine backups in the backup storage are deleted under a 21-day expiration rule, with older versions kept 7 more days, and routine backups on the server are replaced in turn by new ones. Correction dated ${longDate(INTL_LAUNCH_DATE, 'en')}: the international site also holds several database copies made before software updates between 23 and 26 December 2026, solely so that an earlier version can be restored if needed, to be deleted no later than 22 January 2027; four earlier copies were deleted on 24 December 2026.`,
                },
                {
                    type: 'p',
                    text: 'Beyond these periods we delete or anonymise. Where the law requires longer, the law governs.',
                },
            ],
        },
        {
            id: 'security',
            title: '9. How we protect it',
            blocks: [
                {
                    type: 'ul',
                    items: [
                        'In transit: HTTPS is enforced site-wide;',
                        'Passwords: stored as salted scrypt hashes — we cannot recover your original password;',
                        'Account keys: only the hash and prefix are stored; the plaintext is shown to you once at generation and then exists nowhere in our systems;',
                        'Payment card data: never touches our servers — it goes from your browser to Stripe;',
                        'Model keys: stored encrypted;',
                        'Access control: production access is limited to those who need it;',
                        'Durability: financial data is written transactionally and backed up regularly.',
                    ],
                },
                {
                    type: 'p',
                    text: 'No system is perfectly secure. If a personal data breach occurs that is likely to result in a risk to your rights and freedoms, we will notify the competent supervisory authority without undue delay and, where the risk is high, tell you directly.',
                },
            ],
        },
        {
            id: 'rights',
            title: '10. Your rights',
            blocks: [
                {
                    type: 'p',
                    text: 'If the GDPR, the UK GDPR or a comparable law applies to you, you have the following rights over the personal data we hold about you. We honour them for everyone, wherever you are.',
                },
                {
                    type: 'ul',
                    items: [
                        '**Access** — find out whether we process data about you, what and why, and obtain a copy (Art. 15);',
                        '**Rectification** — have inaccurate or incomplete data corrected; you can also edit your account details yourself (Art. 16);',
                        '**Erasure** — have your data deleted where the purpose is fulfilled, you withdraw consent, you successfully object, or we have processed unlawfully. You can trigger this yourself by closing your account; the limits are in clause 8 (Art. 17);',
                        '**Portability** — receive the data you gave us in a structured, commonly used, machine-readable format, and have it sent to another controller where technically feasible (Art. 20);',
                        '**Restriction** — have processing paused while a dispute about accuracy or lawfulness is resolved (Art. 18);',
                        '**Objection** — object to processing based on our legitimate interests, including the security logging described in clause 2 (Art. 21);',
                        '**Withdraw consent** — for anything based on consent, such as telemetry and feedback, at any time and without giving a reason (Art. 7(3));',
                        '**Not be subject to automated decision-making** — we do not carry out any that produces legal or similarly significant effects (Art. 22);',
                        '**Complain to a supervisory authority** — see clause 13.',
                    ],
                },
                {
                    type: 'p',
                    text: 'How to exercise them: Edit your details, revoke account keys and close your account from your account page; turn usage statistics off in the desktop settings. For anything else, use "Submit a request" on your account page and say what you want; if you cannot sign in or have no account, use "Submit a request" on the login page. We may ask you to verify your identity, and we will not ask for more identifying data than necessary to do so.',
                },
                {
                    type: 'callout',
                    text: '**We respond within one month.** If a request is complex or you have made several, we may extend by up to two further months, and we will tell you within the first month why. Exercising these rights is free; we only charge, or decline, where a request is manifestly unfounded or excessive, and we explain our reasoning if that ever happens.',
                },
            ],
        },
        {
            id: 'minors',
            title: '11. Children',
            blocks: [
                {
                    type: 'p',
                    text: 'The Service is aimed at professionals and is not offered to anyone under 18. We do not knowingly collect personal data from children. If we learn that we hold data about a child, we delete it promptly.',
                },
                {
                    type: 'p',
                    text: `A parent or guardian who becomes aware of such a case can reach us at ${E.contactEmail} and we will act on it without delay.`,
                },
            ],
        },
        {
            id: 'changes',
            title: '12. Changes to this policy',
            blocks: [
                {
                    type: 'p',
                    text: 'We may revise this policy. For substantive changes — new purposes, new categories of data, new recipients or new transfer destinations — we will notify you by website announcement and by email at least 30 days before they take effect, and we will seek fresh consent where the law requires it.',
                },
                {
                    type: 'p',
                    text: 'The effective date at the top of this page always reflects the current version. Earlier versions are available through "Submit a request" on your account page.',
                },
            ],
        },
        {
            id: 'contact',
            title: '13. Contact and complaints',
            blocks: [
                {
                    type: 'p',
                    text: 'For any question, request or complaint about this policy or our handling of your personal data, use "Submit a request" on your account page; if you cannot sign in or have no account, use "Submit a request" on the login page. We reply within one month.',
                },
                {
                    type: 'p',
                    text: 'hi@workdeck.ai is provided by Zhen Shan Mei Grace Legacy Limited, the Hong Kong company, through Tencent Exmail. It is not the channel for submitting requests. A request sent there by mistake is still valid: it is passed to the company responsible for the account, time limits run from receipt, and replies are reviewed and sent by that company. After the switch, the HK Company continues to provide the mailbox and acts as processor for Zhen Shan Mei Grace Legacy US Limited for correspondence concerning US Company accounts; the original contracting party remains responsible for accounts that have not changed contract.',
                },
                {
                    type: 'p',
                    text: 'Please raise it with us first — most things are quicker to fix directly. But you do not have to, and you never lose the right to go elsewhere:',
                },
                {
                    type: 'ul',
                    items: [
                        'If you are in the EEA, you may lodge a complaint with the data protection authority of the country where you live, where you work, or where the alleged infringement took place;',
                        'If you are in the UK, with the Information Commissioner\'s Office;',
                        'If you are in Hong Kong, with the Office of the Privacy Commissioner for Personal Data;',
                        'Elsewhere, with whichever authority supervises data protection where you live.',
                    ],
                },
                {
                    type: 'p',
                    text: 'You may also pursue a judicial remedy, or use the dispute resolution route set out in the Terms of Service.',
                },
            ],
        },
    ],
};
