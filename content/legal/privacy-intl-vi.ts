// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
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
  "summaryLead": "Theo mặc định, tài liệu, dự án và lịch sử công việc trên máy tính nằm lại trên máy của chính bạn; nội dung chỉ rời khỏi máy khi bạn chọn sử dụng các tính năng trực tuyến như AI hoặc tiện ích bổ sung Office/WPS. Chúng tôi không dùng nội dung của bạn để huấn luyện mô hình và không bán dữ liệu cá nhân.",
  "intro": "Chính sách này giải thích cách {__T_E_nameEn__} thu thập, sử dụng, lưu trữ và tiết lộ dữ liệu cá nhân khi bạn sử dụng www.workdeck.ai và ứng dụng máy tính AI WorkDeck, cũng như các quyền của bạn. Chúng tôi khuyên bạn nên đọc toàn bộ; nếu bạn chỉ muốn nắm ý chính, phần tóm tắt dưới đây đã bao quát.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**Theo mặc định, ứng dụng máy tính lưu dữ liệu cục bộ.** Khi bạn sử dụng tính năng trực tuyến, nội dung mà tính năng cần được gửi đến máy chủ hoặc nhà cung cấp liên quan; xem điều khoản 6. Chúng tôi không dùng nội dung của bạn để huấn luyện mô hình.",
    "**Cookie.** Trang chỉ dùng cookie để duy trì trạng thái đăng nhập và ghi nhớ trang cũng như ngôn ngữ của bạn. Không có cookie phân tích hay quảng cáo; xem điều khoản 4.",
    "**Thống kê sử dụng trên máy tính**: trang quốc tế hiện không nhận thống kê sử dụng từ ứng dụng máy tính. Phiên bản sau này sẽ hỏi ý kiến bạn trước và chỉ gửi nếu bạn đồng ý.",
    "**Dữ liệu của bạn có thể được xử lý bên ngoài quốc gia nơi bạn đang ở**, bao gồm tại Singapore, Hoa Kỳ và Trung Quốc đại lục; xem điều khoản 6 và 7.",
    "**Bạn có thể tự xóa tài khoản của mình** từ trang tài khoản. Chúng tôi xóa hoặc ẩn danh hóa dữ liệu của bạn trong vòng 30 ngày, trừ các hồ sơ giao dịch mà pháp luật yêu cầu chúng tôi lưu giữ và các bản sao trong bản sao lưu — xem điều khoản 8.",
    "**Quyền của bạn** — truy cập, chỉnh sửa, xóa, di chuyển dữ liệu, hạn chế xử lý, phản đối, rút lại sự đồng ý — được nêu tại điều khoản 10. Hãy viết thư đến {__T_E_contactEmail__}; chúng tôi trả lời trong vòng một tháng. Bạn cũng có thể khiếu nại với cơ quan bảo vệ dữ liệu tại nơi bạn sinh sống.",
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
          "text": "Đối với mọi vấn đề liên quan đến quyền riêng tư hoặc bảo vệ dữ liệu — kể cả việc thực hiện quyền của bạn — hãy viết thư đến {__T_E_contactEmail__}. Địa chỉ này đến được người phụ trách bảo vệ dữ liệu."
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
          "text": "Kể từ ngày chính sách này có hiệu lực, chúng tôi là bên kiểm soát dữ liệu đối với trang quốc tế. Trước ngày đó, bên kiểm soát là Beijing Gongfu. Chúng tôi tiếp tục xử lý dữ liệu tài khoản, giao dịch và nội dung đã thu thập trước thời điểm đó theo chính sách này. Quyền của bạn không bị ảnh hưởng."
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
              "Sử dụng AI, tải lên, chia sẻ hoặc sao lưu",
              "Nội dung bạn gửi và ngữ cảnh mà tính năng cần",
              "Cung cấp tính năng bạn sử dụng",
              "Đối với dữ liệu về bạn, thực hiện hợp đồng (Điều 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Thống kê sử dụng trên máy tính",
              "Mã định danh cài đặt ngẫu nhiên, ngày, phiên bản ứng dụng và nền tảng; số lượt sử dụng theo tính năng và theo nhà cung cấp AI, mô hình, công cụ, Skill và loại vụ việc; lượng token sử dụng, chi phí và số phút hoạt động. Sự kiện chi tiết phải được bật riêng",
              "Measure activity and feature use, diagnose crashes",
              "Sự đồng ý của bạn (Điều 6(1)(a)). Trang quốc tế không nhận các dữ liệu này cho đến khi phiên bản mới của ứng dụng máy tính đã hỏi xin sự đồng ý của bạn; sau khi đã đồng ý, bạn có thể tắt bất cứ lúc nào"
            ],
            [
              "Server logs",
              "Địa chỉ IP, thời điểm truy cập, URL yêu cầu (có thể chứa tên người dùng, mã định danh thiết bị, mã định danh cuộc trò chuyện hoặc số đơn hàng), mã trạng thái, kích thước phản hồi, trang giới thiệu và thông tin trình duyệt",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Đồng bộ kho tri thức của nhóm/hãng (Team Vault)",
              "Ghi chú Markdown, tệp đính kèm và tên tệp/thư mục mà thành viên đưa vào kho của nhóm hoặc hãng; ID tài khoản tác giả và thời điểm của mỗi phiên bản; trạng thái khóa thư mục",
              "Đồng bộ kho giữa các thành viên nhóm, lưu lịch sử phiên bản và cho phép khôi phục, áp dụng khóa thư mục",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Bảng khối lượng công việc của nhóm (tùy chọn)",
              "Theo thành viên và ngày: số phút hoạt động, số lần mở ứng dụng, số lượt AI, số lần gọi công cụ AI, số lần chỉnh sửa bằng AI và thủ công, số dự án tạo mới, số việc chưa giao; theo dự án: số phút, lượt AI và chỉnh sửa, kèm tên dự án chỉ khi nhóm bật chia sẻ tên dự án (nếu không là mã ẩn danh)",
              "Hiển thị bảng khối lượng công việc cho quản lý nhóm và hãng",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Về thống kê sử dụng:** kể từ ngày chính sách này có hiệu lực, trang quốc tế không nhận thống kê sử dụng từ ứng dụng máy tính và loại bỏ mọi thống kê nhận được; bảng trên nêu những gì nhật ký máy chủ ghi lại. Phiên bản sau này của ứng dụng máy tính trước hết sẽ giải thích rằng chúng tôi nhận các thống kê này và lý do, rồi hỏi bạn có muốn bật hay không. Sau khi bật, bạn có thể tắt trong phần cài đặt bất cứ lúc nào; không có gì khác của sản phẩm thay đổi. Chúng tôi không nhận các thống kê tích lũy trước khi bạn đưa ra lựa chọn đó. Các thống kê này dùng mã định danh cài đặt ngẫu nhiên, không được liên kết với tài khoản của bạn và không chứa nội dung tài liệu."
        },
        {
          "type": "p",
          "text": "Khi chúng tôi dựa trên lợi ích hợp pháp, việc xử lý chỉ giới hạn ở mục đích bảo mật và chẩn đoán lỗi, và bạn có thể phản đối bất cứ lúc nào theo điều khoản 10."
        },
        {
          "type": "p",
          "text": "Bạn phải cung cấp dữ liệu cần thiết để tạo và vận hành tài khoản. Dữ liệu cần cho các tính năng khác chỉ bắt buộc khi bạn sử dụng những tính năng đó. Mọi nội dung dựa trên sự đồng ý đều là tùy chọn."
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
            "Tài liệu, hồ sơ vụ việc hoặc tệp dự án của bạn và nội dung của chúng — theo mặc định, những thứ này nằm lại trên thiết bị của bạn, trừ những gì bạn gửi đi khi sử dụng tính năng trực tuyến;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Mã định danh do nhà nước cấp, số thẻ thanh toán (Stripe xử lý các số này và chúng tôi không bao giờ thấy), vị trí, danh bạ, nhật ký cuộc gọi, tin nhắn hoặc thư viện ảnh (ngoài những tệp bạn chọn tải lên);",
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
          "text": "Trang đặt các cookie sau đây. Bạn có thể chặn hoặc xóa chúng trong trình duyệt:"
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
              "30 days"
            ],
            [
              "awd_site",
              "Ghi nhớ trang bạn chọn",
              "SameSite=Lax",
              "1 năm"
            ],
            [
              "awd_lang",
              "Ghi nhớ ngôn ngữ bạn chọn",
              "SameSite=Lax",
              "1 năm"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Trang cũng lưu bản nháp Skill chưa hoàn thành và dấu ghi nhận rằng bạn đã cài đặt ứng dụng máy tính trong bộ nhớ cục bộ của trình duyệt. Các trang có xác minh con người gửi địa chỉ IP của bạn cùng tín hiệu về trình duyệt và thiết bị đến Cloudflare, để xác minh và để cải thiện khả năng phát hiện bot của họ."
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
            "Cải thiện sản phẩm: dữ liệu tổng hợp từ thống kê sử dụng cho biết tính năng nào được dùng và người dùng dừng lại ở đâu;",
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
          "text": "Chúng tôi không cung cấp dữ liệu cá nhân của bạn cho bên thứ ba, trừ các trường hợp sau đây."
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
              "Hoa Kỳ và các địa điểm khác do Stripe công bố"
            ],
            [
              "{__T_G_nameEn__}",
              "Dữ liệu được lưu trên máy chủ của trang quốc tế và trong các bản sao lưu của trang",
              "Nắm giữ tài khoản máy chủ và tài khoản lưu trữ bản sao lưu",
              "Trung Quốc đại lục; dữ liệu được lưu tại Singapore"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hồng Kông)",
              "Tệp được chuyển tiếp qua việc tải lên từ điện thoại",
              "Nắm giữ tài khoản lưu trữ tệp tải lên từ điện thoại",
              "Hồng Kông; tệp được lưu tại Singapore"
            ],
            [
              "OpenRouter, Inc. và nhà cung cấp suy luận cho mô hình bạn chọn",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Hoa Kỳ; nhà cung cấp suy luận tùy thuộc vào mô hình"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Dữ liệu được lưu trong trang web, cơ sở dữ liệu, bản sao lưu và tệp tải lên",
              "Hosting và lưu trữ",
              "Singapore"
            ],
            [
              "Resend",
              "Địa chỉ email và nội dung thư",
              "Gửi mã và thông báo",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Địa chỉ email và mã",
              "Gửi mã đến hộp thư tại Trung Quốc đại lục",
              "Trung Quốc đại lục"
            ],
            [
              "Cloudflare",
              "Địa chỉ IP, tín hiệu về trình duyệt và thiết bị",
              "Xác minh con người",
              "Hoa Kỳ và mạng lưới toàn cầu của họ"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Từ khóa tìm kiếm khi bạn sử dụng tính năng tìm kiếm",
              "Tìm kiếm web, doanh nghiệp, chứng khoán và pháp luật",
              "Trung Quốc đại lục"
            ],
            [
              "Alibaba Cloud OCR và Tingwu",
              "Hình ảnh hoặc bản ghi âm bạn gửi",
              "Nhận dạng văn bản, chép lời",
              "Trung Quốc đại lục"
            ],
            [
              "App Store và người bán đã đăng ký, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play và nhà phát triển đã đăng ký, Zhen Shan Mei Grace Legacy Limited",
              "Hồ sơ các giao dịch mua của bạn trên cửa hàng",
              "Xử lý giao dịch mua trên cửa hàng",
              "Hoa Kỳ, Trung Quốc đại lục, Hồng Kông"
            ],
            [
              "Hộp thư phản hồi",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapore; Trung Quốc đại lục đối với các phiên bản trước 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Nội dung AI thực sự đi đâu là điều cần lưu ý.** Kết nối trực tiếp từ máy tính được mô tả dưới đây không áp dụng cho tiện ích bổ sung Office/WPS, vốn sử dụng tuyến qua máy chủ được nêu tại điều khoản này. Khi bạn sử dụng kênh AI của nền tảng trong ứng dụng máy tính, nội dung của bạn đi **trực tiếp** từ máy của bạn đến OpenRouter và không bao giờ đi qua máy chủ của chúng tôi — chúng tôi chỉ cấp khóa hạn mức và không thể thấy các cuộc trò chuyện của bạn. Khi bạn sử dụng tính năng “soạn Skill có AI hỗ trợ” trên trang web, mô tả yêu cầu bạn nhập được máy chủ của chúng tôi chuyển tiếp đến OpenRouter. Nội dung có thể được xử lý bên ngoài quốc gia nơi bạn đang ở. Khi trang quốc tế cấp khóa AI của nền tảng và danh sách mô hình cho bạn, trang tra cứu quốc gia hoặc khu vực của bạn từ địa chỉ IP của bạn trong một cơ sở dữ liệu lưu trên máy chủ của chính chúng tôi, để quyết định những mô hình nào khả dụng tại khu vực của bạn; việc tra cứu không được gửi đến bất kỳ bên thứ ba nào, cả địa chỉ IP của bạn lẫn kết quả đều không được lưu, và mã chỉ được lưu đệm trên thiết bị của bạn trong tối đa 24 giờ."
        },
        {
          "type": "p",
          "text": "**Kiểm tra cập nhật ứng dụng.** Sau khi đã chọn trang, ứng dụng máy tính định kỳ tải về bản kê cập nhật có chữ ký và, khi có phiên bản mới hơn, gói cập nhật hoặc trình cài đặt tương ứng. Mọi thứ tải về đều được xác minh bằng khóa công khai tích hợp trong ứng dụng và các giá trị băm trong bản kê trước khi sử dụng. Các yêu cầu này chỉ lấy tệp; không có dữ liệu tài liệu, dự án hay tài khoản nào được tải lên, và máy chủ nhận địa chỉ IP của bạn, thời điểm yêu cầu và URL yêu cầu. Các máy chủ được sử dụng: nguồn cập nhật www.aiworkdeck.com (do Beijing Gongfu vận hành, đường dẫn /update/desktop/) và các tệp tải xuống từ GitHub Release trên github.com (GitHub chuyển hướng đến máy chủ lưu trữ tệp riêng của mình để cung cấp tệp). Trang Trung Quốc thử nguồn cập nhật đó trước và GitHub sau; trang quốc tế thử GitHub trước và, **nếu không thể kết nối đến GitHub (ví dụ trên mạng ở Trung Quốc đại lục), chuyển sang nguồn cập nhật đó**, nơi cung cấp cùng các tệp đã ký. Các bản dựng sạch chỉ sử dụng nguồn cập nhật được ghi sẵn vào trình cài đặt, và các phiên bản chạy cô lập (ví dụ có đặt AWD_HOME) không kiểm tra cập nhật."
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
          "text": "Phản hồi về sản phẩm hoàn toàn là tùy chọn. Không đưa vào đó tài liệu của khách hàng, chi tiết vụ việc hoặc thông tin bí mật."
        },
        {
          "type": "p",
          "text": "Ứng dụng máy tính có thể dùng nhà cung cấp mô hình của riêng bạn hoặc một mô hình cục bộ để thay thế; khi đó nội dung AI không đi qua OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Lưu giữ tài liệu và cuộc trò chuyện của tiện ích bổ sung.** Nội dung tài liệu gửi kèm trực tiếp và các tham số/kết quả công cụ thô được dùng cho lượt hiện tại và bộ nhớ đệm tạm thời, không được lưu trong hàng đợi yêu cầu hay lịch sử trò chuyện. Tiện ích bổ sung không tự động tạo bản tóm tắt cuộc trò chuyện được lưu bền vững. Nội dung đầu vào trong hàng đợi hết hạn sau tối đa 30 phút và có thể bị loại bỏ sớm hơn hoặc bị mất khi khởi động lại; khi đó cần tải lên lại. Tin nhắn của người dùng, câu trả lời của AI và phần suy luận được giữ làm lịch sử trò chuyện **cho đến khi người dùng xóa cuộc trò chuyện, không có thời hạn tự động hết hạn riêng**. Trong đó bao gồm văn bản tài liệu do người dùng dán vào hoặc do AI trích dẫn. Việc xóa cuộc trò chuyện cũng xóa các yêu cầu trong hàng đợi và các bản tóm tắt phái sinh, đồng thời xóa bộ nhớ đệm tài liệu; hồ sơ sử dụng để tính phí vẫn được giữ. Các bản sao đã đồng bộ sang một dự án trên máy tính tuân theo quy tắc của dự án đó và không bị xóa từ xa khi xóa cuộc trò chuyện trên đám mây. Các phiên bản trước đây lưu nội dung gửi kèm trong hàng đợi, còn đoạn trích và bản tóm tắt của công cụ trong kho lưu trữ trò chuyện. Bản sao lưu vận hành và tài liệu đã gửi cho bên thứ ba là vấn đề riêng; đây không phải là cam kết xóa hồi tố mọi bản sao."
        },
        {
          "type": "table",
          "head": [
            "Danh mục",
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
              "Thống kê sử dụng",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "Sáu tháng dương lịch"
            ],
            [
              "Đồng bộ kho tri thức của nhóm/hãng (Team Vault)",
              "Lưu trong thời gian nhóm hoặc hãng còn tồn tại; tệp đã xóa và các phiên bản trước được giữ làm lịch sử để có thể khôi phục; nội dung do thành viên viết vẫn ở trong kho của nhóm sau khi thành viên đó rời đi. Liên hệ chúng tôi để xóa toàn bộ kho của nhóm hoặc hãng. Nội dung kho chỉ được gửi tới mô hình AI khi thành viên dùng một tính năng AI đọc nội dung đó (ví dụ bộ nhớ nhóm trong trò chuyện AI); chúng tôi không dùng nội dung này để huấn luyện mô hình"
            ],
            [
              "Bảng khối lượng công việc của nhóm (tùy chọn)",
              "Không nhận dữ liệu nào cho đến khi quản trị viên hãng (nhóm không thuộc hãng: quản trị viên nhóm) bật bảng; khi bật, máy tính có thể gửi tối đa 30 ngày gần nhất. Tắt sẽ ẩn dữ liệu nhưng vẫn lưu giữ. Lưu trong thời gian nhóm còn tồn tại; nhóm chuyển sang hãng khác sẽ mang theo lịch sử và quản trị viên nhóm trụ sở của hãng đó có thể xem. Khi thành viên xóa tài khoản, dữ liệu của họ được ẩn danh ngay lập tức, nhóm chỉ giữ tổng số ẩn danh; bạn cũng có thể liên hệ chúng tôi để xóa"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Về việc xóa.** Bạn có thể tự đóng tài khoản từ trang tài khoản của mình. Trong vòng 30 ngày, chúng tôi xóa hồ sơ cá nhân, thông tin xác thực, mã băm của khóa tài khoản và dữ liệu phiên của bạn, và chúng tôi ẩn danh hóa mọi thứ khác không thuộc quy tắc lưu giữ nêu trên. Ngoài nhật ký máy chủ và bản sao lưu, vốn tuân theo bảng trên và đoạn tiếp theo, những gì còn lại là hồ sơ tài chính: các dòng đơn hàng và sổ cái, được rút gọn chỉ còn mã giao dịch, số tiền, dữ liệu thuế và các mốc ngày cần thiết để tuân thủ pháp luật thuế và pháp luật doanh nghiệp. Tập dữ liệu đó là thứ chúng tôi không được phép xóa theo yêu cầu, và không nhà cung cấp nào ở vị trí này có thể hứa khác đi một cách trung thực."
        },
        {
          "type": "p",
          "text": "**Lịch sử dự án trong sao lưu đám mây.** Tắt lịch sử phiên bản của một dự án (xóa lịch sử của dự án) hoặc xóa dự án cũng sẽ xóa các bản sao lịch sử của dự án đó khỏi sao lưu đám mây (khi ngoại tuyến thì vào lần kết nối tiếp theo); các bản sao trong bản sao lưu máy chủ được đề cập ở đoạn tiếp theo."
        },
        {
          "type": "p",
          "text": "**Bản sao trong bản sao lưu.** Các bản sao trong bản sao lưu không biến mất ngay khi bạn xóa nội dung hoặc đóng tài khoản. Các bản sao lưu định kỳ trong kho lưu trữ sao lưu bị xóa theo quy tắc hết hạn 21 ngày, phiên bản cũ được giữ thêm 7 ngày, và các bản sao lưu định kỳ trên máy chủ lần lượt được thay thế bằng bản mới."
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
          "text": "Cách thực hiện các quyền: Chỉnh sửa thông tin, thu hồi khóa tài khoản và đóng tài khoản từ trang tài khoản của bạn; tắt thống kê sử dụng trong phần cài đặt trên máy tính. Đối với mọi việc khác, hãy viết thư đến {__T_E_contactEmail__}, nêu rõ bạn đang nói đến tài khoản nào và bạn muốn gì. Chúng tôi có thể yêu cầu bạn xác minh danh tính, và chúng tôi sẽ không yêu cầu nhiều dữ liệu nhận dạng hơn mức cần thiết cho việc đó."
        },
        {
          "type": "callout",
          "text": "**We respond within one month.** If a request is complex or you have made several, we may extend by up to two further months, and we will tell you within the first month why. Exercising these rights is free; we only charge, or decline, where a request is manifestly unfounded or excessive, and we explain our reasoning if that ever happens."
        }
      ]
    },
    {
      "id": "minors",
      "title": "11. Trẻ em",
      "blocks": [
        {
          "type": "p",
          "text": "Dịch vụ dành cho người đi làm chuyên nghiệp và không cung cấp cho bất kỳ ai dưới 18 tuổi. Chúng tôi không cố ý thu thập dữ liệu cá nhân từ trẻ em. Nếu chúng tôi biết rằng mình đang lưu giữ dữ liệu về một trẻ em, chúng tôi sẽ xóa dữ liệu đó ngay lập tức."
        },
        {
          "type": "p",
          "text": "Cha mẹ hoặc người giám hộ phát hiện trường hợp như vậy có thể liên hệ với chúng tôi qua {__T_E_contactEmail__} và chúng tôi sẽ xử lý không chậm trễ."
        }
      ]
    },
    {
      "id": "changes",
      "title": "12. Thay đổi đối với chính sách này",
      "blocks": [
        {
          "type": "p",
          "text": "Chúng tôi có thể sửa đổi chính sách này. Đối với các thay đổi quan trọng — mục đích mới, danh mục dữ liệu mới, người nhận mới hoặc điểm chuyển giao dữ liệu mới — chúng tôi sẽ thông báo cho bạn qua thông báo trên website và qua email ít nhất 30 ngày trước khi có hiệu lực, và sẽ xin sự đồng ý mới khi pháp luật yêu cầu."
        },
        {
          "type": "p",
          "text": "Ngày có hiệu lực ở đầu trang này luôn phản ánh phiên bản hiện hành. Các phiên bản trước có thể được cung cấp theo yêu cầu qua email."
        }
      ]
    },
    {
      "id": "contact",
      "title": "13. Liên hệ và khiếu nại",
      "blocks": [
        {
          "type": "p",
          "text": "Đối với mọi câu hỏi, yêu cầu hoặc khiếu nại về chính sách này hoặc cách chúng tôi xử lý dữ liệu cá nhân của bạn, hãy viết thư đến {__T_E_contactEmail__}. Chúng tôi trả lời trong vòng một tháng."
        },
        {
          "type": "p",
          "text": "Vui lòng trước hết gửi vấn đề cho chúng tôi — hầu hết các vấn đề được giải quyết nhanh hơn khi xử lý trực tiếp. Tuy nhiên, bạn không bắt buộc phải làm vậy và bạn không bao giờ mất quyền khiếu nại đến nơi khác:"
        },
        {
          "type": "ul",
          "items": [
            "Nếu bạn ở trong Khu vực Kinh tế châu Âu (EEA), bạn có thể khiếu nại với cơ quan bảo vệ dữ liệu của quốc gia nơi bạn sinh sống, nơi bạn làm việc, hoặc nơi xảy ra hành vi vi phạm được cho là xảy ra;",
            "Nếu bạn ở Vương quốc Anh, bạn có thể khiếu nại với Văn phòng Ủy viên Thông tin (Information Commissioner's Office);",
            "Nếu bạn ở Hồng Kông, bạn có thể khiếu nại với Văn phòng Ủy viên Riêng tư về Dữ liệu cá nhân;",
            "Ở nơi khác, bạn có thể khiếu nại với cơ quan giám sát bảo vệ dữ liệu tại nơi bạn sinh sống."
          ]
        },
        {
          "type": "p",
          "text": "Bạn cũng có thể theo đuổi biện pháp tư pháp, hoặc sử dụng phương thức giải quyết tranh chấp được quy định trong Điều khoản Dịch vụ."
        }
      ]
    }
  ]
});
export default legalDoc;
