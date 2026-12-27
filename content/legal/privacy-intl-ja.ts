// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/ja.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'ja');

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
  "eyebrow": "法務",
  "title": "プライバシーポリシー",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "デスクトップの文書、プロジェクト、作業履歴は、既定ではお客様ご自身のコンピューターに保存されます。内容が外部に送られるのは、AI や Office/WPS アドインなどのオンライン機能をお客様が利用することを選んだ場合のみです。当社はお客様のコンテンツをモデルの学習に使用せず、個人データを販売しません。",
  "intro": "本ポリシーは、お客様が www.workdeck.ai および AI WorkDeck デスクトップアプリケーションを利用する際に、{__T_E_nameEn__} が個人データをどのように収集、利用、保存、開示するか、またお客様がどのような権利を有するかを説明するものです。全文をお読みいただくことをおすすめします。要点だけを知りたい場合は、以下の概要をご覧ください。",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**デスクトップアプリケーションは、既定ではデータをローカルに保存します。** オンライン機能を利用する場合、その機能に必要な内容が該当するサーバーまたは提供事業者に送られます。第6条をご覧ください。当社はお客様のコンテンツをモデルの学習に使用しません。",
    "**Cookie。** 当サイトが Cookie を使用するのは、ログイン状態の維持と、サイトおよび言語の記憶のためだけです。アクセス解析や広告の Cookie はありません。第4条をご覧ください。",
    "**デスクトップの利用統計**：国際版サイトは現在、デスクトップアプリケーションからの利用統計を受け付けていません。今後のバージョンでは、まずお客様に確認し、同意された場合にのみ送信します。",
    "**お客様のデータは、お客様がいる国の外で処理される場合があります**。これにはシンガポール、米国、中国本土が含まれます。第6条と第7条をご覧ください。",
    "**アカウントはお客様ご自身で削除できます**（アカウントページから）。当社は30日以内にお客様のデータを削除または匿名化します。ただし、法律で保存が義務付けられている取引記録と、バックアップ内のコピーは除きます。第8条をご覧ください。",
    "**お客様の権利**（アクセス、訂正、消去、データポータビリティ、処理の制限、異議申立て、同意の撤回）は、第10条に定めています。{__T_E_contactEmail__} までご連絡ください。当社は一か月以内に回答します。お住まいの地域のデータ保護当局に苦情を申し立てることもできます。",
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
          "text": "プライバシーやデータ保護に関すること（権利の行使を含みます）は、{__T_E_contactEmail__} までご連絡ください。このアドレスはデータ保護の担当者に届きます。"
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
          "text": "本ポリシーの発効日から、当社が国際版サイトの個人データ管理者となります。同日より前の個人データ管理者は Beijing Gongfu でした。当社は、それ以前に収集されたアカウント、取引、コンテンツのデータを、本ポリシーに基づいて引き続き処理します。お客様の権利に影響はありません。"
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
            "データ",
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
              "AI、アップロード、共有、バックアップの利用",
              "お客様が送信する内容と、その機能に必要なコンテキスト",
              "お客様が利用する機能の提供",
              "お客様ご本人に関するデータについては、契約の履行（第6(1)(b)条）"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "デスクトップの利用統計",
              "ランダムなインストール識別子、日付、アプリのバージョンとプラットフォーム。機能別、および AI 提供事業者・モデル・ツール・Skill・案件の種類別の利用回数。トークン使用量、費用、アクティブ時間（分）。詳細イベントは別途有効にする必要があります",
              "Measure activity and feature use, diagnose crashes",
              "お客様の同意（第6(1)(a)条）。デスクトップアプリケーションの新しいバージョンがお客様の同意を求めるまで、国際版サイトはこれを受け付けません。同意した後は、いつでもオフにできます"
            ],
            [
              "Server logs",
              "IP アドレス、アクセス時刻、リクエスト URL（ユーザー名、デバイス識別子、会話識別子、注文番号を含む場合があります）、ステータスコード、応答サイズ、参照元ページ、ブラウザー情報",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "チーム/事務所ナレッジベース（Team Vault）の同期",
              "メンバーがチームまたは事務所のナレッジベースに置いた Markdown ノート、添付ファイル、ファイル名・フォルダ名；各版の作成者アカウント ID と日時；フォルダのロック状態",
              "チームメンバー間でナレッジベースを同期し、版履歴を保持して復元を可能にし、フォルダのロックを適用するため",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "チーム業務量ボード（任意）",
              "メンバー・日ごと：稼働分数、起動回数、AI 対話回数、AI ツール呼び出し回数、AI と手動の編集回数、作成プロジェクト数、未割り当てタスク数。プロジェクトごと：分数、AI 回数、編集回数。プロジェクト名はチームが「プロジェクト名を共有」をオンにしている場合のみ（それ以外は匿名コード）",
              "チームと事務所の管理者に業務量ボードを表示するため",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**利用統計について：** 本ポリシーの発効日から、国際版サイトはデスクトップアプリケーションからの利用統計を受け付けず、受信した場合は破棄します。サーバーログに記録される内容は上の表のとおりです。デスクトップアプリケーションの今後のバージョンでは、まず当社がこの統計を受け取ることとその理由を説明し、有効にするかどうかをお尋ねします。有効にした後も、設定でいつでもオフにできます。製品のその他の点は変わりません。お客様がその選択をする前に蓄積された統計は受け付けません。この統計はランダムなインストール識別子を使用し、お客様のアカウントには紐付けられず、文書の内容は含まれません。"
        },
        {
          "type": "p",
          "text": "正当な利益を根拠とする場合、処理はセキュリティと障害診断に限られます。お客様は第10条に基づき、いつでも異議を申し立てることができます。"
        },
        {
          "type": "p",
          "text": "アカウントの作成と運用に必要なデータは、提供していただく必要があります。その他の機能に必要なデータは、その機能を利用する場合にのみ必要です。同意に基づくものはすべて任意です。"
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
            "お客様の文書、事件ファイルやプロジェクトファイルとその内容。これらは、オンライン機能の利用時にお客様が送信するものを除き、既定ではお客様のデバイスに残ります。",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "政府発行の識別番号、支払カード番号（Stripe が取り扱い、当社が目にすることはありません）、位置情報、連絡先、通話履歴、メッセージ、写真ライブラリ（お客様がアップロードすることを選んだファイルを除きます）。",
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
          "text": "当サイトは次の Cookie を設定します。ブラウザーでブロックまたは削除できます。"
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
              "選択したサイトを記憶します",
              "SameSite=Lax",
              "1年"
            ],
            [
              "awd_lang",
              "選択した言語を記憶します",
              "SameSite=Lax",
              "1年"
            ]
          ]
        },
        {
          "type": "p",
          "text": "当サイトはまた、書きかけの Skill の下書きと、デスクトップアプリケーションをインストール済みであることを示す印を、ブラウザーのローカルストレージに保存します。人間による操作かを確認する仕組みのあるページは、確認のため、および同社のボット検出の改善のために、お客様の IP アドレスとブラウザー・デバイスのシグナルを Cloudflare に送信します。"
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
            "製品の改善：利用統計の集計データにより、どの機能が使われ、どこで利用者が離脱するかを把握します。",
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
          "text": "当社は、次の場合を除き、お客様の個人データを第三者に提供しません。"
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "データ",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "米国、および Stripe が公表するその他の所在地"
            ],
            [
              "{__T_G_nameEn__}",
              "国際版サイトのサーバーとそのバックアップに保管されるデータ",
              "サーバーおよびバックアップストレージのアカウントを保有",
              "中国本土。データはシンガポールに保存されます"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited（香港）",
              "スマートフォンからのアップロードで中継されるファイル",
              "スマートフォンアップロード用ストレージのアカウントを保有",
              "香港。ファイルはシンガポールに保存されます"
            ],
            [
              "OpenRouter, Inc. および選択したモデルの推論提供事業者",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "米国。推論提供事業者はモデルによって異なります"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "ウェブサイト、データベース、バックアップ、アップロードされたファイルに保存されるデータ",
              "ホスティングと保存",
              "Singapore"
            ],
            [
              "Resend",
              "メールアドレスとメッセージ",
              "認証コードと通知の送信",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "メールアドレスと認証コード",
              "中国本土のメールボックスへの認証コードの送信",
              "中国本土"
            ],
            [
              "Cloudflare",
              "IP アドレス、ブラウザーとデバイスのシグナル",
              "人間による操作かの確認",
              "米国およびそのグローバルネットワーク"
            ],
            [
              "Bocha、Qichacha、Tushare、PKULaw",
              "検索機能を利用する際の検索語",
              "ウェブ、企業、証券、法令の検索",
              "中国本土"
            ],
            [
              "Alibaba Cloud OCR と Tingwu",
              "お客様が送信する画像または録音",
              "文字認識、文字起こし",
              "中国本土"
            ],
            [
              "App Store およびその販売者として登録されている Beijing Jingwei Zi Yi Technology Co Ltd、Google Play およびその開発者として登録されている Zhen Shan Mei Grace Legacy Limited",
              "ストアでの購入の記録",
              "ストアでの購入の処理",
              "米国、中国本土、香港"
            ],
            [
              "フィードバック受信箱",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "シンガポール。0.93.0 より前のバージョンは中国本土"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**AI のコンテンツが実際にどこへ送られるかについて、特に説明します。** 以下に述べるデスクトップからの直接接続は Office/WPS アドインには適用されません。アドインは、本条に定めるホスティング経由の経路を使用します。デスクトップアプリケーションでプラットフォーム AI チャネルを利用する場合、お客様のコンテンツはお客様のコンピューターから OpenRouter へ**直接**送られ、当社のサーバーを経由することはありません。当社は利用枠のキーを発行するだけで、お客様の会話を見ることはできません。当社ウェブサイトの「AI による Skill 下書き支援」を利用する場合は、お客様が入力した説明が当社のサーバーから OpenRouter に中継されます。コンテンツは、お客様がいる国の外で処理される場合があります。国際版サイトがお客様のプラットフォーム AI キーとモデル一覧を発行する際は、当社自身のサーバー上に置いたデータベースで、お客様の IP アドレスから国または地域を調べ、お客様の地域で利用できるモデルを決定します。この照会は第三者には送られず、IP アドレスも結果も保存されません。この国・地域コードはお客様のデバイス上にのみ、最長24時間キャッシュされます。"
        },
        {
          "type": "p",
          "text": "**アプリの更新確認。** サイトを選択すると、デスクトップアプリは署名付きの更新マニフェストを定期的にダウンロードし、新しいバージョンがある場合は、対応する更新パッケージまたはインストーラーをダウンロードします。ダウンロードしたものはすべて、使用前にアプリに組み込まれた公開鍵とマニフェスト内のハッシュで検証されます。これらのリクエストはファイルを取得するだけです。文書、プロジェクト、アカウントのデータはアップロードされず、サーバーはお客様の IP アドレス、リクエスト時刻、リクエスト URL を受け取ります。使用するホスト：更新配布元の www.aiworkdeck.com（Beijing Gongfu が運営、/update/desktop/ パス）と、github.com の GitHub Release ダウンロード（GitHub はファイルを配信するため、GitHub 自身のファイルストレージ用ホストにリダイレクトします）。中国版サイトは、まずこの更新配布元を、次に GitHub を試します。国際版サイトは、まず GitHub を試し、**GitHub に接続できない場合（例えば中国本土のネットワーク上）は、この更新配布元に切り替えます**。この配布元は同じ署名付きファイルを提供します。クリーンビルドはインストーラーに記録された更新配布元のみを使用し、分離されたインスタンス（例えば AWD_HOME を設定した場合）は更新を確認しません。"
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
          "text": "製品フィードバックは完全に任意です。依頼者の資料、事件の詳細、機密情報は含めないでください。"
        },
        {
          "type": "p",
          "text": "デスクトップアプリケーションでは、代わりにお客様ご自身のモデル提供事業者やローカルモデルを使用できます。その場合、AI のコンテンツは OpenRouter を経由しません。"
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**アドインの文書と会話の保存。** インラインの文書本文と、ツールの生の引数・結果は、現在のターンと一時的なメモリキャッシュに使用され、リクエストキューや会話履歴には保存されません。アドインは、永続的な会話の要約を自動的に作成しません。キューに入った入力本文は、最長30分で失効し、それより早く削除されたり、再起動で失われたりする場合があります。その場合は再度アップロードが必要です。ユーザーのメッセージ、AI の回答と推論は、**ユーザーがその会話を削除するまで会話履歴として残り、別途の自動的な有効期限はありません**。これには、ユーザーが貼り付けた、または AI が引用した文書の文章も含まれます。会話を削除すると、キューのリクエストと派生した要約も削除され、文書キャッシュも消去されます。課金用の利用記録は残ります。すでにデスクトッププロジェクトに反映されたコピーは、そのプロジェクトのルールに従い、クラウドの会話を削除しても遠隔で消去されることはありません。以前のバージョンでは、インライン本文をキューに、ツールの抜粋と要約を会話の保存領域に保存していました。運用上のバックアップと、すでに第三者に送られた資料は別の扱いです。本項は、すべてのコピーを遡って消去することを約束するものではありません。"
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
              "利用統計",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "暦月で六か月"
            ],
            [
              "チーム/事務所ナレッジベース（Team Vault）の同期",
              "チームまたは事務所が存続する間保存します。削除されたファイルと過去の版は復元できるよう履歴として保持します。メンバーが退出しても、そのメンバーが書いた内容はチームのナレッジベースに残ります。チームまたは事務所のナレッジベース全体の削除はお問い合わせください。ナレッジベースの内容が AI モデルに送られるのは、メンバーがそれを読み取る AI 機能（例：AI チャットでのチームメモリー）を使う場合に限られます。当社がモデルの学習に使うことはありません"
            ],
            [
              "チーム業務量ボード（任意）",
              "事務所の管理者（事務所に属さないチームはチームの管理者）がボードをオンにするまで一切受け付けません。オンにするとデスクトップは直近 30 日分まで送信できます。オフにするとデータは非表示になりますが保持されます。チームが存続する間保存します。チームが別の事務所に移るとその履歴も移り、移籍先の本部チームの管理者が閲覧できます。メンバーがアカウントを削除すると、そのデータは直ちに匿名化され、チームには匿名の合計のみが残ります。削除のご依頼も受け付けます"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**削除について。** アカウントは、アカウントページからお客様ご自身で閉鎖できます。当社は30日以内に、お客様のプロフィール、認証情報、アカウントキーのハッシュ、セッションデータを削除し、上記の保存ルールの対象でないその他すべてを匿名化します。上の表と次の段落に従って扱われるサーバーログとバックアップコピーを除き、残るのは財務記録です。すなわち、税法と会社法を満たすために必要な取引識別子、金額、税務データ、日付にまで絞り込んだ注文と台帳の行です。この部分は、請求があっても当社が削除することは認められておらず、この立場にある事業者で、そうでないと誠実に約束できるところはありません。"
        },
        {
          "type": "p",
          "text": "**クラウドバックアップ内のプロジェクト履歴。** プロジェクトのバージョン履歴をオフにする（履歴を削除する）か、プロジェクトを削除すると、そのプロジェクトの履歴コピーもクラウドバックアップから削除されます（オフラインの場合は次回の接続時）。サーバーのバックアップ内のコピーについては、次の段落で扱います。"
        },
        {
          "type": "p",
          "text": "**バックアップ内のコピー。** コンテンツを削除したりアカウントを閉鎖したりしても、バックアップ内のコピーはすぐには消えません。バックアップストレージ内の定期バックアップは21日の有効期限ルールで削除され、旧バージョンはさらに7日間保持されます。サーバー上の定期バックアップは、順次新しいものに置き換えられます。"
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
          "text": "権利の行使方法：情報の編集、アカウントキーの失効、アカウントの閉鎖はアカウントページから行えます。利用統計はデスクトップの設定でオフにできます。その他については、対象のアカウントとご要望を記載して {__T_E_contactEmail__} までご連絡ください。本人確認をお願いする場合がありますが、そのために必要な範囲を超える識別情報を求めることはありません。"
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
          "text": "そのような事案に気付いた親または保護者の方は、{__T_E_contactEmail__} まで当社にご連絡ください。当社は遅滞なく対応します。"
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
          "text": "本ポリシー、または当社によるお客様の個人データの取り扱いに関するご質問、ご要望、苦情は、{__T_E_contactEmail__} までご連絡ください。当社は一か月以内に回答します。"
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
