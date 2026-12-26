// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/ko.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'ko');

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
  "eyebrow": "법적 고지",
  "title": "개인정보처리방침",
  "effectiveLabel": "시행일: {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "데스크톱의 문서, 프로젝트 및 작업 기록은 기본적으로 귀하의 컴퓨터에 남습니다. 귀하가 AI 또는 Office/WPS 애드인과 같은 온라인 기능을 사용하기로 선택한 경우에만 콘텐츠가 컴퓨터 밖으로 전송됩니다. 당사는 귀하의 콘텐츠를 모델 학습에 사용하지 않으며 개인정보를 판매하지 않습니다.",
  "intro": "본 방침은 귀하가 www.workdeck.ai와 AI WorkDeck 데스크톱 애플리케이션을 이용할 때 {__T_E_nameEn__}가 개인정보를 어떻게 수집, 이용, 저장 및 공개하는지, 그리고 귀하에게 어떤 권리가 있는지 설명합니다. 전문을 읽으시기를 권합니다. 요점만 확인하려면 아래 요약을 보십시오.",
  "highlightsTitle": "간략 요약",
  "highlights": [
    "**Office/WPS 애드인은 클라우드 처리를 사용합니다.** 현재 문서, 필요한 대화 기록 및 귀하가 선택한 참고 자료가 당사의 호스팅 백엔드로 전송되며, 이후 OpenRouter와 선택한 모델을 제공하는 추론 공급자로 전달됩니다. 문서 본문 원본은 임시 메모리를 사용하며, 사용자 메시지, AI 응답 및 추론 내용은 대화를 삭제할 때까지 보관됩니다. 자세한 내용은 제6조 및 제8조를 참조하십시오.",
    "**데스크톱 애플리케이션은 기본적으로 데이터를 로컬에 저장합니다.** 온라인 기능을 사용하면 해당 기능에 필요한 콘텐츠가 관련 서버 또는 제공업체로 전송됩니다. 제6조를 참조하십시오. 당사는 귀하의 콘텐츠를 모델 학습에 사용하지 않습니다.",
    "**쿠키.** 이 사이트는 로그인 상태를 유지하고 귀하의 사이트와 언어를 기억하는 용도로만 쿠키를 사용합니다. 분석 또는 광고 쿠키는 없습니다. 제4조를 참조하십시오.",
    "**데스크톱 사용 통계**: 국제 사이트는 현재 데스크톱 애플리케이션의 사용 통계를 받지 않습니다. 향후 버전에서는 먼저 귀하에게 묻고, 동의하는 경우에만 전송합니다.",
    "**귀하의 데이터는 귀하가 있는 국가 밖에서 처리될 수 있습니다**. 여기에는 싱가포르, 미국 및 중국 본토가 포함됩니다. 제6조와 제7조를 참조하십시오.",
    "계정 페이지에서 **직접 계정을 삭제할 수 있습니다**. 당사는 30일 이내에 귀하의 데이터를 삭제하거나 익명화합니다. 다만 법적으로 보관해야 하는 거래 기록과 백업에 있는 사본은 제외합니다. 제8조를 참조하십시오.",
    "**귀하의 권리**(열람, 정정, 삭제, 이동, 처리 제한, 반대, 동의 철회)는 제10조에 명시되어 있습니다. {__T_E_contactEmail__}로 보내 주시면 당사는 한 달 이내에 답변합니다. 귀하가 거주하는 곳의 개인정보 보호 감독기관에 민원을 제기할 수도 있습니다.",
    "{__T_C_separateServices__}"
  ],
  "tocTitle": "목차",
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
          "text": "권리 행사를 포함하여 개인정보 또는 데이터 보호에 관한 모든 사항은 {__T_E_contactEmail__}로 문의하십시오. 이 주소는 데이터 보호 책임자에게 전달됩니다."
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
          "text": "본 방침의 발효일부터 당사가 국제 사이트의 개인정보 처리자입니다. 그 전에는 Beijing Gongfu였습니다. 당사는 그 전에 수집된 계정, 거래 및 콘텐츠 데이터를 본 방침에 따라 계속 처리합니다. 귀하의 권리에는 영향이 없습니다."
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
            "데이터",
            "Purpose",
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
              "Plaza submissions",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "AI, 업로드, 공유 또는 백업 이용",
              "귀하가 제출하는 콘텐츠와 해당 기능에 필요한 맥락 정보",
              "귀하가 이용하는 기능 제공",
              "귀하 본인에 관한 데이터의 경우, 계약의 이행(제6(1)(b)조)"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "데스크톱 사용 통계",
              "무작위 설치 식별자, 날짜, 앱 버전 및 플랫폼; 기능별 및 AI 제공업체, 모델, 도구, Skill, 사안 유형별 사용 횟수; 토큰 사용량, 비용 및 활성 시간(분). 상세 이벤트는 별도로 켜야 합니다",
              "Measure activity and feature use, diagnose crashes",
              "귀하의 동의(제6(1)(a)조). 데스크톱 애플리케이션의 새 버전이 귀하의 동의를 요청하기 전까지 국제 사이트는 이를 받지 않습니다. 동의한 후에는 언제든지 끌 수 있습니다"
            ],
            [
              "Server logs",
              "IP 주소, 접속 시각, 요청 URL(사용자 이름, 기기 식별자, 대화 식별자 또는 주문 번호가 포함될 수 있음), 상태 코드, 응답 크기, 참조 페이지 및 브라우저 정보",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "팀/로펌 지식 저장소(Team Vault) 동기화",
              "구성원이 팀 또는 로펌 지식 저장소에 넣은 Markdown 노트, 첨부 파일, 파일·폴더 이름; 각 버전의 작성자 계정 ID와 시각; 폴더 잠금 상태",
              "팀 구성원 간 지식 저장소 동기화, 버전 기록 보관 및 되돌리기, 폴더 잠금 적용",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "팀 업무량 보드(선택)",
              "구성원·일자별: 활동 시간(분), 앱 실행 횟수, AI 대화 횟수, AI 도구 호출 횟수, AI 및 수동 편집 횟수, 생성한 프로젝트 수, 미배정 작업 수. 프로젝트별: 시간(분), AI 대화 및 편집 횟수. 프로젝트 이름은 팀이 '프로젝트 이름 공유'를 켠 경우에만 포함(그 외에는 익명 코드)",
              "팀 및 로펌 관리자에게 업무량 보드를 보여주기 위해",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**사용 통계에 관하여:** 본 방침의 발효일부터 국제 사이트는 데스크톱 애플리케이션의 사용 통계를 받지 않으며, 수신하는 경우 폐기합니다. 서버 로그에 기록되는 항목은 위 표에 나와 있습니다. 데스크톱 애플리케이션의 향후 버전에서는 먼저 당사가 이 통계를 받는다는 점과 그 이유를 설명하고, 이를 켤지 여부를 묻습니다. 켠 후에도 설정에서 언제든지 끌 수 있으며, 제품의 다른 부분은 달라지지 않습니다. 당사는 귀하가 그 선택을 하기 전에 쌓인 통계는 받지 않습니다. 이 통계는 무작위 설치 식별자를 사용하고, 귀하의 계정과 연결되지 않으며, 문서 내용을 포함하지 않습니다."
        },
        {
          "type": "p",
          "text": "당사가 정당한 이익을 근거로 하는 경우, 처리는 보안 및 장애 진단에 한정되며, 귀하는 제10조에 따라 언제든지 이의를 제기할 수 있습니다."
        },
        {
          "type": "p",
          "text": "계정을 만들고 운영하는 데 필요한 데이터는 제공해야 합니다. 다른 기능에 필요한 데이터는 해당 기능을 이용할 때에만 요구됩니다. 동의에 근거한 모든 항목은 선택 사항입니다."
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
            "귀하의 문서, 사건 파일 또는 프로젝트 파일과 그 내용 — 온라인 기능을 사용할 때 귀하가 보내는 것을 제외하고는 기본적으로 귀하의 기기에 남습니다.",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "정부 발급 식별번호, 결제 카드 번호(Stripe가 처리하며 당사는 이를 보지 않습니다), 위치, 연락처, 통화 기록, 메시지 또는 사진 보관함(귀하가 업로드하기로 선택한 파일은 제외).",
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
          "text": "이 사이트는 다음 쿠키를 설정합니다. 브라우저에서 차단하거나 삭제할 수 있습니다."
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Purpose",
            "Attributes",
            "Lifetime"
          ],
          "rows": [
            [
              "awd_session",
              "Keeps you signed in",
              "HttpOnly, SameSite=Lax, Secure",
              "30일"
            ],
            [
              "awd_site",
              "선택한 사이트를 기억합니다",
              "SameSite=Lax",
              "1년"
            ],
            [
              "awd_lang",
              "선택한 언어를 기억합니다",
              "SameSite=Lax",
              "1년"
            ]
          ]
        },
        {
          "type": "p",
          "text": "이 사이트는 또한 작성 중인 Skill 초안과 데스크톱 애플리케이션을 설치했다는 표시를 브라우저의 로컬 저장소에 보관합니다. 사람 확인 기능이 있는 페이지는 확인 및 해당 업체의 봇 탐지 개선을 위해 귀하의 IP 주소와 브라우저 및 기기 신호를 Cloudflare에 전송합니다."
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
            "제품 개선: 사용 통계의 집계 데이터를 통해 어떤 기능이 사용되고 어디에서 이용자가 이탈하는지 파악합니다.",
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
          "text": "당사는 다음의 경우를 제외하고 귀하의 개인정보를 제3자에게 제공하지 않습니다."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "데이터",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "미국 및 Stripe가 공개한 기타 위치"
            ],
            [
              "{__T_G_nameEn__}",
              "국제 사이트의 서버와 백업에 보관되는 데이터",
              "서버 및 백업 저장소 계정 보유",
              "중국 본토; 데이터는 싱가포르에 저장됩니다"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited(홍콩)",
              "휴대폰 업로드를 통해 중계되는 파일",
              "휴대폰 업로드 저장소 계정 보유",
              "홍콩; 파일은 싱가포르에 저장됩니다"
            ],
            [
              "OpenRouter, Inc. 및 귀하가 선택한 모델의 추론 제공업체",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "미국; 추론 제공업체는 모델에 따라 다릅니다"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "웹사이트, 데이터베이스, 백업 및 업로드한 파일에 저장된 데이터",
              "호스팅 및 저장",
              "Singapore"
            ],
            [
              "Resend",
              "이메일 주소 및 메시지",
              "인증 코드 및 알림 발송",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "이메일 주소 및 인증 코드",
              "중국 본토 메일함으로 인증 코드 발송",
              "중국 본토"
            ],
            [
              "Cloudflare",
              "IP 주소, 브라우저 및 기기 신호",
              "사람 확인",
              "미국 및 해당 업체의 글로벌 네트워크"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "검색 기능을 사용할 때의 검색어",
              "웹, 기업, 증권 및 법률 검색",
              "중국 본토"
            ],
            [
              "Alibaba Cloud OCR 및 Tingwu",
              "귀하가 제출하는 이미지 또는 녹음",
              "문자 인식, 음성 전사",
              "중국 본토"
            ],
            [
              "App Store 및 그 등록 판매자인 Beijing Jingwei Zi Yi Technology Co Ltd; Google Play 및 그 등록 개발자인 Zhen Shan Mei Grace Legacy Limited",
              "스토어 구매 기록",
              "스토어 구매 처리",
              "미국, 중국 본토, 홍콩"
            ],
            [
              "피드백 수신함",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "싱가포르; 0.93.0보다 이전 버전은 중국 본토"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**AI 콘텐츠가 실제로 어디로 가는지는 따로 설명할 필요가 있습니다.** 아래에 설명하는 데스크톱 직접 연결은 Office/WPS 애드인에는 적용되지 않으며, 애드인은 본 조에 정한 호스팅 경로를 사용합니다. 데스크톱 애플리케이션에서 플랫폼 AI 채널을 사용하면 귀하의 콘텐츠는 귀하의 컴퓨터에서 OpenRouter로 **직접** 전송되며 당사 서버를 거치지 않습니다. 당사는 할당량 키를 발급할 뿐이며 귀하의 대화를 볼 수 없습니다. 당사 웹사이트의 “AI 지원 Skill 초안 작성”을 사용하면 귀하가 입력한 요청 설명은 당사 서버를 통해 OpenRouter로 중계됩니다. 콘텐츠는 귀하가 있는 국가 밖에서 처리될 수 있습니다. 국제 사이트가 귀하의 플랫폼 AI 키와 모델 목록을 발급할 때에는 귀하의 지역에서 사용할 수 있는 모델을 결정하기 위해 당사 자체 서버에 보관된 데이터베이스에서 귀하의 IP 주소로 국가 또는 지역을 조회합니다. 이 조회는 어떤 제3자에게도 전송되지 않고, IP 주소와 조회 결과는 저장되지 않으며, 해당 국가·지역 코드는 귀하의 기기에만 최대 24시간 동안 캐시됩니다."
        },
        {
          "type": "p",
          "text": "**앱 업데이트 확인.** 사이트를 선택하면 데스크톱 앱은 서명된 업데이트 매니페스트를 주기적으로 내려받고, 새 버전이 있으면 해당 업데이트 패키지 또는 설치 프로그램을 내려받습니다. 내려받은 모든 항목은 사용 전에 앱에 내장된 공개 키와 매니페스트의 해시로 검증합니다. 이러한 요청은 파일을 가져오기만 하며, 문서, 프로젝트 또는 계정 데이터는 업로드되지 않고, 서버는 귀하의 IP 주소, 요청 시각 및 요청 URL을 수신합니다. 사용하는 호스트: 업데이트 소스 www.aiworkdeck.com(Beijing Gongfu 운영, /update/desktop/ 경로)과 github.com의 GitHub Release 다운로드(GitHub는 파일을 제공하기 위해 자체 파일 저장 호스트로 리디렉션합니다). 중국 사이트는 이 업데이트 소스를 먼저, GitHub를 그다음에 시도합니다. 국제 사이트는 GitHub를 먼저 시도하고, **GitHub에 연결할 수 없는 경우(예: 중국 본토 네트워크) 해당 업데이트 소스로 전환하며**, 이 소스는 동일한 서명 파일을 제공합니다. 클린 빌드는 설치 프로그램에 기록된 업데이트 소스만 사용하며, 격리된 인스턴스(예: AWD_HOME이 설정된 경우)는 업데이트를 확인하지 않습니다."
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
          "text": "제품 피드백은 전적으로 선택 사항입니다. 의뢰인 자료, 사건 세부 정보 또는 기밀 정보를 포함하지 마십시오."
        },
        {
          "type": "p",
          "text": "데스크톱 애플리케이션에서는 대신 귀하의 모델 제공업체나 로컬 모델을 사용할 수 있으며, 이 경우 AI 콘텐츠는 OpenRouter를 거치지 않습니다."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**애드인 문서 및 대화 보관.** 인라인 문서 본문과 원시 도구 인수 및 결과는 현재 턴과 일시적인 메모리 캐시에 사용되며, 요청 대기열이나 대화 기록에 저장되지 않습니다. 애드인은 영구적인 대화 요약을 자동으로 만들지 않습니다. 대기열에 있는 입력 본문은 최대 30분 후 만료되며, 그 전에 제거되거나 재시작 시 유실될 수 있습니다. 이 경우 새로 업로드해야 합니다. 사용자 메시지, AI 답변 및 추론 내용은 **사용자가 해당 대화를 삭제할 때까지 대화 기록으로 남으며, 별도의 자동 만료는 없습니다**. 여기에는 사용자가 붙여 넣었거나 AI가 인용한 문서 텍스트가 포함됩니다. 대화를 삭제하면 대기열의 요청과 파생된 요약도 제거되고 문서 캐시가 지워집니다. 과금 사용 기록은 남습니다. 이미 데스크톱 프로젝트에 미러링된 사본은 해당 프로젝트의 규칙을 따르며, 클라우드 대화를 삭제해도 원격으로 지워지지 않습니다. 이전 버전은 인라인 본문을 대기열에, 도구 발췌문과 요약을 대화 저장소에 저장했습니다. 운영 백업과 이미 제3자에게 전송된 자료는 별개이며, 이는 모든 사본을 소급하여 삭제한다는 약속이 아닙니다."
        },
        {
          "type": "table",
          "head": [
            "Category",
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
              "Plaza submissions",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "Product feedback",
              "24 months, or until the reported issue is closed and any reply to you is sent, whichever is later; deleted on request at any time"
            ],
            [
              "사용 통계",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "역월 기준 여섯 달"
            ],
            [
              "팀/로펌 지식 저장소(Team Vault) 동기화",
              "팀 또는 로펌이 존속하는 동안 보관합니다. 삭제된 파일과 이전 버전은 복원할 수 있도록 기록으로 보관합니다. 구성원이 팀을 떠나도 그가 작성한 내용은 팀 지식 저장소에 남습니다. 팀 또는 로펌 지식 저장소 전체 삭제는 문의해 주십시오. 지식 저장소 내용은 구성원이 이를 읽는 AI 기능(예: AI 채팅의 팀 메모리)을 사용할 때에만 AI 모델로 전송되며, 당사는 이를 모델 학습에 사용하지 않습니다"
            ],
            [
              "팀 업무량 보드(선택)",
              "로펌 관리자(로펌에 속하지 않은 팀은 팀 관리자)가 보드를 켜기 전에는 아무것도 받지 않습니다. 켜면 데스크톱이 최근 30일분까지 보낼 수 있습니다. 끄면 데이터는 숨겨지지만 보관됩니다. 팀이 존속하는 동안 보관하며, 팀이 다른 로펌으로 옮기면 기록도 함께 옮겨가 새 로펌 본부 팀의 관리자가 볼 수 있습니다. 구성원이 계정을 삭제하면 해당 데이터는 즉시 익명화되어 팀에는 익명 합계만 남습니다. 삭제를 원하면 문의해 주십시오"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**삭제에 관하여.** 계정 페이지에서 직접 계정을 폐쇄할 수 있습니다. 당사는 30일 이내에 귀하의 프로필, 자격 증명, 계정 키 해시 및 세션 데이터를 삭제하고, 위의 보관 규칙이 적용되지 않는 그 밖의 모든 것을 익명화합니다. 위 표와 다음 단락에 따르는 서버 로그와 백업 사본을 제외하면, 남는 것은 재무 기록입니다. 즉, 세법과 회사법을 충족하는 데 필요한 거래 식별자, 금액, 세금 데이터 및 날짜만 남긴 주문 및 원장 행입니다. 이 부분은 요청이 있어도 당사가 삭제할 수 없으며, 이러한 입장에 있는 어떤 제공업체도 그렇지 않다고 정직하게 약속할 수 없습니다."
        },
        {
          "type": "p",
          "text": "**클라우드 백업의 프로젝트 기록.** 프로젝트의 버전 기록을 끄거나(해당 기록 삭제) 프로젝트를 삭제하면 그 프로젝트의 기록 사본도 클라우드 백업에서 삭제됩니다(오프라인인 경우 다음 연결 시). 서버 백업에 있는 사본은 다음 단락에서 다룹니다."
        },
        {
          "type": "p",
          "text": "**백업에 있는 사본.** 콘텐츠를 삭제하거나 계정을 폐쇄해도 백업에 있는 사본이 즉시 사라지지는 않습니다. 백업 저장소의 정기 백업은 21일 만료 규칙에 따라 삭제되며 이전 버전은 7일 더 보관되고, 서버의 정기 백업은 새 백업으로 차례로 교체됩니다."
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
            "**열람** — 당사가 귀하에 대한 데이터를 처리하는지, 그 내용과 이유를 확인하고 사본을 받을 수 있습니다(제15조);",
            "**정정** — 부정확하거나 불완전한 데이터의 정정을 요청할 수 있으며, 계정 정보는 직접 수정할 수도 있습니다(제16조);",
            "**삭제** — 목적이 달성된 경우, 동의를 철회한 경우, 정당한 이의가 인정된 경우 또는 불법적으로 처리된 경우 데이터 삭제를 요청할 수 있습니다. 계정을 종료하여 직접 이를 실행할 수 있으며, 그 한도는 제8조에 규정되어 있습니다(제17조);",
            "**이동** — 귀하가 제공한 데이터를 구조화되고 일반적으로 사용되며 기계 판독이 가능한 형식으로 받을 수 있고, 기술적으로 가능한 경우 다른 관리자에게 전송하도록 요청할 수 있습니다(제20조);",
            "**처리 제한** — 정확성 또는 적법성에 관한 분쟁이 해결될 때까지 처리를 중지하도록 요청할 수 있습니다(제18조);",
            "**이의 제기** — 제2조에 설명된 보안 로깅을 포함하여 당사의 정당한 이익에 기반한 처리에 이의를 제기할 수 있습니다(제21조);",
            "**동의 철회** — 텔레메트리 및 피드백 등 동의에 기반한 모든 사항에 대해 언제든 이유 없이 철회할 수 있습니다(제7조 제3항);",
            "**자동화된 의사결정의 대상이 되지 않을 권리** — 당사는 법적 또는 이에 준하는 중대한 효과를 발생시키는 자동화된 의사결정을 수행하지 않습니다(제22조);",
            "**감독기관에 불만 제기** — 제13조를 참조하십시오."
          ]
        },
        {
          "type": "p",
          "text": "권리 행사 방법: 계정 페이지에서 정보를 수정하고, 계정 키를 폐기하고, 계정을 폐쇄할 수 있습니다. 사용 통계는 데스크톱 설정에서 끌 수 있습니다. 그 밖의 사항은 해당 계정과 요청 내용을 적어 {__T_E_contactEmail__}로 보내 주십시오. 당사는 본인 확인을 요청할 수 있으며, 이를 위해 필요한 것보다 많은 식별 정보를 요구하지 않습니다."
        },
        {
          "type": "callout",
          "text": "**당사는 1개월 이내에 답변합니다.** 요청이 복잡하거나 여러 건인 경우 최대 2개월까지 연장할 수 있으며, 연장 사유를 첫 달 안에 알려드립니다. 이러한 권리 행사는 무료이며, 요청이 명백히 근거 없거나 과도한 경우에만 비용을 청구하거나 거부하며, 그 경우 그 이유를 설명합니다."
        }
      ]
    },
    {
      "id": "minors",
      "title": "11. 아동",
      "blocks": [
        {
          "type": "p",
          "text": "본 서비스는 전문가를 대상으로 하며 18세 미만에게는 제공되지 않습니다. 당사는 아동의 개인 데이터를 고의로 수집하지 않습니다. 아동에 대한 데이터를 보유하고 있음을 알게 되면 즉시 삭제합니다."
        },
        {
          "type": "p",
          "text": "이러한 사례를 알게 된 부모 또는 보호자는 {__T_E_contactEmail__}로 당사에 연락하실 수 있으며, 당사는 지체 없이 조치하겠습니다."
        }
      ]
    },
    {
      "id": "changes",
      "title": "14. 본 정책의 변경",
      "blocks": [
        {
          "type": "p",
          "text": "당사는 본 정책을 개정할 수 있습니다. 새로운 목적, 새로운 데이터 범주, 새로운 수신자 또는 새로운 이전 목적지 등 실질적인 변경이 있을 경우, 시행 최소 30일 전에 웹사이트 공지 및 이메일로 알려드리며, 법률이 요구하는 경우 새로운 동의를 구합니다."
        },
        {
          "type": "p",
          "text": "이 페이지 상단의 시행일은 항상 현재 버전을 반영합니다. 이전 버전은 이메일로 요청 시 제공됩니다."
        }
      ]
    },
    {
      "id": "contact",
      "title": "13. 연락처 및 불만",
      "blocks": [
        {
          "type": "p",
          "text": "본 방침 또는 당사의 귀하 개인정보 처리에 관한 문의, 요청 또는 불만은 {__T_E_contactEmail__}로 보내 주십시오. 당사는 한 달 이내에 답변합니다."
        },
        {
          "type": "p",
          "text": "먼저 당사에 알려주시기 바랍니다. 대부분의 문제는 직접 해결하는 것이 더 빠릅니다. 다만 그렇게 할 의무는 없으며, 다른 곳에 문의할 권리를 잃지 않습니다:"
        },
        {
          "type": "ul",
          "items": [
            "EEA에 거주하는 경우 거주지, 근무지 또는 침해가 발생한 것으로 추정되는 국가의 데이터 보호 기관에 불만을 제기할 수 있습니다;",
            "영국에 거주하는 경우 Information Commissioner's Office에 제기할 수 있습니다;",
            "홍콩에 거주하는 경우 Office of the Privacy Commissioner for Personal Data에 제기할 수 있습니다;",
            "그 외 지역에서는 거주지의 데이터 보호를 감독하는 기관에 제기할 수 있습니다."
          ]
        },
        {
          "type": "p",
          "text": "법적 구제를 추구하거나 서비스 약관에 명시된 분쟁 해결 절차를 이용할 수도 있습니다."
        }
      ]
    }
  ]
});
export default legalDoc;
