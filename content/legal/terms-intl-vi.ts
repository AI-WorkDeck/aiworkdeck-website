// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { FREE_CREDIT_RULE_DATE, siteConfig, siteConfigOf, SITE_LEGAL_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/vi.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'vi');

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
  "eyebrow": "Pháp lý",
  "title": "Điều khoản Dịch vụ",
  "effectiveLabel": "Hiệu lực từ {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "intro": "Các Điều khoản này tạo thành một thỏa thuận giữa bạn và {__T_E_nameEn__} (“chúng tôi”) bao gồm www.workdeck.ai, ứng dụng máy tính AI WorkDeck, các tiện ích bổ sung Office, kho Skill và plugin cùng các dịch vụ liên quan (gọi chung là “Dịch vụ”). Bằng việc đăng ký tài khoản, tạo khóa tài khoản hoặc sử dụng Dịch vụ theo cách khác, bạn xác nhận đã đọc, hiểu và chấp nhận các Điều khoản này. Đối với tài khoản đã đăng ký trước khi các Điều khoản này có hiệu lực, xem điều khoản 1.",
  "highlightsTitle": "Bản tóm tắt",
  "highlights": [
    "**Kết quả đầu ra của AI không phải là tư vấn pháp lý.** Chúng tôi không cung cấp dịch vụ pháp lý và không phát sinh quan hệ luật sư-khách hàng hay quan hệ đại diện từ việc bạn sử dụng Dịch vụ. Kết quả đầu ra của AI có thể chứa các thông tin thực tế không chính xác, các điều khoản đã bị bãi bỏ và các án lệ không tồn tại. Bạn phải tự mình xác minh trước khi dựa vào nó.",
    "**Bạn chịu trách nhiệm về những gì bạn gửi cho AI.** Nội dung bạn gửi qua kênh AI của nền tảng được truyền đến nhà cung cấp mô hình tại Hoa Kỳ. Không gửi tài liệu mà bạn không được phép tiết lộ.",
    "**Khóa tài khoản tương đương với thông tin xác thực của bạn.** Nó chỉ được hiển thị đầy đủ một lần; hậu quả của việc tiết lộ là của bạn. Thu hồi nó ngay lập tức trong tài khoản của bạn nếu nó bị rò rỉ.",
    "**Credits do chúng tôi cấp (thu nhập từ sáng tạo, quà tặng, mã đổi thưởng) sẽ hết hạn sau 24 tháng kể từ khi được cộng vào tài khoản và không thể rút ra.** Credits bạn tự nạp không bao giờ hết hạn và có thể được hoàn tiền khi bạn đóng tài khoản. Việc chi tiêu sẽ trừ vào số dư sắp hết hạn trước. Credits tặng cho tài khoản mới khi đăng ký dùng cho AI và các dịch vụ tính phí theo mức sử dụng khác; không dùng để mua tính năng hoặc plugin.",
    "**Nếu bạn là người tiêu dùng tại EU, EEA hoặc Vương quốc Anh, việc mua Credits đồng nghĩa với việc bắt đầu thực hiện ngay và chấm dứt quyền hủy bỏ trong 14 ngày đối với giao dịch mua đó.** Bạn sẽ được yêu cầu xác nhận điều này khi thanh toán. Chúng tôi vẫn hoàn tiền cho giao dịch mua mà bạn chưa dùng Credits — xem điều khoản 7.",
    "**Trách nhiệm của chúng tôi có giới hạn** — xem điều khoản 12. Giới hạn này không loại trừ trách nhiệm đối với hành vi cố ý hoặc sai sót nghiêm trọng của chúng tôi, đối với trường hợp tử vong hoặc thương tật cá nhân, hoặc đối với bất kỳ điều gì mà pháp luật không cho phép chúng tôi loại trừ.",
    "**Tranh chấp được giải quyết bằng trọng tài tại Trung tâm Trọng tài Quốc tế Hồng Kông (HKIAC) theo pháp luật của Đặc khu Hành chính Hồng Kông** — xem điều khoản 16. Nếu bạn là người tiêu dùng, điều khoản đó không tước đi sự bảo vệ của các quy định pháp luật bắt buộc tại nơi bạn sinh sống.",
    "{__T_C_separateServices__}"
  ],
  "tocTitle": "Mục lục",
  "sections": [
    {
      "id": "parties",
      "title": "1. Parties and scope",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_operator__}"
        },
        {
          "type": "p",
          "text": "These Terms cover {__T_siteConfig_host__}, the desktop application, the Office add-ins, the Skill and plugin plazas, and other related services we may offer. Parts of the desktop application released under an open-source license (see the LICENSE file in the code repository) are additionally governed by that license; where the license conflicts with these Terms, the license prevails for those parts."
        },
        {
          "type": "callout",
          "text": "{__T_C_separateServices__}"
        },
        {
          "type": "p",
          "text": "Kể từ ngày các Điều khoản này có hiệu lực, chúng tôi vận hành trang quốc tế. Trước ngày đó, trang này do Beijing Gongfu vận hành. Beijing Gongfu nắm giữ tài khoản máy chủ và tài khoản lưu trữ bản sao lưu của trang quốc tế; xem điều khoản 6 của Chính sách Bảo mật. Beijing Gongfu không phải là một bên của các Điều khoản này."
        },
        {
          "type": "p",
          "text": "**Tài khoản đăng ký trước đó.** Nếu bạn đăng ký trước khi các Điều khoản này có hiệu lực, các Điều khoản này áp dụng đối với bạn kể từ thời điểm bạn đồng ý một cách rõ ràng. Việc tiếp tục sử dụng Dịch vụ không được tính là đồng ý với các Điều khoản này, và cho đến khi bạn đồng ý, hợp đồng trước đó của bạn vẫn còn hiệu lực. Dù bạn có đồng ý hay không, tài khoản, số dư Credits, quyền lợi đã mua và khóa tài khoản của bạn vẫn có giá trị, và tiền hoàn lại được trả về phương thức thanh toán ban đầu. Số tiền bạn đã trả trước đây cho trang quốc tế được tính vào giới hạn trách nhiệm tại điều khoản 12."
        },
        {
          "type": "p",
          "text": "These Terms exist in English and Chinese. In the event of any discrepancy, the English version prevails."
        }
      ]
    },
    {
      "id": "eligibility",
      "title": "2. Who may use the Service",
      "blocks": [
        {
          "type": "p",
          "text": "The Service is designed for practitioners and organizations working in law, compliance and adjacent fields, and assumes users capable of exercising professional judgement. You confirm that you have the legal capacity to enter into these Terms, or that you are duly authorised to accept them on behalf of your organization."
        },
        {
          "type": "p",
          "text": "The Service is not offered to anyone under 18. We do not knowingly provide it to, or collect information from, children."
        },
        {
          "type": "p",
          "text": "You are responsible for checking that your use of the Service is lawful where you are, including any export control, sanctions or professional-practice restriction that applies to you. We may decline or discontinue service where providing it would breach sanctions or export control rules binding on us."
        }
      ]
    },
    {
      "id": "account",
      "title": "3. Accounts and account keys",
      "blocks": [
        {
          "type": "p",
          "text": "Registration requires a username, an email address and a password. You must provide accurate information and keep your credentials secure. Losses caused by your own failure to do so are yours to bear."
        },
        {
          "type": "p",
          "text": "An account key (a string beginning with awdk_) connects the desktop application and the Office add-ins to your website account. We store only its hash, never the plaintext, so a lost key cannot be recovered — only replaced. Each account may hold at most ten active keys."
        },
        {
          "type": "callout",
          "text": "**Whoever holds your account key is treated as you.** Guard it as you would a password; do not transfer, sell or publish it. If it leaks, revoke it in your account immediately. Everything done, and every charge incurred, with that key before revocation is your responsibility."
        },
        {
          "type": "p",
          "text": "We may suspend or close an account where reasonably necessary: breach of these Terms or of the law, use of the account to attack or abuse the Service, prolonged anomalous activity, or suspected fraud. Except in urgent cases we will notify you first and give you a chance to put the matter right. If we close your account without cause, we refund unspent topped-up Credits."
        }
      ]
    },
    {
      "id": "ai",
      "title": "4. What the AI features are, and are not",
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
          "text": "Ngoại lệ là các tính năng do chính bạn kích hoạt. Khi bạn sử dụng kênh AI của nền tảng, nội dung bạn chọn gửi đi được một nhà cung cấp mô hình xử lý. Khi bạn sử dụng plugin cần truy cập mạng (tổng hợp giọng nói, phân tích tài liệu), nội dung liên quan được gửi đến nhà cung cấp đó. Khi bạn sử dụng kho chung của nhóm, tải lên từ di động hoặc sao lưu đám mây, nội dung liên quan được lưu trên máy chủ. Khi bạn gửi phản hồi về sản phẩm cho chúng tôi, văn bản và mọi tệp đính kèm bạn đưa vào được tải lên hộp thư phản hồi của chúng tôi. Chính sách Bảo mật nêu rõ từng luồng dữ liệu này và vị trí của các máy chủ."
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
          "text": "Credits là đơn vị hạch toán duy nhất trên toàn Dịch vụ. Nạp tiền cho bạn Credits, được dùng trực tiếp cho AI của nền tảng, mua Skill và plugin cũng như mở khóa tính năng — không có bước “phân bổ” riêng. Chúng tôi nhận thanh toán trên trang web quốc tế thông qua Stripe; số tiền và mô tả hiển thị khi thanh toán là căn cứ áp dụng. Các giao dịch mua trong ứng dụng di động do cửa hàng ứng dụng cùng nhà phát triển hoặc người bán đã đăng ký với cửa hàng đó xử lý: Beijing Jingwei Zi Yi Technology Co Ltd trên App Store và Zhen Shan Mei Grace Legacy Limited (một công ty Hồng Kông) trên Google Play. Bạn có thể yêu cầu hoàn tiền cho các giao dịch mua đó theo quy trình của cửa hàng, mà không ảnh hưởng đến quyền của bạn theo các Điều khoản này hoặc theo pháp luật."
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
          "text": "**Credits tặng khi đăng ký chỉ dùng được cho các dịch vụ tính phí theo mức sử dụng**, chẳng hạn AI của nền tảng, tra cứu pháp luật, chuyển giọng nói thành văn bản và nhận dạng chữ. Không thể dùng để mua Skill, plugin hoặc mở khóa tính năng. Credits đã tặng trước ngày {__T_FREE_CREDIT_RULE_DATE__} không bị ảnh hưởng."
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
          "text": "Trừ khi giấy phép mã nguồn mở quy định khác, quyền sở hữu trí tuệ đối với Dịch vụ cùng phần mềm, giao diện, tài liệu, nhãn hiệu và logo của Dịch vụ thuộc về Beijing Gongfu hoặc các chủ thể quyền khác và được chúng tôi sử dụng với sự cho phép. Tên miền workdeck.ai được đăng ký cho Beijing Gongfu. “AI WorkDeck” và logo của nó không được sử dụng theo cách có khả năng gây nhầm lẫn nếu không có sự cho phép bằng văn bản của chủ thể quyền."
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
          "text": "Ứng dụng máy tính chạy trên máy của chính bạn và phụ thuộc vào máy đó. Trừ khi bạn chọn sử dụng tính năng sao lưu đám mây, chúng tôi không sao lưu tài liệu cục bộ hay lịch sử công việc của bạn — việc đó do bạn tự thu xếp."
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
          "text": "Các Điều khoản này — việc hình thành, hiệu lực, giải thích, thực hiện và mọi tranh chấp về chúng — chịu sự điều chỉnh của pháp luật Đặc khu Hành chính Hồng Kông."
        },
        {
          "type": "p",
          "text": "Trước khi bắt đầu thủ tục tố tụng chính thức, vui lòng viết thư đến {__T_E_contactEmail__} nêu rõ vấn đề. Hầu hết mọi việc được giải quyết theo cách này, và chúng tôi cam kết trả lời thực chất trong vòng 30 ngày."
        },
        {
          "type": "callout",
          "text": "**Mọi tranh chấp phát sinh từ hoặc liên quan đến các Điều khoản này sẽ được đưa ra và giải quyết chung thẩm bằng trọng tài do Trung tâm Trọng tài Quốc tế Hồng Kông (HKIAC) quản lý theo quy tắc của trung tâm đang có hiệu lực tại thời điểm thông báo trọng tài được nộp. Địa điểm trọng tài là Hồng Kông, hội đồng trọng tài gồm một trọng tài viên, và ngôn ngữ là tiếng Anh. Phán quyết là chung thẩm và ràng buộc cả hai bên.**"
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
          "text": "Nếu có câu hỏi về các Điều khoản này, hãy viết thư đến {__T_E_contactEmail__}."
        }
      ]
    }
  ]
});
export default legalDoc;
