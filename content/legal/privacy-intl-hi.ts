// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/hi.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'hi');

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
  "eyebrow": "Legal",
  "title": "Privacy Policy",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "डेस्कटॉप के दस्तावेज़, प्रोजेक्ट और कार्य इतिहास डिफ़ॉल्ट रूप से आपकी अपनी मशीन पर रहते हैं; सामग्री उससे बाहर तभी जाती है जब आप AI या Office/WPS ऐड-इन जैसी ऑनलाइन सुविधाओं का उपयोग करना चुनते हैं। हम आपकी सामग्री का उपयोग मॉडल प्रशिक्षित करने के लिए नहीं करते और हम व्यक्तिगत डेटा नहीं बेचते।",
  "intro": "यह नीति बताती है कि जब आप www.workdeck.ai और AI WorkDeck डेस्कटॉप एप्लिकेशन का उपयोग करते हैं, तो {__T_E_nameEn__} व्यक्तिगत डेटा कैसे एकत्र, उपयोग, संग्रहीत और प्रकट करती है, और आपके क्या अधिकार हैं। हमारा सुझाव है कि इसे पूरा पढ़ें; यदि आपको केवल सार चाहिए, तो नीचे दिया गया सारांश उसे समेटता है।",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**डेस्कटॉप एप्लिकेशन डिफ़ॉल्ट रूप से डेटा स्थानीय रूप से संग्रहीत करता है।** जब आप ऑनलाइन सुविधाओं का उपयोग करते हैं, तो उनके लिए आवश्यक सामग्री संबंधित सर्वर या प्रदाता को भेजी जाती है; खंड 6 देखें। हम आपकी सामग्री का उपयोग मॉडल प्रशिक्षित करने के लिए नहीं करते।",
    "**कुकीज़।** साइट कुकीज़ का उपयोग केवल आपको साइन इन रखने और आपकी साइट और भाषा याद रखने के लिए करती है। कोई एनालिटिक्स या विज्ञापन कुकी नहीं है; खंड 4 देखें।",
    "**डेस्कटॉप उपयोग आँकड़े**: अंतरराष्ट्रीय साइट फ़िलहाल डेस्कटॉप एप्लिकेशन से उपयोग आँकड़े स्वीकार नहीं करती। भविष्य का कोई संस्करण पहले आपसे पूछेगा और उन्हें तभी भेजेगा जब आप सहमत होंगे।",
    "**आपका डेटा उस देश के बाहर संसाधित हो सकता है जिसमें आप हैं**, जिसमें सिंगापुर, संयुक्त राज्य अमेरिका और मुख्यभूमि चीन शामिल हैं; खंड 6 और 7 देखें।",
    "**आप अपना खाता स्वयं हटा सकते हैं**, अपने खाता पृष्ठ से। हम आपका डेटा 30 दिनों के भीतर हटा देते हैं या अनाम कर देते हैं, सिवाय उन लेन-देन रिकॉर्ड के जिन्हें रखना कानूनन आवश्यक है और बैकअप में मौजूद प्रतियों के — खंड 8 देखें।",
    "**आपके अधिकार** — पहुँच, सुधार, मिटाना, पोर्टेबिलिटी, प्रतिबंध, आपत्ति, सहमति वापस लेना — खंड 10 में बताए गए हैं। {__T_E_contactEmail__} पर लिखें; हम एक महीने के भीतर उत्तर देते हैं। आप अपने निवास स्थान के डेटा संरक्षण प्राधिकरण के पास शिकायत भी कर सकते हैं।",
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
          "text": "गोपनीयता या डेटा संरक्षण से जुड़े किसी भी विषय के लिए — अपने अधिकारों का प्रयोग करने सहित — {__T_E_contactEmail__} पर लिखें। यह पता डेटा संरक्षण के लिए ज़िम्मेदार व्यक्ति तक पहुँचता है।"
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
          "text": "इस नीति के प्रभावी होने की तारीख से अंतरराष्ट्रीय साइट के लिए डेटा नियंत्रक हम हैं। उस तारीख से पहले यह Beijing Gongfu थी। उससे पहले एकत्र किए गए खाता, लेन-देन और सामग्री डेटा को हम इस नीति के तहत संसाधित करते रहते हैं। आपके अधिकार प्रभावित नहीं होते।"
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
            "Data",
            "Purpose",
            "Legal basis"
          ],
          "rows": [
            [
              "Registration",
              "Username, email, password, display name, bio (optional)",
              "Create and identify your account, account recovery, public profile",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "Staying signed in",
              "Session token (in the awd_session cookie)",
              "Maintain your session",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "Password storage",
              "Salted scrypt hash only",
              "Verify your password",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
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
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "डेस्कटॉप एप्लिकेशन और Office ऐड-इन को प्रमाणित करें",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "AI क्रेडिट",
              "अपस्ट्रीम मॉडल प्रदाता द्वारा जारी रनटाइम कुंजी (एन्क्रिप्टेड रूप में संग्रहीत), कोटा सीमा और उपयोग के कुल आंकड़े",
              "आपके AI क्रेडिट का प्रावधान और मापन",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "Plaza सबमिशन",
              "आपके द्वारा सबमिट किया गया Skill या प्लगइन और आपकी लेखक पहचान",
              "समीक्षा, प्रकाशन, वितरण, निपटान",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "AI, अपलोड, साझाकरण या बैकअप का उपयोग",
              "आपकी दी गई सामग्री और वह संदर्भ जिसकी सुविधा को आवश्यकता है",
              "आपकी उपयोग की जा रही सुविधा प्रदान करना",
              "आपसे संबंधित डेटा के लिए, अनुबंध का पालन (अनुच्छेद 6(1)(b))"
            ],
            [
              "उत्पाद प्रतिक्रिया",
              "आपके द्वारा लिखा गया पाठ, संलग्न कोई भी फ़ाइल या स्क्रीनशॉट, ऐप संस्करण, और एक इंस्टॉलेशन पहचानकर्ता",
              "समस्या का निदान करें, उसे ठीक करें, और आपको उत्तर दें",
              "आपकी सहमति, जो इसे भेजने का विकल्प चुनने से दी जाती है (अनुच्छेद 6(1)(a))"
            ],
            [
              "डेस्कटॉप उपयोग आँकड़े",
              "यादृच्छिक इंस्टॉल पहचानकर्ता, तारीख, ऐप संस्करण और प्लेटफ़ॉर्म; सुविधा के अनुसार तथा AI प्रदाता, मॉडल, टूल, Skill और मामले के प्रकार के अनुसार उपयोग की गिनती; टोकन उपयोग, लागत और सक्रिय मिनट। विस्तृत इवेंट अलग से चालू करने होते हैं",
              "गतिविधि और फ़ीचर उपयोग को मापें, क्रैश का निदान करें",
              "आपकी सहमति (अनुच्छेद 6(1)(a))। जब तक डेस्कटॉप एप्लिकेशन का कोई नया संस्करण आपकी सहमति नहीं माँग लेता, अंतरराष्ट्रीय साइट इन्हें स्वीकार नहीं करती; सहमति देने के बाद आप इन्हें कभी भी बंद कर सकते हैं"
            ],
            [
              "सर्वर लॉग",
              "IP पता, पहुँच का समय, अनुरोध का URL (जिसमें उपयोगकर्ता नाम, डिवाइस पहचानकर्ता, बातचीत पहचानकर्ता या ऑर्डर नंबर हो सकता है), स्थिति कोड, प्रतिक्रिया का आकार, रेफ़र करने वाला पृष्ठ और ब्राउज़र की जानकारी",
              "सेवा को सुरक्षित रखें, हमलों को कम करें, दोषों का निदान करें",
              "सुरक्षित सेवा संचालित करने में हमारी वैध हित (अनुच्छेद 6(1)(f))"
            ],
            [
              "टीम/फ़र्म ज्ञान भंडार (Team Vault) सिंक",
              "सदस्यों द्वारा टीम या फ़र्म भंडार में रखे गए Markdown नोट्स, अटैचमेंट और फ़ाइल/फ़ोल्डर के नाम; हर संस्करण के लेखक की खाता ID और समय; फ़ोल्डर लॉक",
              "टीम सदस्यों के बीच भंडार सिंक करना, संस्करण इतिहास रखना और पुनर्स्थापना की सुविधा देना, फ़ोल्डर लॉक लागू करना",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ],
            [
              "टीम वर्कलोड बोर्ड (वैकल्पिक)",
              "प्रति सदस्य और प्रति दिन: सक्रिय मिनट, ऐप खोलने की संख्या, AI बातचीत, AI टूल कॉल, AI और मैन्युअल संपादनों की संख्या, बनाए गए प्रोजेक्ट, असाइन न किए गए कार्य; प्रति प्रोजेक्ट: मिनट, AI बातचीत और संपादन, प्रोजेक्ट का नाम केवल तब जब टीम प्रोजेक्ट नाम साझा करती है (अन्यथा एक गुमनाम कोड)",
              "टीम और फ़र्म प्रबंधकों को वर्कलोड बोर्ड दिखाना",
              "अनुबंध का निष्पादन (अनुच्छेद 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**उपयोग आँकड़ों के बारे में:** इस नीति के प्रभावी होने की तारीख से अंतरराष्ट्रीय साइट डेस्कटॉप एप्लिकेशन से उपयोग आँकड़े स्वीकार नहीं करती और जो भी प्राप्त हों उन्हें हटा देती है; सर्वर लॉग क्या दर्ज करते हैं, यह ऊपर की तालिका में बताया गया है। डेस्कटॉप एप्लिकेशन का कोई भावी संस्करण पहले यह समझाएगा कि हमें ये आँकड़े मिलते हैं और क्यों, और पूछेगा कि क्या आप इन्हें चालू करना चाहते हैं। चालू होने के बाद आप इन्हें कभी भी सेटिंग्स में बंद कर सकते हैं; उत्पाद में और कुछ नहीं बदलता। आपके यह चयन करने से पहले जमा हुए आँकड़े हम स्वीकार नहीं करते। ये आँकड़े एक यादृच्छिक इंस्टॉल पहचानकर्ता का उपयोग करते हैं, आपके खाते से जुड़े नहीं होते और इनमें दस्तावेज़ की कोई सामग्री नहीं होती।"
        },
        {
          "type": "p",
          "text": "जहाँ हम वैध हितों पर निर्भर करते हैं, वहाँ प्रसंस्करण सुरक्षा और खराबी के निदान तक सीमित है, और आप खंड 10 के तहत किसी भी समय आपत्ति कर सकते हैं।"
        },
        {
          "type": "p",
          "text": "खाता बनाने और चलाने के लिए आवश्यक डेटा आपको देना होगा। अन्य सुविधाओं के लिए आवश्यक डेटा तभी ज़रूरी है जब आप उनका उपयोग करें। सहमति पर आधारित हर चीज़ वैकल्पिक है।"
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
            "आपके दस्तावेज़, केस फ़ाइलें या प्रोजेक्ट फ़ाइलें और उनकी सामग्री — ये डिफ़ॉल्ट रूप से आपके डिवाइस पर रहती हैं, सिवाय उसके जो आप ऑनलाइन सुविधाओं का उपयोग करते समय भेजते हैं;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "सरकारी पहचान संख्याएँ, भुगतान कार्ड नंबर (उन्हें Stripe संभालती है और हम उन्हें कभी नहीं देखते), स्थान, संपर्क, कॉल लॉग, संदेश या फ़ोटो लाइब्रेरी (उन फ़ाइलों को छोड़कर जिन्हें आप अपलोड करना चुनते हैं);",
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
          "text": "साइट ये कुकीज़ सेट करती है। आप इन्हें अपने ब्राउज़र में ब्लॉक कर सकते हैं या हटा सकते हैं:"
        },
        {
          "type": "table",
          "head": [
            "नाम",
            "Purpose",
            "Attributes",
            "Lifetime"
          ],
          "rows": [
            [
              "awd_session",
              "Keeps you signed in",
              "HttpOnly, SameSite=Lax, Secure",
              "30 दिन"
            ],
            [
              "awd_site",
              "आपकी चुनी हुई साइट याद रखती है",
              "SameSite=Lax",
              "1 वर्ष"
            ],
            [
              "awd_lang",
              "आपकी चुनी हुई भाषा याद रखती है",
              "SameSite=Lax",
              "1 वर्ष"
            ]
          ]
        },
        {
          "type": "p",
          "text": "साइट आपके ब्राउज़र के लोकल स्टोरेज में एक अधूरा Skill ड्राफ़्ट और यह निशान भी रखती है कि आपने डेस्कटॉप एप्लिकेशन इंस्टॉल कर लिया है। मानव सत्यापन वाले पृष्ठ आपका IP पता तथा ब्राउज़र और डिवाइस के संकेत Cloudflare को भेजते हैं, सत्यापन के लिए और उसकी बॉट पहचान को बेहतर बनाने के लिए।"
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
            "उत्पाद में सुधार: उपयोग आँकड़ों से मिला समेकित डेटा, जो दिखाता है कि कौन-सी सुविधाएँ उपयोग होती हैं और लोग कहाँ छोड़ देते हैं;",
            "Handling your feedback: reading what you send, reproducing the problem, fixing it and replying to you;",
            "Legal obligations: keeping the tax and accounting records the law requires;",
            "Communicating with you: service changes, security incidents, changes to the terms."
          ]
        },
        {
          "type": "p",
          "text": "We do not use the data for anything else. If we ever need to, we will ask for your consent separately. We do not use personal data for targeted advertising or differential pricing, and we do not send marketing email unless you ask us to."
        }
      ]
    },
    {
      "id": "third-parties",
      "title": "6. Disclosure and third parties",
      "blocks": [
        {
          "type": "callout",
          "text": "**Recipients of add-in AI requests.** Official add-in requests reach the AI WorkDeck cloud backend, then **OpenRouter**, then the inference provider serving the selected model. Available model developers include DeepSeek, Z.ai, Moonshot AI, Alibaba/Qwen, Anthropic, Google, OpenAI and xAI. A model's developer and its inference host can differ depending on routing. Requests include the current question, necessary conversation history, the current document and references the user selects. OpenRouter and each inference provider have their own retention, training and processing-location policies; our transient processing rule does not promise third-party zero retention. See the OpenRouter provider list (https://openrouter.ai/providers/) and OpenRouter privacy policy (https://openrouter.ai/privacy/)."
        },
        {
          "type": "p",
          "text": "हम आपका व्यक्तिगत डेटा तीसरे पक्षों को नहीं देते, निम्नलिखित स्थितियों को छोड़कर।"
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Data",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "संयुक्त राज्य अमेरिका और Stripe द्वारा प्रकाशित अन्य स्थान"
            ],
            [
              "{__T_G_nameEn__}",
              "अंतरराष्ट्रीय साइट के सर्वरों और उसके बैकअप में रखा डेटा",
              "सर्वर और बैकअप स्टोरेज के खाते इसके पास हैं",
              "मुख्यभूमि चीन; डेटा सिंगापुर में संग्रहीत है"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (हांगकांग)",
              "फ़ोन से अपलोड के ज़रिए रिले की गई फ़ाइलें",
              "फ़ोन से अपलोड वाला स्टोरेज खाता इसके पास है",
              "हांगकांग; फ़ाइलें सिंगापुर में संग्रहीत"
            ],
            [
              "OpenRouter, Inc. और आपके चुने हुए मॉडल का इन्फ़रेंस प्रदाता",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "संयुक्त राज्य अमेरिका; इन्फ़रेंस प्रदाता मॉडल पर निर्भर है"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "वेबसाइट, डेटाबेस, बैकअप और अपलोड की गई फ़ाइलों में संग्रहीत डेटा",
              "होस्टिंग और भंडारण",
              "Singapore"
            ],
            [
              "Resend",
              "ईमेल पता और संदेश",
              "कोड और सूचनाएँ भेजना",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "ईमेल पता और कोड",
              "मुख्यभूमि चीन के मेलबॉक्स पर कोड भेजना",
              "मुख्यभूमि चीन"
            ],
            [
              "Cloudflare",
              "IP पता, ब्राउज़र और डिवाइस के संकेत",
              "मानव सत्यापन",
              "संयुक्त राज्य अमेरिका और उसका वैश्विक नेटवर्क"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "खोज का उपयोग करते समय खोज शब्द",
              "वेब, कंपनी, प्रतिभूति और कानूनी खोज",
              "मुख्यभूमि चीन"
            ],
            [
              "Alibaba Cloud OCR और Tingwu",
              "आपकी भेजी गई तस्वीरें या रिकॉर्डिंग",
              "पाठ पहचान, ट्रांसक्रिप्शन",
              "मुख्यभूमि चीन"
            ],
            [
              "App Store और उसका पंजीकृत विक्रेता, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play और उसका पंजीकृत डेवलपर, Zhen Shan Mei Grace Legacy Limited",
              "आपकी स्टोर खरीदारियों के रिकॉर्ड",
              "स्टोर खरीदारियाँ संभालना",
              "संयुक्त राज्य अमेरिका, मुख्यभूमि चीन, हांगकांग"
            ],
            [
              "फ़ीडबैक इनबॉक्स",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "सिंगापुर; 0.93.0 से पहले के संस्करणों के लिए मुख्यभूमि चीन"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**AI सामग्री वास्तव में कहाँ जाती है, इस पर एक बात ध्यान देने योग्य है।** नीचे बताया गया सीधा डेस्कटॉप कनेक्शन Office/WPS ऐड-इन पर लागू नहीं होता, जो इस खंड में बताए गए होस्टेड मार्ग का उपयोग करता है। जब आप डेस्कटॉप एप्लिकेशन में प्लेटफ़ॉर्म AI चैनल का उपयोग करते हैं, तो आपकी सामग्री आपकी मशीन से **सीधे** OpenRouter को जाती है और कभी हमारे सर्वरों से होकर नहीं गुज़रती — हम केवल कोटा कुंजी जारी करते हैं और आपकी बातचीत नहीं देख सकते। जब आप वेबसाइट की “AI-सहायता से Skill ड्राफ़्टिंग” का उपयोग करते हैं, तो आपका टाइप किया हुआ संक्षिप्त विवरण हमारा सर्वर OpenRouter को रिले करता है। सामग्री उस देश के बाहर संसाधित हो सकती है जिसमें आप हैं। जब अंतरराष्ट्रीय साइट आपकी प्लेटफ़ॉर्म AI कुंजी और मॉडल सूची जारी करती है, तो वह हमारे अपने सर्वर पर रखे डेटाबेस में आपके IP पते से आपका देश या क्षेत्र खोजती है, ताकि तय कर सके कि आपके क्षेत्र में कौन-से मॉडल उपलब्ध हैं; यह खोज किसी तीसरे पक्ष को नहीं भेजी जाती, न आपका IP पता और न परिणाम संग्रहीत किया जाता है, और कोड केवल आपके डिवाइस पर अधिकतम 24 घंटे तक कैश रहता है।"
        },
        {
          "type": "p",
          "text": "**ऐप अपडेट की जाँच।** साइट चुन लेने के बाद डेस्कटॉप ऐप समय-समय पर एक हस्ताक्षरित अपडेट मैनिफ़ेस्ट डाउनलोड करता है और नया संस्करण मौजूद होने पर उससे मेल खाता अपडेट पैकेज या इंस्टॉलर डाउनलोड करता है। डाउनलोड की गई हर चीज़ का उपयोग से पहले ऐप में अंतर्निहित सार्वजनिक कुंजी और मैनिफ़ेस्ट के हैश से सत्यापन होता है। ये अनुरोध केवल फ़ाइलें लाते हैं; कोई दस्तावेज़, प्रोजेक्ट या खाता डेटा अपलोड नहीं होता, और सर्वर को आपका IP पता, अनुरोध का समय और अनुरोध का URL प्राप्त होता है। उपयोग किए जाने वाले होस्ट: अपडेट स्रोत www.aiworkdeck.com (Beijing Gongfu द्वारा संचालित, /update/desktop/ पथ) और github.com पर GitHub Release डाउनलोड (फ़ाइल देने के लिए GitHub अपने फ़ाइल-स्टोरेज होस्ट पर रीडायरेक्ट करता है)। चीन साइट पहले उस अपडेट स्रोत को और फिर GitHub को आज़माती है; अंतरराष्ट्रीय साइट पहले GitHub को आज़माती है और, **यदि GitHub तक पहुँचा नहीं जा सकता (उदाहरण के लिए मुख्यभूमि चीन के नेटवर्क पर), तो उस अपडेट स्रोत पर लौटती है**, जो वही हस्ताक्षरित फ़ाइलें देता है। क्लीन बिल्ड केवल इंस्टॉलर में अंकित अपडेट स्रोत का उपयोग करते हैं, और अलग-थलग इंस्टेंस (उदाहरण के लिए जिनमें AWD_HOME सेट है) अपडेट की जाँच नहीं करते।"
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
          "text": "उत्पाद संबंधी फ़ीडबैक पूरी तरह वैकल्पिक है। उसमें क्लाइंट की सामग्री, मामले का विवरण या गोपनीय जानकारी शामिल न करें।"
        },
        {
          "type": "p",
          "text": "डेस्कटॉप एप्लिकेशन इसके बजाय आपके अपने मॉडल प्रदाता या स्थानीय मॉडल का उपयोग कर सकता है; तब AI सामग्री OpenRouter से होकर नहीं गुज़रती।"
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**ऐड-इन के दस्तावेज़ और बातचीत का प्रतिधारण।** इनलाइन दस्तावेज़ का पाठ और टूल के कच्चे आर्ग्युमेंट/परिणाम वर्तमान टर्न और अस्थायी मेमोरी कैश के लिए उपयोग होते हैं, अनुरोध कतार या बातचीत इतिहास में संग्रहीत नहीं होते। ऐड-इन अपने-आप टिकाऊ बातचीत सारांश नहीं बनाता। कतार में लगा इनपुट पाठ अधिकतम 30 मिनट बाद समाप्त हो जाता है और उससे पहले भी हटाया जा सकता है या रीस्टार्ट होने पर खो सकता है; तब नया अपलोड आवश्यक होता है। उपयोगकर्ता के संदेश, AI के उत्तर और तर्क बातचीत इतिहास के रूप में **तब तक रहते हैं जब तक उपयोगकर्ता बातचीत को हटा न दे, और उनकी कोई अलग स्वचालित समाप्ति नहीं है**। इसमें उपयोगकर्ता द्वारा चिपकाया गया या AI द्वारा उद्धृत दस्तावेज़ पाठ शामिल है। बातचीत हटाने पर कतार के अनुरोध और उनसे बने सारांश भी हट जाते हैं और दस्तावेज़ कैश साफ़ हो जाते हैं; बिलिंग उपयोग रिकॉर्ड बने रहते हैं। डेस्कटॉप प्रोजेक्ट में पहले ही मिरर हो चुकी प्रतियाँ उस प्रोजेक्ट के नियमों के अधीन हैं और क्लाउड बातचीत हटाने से दूरस्थ रूप से नहीं मिटतीं। पहले के संस्करण इनलाइन पाठ को कतार में और टूल के अंश और सारांश बातचीत भंडारण में रखते थे। परिचालन बैकअप और तीसरे पक्षों को पहले ही भेजी जा चुकी सामग्री अलग हैं; यह हर प्रति को पूर्वव्यापी रूप से मिटाने का वादा नहीं है।"
        },
        {
          "type": "table",
          "head": [
            "श्रेणी",
            "Retention"
          ],
          "rows": [
            [
              "Account information",
              "While the account exists; deleted or anonymised within 30 days of you closing it"
            ],
            [
              "Session tokens",
              "30 days, then expire automatically"
            ],
            [
              "Account key hashes",
              "Deleted on revocation or account closure"
            ],
            [
              "Orders, ledger, tax and invoicing records",
              "{__T_C_financialRetention__}"
            ],
            [
              "Plaza सबमिशन",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "उत्पाद प्रतिक्रिया",
              "24 months, or until the reported issue is closed and any reply to you is sent, whichever is later; deleted on request at any time"
            ],
            [
              "उपयोग आँकड़े",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "सर्वर लॉग",
              "छह कैलेंडर महीने"
            ],
            [
              "टीम/फ़र्म ज्ञान भंडार (Team Vault) सिंक",
              "टीम या फ़र्म के अस्तित्व में रहने तक रखा जाता है; हटाई गई फ़ाइलें और पिछले संस्करण इतिहास के रूप में रखे जाते हैं ताकि उन्हें पुनर्स्थापित किया जा सके; किसी सदस्य द्वारा लिखी गई सामग्री उसके टीम छोड़ने के बाद भी टीम भंडार में रहती है। किसी टीम या फ़र्म का पूरा भंडार हटाने के लिए हमसे संपर्क करें। भंडार की सामग्री AI मॉडल को केवल तब भेजी जाती है जब कोई सदस्य उसे पढ़ने वाली AI सुविधा का उपयोग करता है (उदाहरण के लिए AI चैट में टीम मेमोरी); हम इसका उपयोग मॉडल प्रशिक्षण के लिए नहीं करते"
            ],
            [
              "टीम वर्कलोड बोर्ड (वैकल्पिक)",
              "जब तक फ़र्म एडमिन (फ़र्म से बाहर की टीम के लिए टीम एडमिन) बोर्ड चालू नहीं करता, कुछ भी स्वीकार नहीं किया जाता; चालू करने पर डेस्कटॉप पिछले 30 दिनों तक का डेटा भेज सकते हैं। बंद करने पर डेटा छिप जाता है पर रखा जाता है। टीम के रहने तक रखा जाता है; दूसरी फ़र्म में जाने वाली टीम अपना इतिहास साथ ले जाती है, जिसे उस फ़र्म की मुख्य टीम के एडमिन देख सकते हैं। कोई सदस्य अपना खाता हटाता है तो उसका डेटा तुरंत गुमनाम कर दिया जाता है और टीम के पास केवल गुमनाम योग रहते हैं; आप हमसे इसे हटाने के लिए भी कह सकते हैं"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**हटाने के बारे में।** आप अपने खाता पृष्ठ से अपना खाता स्वयं बंद कर सकते हैं। 30 दिनों के भीतर हम आपकी प्रोफ़ाइल, क्रेडेंशियल, खाता कुंजी के हैश और सत्र डेटा हटा देते हैं, और वह सब कुछ अनाम कर देते हैं जो ऊपर दिए गए प्रतिधारण नियम के अंतर्गत नहीं आता। सर्वर लॉग और बैकअप प्रतियों के अलावा, जो ऊपर की तालिका और अगले पैराग्राफ़ के अनुसार चलते हैं, जो बचता है वह वित्तीय रिकॉर्ड है: ऑर्डर और लेजर की प्रविष्टियाँ, जिन्हें कर और कंपनी कानून का पालन करने के लिए आवश्यक लेन-देन पहचानकर्ता, राशि, कर डेटा और तारीखों तक सीमित कर दिया जाता है। उस हिस्से को अनुरोध पर हटाने की हमें अनुमति नहीं है, और इस स्थिति में कोई भी प्रदाता ईमानदारी से इसके विपरीत वादा नहीं कर सकता।"
        },
        {
          "type": "p",
          "text": "**क्लाउड बैकअप में प्रोजेक्ट इतिहास।** किसी प्रोजेक्ट का संस्करण इतिहास बंद करने (उसका इतिहास हटाने) या प्रोजेक्ट हटाने पर क्लाउड बैकअप से उस प्रोजेक्ट के इतिहास की प्रतियाँ भी हट जाती हैं (ऑफ़लाइन होने पर, अगले कनेक्शन पर); सर्वर बैकअप में मौजूद प्रतियाँ अगले पैराग्राफ़ के अंतर्गत आती हैं।"
        },
        {
          "type": "p",
          "text": "**बैकअप में प्रतियाँ।** जब आप सामग्री हटाते हैं या अपना खाता बंद करते हैं, तो बैकअप में मौजूद प्रतियाँ तुरंत गायब नहीं होतीं। बैकअप स्टोरेज में नियमित बैकअप 21-दिन की समाप्ति के नियम के तहत हटाए जाते हैं, पुराने संस्करण 7 दिन और रखे जाते हैं, और सर्वर पर नियमित बैकअप क्रम से नए बैकअप द्वारा बदल दिए जाते हैं।"
        },
        {
          "type": "p",
          "text": "Beyond these periods we delete or anonymise. Where the law requires longer, the law governs."
        }
      ]
    },
    {
      "id": "security",
      "title": "9. How we protect it",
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
          "text": "इनका प्रयोग कैसे करें: अपने खाता पृष्ठ से अपना विवरण संपादित करें, खाता कुंजियाँ रद्द करें और अपना खाता बंद करें; डेस्कटॉप सेटिंग्स में उपयोग आँकड़े बंद करें। किसी अन्य बात के लिए {__T_E_contactEmail__} पर लिखें और बताएँ कि आप किस खाते की बात कर रहे हैं और क्या चाहते हैं। हम आपसे अपनी पहचान सत्यापित करने को कह सकते हैं, और इसके लिए आवश्यकता से अधिक पहचान संबंधी डेटा नहीं माँगेंगे।"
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
          "text": "ऐसे किसी मामले की जानकारी होने पर माता-पिता या अभिभावक हमसे {__T_E_contactEmail__} पर संपर्क कर सकते हैं और हम बिना देरी के उस पर कार्रवाई करेंगे।"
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
          "text": "इस नीति या आपके व्यक्तिगत डेटा के हमारे प्रबंधन के बारे में किसी भी प्रश्न, अनुरोध या शिकायत के लिए {__T_E_contactEmail__} पर लिखें। हम एक महीने के भीतर उत्तर देते हैं।"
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
