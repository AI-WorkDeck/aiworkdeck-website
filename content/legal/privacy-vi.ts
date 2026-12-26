// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { LEGAL_ENTITY, PRIVACY_EFFECTIVE_DATE } from '@/lib/legal-entity';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/vi.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'vi');

const E = LEGAL_ENTITY;
const TOKENS: Record<string, string> = {
  C_operator: C.operator,
  C_controller: C.controller,
  C_separateServices: C.separateServices,
  C_crossBorder: C.crossBorder,
  C_controllerHosting: C.controllerHosting,
  C_revision: C.revision,
  E_nameEn: E.nameEn,
  E_nameZh: E.nameZh,
  E_uscc: E.uscc,
  E_contactEmail: E.contactEmail,
  E_site: E.site,
  LEGAL_EFFECTIVE_DATE: PRIVACY_EFFECTIVE_DATE,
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
  "title": "Chính sách Bảo mật",
  "effectiveLabel": "Có hiệu lực từ {__T_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "intro": "Chính sách này giải thích cách  {__T_E_nameEn__} ({__T_E_nameZh__}) thu thập, sử dụng, lưu trữ và tiết lộ thông tin cá nhân khi bạn sử dụng website AI WorkDeck và ứng dụng desktop, cũng như các quyền mà bạn có. Chúng tôi khuyên bạn nên đọc toàn bộ; nếu chỉ muốn nắm ý chính, phần tóm tắt bên dưới sẽ bao quát nội dung này.",
  "highlightsTitle": "Phiên bản tóm tắt",
  "highlights": [
    "**Add-in Office/WPS sử dụng xử lý trên đám mây.** Tài liệu hiện tại, lịch sử hội thoại cần thiết và các tài liệu tham chiếu bạn chọn sẽ được gửi đến backend do chúng tôi vận hành, sau đó đến Alibaba Cloud Model Studio và nhà cung cấp suy luận (inference) phục vụ mô hình bạn đã chọn. Nội dung thô của tài liệu chỉ dùng bộ nhớ tạm thời; tin nhắn của người dùng, phản hồi của AI và quá trình suy luận được lưu giữ cho đến khi bạn xóa hội thoại. Xem điều khoản 6 và 8.",
    "Tài liệu, dự án và lịch sử làm việc trên máy tính được lưu trên thiết bị. Khi gọi AI nền tảng, văn bản, trích đoạn tệp, ảnh và ngữ cảnh cần thiết đi qua cổng Trung Quốc tới Model Studio. Lưu cục bộ không có nghĩa yêu cầu bỏ qua máy chủ của chúng tôi.",
    "**Sáu dịch vụ có nguồn từ nền tảng đi qua máy chủ của chúng tôi** (nhận dạng văn bản, tìm kiếm web, dữ liệu đăng ký doanh nghiệp, dữ liệu chứng khoán và tài chính, tra cứu văn bản pháp luật và án lệ, phiên âm họp trực tuyến): chúng tôi mua từ nhà cung cấp thay bạn để bạn không cần tự có khóa API, và nội dung mà mỗi lần gọi yêu cầu được chuyển tiếp qua chúng tôi đến nhà cung cấp đó. **Cả sáu nhà cung cấp đều nằm tại Trung Quốc đại lục, do đó nhóm dịch vụ này không liên quan đến chuyển dữ liệu xuyên biên giới.** Chỉ có âm thanh cuộc họp được giữ tạm thời ngắn ngày phía chúng tôi, và sẽ bị xóa ngay khi phiên âm hoàn tất. Bất kỳ dịch vụ nào cũng có thể chuyển sang khóa của riêng bạn hoặc bị tắt đi. Xem điều khoản 2, 6, 7 và 8.",
    "**Website chỉ đặt đúng một cookie** (`awd_session`, để giữ trạng thái đăng nhập của bạn). Không có mã phân tích, quảng cáo hay theo dõi của bên thứ ba, và phông chữ web được tự lưu trữ, do đó không có yêu cầu nào gửi đến bên thứ ba.",
    "**Dữ liệu telemetry trên desktop là ẩn danh**: một mã định danh cài đặt ngẫu nhiên, phiên bản ứng dụng và tên các sự kiện trong danh sách cho phép. Không lưu địa chỉ IP, không liên kết gì với tài khoản của bạn, không bao gồm nội dung tài liệu, và có thể tắt đi.",
    "Truy cập qua Bắc Kinh không có nghĩa mọi suy luận diễn ra tại Trung Quốc đại lục. Nơi xử lý theo thông tin triển khai mô hình đã chọn; mô hình China Elastic Zone có thể xử lý ngoài Trung Quốc đại lục. Truy cập trang từ nước ngoài vẫn qua nút bộ nhớ đệm Singapore.",
    "**Để thực hiện các quyền của bạn** (truy cập, sửa đổi, xóa, đóng tài khoản, rút lại sự đồng ý), hãy viết thư đến . Chúng tôi phản hồi trong vòng mười lăm ngày làm việc."
  ],
  "tocTitle": "Mục lục",
  "sections": [
    {
      "id": "controller",
      "title": "1. Chúng tôi là ai",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_controller__}"
        },
        {
          "type": "p",
          "text": "Đối với mọi vấn đề liên quan đến bảo vệ thông tin cá nhân, hãy liên hệ . Cùng địa chỉ này cũng tiếp cận được người phụ trách bảo vệ thông tin cá nhân."
        },
        {
          "type": "p",
          "text": "Chính sách này áp dụng cho website AI WorkDeck, ứng dụng desktop, các add-in Office và các dịch vụ liên quan. Bản chính sách tồn tại bằng tiếng Trung và tiếng Anh; trong trường hợp có sự khác biệt, bản tiếng Trung sẽ được ưu tiên áp dụng."
        }
      ]
    },
    {
      "id": "collect",
      "title": "2. Chúng tôi thu thập những gì",
      "blocks": [
        {
          "type": "p",
          "text": "Chúng tôi thu thập theo nguyên tắc \"không nhiều hơn mức cần thiết\". Bảng dưới đây nêu rõ chúng tôi thu thập gì, vì mục đích gì và trên cơ sở nào."
        },
        {
          "type": "table",
          "head": [
            "Bối cảnh",
            "Thông tin",
            "Mục đích",
            "Cơ sở"
          ],
          "rows": [
            [
              "Đăng ký",
              "Tên người dùng, email, mật khẩu, tên hiển thị, tiểu sử (không bắt buộc)",
              "Create and identify your account, account recovery, public profile",
              "Necessary to enter into and perform the contract"
            ],
            [
              "Staying signed in",
              "Session token (in the awd_session cookie)",
              "Maintain your session",
              "Necessary to perform the contract"
            ],
            [
              "Password storage",
              "Salted scrypt hash only",
              "Verify your password",
              "Necessary to perform the contract"
            ],
            [
              "Top-ups and payments",
              "Order number, WeChat Pay transaction ID, payer WeChat openid, amount, status, timestamps",
              "Take payment, reconcile, handle refunds and disputes",
              "Contract + legal obligation (tax and bookkeeping)"
            ],
            [
              "Wallet and transactions",
              "Balance, ledger entries, purchases, entitlements, creator earnings",
              "Accounting, entitlement checks, settlement",
              "Necessary to perform the contract"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Authenticate the desktop application",
              "Necessary to perform the contract"
            ],
            [
              "AI credit",
              "Thông tin xác thực giới hạn, quyền tài khoản, mô hình, mức dùng và bản ghi thanh toán",
              "Provision and meter your AI credit",
              "Necessary to perform the contract"
            ],
            [
              "Plaza submissions",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Necessary to perform the contract"
            ],
            [
              "Desktop telemetry",
              "Random install identifier (UUID), app version, whitelisted event names, a conversation sequence key, a small set of non-sensitive attributes",
              "Measure activity and feature use, diagnose crashes",
              "Your consent (can be switched off)"
            ],
            [
              "Platform-sourced external services",
              "The content each call requires (the image to recognize, a search query, a company name, a ticker, a search term, meeting audio), plus one ledger entry containing no content (service, quantity, amount, timestamp)",
              "Call the vendor on your behalf and meter the usage",
              "Necessary to perform the contract (your call is the request)"
            ],
            [
              "Server logs",
              "Timestamp, request path, status code, IP address",
              "Security, troubleshooting, attack mitigation",
              "Reasonably necessary security maintenance + legal obligation"
            ],
            [
                "Đồng bộ kho tri thức của nhóm/hãng (Team Vault)",
                "Ghi chú Markdown, tệp đính kèm và tên tệp/thư mục mà thành viên đưa vào kho của nhóm hoặc hãng; ID tài khoản tác giả và thời điểm của mỗi phiên bản; trạng thái khóa thư mục",
                "Đồng bộ kho giữa các thành viên nhóm, lưu lịch sử phiên bản và cho phép khôi phục, áp dụng khóa thư mục",
                "Necessary to enter into and perform the contract",
            ],
            [
                "Bảng khối lượng công việc của nhóm (tùy chọn)",
                "Theo thành viên và ngày: số phút hoạt động, số lần mở ứng dụng, số lượt AI, số lần gọi công cụ AI, số lần chỉnh sửa bằng AI và thủ công, số dự án tạo mới, số việc chưa giao; theo dự án: số phút, lượt AI và chỉnh sửa, kèm tên dự án chỉ khi nhóm bật chia sẻ tên dự án (nếu không là mã ẩn danh)",
                "Hiển thị bảng khối lượng công việc cho quản lý nhóm và hãng",
                "Necessary to enter into and perform the contract",
            ],
          ]
        },
        {
          "type": "callout",
          "text": "**About telemetry:** the IP address of a telemetry request is used in memory for rate limiting only and is **never written to the database**. Nothing records a link between the random install identifier and your account, so we cannot trace telemetry back to a person."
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
            "Your documents, case files or project files and their contents — the desktop application is local-first and these stay on your device. **When you hand a specific piece of content to a specific external service** (an image to text recognition, a recording to transcription): we then relay the part of it that the call requires to the vendor. Apart from meeting audio held briefly, we retain none of it (see clauses 6 and 8);",
            "Hội thoại máy tính đi qua cổng Trung Quốc khi gọi AI nền tảng; nhật ký và sổ tính phí không lưu nội dung. Việc lưu và xóa hội thoại tiện ích theo điều 6 và 8.",
            "Sensitive personal information such as phone numbers, ID numbers, facial images or fingerprints;",
            "Location, contacts, call logs, messages or photo libraries;",
            "Your browsing outside this service — we run no third-party analytics or advertising SDK."
          ]
        },
        {
          "type": "p",
          "text": "We do not use any of your content to train models, and we do not sell personal information."
        }
      ]
    },
    {
      "id": "cookies",
      "title": "4. Cookies",
      "blocks": [
        {
          "type": "p",
          "text": "The site sets one cookie:"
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
              "HttpOnly, SameSite=Lax",
              "30 days"
            ]
          ]
        },
        {
          "type": "p",
          "text": "This cookie is strictly necessary for signing in and cannot be disabled while staying signed in. We use no analytics, advertising or cross-site tracking cookies. Web fonts are bundled into the site at build time, so loading a page makes no font request to any third party."
        },
        {
          "type": "p",
          "text": "You can delete the cookie in your browser; the effect is the same as signing out."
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
            "Improving the product: aggregate statistics from anonymous telemetry showing which features get used and where people drop off;",
            "Legal obligations: keeping records required by tax, accounting and cybersecurity rules;",
            "Communicating with you: service changes, security incidents, changes to the terms."
          ]
        },
        {
          "type": "p",
          "text": "We do not use the information for anything else. If we ever need to, we will ask for your consent separately. We do not carry out automated decision-making, and we do not use personal information for targeted messaging or differential pricing."
        }
      ]
    },
    {
      "id": "third-parties",
      "title": "6. Disclosure and third parties",
      "blocks": [
        {
          "type": "callout",
          "text": "AI nền tảng của trang Trung Quốc (trò chuyện máy tính, tiện ích Office/WPS và soạn Skill bằng AI) đi qua máy chủ Trung Quốc của AI WorkDeck tới điểm truy cập Bắc Kinh của Alibaba Cloud Model Studio và nhà cung cấp mô hình thực tế. Sổ thanh toán của cổng chỉ ghi tài khoản, mô hình, mức dùng và chi phí, không ghi nội dung chuyển tiếp. Quy tắc lưu hội thoại tiện ích và Skill hiện có không thay đổi. Model Studio và nhà cung cấp suy luận áp dụng chính sách riêng về lưu trữ, huấn luyện và nơi xử lý. Quy tắc cổng không bảo đảm bên thứ ba không lưu dữ liệu. Triển khai mô hình: https://help.aliyun.com/zh/model-studio/beijing-access-information"
        },
        {
          "type": "p",
          "text": "We do not provide your personal information to third parties except as follows:"
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Information",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Tenpay Payment Technology Co., Ltd. (WeChat Pay)",
              "Order number, amount, item description",
              "Collect payment, refunds, reconciliation",
              "Mainland China"
            ],
            [
              "Alibaba Cloud Model Studio và các nhà cung cấp mô hình thực tế",
              "Câu hỏi hiện tại, lịch sử cần thiết, trích đoạn tệp và ảnh",
              "Suy luận mô hình, đo mức dùng và thanh toán",
              "Truy cập Bắc Kinh; nơi xử lý theo triển khai mô hình, có thể ngoài Trung Quốc đại lục"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud Computing Ltd.",
              "Server and network-level technical data",
              "Hosting and network acceleration",
              "Mainland China + Singapore node"
            ],
            [
              "Alibaba Cloud (Tingwu)",
              "Your meeting audio and its transcript",
              "Speech transcription and speaker separation",
              "Mainland China"
            ],
            [
              "Alibaba Cloud (OCR)",
              "The image you submit for recognition",
              "Image text recognition",
              "Mainland China"
            ],
            [
              "Bocha (web search)",
              "Your search query",
              "Return web search results",
              "Mainland China"
            ],
            [
              "Qichacha",
              "The company name or unified social credit code you look up",
              "Return company registry data",
              "Mainland China"
            ],
            [
              "Tushare",
              "The ticker and fields you query",
              "Return securities and financial data",
              "Mainland China"
            ],
            [
              "PKULaw",
              "Your statute and case law search term",
              "Return statute and case law results",
              "Mainland China"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**How the six platform-sourced services flow.** The last six rows are the vendors behind the \"platform-sourced\" tier: we buy from them on your behalf, so you need no key of your own, and the content each call requires is relayed to the vendor through our servers and metered against your balance. **All six are inside mainland China**, so this tier involves no cross-border transfer. We do not log, store or train on what we relay; the sole exception is meeting audio, which is held briefly in our object storage so the transcription service can read it and is deleted once that finishes (see clause 8). Any of them can be switched, under Settings → Platform Services in the desktop app, to your own key (the app then talks to that vendor directly, bypassing us) or turned off entirely."
        },
        {
          "type": "callout",
          "text": "AI nền tảng của trang Trung Quốc (trò chuyện máy tính, tiện ích Office/WPS và soạn Skill bằng AI) đi qua máy chủ Trung Quốc của AI WorkDeck tới điểm truy cập Bắc Kinh của Alibaba Cloud Model Studio và nhà cung cấp mô hình thực tế. Sổ thanh toán của cổng chỉ ghi tài khoản, mô hình, mức dùng và chi phí, không ghi nội dung chuyển tiếp. Quy tắc lưu hội thoại tiện ích và Skill hiện có không thay đổi. Truy cập qua Bắc Kinh không có nghĩa mọi suy luận diễn ra tại Trung Quốc đại lục. Nơi xử lý theo thông tin triển khai mô hình đã chọn; mô hình China Elastic Zone có thể xử lý ngoài Trung Quốc đại lục. Truy cập trang từ nước ngoài vẫn qua nút bộ nhớ đệm Singapore."
        },
        {
          "type": "p",
          "text": "**Kiểm tra cập nhật ứng dụng.** Sau khi chọn trang web, ứng dụng máy tính định kỳ tải xuống một tệp kê khai cập nhật đã ký và, khi có phiên bản mới hơn, tải gói cập nhật hoặc trình cài đặt tương ứng. Mọi nội dung tải xuống đều được xác minh bằng khóa công khai tích hợp trong ứng dụng và mã băm trong tệp kê khai trước khi sử dụng. Các yêu cầu này chỉ tải tệp về; không tải lên bất kỳ dữ liệu tài liệu, dự án hay tài khoản nào, và máy chủ sẽ thấy địa chỉ IP của bạn cùng thời điểm gửi yêu cầu. Máy chủ được sử dụng: nguồn cập nhật của chúng tôi www.aiworkdeck.com (đường dẫn /update/desktop/) và lượt tải GitHub Release trên github.com (GitHub chuyển hướng đến máy chủ lưu trữ tệp của riêng mình để cung cấp tệp). Trang Trung Quốc thử nguồn cập nhật của chúng tôi trước rồi đến GitHub; trang quốc tế thử GitHub trước và **nếu không kết nối được GitHub (ví dụ trên mạng ở Trung Quốc đại lục) sẽ chuyển sang nguồn cập nhật của chúng tôi**, nơi cung cấp cùng các tệp đã ký. Bản dựng sạch (clean build) chỉ dùng nguồn cập nhật được ghi trong trình cài đặt, và các phiên bản chạy tách biệt (ví dụ khi đặt AWD_HOME) không kiểm tra cập nhật."
        },
        {
            type: 'p',
            text: dictionary.mobileAssistantPrivacy.relayInbox,
        },
        {
            type: 'p',
            text: dictionary.mobileAssistantPrivacy.relayAssistants,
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
          "type": "p",
          "text": "We may also disclose information where the law requires: cooperating with judicial or administrative authorities, where necessary to protect the public interest or someone's vital interests, or where you have made the information public yourself. In a merger, division or transfer of assets we will transfer personal information along with the business, telling you the recipient's name and contact details beforehand; the recipient must continue to honour this policy or seek your consent afresh."
        }
      ]
    },
    {
      "id": "cross-border",
      "title": "7. Transfers outside mainland China",
      "blocks": [
        {
          "type": "p",
          "text": "Given the architecture described above, your information is transferred outside mainland China in the following cases:"
        },
        {
          "type": "ul",
          "items": [
            "Truy cập qua Bắc Kinh không có nghĩa mọi suy luận diễn ra tại Trung Quốc đại lục. Nơi xử lý theo thông tin triển khai mô hình đã chọn; mô hình China Elastic Zone có thể xử lý ngoài Trung Quốc đại lục. Truy cập trang từ nước ngoài vẫn qua nút bộ nhớ đệm Singapore.",
            "Downloading a desktop installer sends your request to GitHub, Inc. in the United States;",
            "Khi không kết nối được nguồn cập nhật của chúng tôi, ứng dụng máy tính sẽ tải các tệp cập nhật đã ký giống hệt từ GitHub, Inc. tại Hoa Kỳ;",
            "Visitors outside mainland China are served by a cache node in Singapore, which fetches from the origin server in Beijing."
          ]
        },
        {
          "type": "callout",
          "text": "**The six platform-sourced services do not leave the country.** The vendors behind text recognition, web search, company registry data, securities and financial data, statute and case law search and meeting transcription are all inside mainland China (see clause 6). Content in that tier never leaves the mainland, and no separate cross-border consent is required for it. The four cases listed above are the complete set of transfers."
        },
        {
          "type": "callout",
          "text": "Khóa riêng dùng đường truyền và chính sách của nhà cung cấp đã cấu hình; mô hình hoàn toàn cục bộ xử lý trên thiết bị. Hãy xem thông tin triển khai mô hình để biết nơi xử lý. Bộ cài vẫn được phân phối qua GitHub."
        },
        {
          "type": "p",
          "text": "As required by the Personal Information Protection Law, we tell you separately the name and contact details of each overseas recipient, the purpose and method of processing, the categories of information involved and how to exercise your rights against that recipient, and we obtain your separate consent. You may withdraw that consent at any time; we will then stop the corresponding transfer, though the related features will no longer work."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Add-in document and conversation retention.** Inline document bodies and raw tool arguments/results are used for the current turn and transient memory caches, not stored in the request queue or conversation history. The add-in does not automatically create durable conversation summaries. Queued input bodies expire after at most 30 minutes and may be evicted earlier or lost on restart; a new upload is then required. User messages, AI replies and reasoning remain as conversation history **until the user deletes the conversation, with no separate automatic expiry**. This includes document text pasted by the user or quoted by the AI. Conversation deletion also removes queue requests and derived summaries and clears document caches; billing usage records remain. Copies already mirrored to a desktop project follow that project's rules and are not remotely erased by deleting the cloud conversation. Earlier versions stored inline bodies in the queue and tool excerpts and summaries in conversation storage. This update removes historical inline bodies from the live request queue. It also removes raw tool excerpts and derived summaries from conversations still identifiable as Office/WPS add-in conversations through their request-source records. Historical conversations without those source records cannot be reliably classified and are not covered by this Office-specific cleanup. Operational backups and material already sent to third parties are separate; this is not a promise of retrospective erasure of every copy."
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
              "While the account exists; deleted or anonymised within 30 days of closure"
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
              "Orders, ledger and invoicing records",
              "At least 10 years from completion of the transaction (Article 29 of the Detailed Rules for the Implementation of the Tax Collection and Administration Law); closing your account does not shorten this"
            ],
            [
              "Plaza submissions",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "Content relayed for platform-sourced calls",
              "Not retained. It passes through our servers only while that call is being made"
            ],
            [
              "Meeting audio files",
              "Deleted by the program as soon as transcription finishes or the task fails; a 24-hour lifecycle rule on the object storage clears anything missed. The transcript is not kept on our side once returned to the desktop app"
            ],
            [
              "Anonymous telemetry",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "6 months (Article 21 of the Cybersecurity Law requires no less than 6 months)"
            ],
            [
                "Đồng bộ kho tri thức của nhóm/hãng (Team Vault)",
                "Lưu trong thời gian nhóm hoặc hãng còn tồn tại; tệp đã xóa và các phiên bản trước được giữ làm lịch sử để có thể khôi phục; nội dung do thành viên viết vẫn ở trong kho của nhóm sau khi thành viên đó rời đi. Liên hệ chúng tôi để xóa toàn bộ kho của nhóm hoặc hãng. Nội dung kho chỉ được gửi tới mô hình AI khi thành viên dùng một tính năng AI đọc nội dung đó (ví dụ bộ nhớ nhóm trong trò chuyện AI); chúng tôi không dùng nội dung này để huấn luyện mô hình",
            ],
            [
                "Bảng khối lượng công việc của nhóm (tùy chọn)",
                "Không nhận dữ liệu nào cho đến khi quản trị viên hãng (nhóm không thuộc hãng: quản trị viên nhóm) bật bảng; khi bật, máy tính có thể gửi tối đa 30 ngày gần nhất. Tắt sẽ ẩn dữ liệu nhưng vẫn lưu giữ. Lưu trong thời gian nhóm còn tồn tại; nhóm chuyển sang hãng khác sẽ mang theo lịch sử và quản trị viên nhóm trụ sở của hãng đó có thể xem. Khi thành viên xóa tài khoản, dữ liệu của họ được ẩn danh ngay lập tức, nhóm chỉ giữ tổng số ẩn danh; bạn cũng có thể liên hệ chúng tôi để xóa",
            ],
          ]
        },
        {
          "type": "p",
          "text": "**Lịch sử dự án trong bản sao lưu đám mây.** Khi tắt lịch sử phiên bản của một dự án (xóa lịch sử của dự án) hoặc xóa dự án, các bản sao lịch sử của dự án đó cũng bị xóa khỏi bản sao lưu đám mây (nếu đang ngoại tuyến thì thực hiện ở lần kết nối tiếp theo); các bản sao trong bản sao lưu máy chủ đã mã hóa của chúng tôi hết hạn trong vòng 28 ngày."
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
            "Model keys: stored encrypted;",
            "Access control: production access is limited to those who need it;",
            "Durability: financial data is written transactionally and backed up regularly."
          ]
        },
        {
          "type": "p",
          "text": "No system is perfectly secure. If personal information is leaked, altered or lost in a way that may harm you, we will take remedial action immediately and notify you and the competent authorities as the law requires."
        }
      ]
    },
    {
      "id": "rights",
      "title": "10. Your rights",
      "blocks": [
        {
          "type": "p",
          "text": "Under the Personal Information Protection Law you have the following rights over the personal information we handle:"
        },
        {
          "type": "ul",
          "items": [
            "**Access and copy** — find out what we hold about you and obtain a copy;",
            "**Correct and supplement** — have inaccurate or incomplete information fixed; account details can also be edited yourself;",
            "**Delete** — where the purpose is fulfilled, you withdraw consent, or we have processed unlawfully;",
            "**Portability** — have your information transferred to another handler you designate, where it meets the conditions set by the national cyberspace authority;",
            "**Withdraw consent** — for anything processed on the basis of consent, such as telemetry and cross-border transfers;",
            "**Restrict or object** — ask us to limit or refuse particular processing;",
            "**Explanation** — ask us to explain this policy and our processing rules;",
            "**Close your account** — at any time, after which we handle your information as set out in clause 8."
          ]
        },
        {
          "type": "p",
          "text": "How to exercise them: edit your details and revoke account keys yourself in your account; for anything else, write to  identifying your account and what you want. We may ask you to verify your identity first. We respond within fifteen working days, and will explain if a complex request needs longer."
        },
        {
          "type": "p",
          "text": "A close relative of a deceased user may exercise rights of access, copying, correction and deletion over that user's relevant personal information, unless the user arranged otherwise during their lifetime."
        }
      ]
    },
    {
      "id": "minors",
      "title": "11. Minors",
      "blocks": [
        {
          "type": "p",
          "text": "The Service is aimed at professionals and is not offered to children under 14. We do not knowingly collect children's personal information. If we find we have collected it without prior guardian consent, we will delete it promptly."
        },
        {
          "type": "p",
          "text": "Guardians who become aware of such a case can reach us at ."
        }
      ]
    },
    {
      "id": "changes",
      "title": "12. Changes to this policy",
      "blocks": [
        {
          "type": "p",
          "text": "We may revise this policy. For substantive changes to purposes, methods or categories of information, we will notify you by website announcement or email before they take effect, and will seek fresh consent where the law requires it."
        },
        {
          "type": "p",
          "text": "Earlier versions are available on request by email."
        }
      ]
    },
    {
      "id": "contact",
      "title": "13. Contact and complaints",
      "blocks": [
        {
          "type": "p",
          "text": "For any question, comment or complaint about this policy or our handling of personal information, write to . We reply within fifteen working days."
        },
        {
          "type": "p",
          "text": "If you believe our processing has harmed your rights and our reply does not resolve it, you may also complain to the local cyberspace, telecommunications, public security or market regulation authorities, or pursue the dispute resolution route set out in the Terms of Service."
        }
      ]
    }
  ]
});
export default legalDoc;
