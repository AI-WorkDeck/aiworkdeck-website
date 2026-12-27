// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/ar.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'ar');

const E = siteConfig.legalEntity;
const TOKENS: Record<string, string> = {
  G_nameEn: siteConfigOf('cn').legalEntity.nameEn,
  G_nameZh: siteConfigOf('cn').legalEntity.nameZh,
  C_operator: C.operator,
  C_controller: C.controller,
  C_separateServices: C.separateServices,
  C_crossBorder: C.crossBorder,
  C_controllerHosting: C.controllerHosting,
  C_revision: C.revision,
  C_financialRetention: C.financialRetention,
  E_nameEn: E.nameEn,
  E_nameZh: E.nameZh,
  E_contactEmail: E.contactEmail,
  E_registrationNo: E.registrationNo,
  E_registrationLabel_en: E.registrationLabel.en,
  E_registrationLabel_zh: E.registrationLabel.zh,
  E_registeredAddress_en: E.registeredAddress.en,
  E_registeredAddress_zh: E.registeredAddress.zh,
  E_governingLaw_en: E.governingLaw.en,
  E_governingLaw_zh: E.governingLaw.zh,
  E_forum_en: E.forum.en,
  E_forum_zh: E.forum.zh,
  SITE_LEGAL_EFFECTIVE_DATE: SITE_PRIVACY_EFFECTIVE_DATE,
  siteConfig_host: siteConfig.host,
  siteConfig_otherSite_host: siteConfig.otherSite.host,
};

function hydrate<T>(val: T): T {
  if (typeof val === 'string') {
    return val.replace(/\{__T_([A-Za-z0-9_]+)__\}/g, (_, k) => TOKENS[k] ?? '') as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map(hydrate) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) out[k] = hydrate(v);
    return out as T;
  }
  return val;
}

