// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { FREE_CREDIT_RULE_DATE, siteConfig, siteConfigOf, SITE_LEGAL_EFFECTIVE_DATE } from '@/lib/site-config';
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
  SITE_LEGAL_EFFECTIVE_DATE,
  FREE_CREDIT_RULE_DATE,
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
  "title": "서비스 이용약관",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "intro": "본 약관은 귀하와 {__T_E_nameEn__}(“당사”) 간의 계약으로, www.workdeck.ai, AI WorkDeck 데스크톱 애플리케이션, Office 애드인, Skill 광장과 플러그인 광장 및 관련 서비스(통칭하여 “서비스”)에 적용됩니다. 계정을 등록하거나 계정 키를 생성하거나 그 밖의 방법으로 서비스를 이용함으로써 귀하는 본 약관을 읽고 이해하였으며 수락하였음을 확인합니다. 본 약관이 발효되기 전에 등록된 계정에 대해서는 제1조를 참조하십시오.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**AI 출력은 법률 자문이 아닙니다.** 당사는 법률 서비스를 제공하지 않으며, 서비스 이용으로 인해 변호사-의뢰인 관계 또는 대리 관계가 성립하지 않습니다. AI 출력에는 부정확한 사실, 폐지된 조항, 실제로 존재하지 않는 판례가 포함될 수 있습니다. 이를 근거로 삼기 전에 반드시 독립적으로 검증하셔야 합니다.",
    "**AI에 전송하는 콘텐츠에 대한 책임은 사용자에게 있습니다.** 플랫폼 AI 채널을 통해 전송하는 콘텐츠는 미국의 모델 제공업체로 전달됩니다. 공개가 허용되지 않는 자료는 제출하지 마십시오.",
    "**계정 키는 사용자의 자격 증명과 동일하게 취급됩니다.** 계정 키는 전체가 한 번만 표시되며, 유출로 인한 결과는 사용자의 책임입니다. 유출 시 계정에서 즉시 폐기하시기 바랍니다.",
    "**당사가 지급하는 Credits(크리에이터 수익, 선물, 코드 교환)는 적립 후 24개월 내에 만료되며 인출할 수 없습니다.** 사용자가 직접 충전한 Credits는 만료되지 않으며, 계정을 해지할 때 환불받을 수 있습니다. 사용 시 먼저 만료 예정 잔액부터 차감됩니다. 신규 가입 시 지급되는 Credits는 AI 등 사용량에 따라 과금되는 서비스에 사용되며, 기능이나 플러그인 구매에는 사용할 수 없습니다.",
    "**EU, EEA 또는 영국의 소비자인 경우, Credits 구매는 즉시 이행이 시작되는 것으로 해당 구매에 대한 14일 청약철회권이 소멸됩니다.** 결제 시 이에 대한 확인을 요청받게 됩니다. 단, 사용하지 않은 Credits의 구매분은 여전히 환불해 드립니다 — 제7조를 참조하세요.",
    "**당사의 책임은 제한됩니다** — 제12조를 참조하세요. 이 책임 한도는 당사의 고의 또는 중대한 과실에 대한 책임, 사망이나 신체 상해에 대한 책임, 또는 법률상 배제가 허용되지 않는 사항에 대한 책임에는 적용되지 않습니다.",
    "**분쟁은 홍콩 특별행정구 법률에 따라 홍콩국제중재센터(HKIAC)의 중재에 회부됩니다.** 제16조를 참조하십시오. 귀하가 소비자인 경우, 해당 조항은 귀하가 거주하는 곳의 강행법규에 따른 보호를 배제하지 않습니다.",
    "{__T_C_separateServices__}"
  ],
  "tocTitle": "Contents",
  "sections": [
    {
      "id": "parties",
      "title": "1. 당사자 및 적용 범위",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_operator__}"
        },
        {
          "type": "p",
          "text": "본 약관은 {__T_siteConfig_host__}, 데스크톱 애플리케이션, Office 애드인, Skill 및 플러그인 플라자, 그리고 당사가 제공할 수 있는 기타 관련 서비스에 적용됩니다. 오픈소스 라이선스로 배포되는 데스크톱 애플리케이션의 일부(코드 저장소의 LICENSE 파일 참조)는 해당 라이선스의 추가적인 규율을 받으며, 라이선스가 본 약관과 충돌하는 경우 해당 부분에는 라이선스가 우선합니다."
        },
        {
          "type": "callout",
          "text": "{__T_C_separateServices__}"
        },
        {
          "type": "p",
          "text": "본 약관의 발효일부터 당사가 국제 사이트를 운영합니다. 그 전에는 Beijing Gongfu가 운영했습니다. Beijing Gongfu는 국제 사이트의 서버 및 백업 저장소 계정을 보유합니다. 개인정보처리방침 제6조를 참조하십시오. Beijing Gongfu는 본 약관의 당사자가 아닙니다."
        },
        {
          "type": "p",
          "text": "**이전에 등록된 계정.** 본 약관이 발효되기 전에 가입한 경우, 본 약관은 귀하가 명시적으로 동의한 때부터 귀하에게 적용됩니다. 서비스를 계속 이용하는 것은 본 약관에 대한 동의로 간주되지 않으며, 귀하가 동의할 때까지 기존 계약이 계속 효력을 가집니다. 동의 여부와 관계없이 귀하의 계정, Credits 잔액, 구매한 이용 권한 및 계정 키는 계속 유효하며, 환불은 원래의 결제 수단으로 이루어집니다. 귀하가 이전에 국제 사이트에 대해 지급한 금액은 제12조의 책임 한도에 산입됩니다."
        },
        {
          "type": "p",
          "text": "본 약관은 영어와 중국어로 작성되었습니다. 두 버전 간에 불일치가 있는 경우 영어 버전이 우선합니다."
        }
      ]
    },
    {
      "id": "eligibility",
      "title": "2. 서비스 이용 자격",
      "blocks": [
        {
          "type": "p",
          "text": "본 서비스는 법률, 컴플라이언스 및 인접 분야 종사자와 조직을 위해 설계되었으며, 전문적 판단 능력을 갖춘 사용자를 전제로 합니다. 사용자는 본 약관을 체결할 법적 능력이 있거나, 소속 조직을 대신하여 본 약관에 동의할 적법한 권한이 있음을 확인합니다."
        },
        {
          "type": "p",
          "text": "본 서비스는 18세 미만에게 제공되지 않습니다. 당사는 어린이에게 서비스를 제공하거나 어린이로부터 정보를 수집하는 일을 의도적으로 하지 않습니다."
        },
        {
          "type": "p",
          "text": "사용자는 자신이 속한 지역에서 서비스 이용이 합법인지, 자신에게 적용되는 수출 통제, 제재 또는 업무상 제한이 있는지 확인할 책임이 있습니다. 당사에 적용되는 제재 또는 수출 통제 규정을 위반하게 되는 경우 서비스 제공을 거절하거나 중단할 수 있습니다."
        }
      ]
    },
    {
      "id": "account",
      "title": "3. 계정 및 계정 키",
      "blocks": [
        {
          "type": "p",
          "text": "가입 시 사용자 이름, 이메일 주소, 비밀번호가 필요합니다. 정확한 정보를 제공하고 자격 증명을 안전하게 관리해야 합니다. 이를 소홀히 하여 발생한 손해는 사용자가 부담합니다."
        },
        {
          "type": "p",
          "text": "계정 키(awdk_로 시작하는 문자열)는 데스크톱 애플리케이션과 Office 애드인을 웹사이트 계정에 연결합니다. 당사는 평문이 아닌 해시만 저장하므로, 분실한 키는 복구할 수 없으며 새로 발급만 가능합니다. 계정당 활성 키는 최대 10개까지 보유할 수 있습니다."
        },
        {
          "type": "callout",
          "text": "**계정 키를 보유한 자는 사용자 본인으로 간주됩니다.** 비밀번호처럼 관리하고, 양도·판매·게시하지 마십시오. 유출 시 계정에서 즉시 폐기하시기 바랍니다. 폐기 전 해당 키로 수행된 모든 작업과 발생한 모든 비용은 사용자의 책임입니다."
        },
        {
          "type": "p",
          "text": "당사는 합리적으로 필요한 경우 계정을 정지하거나 해지할 수 있습니다. 본 약관이나 법률 위반, 서비스 공격 또는 악용 목적의 계정 사용, 장기간의 비정상 활동, 사기 혐의 등이 그 예입니다. 긴급한 경우를 제외하고 사전에 통지하고 시정할 기회를 드립니다. 정당한 사유 없이 계정을 해지하는 경우, 미사용 충전 Credits를 환불해 드립니다."
        }
      ]
    },
    {
      "id": "ai",
      "title": "4. AI 기능의 기능과 한계",
      "blocks": [
        {
          "type": "callout",
          "text": "**The Service is a tool, not a legal service.** We are not a law firm, we do not give legal advice, and no lawyer-client, agency or other professional relationship arises from your use of the Service. Everything the AI produces — drafts, review comments, risk ratings, citation-check results — is working material for your consideration and is not a substitute for your own professional judgement."
        },
        {
          "type": "p",
          "text": "You accept the inherent limits of large language models: output is generated statistically rather than retrieved, and may contain statements contrary to fact, provisions that have been repealed or amended, and cases that do not exist or do not say what is claimed (commonly called \"hallucination\"). Features such as citation checking reduce but cannot eliminate this risk."
        },
        {
          "type": "p",
          "text": "The models available through the platform AI channel are trained predominantly on materials in English and Chinese and reflect that bias. Output about any particular jurisdiction — including your own — may be wrong in ways that are not obvious. Nothing in the Service is tuned to the law of any specific country."
        },
        {
          "type": "p",
          "text": "Accordingly, you undertake to verify AI output independently before using it in any external deliverable, any advice to a client, or any filing with a court or administrative authority. Consequences of using unverified output are yours."
        },
        {
          "type": "p",
          "text": "You must also observe the professional conduct and confidentiality rules that apply to you. Before submitting client or matter materials to the AI, you are responsible for deciding whether client consent is required and whether doing so is permitted in your jurisdiction and by your firm."
        }
      ]
    },
    {
      "id": "content",
      "title": "5. Your content and data",
      "blocks": [
        {
          "type": "p",
          "text": "The desktop application is local-first: your documents, projects and work history stay on your own device by default. We do not upload, retain or access them."
        },
        {
          "type": "p",
          "text": "예외는 귀하가 직접 실행하는 기능입니다. 플랫폼 AI 채널을 사용하면 귀하가 보내기로 선택한 콘텐츠는 모델 제공업체에서 처리됩니다. 네트워크 연결이 필요한 플러그인(음성 합성, 문서 분석)을 사용하면 관련 콘텐츠가 해당 제공업체로 전송됩니다. 팀 지식 저장소, 모바일 업로드 또는 클라우드 백업을 사용하면 관련 콘텐츠가 서버에 저장됩니다. 당사에 제품 피드백을 보내면 본문과 귀하가 첨부한 파일이 당사의 피드백 수신함에 업로드됩니다. 이러한 각 데이터 흐름과 서버의 위치는 개인정보처리방침에 명시되어 있습니다."
        },
        {
          "type": "p",
          "text": "You warrant that what you submit to the Service contains no information you are not permitted to disclose, no material infringing third-party intellectual property or trade secrets, and nothing unlawful. Claims, disputes or penalties arising from your content are yours to bear."
        },
        {
          "type": "p",
          "text": "You keep all rights in your own content. We do not use your documents to train models, and we do not pass them to anyone except as the Privacy Policy describes."
        }
      ]
    },
    {
      "id": "marketplace",
      "title": "6. Skill plaza and plugin plaza",
      "blocks": [
        {
          "type": "callout",
          "text": "**Paid submissions are not open on this site yet.** The plaza here currently lists free and first-party entries only. You can submit a free entry now; the creator revenue share described below applies from the point at which we open paid submissions, and we will announce that before it happens."
        },
        {
          "type": "p",
          "text": "You may submit entries to the Skill or plugin plaza. By submitting, you represent and warrant that the content is your own or fully licensed to you, that it infringes no third-party intellectual property, trade secret or other right, and that it contains no malicious code."
        },
        {
          "type": "p",
          "text": "So that we can run the plaza, you grant us a worldwide, non-exclusive, sublicensable, royalty-free license to store, reproduce, display and distribute your submission, to make it available for installation and update, and to quote and display it as reasonably needed to promote the Service. The license ends when your content is removed from the plaza, without affecting copies already distributed."
        },
        {
          "type": "p",
          "text": "We may review submissions and may decline to publish, or remove, content that appears to infringe, contains malicious code, is not fit to ship, or breaches the law or these Terms. Review is not an endorsement or warranty of quality, security or legality."
        },
        {
          "type": "callout",
          "text": "**Judge third-party content for yourself.** Community-contributed Skills and plugins are not built by us and we make no warranty as to their function, accuracy or security. Losses arising from their use are for the contributor to answer for."
        },
        {
          "type": "p",
          "text": "Once paid submissions open: when a paid entry sells, the creator immediately receives 70% of the transaction value as Credits (the platform retains 30%). Crediting happens at the moment of sale — no request, no waiting for manual settlement. Entitlements granted by redemption code are platform-funded promotion and generate no creator share."
        },
        {
          "type": "callout",
          "text": "**Creator earnings are settled in Credits. They cannot be converted to cash or withdrawn.** Credits can be spent on plaza items, feature unlocks and platform AI, and are valid for 24 months from crediting. Factor this in when you price a submission; if this settlement method is not acceptable to you, please do not submit paid entries."
        },
        {
          "type": "p",
          "text": "You are responsible for your own tax position on anything you earn through the plaza. We do not withhold, and we do not issue tax documents on your behalf."
        }
      ]
    },
    {
      "id": "payment",
      "title": "7. Credits: payment, spending, tax and cancellation",
      "blocks": [
        {
          "type": "p",
          "text": "Credits는 서비스 전체에서 사용하는 유일한 계산 단위입니다. 충전하면 Credits가 지급되며, 플랫폼 AI, Skill 및 플러그인 구매, 기능 잠금 해제에 직접 사용됩니다. 별도의 “할당” 단계는 없습니다. 국제 웹사이트의 결제는 당사가 Stripe를 통해 받으며, 결제 화면에 표시된 금액과 설명이 적용됩니다. 모바일 앱 내 구매는 앱 스토어와 그곳에 등록된 개발자 또는 판매자가 처리합니다. App Store에서는 Beijing Jingwei Zi Yi Technology Co Ltd, Google Play에서는 Zhen Shan Mei Grace Legacy Limited(홍콩 회사)입니다. 이러한 구매는 스토어의 절차를 통해 환불을 요청할 수 있으며, 이는 본 약관 또는 법률에 따른 귀하의 권리에 영향을 주지 않습니다."
        },
        {
          "type": "p",
          "text": "Credits fall into two classes with different rights:"
        },
        {
          "type": "table",
          "head": [
            "Class",
            "Source",
            "Expiry",
            "Refundable"
          ],
          "rows": [
            [
              "Topped-up Credits",
              "Your own top-up",
              "Never expire",
              "Refundable on account closure"
            ],
            [
              "Granted Credits",
              "Creator earnings, gifts, redemption codes",
              "24 months from crediting",
              "Not withdrawable or refundable"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**가입 시 지급되는 Credits는 사용량에 따라 과금되는 서비스에만 사용할 수 있습니다**(플랫폼 AI, 법령 검색, 음성 전사, 문자 인식 등). Skill, 플러그인 또는 기능 잠금 해제 구매에는 사용할 수 없습니다. {__T_FREE_CREDIT_RULE_DATE__} 이전에 지급된 Credits에는 적용되지 않습니다."
        },
        {
          "type": "callout",
          "text": "**Spending draws on granted Credits first, and within each class the soonest to expire goes first.** This order works in your favor: the balance that would expire is used up first. Your account page shows both balances and the next expiry date. Buying Skills, plugins or feature unlocks does not draw on the Credits given at sign-up, except Credits given before {__T_FREE_CREDIT_RULE_DATE__}."
        },
        {
          "type": "p",
          "text": "Credits are an accounting record of consideration paid. They are not a prepaid card or any form of electronic money: they bear no interest, cannot be transferred to another person, and cannot be used anywhere except within the Service on this site."
        },
        {
          "type": "callout",
          "text": "**Platform AI is charged against Credits by actual usage.** We set a usage cap with the upstream model provider based on your Credits balance and periodically deduct usage that has occurred. Any excess arising from synchronisation lag is borne by us — we will not bill you for it, and your Credits will never go negative."
        },
        {
          "type": "p",
          "text": "**Tax.** Prices are shown exclusive of tax unless the checkout page says otherwise. Where value added tax, goods and services tax, sales tax or a similar tax is due on your purchase, it is determined by your location, calculated by our payment provider and added at checkout, so you see the final amount before you pay. If you are buying as a business and hold a valid VAT or GST registration number, you may enter it at checkout; where the reverse charge applies, no tax is added and you account for it yourself. Any tax you owe on your own use of the Service, and any withholding your own jurisdiction imposes, is yours to handle."
        },
        {
          "type": "callout",
          "text": "**Right of withdrawal (EU, EEA and UK consumers).** As a consumer you normally have 14 days to withdraw from a distance contract for digital content. Credits are digital content delivered instantly: the moment your payment succeeds, they are in your balance and available to spend. At checkout you are therefore asked to expressly request that we begin performance immediately and to acknowledge that you thereby lose the right of withdrawal for that purchase. **If you do not give that confirmation, we cannot deliver the Credits immediately.** If you do give it, the right of withdrawal for that top-up ends when the Credits are credited."
        },
        {
          "type": "p",
          "text": "Whatever the position on withdrawal, we go further than the law requires in one respect: **if you have not spent any of the Credits from a top-up, you may ask us to reverse that top-up within 14 days and we will refund it in full to the original payment method.** Once part of a top-up has been spent, that top-up is no longer reversible, but any unspent balance remains refundable on account closure under the paragraph below."
        },
        {
          "type": "p",
          "text": "Digital goods (Skills, plugins, feature unlocks) are treated as performed once available for download. Within 14 days of purchase you may request a refund if the item has a material defect — it cannot be installed, or differs substantially from its description — and we fail to remedy it within a reasonable period; where you paid in Credits, the Credits are returned. Problems caused by your own device, network or manner of use are not grounds for refund. This does not affect your statutory rights as a consumer in respect of goods or digital content that are not as described or not of satisfactory quality."
        },
        {
          "type": "p",
          "text": "On closing your account you may ask for unspent topped-up Credits to be returned to the original payment method. We refund the amount you paid; where the payment provider does not return its processing fee on a refund made long after the original payment, we may deduct that fee, and we tell you the figure before proceeding. Granted Credits are not refundable."
        },
        {
          "type": "p",
          "text": "We may change prices and plans. Changes apply only to orders placed after they take effect, never to completed transactions, and never to Credits you already hold."
        }
      ]
    },
    {
      "id": "ip",
      "title": "8. Intellectual property",
      "blocks": [
        {
          "type": "p",
          "text": "오픈 소스 라이선스에서 달리 정하는 경우를 제외하고, 서비스와 그 소프트웨어, 인터페이스, 문서, 상표 및 로고에 대한 지식재산권은 Beijing Gongfu 또는 기타 권리자가 보유하며, 당사는 허락을 받아 이를 사용합니다. workdeck.ai 도메인은 Beijing Gongfu 명의로 등록되어 있습니다. “AI WorkDeck”과 그 로고는 권리자의 서면 허가 없이 혼동을 일으킬 수 있는 방식으로 사용할 수 없습니다."
        },
        {
          "type": "p",
          "text": "We grant you a non-exclusive, non-transferable, revocable license to use the Service, subject to these Terms, for your own or your organization's business purposes. You may not reverse-engineer the Service (except as an open-source license or mandatory law permits), circumvent its licensing or billing mechanisms, scrape it in bulk, or resell, rent or timeshare it to third parties."
        }
      ]
    },
    {
      "id": "thirdparty",
      "title": "9. Third-party services",
      "blocks": [
        {
          "type": "p",
          "text": "The Service depends on third parties: Stripe for payments, OpenRouter for model routing, GitHub for installer and source hosting, and cloud providers for infrastructure. Each operates under its own terms."
        },
        {
          "type": "p",
          "text": "If a third-party service is interrupted, changed or discontinued, the corresponding features may be affected. We will make reasonable efforts to find alternatives but are not responsible for the conduct of those third parties. Where a model you rely on is withdrawn by its provider, we will point you at the nearest available substitute; we cannot guarantee any particular model stays available."
        }
      ]
    },
    {
      "id": "availability",
      "title": "10. Availability and changes",
      "blocks": [
        {
          "type": "p",
          "text": "We work to keep the Service stable but do not promise it will be uninterrupted or error-free. We are not liable for interruptions caused by maintenance, upgrades, third-party failures, network attacks or force majeure. Planned maintenance will be announced in advance."
        },
        {
          "type": "p",
          "text": "We may add, change or discontinue parts of the Service. If we discontinue something you have paid for, we will refund the unperformed portion pro rata. If we discontinue this site altogether, we will give you at least 30 days' notice and refund unspent topped-up Credits."
        },
        {
          "type": "p",
          "text": "Desktop updates come as in-app patches or as full installers, per the release notes page. You may decline updates, but older versions may lose online functionality as interfaces change."
        },
        {
          "type": "p",
          "text": "데스크톱 애플리케이션은 귀하의 컴퓨터에서 실행되며 그 컴퓨터에 의존합니다. 귀하가 클라우드 백업 기능을 사용하기로 선택한 경우를 제외하고, 당사는 귀하의 로컬 문서나 작업 기록을 백업하지 않습니다. 이는 귀하가 직접 마련해야 합니다."
        }
      ]
    },
    {
      "id": "warranty",
      "title": "11. No warranties",
      "blocks": [
        {
          "type": "p",
          "text": "To the maximum extent permitted by law, the Service is provided \"as is\". We make no express or implied warranty of merchantability, fitness for a particular purpose, uninterrupted or error-free operation, nor any warranty as to the accuracy, completeness or suitability of AI output."
        },
        {
          "type": "p",
          "text": "This clause does not exclude any warranty, condition or guarantee that cannot be excluded by law, including the statutory rights of consumers under the law of their own country."
        }
      ]
    },
    {
      "id": "liability",
      "title": "12. Limitation of liability",
      "blocks": [
        {
          "type": "callout",
          "text": "**To the maximum extent permitted by law, our total liability to you under these Terms and in connection with the Service is capped at the fees you actually paid us for the Service in the twelve months before the loss arose; if you have never paid, the cap is USD 100.**"
        },
        {
          "type": "p",
          "text": "To the maximum extent permitted by law, we are not liable for lost profits, business interruption, loss of goodwill, data loss, or any other indirect, incidental or consequential loss — even if we were told such loss was possible."
        },
        {
          "type": "callout",
          "text": "**This clause does not apply to, and we remain fully liable for: our wilful misconduct; our gross negligence; death or personal injury caused by our negligence; fraud or fraudulent misrepresentation; and any other liability that may not be limited or excluded by the law that applies to you.**"
        },
        {
          "type": "p",
          "text": "If you are a consumer, nothing in these Terms limits the rights the mandatory law of your country of residence gives you, and this clause takes effect only so far as that law allows."
        },
        {
          "type": "p",
          "text": "You understand that this clause and clause 4 together form part of the basis on which the Service is offered: the price reflects the fact that liability is bounded in this way."
        }
      ]
    },
    {
      "id": "indemnity",
      "title": "13. Your indemnity",
      "blocks": [
        {
          "type": "p",
          "text": "If we face a third-party claim, regulatory penalty or proceeding because you breached these Terms or the law, infringed a third-party right, or because of content you submitted to the Service, you will compensate us for the losses actually incurred, including reasonable legal and arbitration costs."
        },
        {
          "type": "p",
          "text": "This clause applies only to losses actually caused by your breach, and only so far as the law that applies to you allows. If you are a consumer, it does not extend beyond the liability you would have at law in any event."
        }
      ]
    },
    {
      "id": "termination",
      "title": "14. Termination",
      "blocks": [
        {
          "type": "p",
          "text": "You may stop using the Service and close your account at any time from your account page. We will then handle your personal information as set out in the Privacy Policy, and your account keys stop working immediately. Unspent topped-up Credits can be refunded under clause 7."
        },
        {
          "type": "p",
          "text": "We may terminate the Service to you if you seriously breach these Terms. Termination does not affect rights and obligations already accrued. Clauses 5, 8, 11 to 13 and 16 survive termination."
        }
      ]
    },
    {
      "id": "changes",
      "title": "15. Changes to these Terms",
      "blocks": [
        {
          "type": "p",
          "text": "We may revise these Terms. For substantive revisions affecting your main rights and obligations, we will give at least 30 days' notice before they take effect, by website announcement and by email to the address on your account."
        },
        {
          "type": "p",
          "text": "Continuing to use the Service after a revision takes effect means you accept it. If you do not accept it, stop using the Service and close your account before the effective date; you may then request a refund of unspent topped-up Credits and a pro rata refund of anything purchased but not yet performed."
        }
      ]
    },
    {
      "id": "disputes",
      "title": "16. Governing law and disputes",
      "blocks": [
        {
          "type": "p",
          "text": "본 약관은 그 성립, 효력, 해석, 이행 및 본 약관에 관한 모든 분쟁을 포함하여 홍콩 특별행정구 법률의 적용을 받습니다."
        },
        {
          "type": "p",
          "text": "정식 절차를 시작하기 전에 문제를 적어 {__T_E_contactEmail__}로 보내 주십시오. 대부분의 일은 이 방법으로 해결되며, 당사는 30일 이내에 실질적인 답변을 드릴 것을 약속합니다."
        },
        {
          "type": "callout",
          "text": "**본 약관으로부터 또는 이와 관련하여 발생하는 모든 분쟁은 홍콩국제중재센터(HKIAC)가 중재 통지 제출 당시 시행 중인 자체 규칙에 따라 관리하는 중재에 회부하여 최종적으로 해결합니다. 중재지는 홍콩이며, 중재판정부는 중재인 한 명으로 구성하고, 중재 언어는 영어입니다. 중재판정은 최종적이며 양 당사자를 구속합니다.**"
        },
        {
          "type": "p",
          "text": "Note that accepting this clause means both you and we give up the right to bring covered disputes before a court, and give up the right to proceed on a class or collective basis."
        },
        {
          "type": "callout",
          "text": "**If you are a consumer, this arbitration clause does not deprive you of anything the mandatory law of your country of residence gives you.** Where that law entitles you to bring proceedings in the courts of your own country, or entitles you to the protection of its own consumer rules, you keep that entitlement and we will not argue otherwise. In particular, consumers in the EU and EEA may use the applicable online and out-of-court dispute resolution channels in their own country."
        },
        {
          "type": "p",
          "text": "Nothing above prevents either party from applying to a competent court for interim or conservatory measures."
        }
      ]
    },
    {
      "id": "misc",
      "title": "17. General",
      "blocks": [
        {
          "type": "p",
          "text": "These Terms and the Privacy Policy are the whole agreement between us about the Service, and replace any earlier understanding about it."
        },
        {
          "type": "p",
          "text": "If any provision is held invalid or unenforceable, the rest remain in force, and that provision is to be read in the way closest to its original intent that is enforceable."
        },
        {
          "type": "p",
          "text": "Our failure or delay in exercising a right under these Terms is not a waiver of it."
        },
        {
          "type": "p",
          "text": "You may not assign your rights or obligations under these Terms without our written consent. We may assign them to a successor in a merger, division or transfer of assets, with prior notice to you."
        },
        {
          "type": "p",
          "text": "Nobody other than you and us has any right to enforce these Terms."
        },
        {
          "type": "p",
          "text": "본 약관에 관한 문의는 {__T_E_contactEmail__}로 보내 주십시오."
        }
      ]
    }
  ]
});
export default legalDoc;