export const legalDoc: LegalDocument = hydrate({
  "eyebrow": "الشؤون القانونية",
  "title": "سياسة الخصوصية",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "تبقى مستندات سطح المكتب ومشاريعه وسجل العمل على جهازك الخاص بشكل افتراضي؛ ولا يغادره المحتوى إلا عندما تختار استخدام ميزات عبر الإنترنت مثل الذكاء الاصطناعي أو إضافة Office/WPS. لا نستخدم محتواك لتدريب النماذج، ولا نبيع البيانات الشخصية.",
  "intro": "توضح هذه السياسة كيف تجمع {__T_E_nameEn__} البيانات الشخصية وتستخدمها وتخزنها وتفصح عنها عند استخدامك www.workdeck.ai وتطبيق AI WorkDeck لسطح المكتب، وما حقوقك. نقترح قراءتها كاملة؛ وإذا أردت الخلاصة فقط فالملخص أدناه يغطيها.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**يخزن تطبيق سطح المكتب البيانات محليًا بشكل افتراضي.** عندما تستخدم ميزات عبر الإنترنت، يُرسل المحتوى الذي تحتاجه إلى الخادم أو المزود المعني؛ راجع البند 6. ولا نستخدم محتواك لتدريب النماذج.",
    "**ملفات تعريف الارتباط.** لا يستخدم الموقع ملفات تعريف الارتباط إلا لإبقائك مسجلًا الدخول ولتذكر الموقع واللغة اللذين اخترتهما. ولا توجد ملفات تعريف ارتباط للتحليلات أو الإعلانات؛ راجع البند 4.",
    "**إحصاءات استخدام سطح المكتب**: لا يقبل الموقع الدولي حاليًا إحصاءات الاستخدام من تطبيق سطح المكتب. وسيطلب إصدار مستقبلي إذنك أولًا ولن يرسلها إلا إذا وافقت.",
    "**قد تُعالَج بياناتك خارج البلد الذي توجد فيه**، بما في ذلك في سنغافورة والولايات المتحدة والبر الرئيسي للصين؛ راجع البندين 6 و7.",
    "**يمكنك حذف حسابك بنفسك** من صفحة حسابك. نحذف بياناتك أو نجعلها مجهولة الهوية خلال 30 يومًا، باستثناء سجلات المعاملات التي يلزمنا القانون بالاحتفاظ بها والنسخ الموجودة في النسخ الاحتياطية — راجع البند 8.",
    "**حقوقك** — الوصول والتصحيح والمحو وقابلية النقل وتقييد المعالجة والاعتراض وسحب الموافقة — مبينة في البند 10. راسل {__T_E_contactEmail__}؛ ونرد خلال شهر واحد. ويجوز لك أيضًا تقديم شكوى إلى سلطة حماية البيانات في مكان إقامتك.",
    "{__T_C_separateServices__}"
  ],
  "tocTitle": "Contents",
  "sections": [
    {
      "id": "controller",
      "title": "1. Who we are",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_controller__}"
        },
        {
          "type": "p",
          "text": "لأي أمر يتعلق بالخصوصية أو حماية البيانات — بما في ذلك ممارسة حقوقك — راسل {__T_E_contactEmail__}. يصل هذا العنوان إلى الشخص المسؤول عن حماية البيانات."
        },
        {
          "type": "p",
          "text": "This policy covers {__T_siteConfig_host__}, the desktop application, the Office add-ins and related services."
        },
        {
          "type": "callout",
          "text": "{__T_C_separateServices__}"
        },
        {
          "type": "p",
          "text": "اعتبارًا من تاريخ سريان هذه السياسة، نحن المتحكم في البيانات للموقع الدولي. وقبل ذلك التاريخ كانت Beijing Gongfu هي المتحكم. ونواصل معالجة بيانات الحساب والمعاملات والمحتوى التي جُمعت قبل ذلك بموجب هذه السياسة. ولا تتأثر حقوقك."
        },
        {
          "type": "p",
          "text": "This policy exists in English and Chinese. In the event of any discrepancy, the English version prevails."
        }
      ]
    },
    {
      "id": "collect",
      "title": "2. What we collect, why, and on what legal basis",
      "blocks": [
        {
          "type": "p",
          "text": "We collect on a \"no more than needed\" basis. The table sets out each category of personal data, what we use it for, and the legal basis we rely on under the GDPR and equivalent laws."
        },
        {
          "type": "table",
          "head": [
            "Context",
            "البيانات",
            "الغرض",
            "Legal basis"
          ],
          "rows": [
            [
              "Registration",
              "Username, email, password, display name, bio (optional)",
              "Create and identify your account, account recovery, public profile",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Staying signed in",
              "Session token (in the awd_session cookie)",
              "Maintain your session",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Password storage",
              "Salted scrypt hash only",
              "Verify your password",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Payments",
              "Order number, Stripe payment identifier, amount, currency, tax status, country, payment status, timestamps",
              "Take payment, calculate tax, reconcile, handle refunds and chargebacks",
              "Contract (Art. 6(1)(b)) + legal obligation for tax and accounting records (Art. 6(1)(c))"
            ],
            [
              "Wallet and transactions",
              "Balance, ledger entries, purchases, entitlements, creator earnings",
              "Accounting, entitlement checks, settlement",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Authenticate the desktop application and Office add-ins",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "AI credit",
              "Runtime key issued by the upstream model provider (stored encrypted), quota limit and usage totals",
              "Provision and meter your AI credit",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "مشاركات Plaza",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "استخدام الذكاء الاصطناعي أو الرفع أو المشاركة أو النسخ الاحتياطي",
              "المحتوى الذي ترسله والسياق الذي تحتاجه الميزة",
              "تقديم الميزة التي تستخدمها",
              "للبيانات المتعلقة بك: تنفيذ عقد (المادة 6(1)(b))"
            ],
            [
              "ملاحظات المنتج",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "إحصاءات استخدام سطح المكتب",
              "معرّف تثبيت عشوائي، والتاريخ، وإصدار التطبيق والمنصة؛ وأعداد الاستخدام حسب الميزة وحسب مزود الذكاء الاصطناعي والنموذج والأداة وSkill ونوع المسألة؛ واستخدام الرموز (tokens) والتكلفة ودقائق النشاط. ويجب تفعيل الأحداث التفصيلية بشكل منفصل",
              "Measure activity and feature use, diagnose crashes",
              "موافقتك (المادة 6(1)(a)). لا يقبلها الموقع الدولي إلى أن يطلب إصدار جديد من تطبيق سطح المكتب موافقتك؛ وبعد منحها يمكنك إيقافها في أي وقت"
            ],
            [
              "سجلات الخادم",
              "عنوان IP ووقت الوصول وعنوان URL للطلب (وقد يحتوي على اسم مستخدم أو معرّف جهاز أو معرّف محادثة أو رقم طلب) ورمز الحالة وحجم الاستجابة والصفحة المُحيلة ومعلومات المتصفح",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "مزامنة مستودع المعرفة للفريق/المكتب (Team Vault)",
              "ملاحظات Markdown والمرفقات وأسماء الملفات والمجلدات التي يضعها الأعضاء في مستودع الفريق أو المكتب؛ معرّف حساب المؤلف ووقت كل نسخة؛ أقفال المجلدات",
              "مزامنة المستودع بين أعضاء الفريق، والاحتفاظ بسجل النسخ وإتاحة الاستعادة، وتطبيق أقفال المجلدات",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "لوحة عبء عمل الفريق (اختيارية)",
              "لكل عضو ولكل يوم: دقائق النشاط، ومرات فتح التطبيق، وجولات الذكاء الاصطناعي، واستدعاءات أدواته، وعدد التعديلات بالذكاء الاصطناعي واليدوية، والمشاريع المنشأة، والمهام غير المسندة؛ ولكل مشروع: الدقائق وجولات الذكاء الاصطناعي والتعديلات، مع اسم المشروع فقط إذا كان الفريق يشارك أسماء المشاريع (وإلا رمز مجهول)",
              "عرض لوحة عبء العمل على مديري الفريق والمكتب",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**حول إحصاءات الاستخدام:** اعتبارًا من تاريخ سريان هذه السياسة، لا يقبل الموقع الدولي إحصاءات الاستخدام من تطبيق سطح المكتب ويتخلص من أي إحصاءات يتلقاها؛ ويبيّن الجدول أعلاه ما تسجله سجلات الخادم. وسيوضح إصدار مستقبلي من تطبيق سطح المكتب أولًا أننا نتلقى هذه الإحصاءات ولماذا، ويسألك إن كنت تريد تفعيلها. وبعد تفعيلها يمكنك إيقافها من الإعدادات في أي وقت، ولا يتغير أي شيء آخر في المنتج. ولا نقبل الإحصاءات المتراكمة قبل أن تتخذ ذلك الاختيار. تستخدم الإحصاءات معرّف تثبيت عشوائيًا، ولا ترتبط بحسابك، ولا تتضمن أي محتوى من المستندات."
        },
        {
          "type": "p",
          "text": "حيثما نعتمد على المصالح المشروعة، تقتصر المعالجة على الأمن وتشخيص الأعطال، ويمكنك الاعتراض في أي وقت بموجب البند 10."
        },
        {
          "type": "p",
          "text": "يجب عليك تقديم البيانات اللازمة لإنشاء الحساب وتشغيله. أما البيانات اللازمة للميزات الأخرى فلا تُطلب إلا عند استخدامها. وكل ما يقوم على الموافقة اختياري."
        }
      ]
    },
    {
      "id": "not-collect",
      "title": "3. What we do not collect",
      "blocks": [
        {
          "type": "p",
          "text": "The document and AI-conversation statements below concern local desktop use. The Office/WPS add-in processes documents and conversations through our hosted backend, as explained in clauses 6 and 8. Otherwise, we do not actively collect the following:"
        },
        {
          "type": "ul",
          "items": [
            "مستنداتك أو ملفات قضاياك أو ملفات مشاريعك ومحتوياتها — تبقى هذه على جهازك بشكل افتراضي، باستثناء ما ترسله عند استخدام الميزات عبر الإنترنت؛",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "أرقام الهوية الحكومية، وأرقام بطاقات الدفع (تتولاها Stripe ولا نراها أبدًا)، والموقع الجغرافي، وجهات الاتصال، وسجلات المكالمات، والرسائل أو مكتبات الصور (باستثناء الملفات التي تختار رفعها)؛",
            "Your browsing outside this service — we run no third-party analytics or advertising SDK, and we do not buy data about you from anyone."
          ]
        },
        {
          "type": "p",
          "text": "We do not use any of your content to train models, we do not sell personal data, and we do not carry out profiling or automated decision-making that produces legal or similarly significant effects for you."
        }
      ]
    },
    {
      "id": "cookies",
      "title": "4. Cookies",
      "blocks": [
        {
          "type": "p",
          "text": "يضع الموقع ملفات تعريف الارتباط التالية. ويمكنك حظرها أو حذفها من متصفحك:"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "الغرض",
            "Attributes",
            "Lifetime"
          ],
          "rows": [
            [
              "awd_session",
              "Keeps you signed in",
              "HttpOnly, SameSite=Lax, Secure",
              "30 days"
            ],
            [
              "awd_site",
              "يتذكر الموقع الذي تختاره",
              "SameSite=Lax",
              "سنة واحدة"
            ],
            [
              "awd_lang",
              "يتذكر اللغة التي تختارها",
              "SameSite=Lax",
              "سنة واحدة"
            ]
          ]
        },
        {
          "type": "p",
          "text": "يحتفظ الموقع أيضًا في التخزين المحلي لمتصفحك بمسودة Skill غير مكتملة وبعلامة تفيد أنك ثبّتّ تطبيق سطح المكتب. وترسل الصفحات التي فيها تحقق بشري عنوان IP الخاص بك وإشارات المتصفح والجهاز إلى Cloudflare، لأغراض التحقق ولتحسين قدرة Cloudflare على كشف الروبوتات."
        }
      ]
    },
    {
      "id": "use",
      "title": "5. How we use it",
      "blocks": [
        {
          "type": "ul",
          "items": [
            "Running the service: identifying accounts, checking entitlements, settling charges, delivering what you bought;",
            "Security: spotting anomalous sign-ins and abuse, rate limiting, mitigating attacks, diagnosing faults;",
            "تحسين المنتج: بيانات مجمّعة من إحصاءات الاستخدام تبيّن الميزات المستخدمة والمواضع التي يتوقف عندها المستخدمون؛",
            "Handling your feedback: reading what you send, reproducing the problem, fixing it and replying to you;",
            "Legal obligations: keeping the tax and accounting records the law requires;",
            "Communicating with you: service changes, security incidents, changes to the terms."
          ]
        },
        {
          "type": "p",
          "text": "نحن لا نستخدم البيانات لأي غرض آخر. وإذا احتجنا إلى ذلك في أي وقت، فسنطلب موافقتك بشكل منفصل. نحن لا نستخدم البيانات الشخصية للإعلانات المستهدفة أو التسعير التفاضلي، ولا نرسل رسائل بريد إلكتروني تسويقية إلا بطلب منك."
        }
      ]
    },
    {
      "id": "third-parties",
      "title": "6. الإفصاح والأطراف الثالثة",
      "blocks": [
        {
          "type": "callout",
          "text": "**الجهات المستلمة لطلبات الذكاء الاصطناعي من الإضافة.** تصل الطلبات الرسمية الصادرة من الإضافة إلى الخادم الخلفي السحابي لـ AI WorkDeck، ثم إلى **OpenRouter**، ثم إلى مزود الاستدلال الذي يخدم النموذج المحدد. ومن مطوري النماذج المتاحة: DeepSeek وZ.ai وMoonshot AI وAlibaba/Qwen وAnthropic وGoogle وOpenAI وxAI. وقد يختلف مطوّر النموذج عن الجهة المضيفة للاستدلال الخاص به حسب التوجيه. تتضمن الطلبات السؤال الحالي وسجل المحادثة الضروري والمستند الحالي والمراجع التي يختارها المستخدم. ولكلٍّ من OpenRouter ومزودي الاستدلال سياساتهم الخاصة بالاحتفاظ بالبيانات والتدريب ومواقع المعالجة؛ وقاعدتنا الخاصة بالمعالجة المؤقتة لا تضمن عدم الاحتفاظ بالبيانات من قِبل الأطراف الثالثة. راجع قائمة مزودي OpenRouter (https://openrouter.ai/providers/) وسياسة خصوصية OpenRouter (https://openrouter.ai/privacy/)."
        },
        {
          "type": "p",
          "text": "لا نقدم بياناتك الشخصية إلى أطراف ثالثة إلا في الحالات التالية."
        },
        {
          "type": "table",
          "head": [
            "الجهة المستلمة",
            "البيانات",
            "الغرض",
            "الموقع"
          ],
          "rows": [
            [
              "Stripe",
              "رقم الطلب والمبلغ والعملة ووصف المنتج وبلد الفوترة الخاص بك وأي رقم تسجيل ضريبي تدخله؛ وتذهب تفاصيل البطاقة إلى Stripe مباشرةً ولا تصل إلينا أبدًا",
              "استلام المدفوعات وحساب الضرائب وتحصيلها ومعالجة المبالغ المستردة ونزلات الاحتياط",
              "الولايات المتحدة ومواقع أخرى تنشرها Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "البيانات المحفوظة على خوادم الموقع الدولي وفي نسخه الاحتياطية",
              "تحوز حسابات الخادم وتخزين النسخ الاحتياطية",
              "البر الرئيسي للصين؛ وتُخزَّن البيانات في سنغافورة"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (هونغ كونغ)",
              "الملفات المرحّلة عبر الرفع من الهاتف",
              "تحوز حساب تخزين الملفات المرفوعة من الهاتف",
              "هونغ كونغ؛ وتُخزَّن الملفات في سنغافورة"
            ],
            [
              "OpenRouter, Inc. ومزود الاستدلال للنموذج الذي تختاره",
              "المحتوى الذي ترسله إلى الذكاء الاصطناعي؛ ومفتاح الحصة المخصص لك",
              "توجيه استدعاءات النماذج وقياس الاستخدام",
              "الولايات المتحدة؛ ويتوقف مزود الاستدلال على النموذج"
            ],
            [
              "GitHub, Inc.",
              "بيانات طلبات الشبكة عند تنزيل ملفات التثبيت",
              "استضافة ملفات التثبيت والبرمجيات مفتوحة المصدر",
              "الولايات المتحدة"
            ],
            [
              "Alibaba Cloud",
              "البيانات المخزنة في الموقع وقواعد البيانات والنسخ الاحتياطية والملفات المرفوعة",
              "الاستضافة والتخزين",
              "سنغافورة"
            ],
            [
              "Resend",
              "عنوان البريد الإلكتروني والرسالة",
              "إرسال الرموز والإشعارات",
              "الولايات المتحدة"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "عنوان البريد الإلكتروني والرمز",
              "إرسال الرموز إلى صناديق البريد في البر الرئيسي للصين",
              "البر الرئيسي للصين"
            ],
            [
              "Cloudflare",
              "عنوان IP وإشارات المتصفح والجهاز",
              "التحقق البشري",
              "الولايات المتحدة وشبكة Cloudflare العالمية"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "عبارات البحث عند استخدامك البحث",
              "البحث في الويب والشركات والأوراق المالية والقانون",
              "البر الرئيسي للصين"
            ],
            [
              "Alibaba Cloud OCR وTingwu",
              "الصور أو التسجيلات التي ترسلها",
              "التعرف على النصوص، وتحويل الكلام إلى نص",
              "البر الرئيسي للصين"
            ],
            [
              "App Store وبائعه المسجل Beijing Jingwei Zi Yi Technology Co Ltd؛ وGoogle Play ومطوره المسجل Zhen Shan Mei Grace Legacy Limited",
              "سجلات مشترياتك من المتجر",
              "معالجة مشتريات المتجر",
              "الولايات المتحدة، البر الرئيسي للصين، هونغ كونغ"
            ],
            [
              "صندوق الملاحظات",
              "الملاحظات التي تختار إرسالها بنفسك فقط، مع أي مرفقات تضيفها إليها",
              "Diagnose and fix the problem you reported",
              "سنغافورة؛ والبر الرئيسي للصين للإصدارات السابقة لـ 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**تستحق الوجهة الفعلية لمحتوى الذكاء الاصطناعي توضيحًا.** لا ينطبق الاتصال المباشر من سطح المكتب الموصوف أدناه على إضافة Office/WPS، التي تستخدم المسار المستضاف المبين في هذا البند. عندما تستخدم قناة الذكاء الاصطناعي الخاصة بالمنصة في تطبيق سطح المكتب، ينتقل محتواك **مباشرةً** من جهازك إلى OpenRouter ولا يمر بخوادمنا أبدًا — فنحن لا نصدر سوى مفتاح الحصة ولا يمكننا رؤية محادثاتك. وعندما تستخدم «صياغة Skill بمساعدة الذكاء الاصطناعي» في الموقع، يرحّل خادمنا الوصف الموجز الذي تكتبه إلى OpenRouter. وقد يُعالَج المحتوى خارج البلد الذي توجد فيه. وعندما يصدر الموقع الدولي مفتاح الذكاء الاصطناعي الخاص بالمنصة وقائمة النماذج لك، فإنه يستعلم عن بلدك أو منطقتك من عنوان IP الخاص بك في قاعدة بيانات محفوظة على خادمنا الخاص، ليقرر النماذج المتاحة في منطقتك؛ ولا يُرسل هذا الاستعلام إلى أي طرف ثالث، ولا يُخزَّن عنوان IP الخاص بك ولا النتيجة، ولا يُخزَّن الرمز مؤقتًا إلا على جهازك لمدة تصل إلى 24 ساعة."
        },
        {
          "type": "p",
          "text": "**التحقق من تحديثات التطبيق.** بعد اختيار الموقع، ينزّل تطبيق سطح المكتب دوريًا بيان تحديث موقّعًا، وعند وجود إصدار أحدث ينزّل حزمة التحديث أو برنامج التثبيت المطابق. ويُتحقق من كل ما يُنزَّل قبل استخدامه بمقارنته بالمفتاح العام المدمج في التطبيق وبقيم التجزئة في البيان. ولا تقوم هذه الطلبات إلا بجلب الملفات؛ فلا تُرفع أي بيانات مستندات أو مشاريع أو حسابات، ويتلقى الخادم عنوان IP الخاص بك ووقت الطلب وعنوان URL للطلب. المضيفون المستخدمون: مصدر التحديث www.aiworkdeck.com (تشغله Beijing Gongfu، المسار /update/desktop/) وتنزيلات GitHub Release على github.com (يعيد GitHub التوجيه إلى مضيف تخزين الملفات الخاص به لتقديم الملف). يجرّب موقع الصين مصدر التحديث ذلك أولًا ثم GitHub؛ ويجرّب الموقع الدولي GitHub أولًا، **وإذا تعذر الوصول إلى GitHub (مثلًا على شبكة في البر الرئيسي للصين)، يلجأ إلى مصدر التحديث ذلك**، الذي يقدم الملفات الموقعة نفسها. وتستخدم البنيات النظيفة مصدر التحديث المثبت في برنامج التثبيت فقط، ولا تتحقق النسخ المعزولة (مثلًا عند ضبط AWD_HOME) من التحديثات."
        },
        {
          "type": "p",
          "text": dictionary.mobileAssistantPrivacy.relayInboxIntl
        },
        {
          "type": "p",
          "text": dictionary.mobileAssistantPrivacy.relayAssistants
        },
        {
          "type": "p",
          "text": dictionary.mobileAssistantPrivacy.assistantContext
        },
        {
          "type": "p",
          "text": dictionary.mobileAssistantPrivacy.matterMemory
        },
        {
          "type": "p",
          "text": "We may also disclose data where the law requires: complying with a binding order from a court or authority with jurisdiction over us, where necessary to protect the vital interests of any person, or where you have made the information public yourself. Where we are legally permitted to tell you about such a request, we will. In a merger, division or transfer of assets we would transfer personal data along with the business, telling you the recipient's name and contact details beforehand; the recipient must continue to honour this policy."
        }
      ]
    },
    {
      "id": "cross-border",
      "title": "7. International transfers",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_crossBorder__}"
        },
        {
          "type": "p",
          "text": "ملاحظات المنتج اختيارية تمامًا. لا تضمّنها مواد العملاء أو تفاصيل القضايا أو معلومات سرية."
        },
        {
          "type": "p",
          "text": "يمكن لتطبيق سطح المكتب استخدام مزود النماذج الخاص بك أو نموذج محلي بدلًا من ذلك؛ وعندئذ لا يمر محتوى الذكاء الاصطناعي عبر OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. المدة التي نحتفظ فيها بالبيانات",
      "blocks": [
        {
          "type": "callout",
          "text": "**الاحتفاظ بمستندات الإضافة ومحادثاتها.** تُستخدم نصوص المستندات المضمّنة والوسائط والنتائج الخام للأدوات في الدور الحالي وفي ذاكرة التخزين المؤقت العابرة، ولا تُخزَّن في قائمة انتظار الطلبات أو سجل المحادثة. ولا تنشئ الإضافة تلقائيًا ملخصات دائمة للمحادثات. وتنتهي صلاحية نصوص الإدخال الموضوعة في قائمة الانتظار بعد 30 دقيقة على الأكثر، وقد تُزال قبل ذلك أو تُفقد عند إعادة التشغيل؛ وعندئذ يلزم رفع جديد. وتبقى رسائل المستخدم وردود الذكاء الاصطناعي واستدلاله ضمن سجل المحادثة **إلى أن يحذف المستخدم المحادثة، دون انتهاء صلاحية تلقائي منفصل**. ويشمل ذلك نص المستندات الذي لصقه المستخدم أو اقتبسه الذكاء الاصطناعي. كما يزيل حذف المحادثة طلبات قائمة الانتظار والملخصات المشتقة ويمسح ذاكرة التخزين المؤقت للمستندات؛ وتبقى سجلات الاستخدام الخاصة بالفوترة. أما النسخ التي سبق نسخها إلى مشروع على سطح المكتب فتتبع قواعد ذلك المشروع ولا تُمحى عن بُعد بحذف المحادثة السحابية. وكانت الإصدارات السابقة تخزن النصوص المضمّنة في قائمة الانتظار ومقتطفات الأدوات والملخصات في تخزين المحادثات. والنسخ الاحتياطية التشغيلية والمواد التي أُرسلت بالفعل إلى أطراف ثالثة أمر منفصل؛ وهذا ليس وعدًا بالمحو بأثر رجعي لكل نسخة."
        },
        {
          "type": "table",
          "head": [
            "الفئة",
            "مدة الاحتفاظ"
          ],
          "rows": [
            [
              "معلومات الحساب",
              "طوال مدة وجود الحساب؛ وتُحذف أو تُجهَّل الهوية خلال 30 يوماً من إغلاقك له"
            ],
            [
              "رموز الجلسات",
              "30 يوماً، ثم تنتهي صلاحيتها تلقائياً"
            ],
            [
              "تجزئات مفتاح الحساب",
              "تُحذف عند الإلغاء أو إغلاق الحساب"
            ],
            [
              "سجلات الطلبات ودفتر الحسابات والضرائب والفوترة",
              "{__T_C_financialRetention__}"
            ],
            [
              "مشاركات Plaza",
              "تُحذف خلال 90 يوماً من الإزالة؛ ولا تتأثر النسخ التي وُزِّعت بالفعل"
            ],
            [
              "ملاحظات المنتج",
              "24 شهراً، أو إلى أن تُغلق المشكلة المبلَّغ عنها ويُرسَل إليك أي رد، أيّهما أحدث؛ وتُحذف عند الطلب في أي وقت"
            ],
            [
              "إحصاءات الاستخدام",
              "24 شهراً، ثم تُحذف على أساس متجدد"
            ],
            [
              "سجلات الخادم",
              "ستة أشهر تقويمية"
            ],
            [
              "مزامنة مستودع المعرفة للفريق/المكتب (Team Vault)",
              "يُحتفظ به طالما بقي الفريق أو المكتب قائمًا؛ تُحفظ الملفات المحذوفة والنسخ السابقة في السجل لإمكان استعادتها؛ يبقى المحتوى الذي كتبه العضو في مستودع الفريق بعد مغادرته. تواصل معنا لحذف مستودع فريق أو مكتب بالكامل. لا يُرسل محتوى المستودع إلى نماذج الذكاء الاصطناعي إلا عندما يستخدم أحد الأعضاء ميزة ذكاء اصطناعي تقرؤه (مثل ذاكرة الفريق في محادثة الذكاء الاصطناعي)؛ ولا نستخدمه لتدريب النماذج"
            ],
            [
              "لوحة عبء عمل الفريق (اختيارية)",
              "لا يُقبل أي شيء حتى يشغّل مسؤول المكتب (أو مسؤول الفريق للفريق غير التابع لمكتب) اللوحة؛ وعند تشغيلها يمكن لتطبيقات سطح المكتب إرسال ما يصل إلى آخر 30 يومًا. يؤدي إيقافها إلى إخفاء البيانات مع الاحتفاظ بها. تُحفظ طالما بقي الفريق قائمًا؛ والفريق الذي ينتقل إلى مكتب آخر يأخذ سجله معه، ويمكن لمسؤولي الفريق الرئيسي لذلك المكتب رؤيته. عندما يحذف عضو حسابه تُجعل بياناته مجهولة الهوية فورًا ولا يبقى لدى الفريق سوى مجاميع مجهولة؛ ويمكنك أيضًا أن تطلب منا حذفها"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**بشأن الحذف.** يمكنك إغلاق حسابك بنفسك من صفحة حسابك. وخلال 30 يومًا نحذف ملفك الشخصي وبيانات اعتمادك وقيم تجزئة مفاتيح حسابك وبيانات الجلسات، ونجعل كل ما عدا ذلك مما لا تشمله قاعدة الاحتفاظ أعلاه مجهول الهوية. وباستثناء سجلات الخادم والنسخ الاحتياطية، التي تتبع الجدول أعلاه والفقرة التالية، فإن ما يبقى هو السجل المالي: صفوف الطلبات ودفتر الحسابات، مجردةً إلى معرّف المعاملة والمبلغ وبيانات الضريبة والتواريخ اللازمة للامتثال لقانون الضرائب وقانون الشركات. وهذه المجموعة الجزئية لا يُسمح لنا بحذفها عند الطلب، ولا يستطيع أي مزود في هذا الوضع أن يعد بغير ذلك بأمانة."
        },
        {
          "type": "p",
          "text": "**سجل المشاريع في النسخ الاحتياطي السحابي.** يؤدي إيقاف سجل الإصدارات لمشروع ما (حذف سجله) أو حذف المشروع أيضًا إلى حذف نسخ سجل ذلك المشروع من النسخ الاحتياطي السحابي (وعند عدم الاتصال، في الاتصال التالي)؛ أما النسخ الموجودة في النسخ الاحتياطية للخادم فتشملها الفقرة التالية."
        },
        {
          "type": "p",
          "text": "**النسخ الموجودة في النسخ الاحتياطية.** لا تختفي النسخ الموجودة في النسخ الاحتياطية فورًا عند حذفك محتوى أو إغلاقك حسابك. تُحذف النسخ الاحتياطية الدورية في تخزين النسخ الاحتياطية وفق قاعدة انتهاء صلاحية مدتها 21 يومًا، مع الاحتفاظ بالإصدارات الأقدم 7 أيام إضافية، وتحل نسخ جديدة محل النسخ الاحتياطية الدورية على الخادم بالتتابع."
        },
        {
          "type": "p",
          "text": "بعد انقضاء هذه المدد نحذف البيانات أو نجهّل هويتها. وحيثما يقتضي القانون مدة أطول، فإن القانون هو الحاكم."
        }
      ]
    },
    {
      "id": "security",
      "title": "9. كيف نحميها",
      "blocks": [
        {
          "type": "ul",
          "items": [
            "In transit: HTTPS is enforced site-wide;",
            "Passwords: stored as salted scrypt hashes — we cannot recover your original password;",
            "Account keys: only the hash and prefix are stored; the plaintext is shown to you once at generation and then exists nowhere in our systems;",
            "Payment card data: never touches our servers — it goes from your browser to Stripe;",
            "Model keys: stored encrypted;",
            "Access control: production access is limited to those who need it;",
            "Durability: financial data is written transactionally and backed up regularly."
          ]
        },
        {
          "type": "p",
          "text": "No system is perfectly secure. If a personal data breach occurs that is likely to result in a risk to your rights and freedoms, we will notify the competent supervisory authority without undue delay and, where the risk is high, tell you directly."
        }
      ]
    },
    {
      "id": "rights",
      "title": "10. Your rights",
      "blocks": [
        {
          "type": "p",
          "text": "If the GDPR, the UK GDPR or a comparable law applies to you, you have the following rights over the personal data we hold about you. We honour them for everyone, wherever you are."
        },
        {
          "type": "ul",
          "items": [
            "**Access** — find out whether we process data about you, what and why, and obtain a copy (Art. 15);",
            "**Rectification** — have inaccurate or incomplete data corrected; you can also edit your account details yourself (Art. 16);",
            "**Erasure** — have your data deleted where the purpose is fulfilled, you withdraw consent, you successfully object, or we have processed unlawfully. You can trigger this yourself by closing your account; the limits are in clause 8 (Art. 17);",
            "**Portability** — receive the data you gave us in a structured, commonly used, machine-readable format, and have it sent to another controller where technically feasible (Art. 20);",
            "**Restriction** — have processing paused while a dispute about accuracy or lawfulness is resolved (Art. 18);",
            "**Objection** — object to processing based on our legitimate interests, including the security logging described in clause 2 (Art. 21);",
            "**Withdraw consent** — for anything based on consent, such as telemetry and feedback, at any time and without giving a reason (Art. 7(3));",
            "**Not be subject to automated decision-making** — we do not carry out any that produces legal or similarly significant effects (Art. 22);",
            "**Complain to a supervisory authority** — see clause 13."
          ]
        },
        {
          "type": "p",
          "text": "كيفية ممارستها: عدّل بياناتك وألغِ مفاتيح الحساب وأغلق حسابك من صفحة حسابك؛ وأوقف إحصاءات الاستخدام من إعدادات سطح المكتب. ولأي أمر آخر، راسل {__T_E_contactEmail__} مع ذكر الحساب المقصود وما تريده. وقد نطلب منك التحقق من هويتك، ولن نطلب من البيانات التعريفية أكثر مما يلزم لذلك."
        },
        {
          "type": "callout",
          "text": "**We respond within one month.** If a request is complex or you have made several, we may extend by up to two further months, and we will tell you within the first month why. Exercising these rights is free; we only charge, or decline, where a request is manifestly unfounded or excessive, and we explain our reasoning if that ever happens."
        }
      ]
    },
    {
      "id": "minors",
      "title": "11. Children",
      "blocks": [
        {
          "type": "p",
          "text": "The Service is aimed at professionals and is not offered to anyone under 18. We do not knowingly collect personal data from children. If we learn that we hold data about a child, we delete it promptly."
        },
        {
          "type": "p",
          "text": "يمكن لأحد الوالدين أو الوصي الذي يعلم بحالة كهذه أن يتواصل معنا على {__T_E_contactEmail__} وسنتخذ الإجراء اللازم دون تأخير."
        }
      ]
    },
    {
      "id": "changes",
      "title": "12. Changes to this policy",
      "blocks": [
        {
          "type": "p",
          "text": "We may revise this policy. For substantive changes — new purposes, new categories of data, new recipients or new transfer destinations — we will notify you by website announcement and by email at least 30 days before they take effect, and we will seek fresh consent where the law requires it."
        },
        {
          "type": "p",
          "text": "The effective date at the top of this page always reflects the current version. Earlier versions are available on request by email."
        }
      ]
    },
    {
      "id": "contact",
      "title": "13. Contact and complaints",
      "blocks": [
        {
          "type": "p",
          "text": "لأي سؤال أو طلب أو شكوى بشأن هذه السياسة أو تعاملنا مع بياناتك الشخصية، راسل {__T_E_contactEmail__}. ونرد خلال شهر واحد."
        },
        {
          "type": "p",
          "text": "Please raise it with us first — most things are quicker to fix directly. But you do not have to, and you never lose the right to go elsewhere:"
        },
        {
          "type": "ul",
          "items": [
            "If you are in the EEA, you may lodge a complaint with the data protection authority of the country where you live, where you work, or where the alleged infringement took place;",
            "If you are in the UK, with the Information Commissioner's Office;",
            "If you are in Hong Kong, with the Office of the Privacy Commissioner for Personal Data;",
            "Elsewhere, with whichever authority supervises data protection where you live."
          ]
        },
        {
          "type": "p",
          "text": "You may also pursue a judicial remedy, or use the dispute resolution route set out in the Terms of Service."
        }
      ]
    }
  ]
});
export default legalDoc;
