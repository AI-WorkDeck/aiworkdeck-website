// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/ms.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'ms');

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
  "title": "Dasar Privasi",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "Secara lalai, dokumen, projek dan sejarah kerja desktop kekal pada mesin anda sendiri; kandungan hanya keluar daripadanya apabila anda memilih untuk menggunakan ciri dalam talian seperti AI atau alat tambah Office/WPS. Kami tidak menggunakan kandungan anda untuk melatih model dan kami tidak menjual data peribadi.",
  "intro": "Dasar ini menerangkan cara {__T_E_nameEn__} mengumpul, menggunakan, menyimpan dan mendedahkan data peribadi apabila anda menggunakan www.workdeck.ai dan aplikasi desktop AI WorkDeck, serta hak yang anda miliki. Kami mencadangkan agar anda membacanya sepenuhnya; jika anda hanya mahu intipatinya, ringkasan di bawah merangkuminya.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**Aplikasi desktop menyimpan data secara setempat secara lalai.** Apabila anda menggunakan ciri dalam talian, kandungan yang diperlukan dihantar kepada pelayan atau penyedia berkaitan; lihat klausa 6. Kami tidak menggunakan kandungan anda untuk melatih model.",
    "**Kuki.** Laman ini menggunakan kuki hanya untuk mengekalkan anda dalam keadaan log masuk serta mengingati laman dan bahasa anda. Tiada kuki analitik atau pengiklanan; lihat klausa 4.",
    "**Statistik penggunaan desktop**: laman antarabangsa pada masa ini tidak menerima statistik penggunaan daripada aplikasi desktop. Versi akan datang akan bertanya kepada anda terlebih dahulu dan akan menghantarnya hanya jika anda bersetuju.",
    "**Data anda mungkin diproses di luar negara tempat anda berada**, termasuk di Singapura, Amerika Syarikat dan tanah besar China; lihat klausa 6 dan 7.",
    "**Anda boleh memadamkan akaun anda sendiri** daripada halaman akaun anda. Kami memadamkan atau menyahnamakan data anda dalam tempoh 30 hari, kecuali rekod transaksi yang dikehendaki undang-undang untuk kami simpan dan salinan dalam sandaran — lihat klausa 8.",
    "**Hak anda** — akses, pembetulan, pemadaman, kemudahalihan, sekatan, bantahan, penarikan balik persetujuan — dinyatakan dalam klausa 10. Tulis kepada {__T_E_contactEmail__}; kami memberi jawapan dalam tempoh satu bulan. Anda juga boleh membuat aduan kepada pihak berkuasa perlindungan data di tempat anda tinggal.",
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
          "text": "Bagi apa-apa perkara berkaitan privasi atau perlindungan data — termasuk melaksanakan hak anda — tulis kepada {__T_E_contactEmail__}. Alamat itu sampai kepada orang yang bertanggungjawab terhadap perlindungan data."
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
          "text": "Mulai tarikh kuat kuasa dasar ini, kami ialah pengawal data bagi laman antarabangsa. Sebelum tarikh itu, pengawal datanya ialah Beijing Gongfu. Kami terus memproses data akaun, transaksi dan kandungan yang dikumpul sebelum itu di bawah dasar ini. Hak anda tidak terjejas."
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
              "Penghantaran Plaza",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Menggunakan AI, muat naik, perkongsian atau sandaran",
              "Kandungan yang anda serahkan dan konteks yang diperlukan oleh ciri tersebut",
              "Menyediakan ciri yang anda gunakan",
              "Bagi data tentang anda, pelaksanaan kontrak (Perkara 6(1)(b))"
            ],
            [
              "Maklum balas produk",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Statistik penggunaan desktop",
              "Pengecam pemasangan rawak, tarikh, versi aplikasi dan platform; bilangan penggunaan mengikut ciri serta mengikut penyedia AI, model, alat, Skill dan jenis kes; penggunaan token, kos dan minit aktif. Peristiwa terperinci mesti dihidupkan secara berasingan",
              "Measure activity and feature use, diagnose crashes",
              "Persetujuan anda (Perkara 6(1)(a)). Laman antarabangsa tidak menerimanya sehingga versi baharu aplikasi desktop telah meminta persetujuan anda; setelah diberikan, anda boleh mematikannya pada bila-bila masa"
            ],
            [
              "Log pelayan",
              "Alamat IP, masa akses, URL permintaan (yang mungkin mengandungi nama pengguna, pengecam peranti, pengecam perbualan atau nombor pesanan), kod status, saiz respons, halaman perujuk dan maklumat pelayar",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Penyegerakan peti pengetahuan pasukan/firma (Team Vault)",
              "Nota Markdown, lampiran dan nama fail/folder yang diletakkan oleh ahli dalam peti pasukan atau firma; ID akaun pengarang dan masa bagi setiap versi; kunci folder",
              "Menyegerakkan peti antara ahli pasukan, menyimpan sejarah versi dan membenarkan pemulihan, menguatkuasakan kunci folder",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Papan beban kerja pasukan (pilihan)",
              "Bagi setiap ahli dan hari: minit aktif, kali aplikasi dibuka, giliran AI, panggilan alat AI, bilangan suntingan AI dan manual, projek dicipta, tugasan belum ditetapkan; bagi setiap projek: minit, giliran AI dan suntingan, dengan nama projek hanya jika pasukan berkongsi nama projek (jika tidak, kod tanpa nama)",
              "Memaparkan papan beban kerja kepada pengurus pasukan dan firma",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Mengenai statistik penggunaan:** mulai tarikh kuat kuasa dasar ini, laman antarabangsa tidak menerima statistik penggunaan daripada aplikasi desktop dan membuang apa-apa yang diterimanya; jadual di atas menerangkan apa yang direkodkan oleh log pelayan. Versi akan datang aplikasi desktop akan terlebih dahulu menjelaskan bahawa kami menerima statistik ini dan sebabnya, dan bertanya sama ada anda mahu menghidupkannya. Setelah dihidupkan, anda boleh mematikannya dalam tetapan pada bila-bila masa; tiada perkara lain tentang produk yang berubah. Kami tidak menerima statistik yang terkumpul sebelum anda membuat pilihan itu. Statistik ini menggunakan pengecam pemasangan rawak, tidak dipautkan kepada akaun anda dan tidak mengandungi kandungan dokumen."
        },
        {
          "type": "p",
          "text": "Jika kami bergantung pada kepentingan sah, pemprosesan terhad kepada keselamatan dan diagnosis kerosakan, dan anda boleh membantah pada bila-bila masa di bawah klausa 10."
        },
        {
          "type": "p",
          "text": "Anda mesti memberikan data yang diperlukan untuk mewujudkan dan menjalankan akaun. Data yang diperlukan untuk ciri lain hanya diwajibkan apabila anda menggunakannya. Segala yang berasaskan persetujuan adalah pilihan."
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
            "Dokumen, fail kes atau fail projek anda serta kandungannya — semua ini kekal pada peranti anda secara lalai, kecuali apa yang anda hantar apabila menggunakan ciri dalam talian;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Nombor pengenalan keluaran kerajaan, nombor kad pembayaran (Stripe mengendalikannya dan kami tidak pernah melihatnya), lokasi, kenalan, log panggilan, mesej atau pustaka foto (selain fail yang anda pilih untuk dimuat naik);",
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
          "text": "Laman ini menetapkan kuki berikut. Anda boleh menyekat atau memadamkannya dalam pelayar anda:"
        },
        {
          "type": "table",
          "head": [
            "Nama",
            "Purpose",
            "Attributes",
            "Lifetime"
          ],
          "rows": [
            [
              "awd_session",
              "Keeps you signed in",
              "HttpOnly, SameSite=Lax, Secure",
              "30 hari"
            ],
            [
              "awd_site",
              "Mengingati laman yang anda pilih",
              "SameSite=Lax",
              "1 tahun"
            ],
            [
              "awd_lang",
              "Mengingati bahasa yang anda pilih",
              "SameSite=Lax",
              "1 tahun"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Laman ini juga menyimpan draf Skill yang belum selesai dan tanda bahawa anda telah memasang aplikasi desktop dalam storan setempat pelayar anda. Halaman dengan pengesahan manusia menghantar alamat IP anda serta isyarat pelayar dan peranti kepada Cloudflare, untuk pengesahan dan untuk menambah baik pengesanan botnya."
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
            "Menambah baik produk: data agregat daripada statistik penggunaan yang menunjukkan ciri yang digunakan dan tempat orang berhenti;",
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
          "text": "Kami tidak memberikan data peribadi anda kepada pihak ketiga kecuali seperti yang berikut."
        },
        {
          "type": "table",
          "head": [
            "Penerima",
            "Data",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Amerika Syarikat dan lokasi lain yang diterbitkan oleh Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Data yang disimpan pada pelayan laman antarabangsa dan dalam sandarannya",
              "Memegang akaun pelayan dan akaun storan sandaran",
              "Tanah besar China; data disimpan di Singapura"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "Fail yang disalurkan melalui muat naik telefon",
              "Memegang akaun storan muat naik telefon",
              "Hong Kong; fail disimpan di Singapura"
            ],
            [
              "OpenRouter, Inc. dan penyedia inferens bagi model yang anda pilih",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Amerika Syarikat; penyedia inferens bergantung pada model"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Data yang disimpan dalam laman web, pangkalan data, sandaran dan fail yang dimuat naik",
              "Pengehosan dan storan",
              "Singapore"
            ],
            [
              "Resend",
              "Alamat e-mel dan mesej",
              "Menghantar kod dan notis",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Alamat e-mel dan kod",
              "Menghantar kod ke peti mel tanah besar China",
              "Tanah besar China"
            ],
            [
              "Cloudflare",
              "Alamat IP, isyarat pelayar dan peranti",
              "Pengesahan manusia",
              "Amerika Syarikat dan rangkaian globalnya"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Kata carian apabila anda menggunakan carian",
              "Carian web, syarikat, sekuriti dan undang-undang",
              "Tanah besar China"
            ],
            [
              "Alibaba Cloud OCR dan Tingwu",
              "Imej atau rakaman yang anda serahkan",
              "Pengecaman teks, transkripsi",
              "Tanah besar China"
            ],
            [
              "App Store dan penjual berdaftarnya, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play dan pembangun berdaftarnya, Zhen Shan Mei Grace Legacy Limited",
              "Rekod pembelian anda di gedung aplikasi",
              "Mengendalikan pembelian gedung aplikasi",
              "Amerika Syarikat, tanah besar China, Hong Kong"
            ],
            [
              "Peti masuk maklum balas",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapura; tanah besar China bagi versi sebelum 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Ke mana sebenarnya kandungan AI pergi wajar diberi perhatian.** Sambungan terus dari desktop yang diterangkan di bawah tidak terpakai kepada alat tambah Office/WPS, yang menggunakan laluan dihoskan yang dinyatakan dalam klausa ini. Apabila anda menggunakan saluran AI platform dalam aplikasi desktop, kandungan anda dihantar **terus** dari mesin anda ke OpenRouter dan tidak sekali-kali melalui pelayan kami — kami hanya mengeluarkan kunci kuota dan tidak dapat melihat perbualan anda. Apabila anda menggunakan “penggubalan Skill berbantukan AI” di laman web, ringkasan arahan yang anda taip disalurkan ke OpenRouter oleh pelayan kami. Kandungan tersebut mungkin diproses di luar negara tempat anda berada. Apabila laman antarabangsa mengeluarkan kunci AI platform dan senarai model anda, ia mencari negara atau wilayah anda daripada alamat IP anda dalam pangkalan data yang disimpan pada pelayan kami sendiri, untuk menentukan model yang tersedia di wilayah anda; carian itu tidak dihantar kepada mana-mana pihak ketiga, alamat IP anda dan hasilnya tidak disimpan, dan kod tersebut hanya disimpan dalam cache pada peranti anda sehingga 24 jam."
        },
        {
          "type": "p",
          "text": "**Semakan kemas kini aplikasi.** Sebaik sahaja laman dipilih, aplikasi desktop secara berkala memuat turun manifes kemas kini yang ditandatangani dan, apabila terdapat versi yang lebih baharu, pakej kemas kini atau pemasang yang sepadan. Semua yang dimuat turun disahkan terhadap kunci awam yang terbina dalam aplikasi dan cincangan dalam manifes sebelum digunakan. Permintaan ini hanya mengambil fail; tiada data dokumen, projek atau akaun dimuat naik, dan pelayan menerima alamat IP anda, masa permintaan dan URL permintaan. Hos yang digunakan: sumber kemas kini www.aiworkdeck.com (dikendalikan oleh Beijing Gongfu, laluan /update/desktop/) dan muat turun GitHub Release di github.com (GitHub mengubah hala ke hos storan failnya sendiri untuk menyampaikan fail). Laman China mencuba sumber kemas kini itu dahulu dan GitHub kemudian; laman antarabangsa mencuba GitHub dahulu dan, **jika GitHub tidak dapat dicapai (contohnya pada rangkaian tanah besar China), beralih kepada sumber kemas kini itu**, yang menyampaikan fail bertandatangan yang sama. Binaan bersih hanya menggunakan sumber kemas kini yang dicap ke dalam pemasang, dan tika terpencil (contohnya dengan AWD_HOME ditetapkan) tidak menyemak kemas kini."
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
          "text": "Maklum balas produk adalah pilihan sepenuhnya. Jangan sertakan bahan pelanggan, butiran kes atau maklumat sulit di dalamnya."
        },
        {
          "type": "p",
          "text": "Aplikasi desktop boleh menggunakan penyedia model anda sendiri atau model setempat sebagai ganti; kandungan AI dalam hal itu tidak melalui OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Pengekalan dokumen dan perbualan alat tambah.** Isi dokumen sebaris serta argumen/hasil alat mentah digunakan untuk giliran semasa dan cache memori sementara, tidak disimpan dalam baris gilir permintaan atau sejarah perbualan. Alat tambah tidak mewujudkan ringkasan perbualan yang tahan lama secara automatik. Isi input dalam baris gilir luput selepas paling lama 30 minit dan boleh disingkirkan lebih awal atau hilang semasa mula semula; muat naik baharu kemudiannya diperlukan. Mesej pengguna, balasan AI dan penaakulan kekal sebagai sejarah perbualan **sehingga pengguna memadamkan perbualan, tanpa tarikh luput automatik yang berasingan**. Ini termasuk teks dokumen yang ditampal oleh pengguna atau dipetik oleh AI. Pemadaman perbualan turut membuang permintaan dalam baris gilir dan ringkasan terbitan serta mengosongkan cache dokumen; rekod penggunaan pengebilan kekal. Salinan yang sudah dicerminkan ke projek desktop mengikut peraturan projek tersebut dan tidak dipadamkan dari jauh dengan memadamkan perbualan awan. Versi terdahulu menyimpan isi sebaris dalam baris gilir serta petikan dan ringkasan alat dalam storan perbualan. Sandaran operasi dan bahan yang sudah dihantar kepada pihak ketiga adalah berasingan; ini bukan janji pemadaman secara retrospektif terhadap setiap salinan."
        },
        {
          "type": "table",
          "head": [
            "Kategori",
            "Pengekalan"
          ],
          "rows": [
            [
              "Maklumat akaun",
              "Selagi akaun wujud; dipadamkan atau dianonimkan dalam tempoh 30 hari selepas anda menutupnya"
            ],
            [
              "Token sesi",
              "30 hari, kemudian luput secara automatik"
            ],
            [
              "Cincangan kunci akaun",
              "Dipadamkan apabila dibatalkan atau akaun ditutup"
            ],
            [
              "Rekod pesanan, lejar, cukai dan invois",
              "{__T_C_financialRetention__}"
            ],
            [
              "Penghantaran Plaza",
              "Dipadamkan dalam tempoh 90 hari selepas penyingkiran; salinan yang telah diedarkan tidak terjejas"
            ],
            [
              "Maklum balas produk",
              "24 bulan, atau sehingga isu yang dilaporkan ditutup dan sebarang balasan kepada anda dihantar, yang mana lebih lewat; dipadamkan atas permintaan pada bila-bila masa"
            ],
            [
              "Statistik penggunaan",
              "24 bulan, kemudian dipadamkan secara bergulir"
            ],
            [
              "Log pelayan",
              "Enam bulan kalendar"
            ],
            [
              "Penyegerakan peti pengetahuan pasukan/firma (Team Vault)",
              "Disimpan selagi pasukan atau firma wujud; fail yang dipadam dan versi terdahulu disimpan sebagai sejarah supaya boleh dipulihkan; kandungan yang ditulis oleh ahli kekal dalam peti pasukan selepas ahli itu keluar. Hubungi kami untuk memadam keseluruhan peti pasukan atau firma. Kandungan peti dihantar kepada model AI hanya apabila ahli menggunakan ciri AI yang membacanya (contohnya memori pasukan dalam sembang AI); kami tidak menggunakannya untuk melatih model"
            ],
            [
              "Papan beban kerja pasukan (pilihan)",
              "Tiada apa yang diterima sehingga pentadbir firma (bagi pasukan di luar firma: pentadbir pasukan) menghidupkan papan; selepas itu desktop boleh menghantar sehingga 30 hari terakhir. Mematikannya menyembunyikan data tetapi menyimpannya. Disimpan selagi pasukan wujud; pasukan yang berpindah ke firma lain membawa sejarahnya, dan pentadbir pasukan ibu pejabat firma itu boleh melihatnya. Apabila ahli memadam akaunnya, datanya dinyahnamakan serta-merta dan pasukan hanya menyimpan jumlah tanpa nama; anda juga boleh menghubungi kami untuk memadamnya"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Mengenai pemadaman.** Anda boleh menutup akaun anda sendiri daripada halaman akaun anda. Dalam tempoh 30 hari kami memadamkan profil, kelayakan log masuk, cincangan kunci akaun dan data sesi anda, dan kami menyahnamakan semua yang lain yang tidak diliputi oleh peraturan pengekalan di atas. Selain log pelayan dan salinan sandaran, yang mengikut jadual di atas dan perenggan seterusnya, apa yang kekal ialah rekod kewangan: baris pesanan dan lejar, yang dikurangkan kepada pengecam transaksi, amaun, data cukai dan tarikh yang diperlukan untuk mematuhi undang-undang cukai dan syarikat. Subset itu bukan sesuatu yang dibenarkan kami padamkan atas permintaan, dan tiada penyedia dalam kedudukan ini yang dapat menjanjikan sebaliknya dengan jujur."
        },
        {
          "type": "p",
          "text": "**Sejarah projek dalam sandaran awan.** Mematikan sejarah versi sesuatu projek (memadamkan sejarahnya) atau memadamkan projek itu turut memadamkan salinan sejarah projek tersebut daripada sandaran awan (apabila di luar talian, pada sambungan berikutnya); salinan dalam sandaran pelayan diliputi oleh perenggan seterusnya."
        },
        {
          "type": "p",
          "text": "**Salinan dalam sandaran.** Salinan dalam sandaran tidak hilang serta-merta apabila anda memadamkan kandungan atau menutup akaun anda. Sandaran rutin dalam storan sandaran dipadamkan di bawah peraturan tamat tempoh 21 hari, dengan versi lama disimpan 7 hari lagi, dan sandaran rutin pada pelayan digantikan secara bergilir dengan yang baharu."
        },
        {
          "type": "p",
          "text": "Melangkaui tempoh ini kami memadamkan atau menganonimkan. Jika undang-undang menghendaki tempoh lebih lama, undang-undang yang berkuat kuasa."
        }
      ]
    },
    {
      "id": "security",
      "title": "9. Bagaimana kami melindunginya",
      "blocks": [
        {
          "type": "ul",
          "items": [
            "Semasa penghantaran: HTTPS dikuatkuasakan di seluruh laman;",
            "Kata laluan: disimpan sebagai cincangan scrypt bergaram — kami tidak boleh memulihkan kata laluan asal anda;",
            "Kunci akaun: hanya cincangan dan awalan disimpan; teks biasa ditunjukkan kepada anda sekali semasa penjanaan dan kemudian tidak wujud di mana-mana dalam sistem kami;",
            "Data kad pembayaran: tidak pernah menyentuh pelayan kami — ia pergi terus dari pelayar anda ke Stripe;",
            "Kunci model: disimpan dalam keadaan disulitkan;",
            "Kawalan akses: akses kepada persekitaran pengeluaran dihadkan kepada mereka yang memerlukannya;",
            "Ketahanan: data kewangan ditulis secara transaksional dan disandarkan secara berkala."
          ]
        },
        {
          "type": "p",
          "text": "Tiada sistem yang benar-benar selamat. Sekiranya berlaku pelanggaran data peribadi yang berkemungkinan menimbulkan risiko kepada hak dan kebebasan anda, kami akan memaklumkan kepada pihak berkuasa pengawasan yang berkecekapan tanpa kelewatan yang tidak wajar dan, jika risikonya tinggi, kami akan memaklumkan anda secara terus."
        }
      ]
    },
    {
      "id": "rights",
      "title": "10. Hak anda",
      "blocks": [
        {
          "type": "p",
          "text": "Jika GDPR, UK GDPR atau undang-undang yang setara terpakai kepada anda, anda mempunyai hak-hak berikut ke atas data peribadi yang kami pegang tentang anda. Kami menghormati hak tersebut untuk semua orang, di mana sahaja anda berada."
        },
        {
          "type": "ul",
          "items": [
            "**Akses** — mengetahui sama ada kami memproses data tentang anda, apa dan mengapa, serta memperoleh salinannya (Art. 15);",
            "**Pembetulan** — meminta data yang tidak tepat atau tidak lengkap diperbetulkan; anda juga boleh mengedit butiran akaun anda sendiri (Art. 16);",
            "**Pemadaman** — meminta data anda dipadamkan apabila tujuannya telah dipenuhi, anda menarik balik persetujuan, anda berjaya membantah, atau kami telah memprosesnya secara menyalahi undang-undang. Anda boleh melakukannya sendiri dengan menutup akaun anda; had-hadnya dinyatakan dalam klausa 8 (Art. 17);",
            "**Kebolehpindahan** — menerima data yang anda berikan kepada kami dalam format berstruktur, yang lazim digunakan dan boleh dibaca oleh mesin, serta meminta ia dihantar kepada pengawal lain jika boleh dilaksanakan dari segi teknikal (Art. 20);",
            "**Pembatasan** — meminta pemprosesan dihentikan sementara sementara pertikaian tentang ketepatan atau kesahan diselesaikan (Art. 18);",
            "**Bantahan** — membantah pemprosesan berdasarkan kepentingan sah kami, termasuk pengelogan keselamatan yang dinyatakan dalam klausa 2 (Art. 21);",
            "**Menarik balik persetujuan** — bagi apa-apa sahaja yang berasaskan persetujuan, seperti telemetri dan maklum balas, pada bila-bila masa dan tanpa perlu memberikan sebab (Art. 7(3));",
            "**Tidak tertakluk kepada keputusan automatik** — kami tidak melaksanakan sebarang keputusan automatik yang menghasilkan kesan undang-undang atau kesan penting yang serupa (Art. 22);",
            "**Mengadu kepada pihak berkuasa pengawasan** — lihat klausa 13."
          ]
        },
        {
          "type": "p",
          "text": "Cara melaksanakannya: Edit butiran anda, batalkan kunci akaun dan tutup akaun anda daripada halaman akaun anda; matikan statistik penggunaan dalam tetapan desktop. Bagi apa-apa perkara lain, tulis kepada {__T_E_contactEmail__} dengan menyatakan akaun yang anda maksudkan dan apa yang anda mahu. Kami mungkin meminta anda mengesahkan identiti anda, dan kami tidak akan meminta data pengenalan lebih daripada yang perlu untuk berbuat demikian."
        },
        {
          "type": "callout",
          "text": "**Kami akan membalas dalam tempoh satu bulan.** Jika permintaan adalah rumit atau anda membuat beberapa permintaan, kami boleh melanjutkan tempoh sehingga dua bulan tambahan, dan kami akan memaklumkan anda dalam bulan pertama sebabnya. Melaksanakan hak-hak ini adalah percuma; kami hanya mengenakan caj, atau menolak, jika permintaan jelas tidak berasas atau berlebihan, dan kami akan menjelaskan alasan kami jika perkara itu berlaku."
        }
      ]
    },
    {
      "id": "minors",
      "title": "11. Kanak-kanak",
      "blocks": [
        {
          "type": "p",
          "text": "Perkhidmatan ini ditujukan kepada golongan profesional dan tidak ditawarkan kepada sesiapa yang berumur bawah 18 tahun. Kami tidak mengumpulkan data peribadi daripada kanak-kanak secara sedar. Jika kami mengetahui bahawa kami memegang data tentang seorang kanak-kanak, kami akan memadamkannya dengan segera."
        },
        {
          "type": "p",
          "text": "Ibu bapa atau penjaga yang menyedari kes sedemikian boleh menghubungi kami di {__T_E_contactEmail__} dan kami akan mengambil tindakan tanpa berlengah."
        }
      ]
    },
    {
      "id": "changes",
      "title": "12. Perubahan kepada polisi ini",
      "blocks": [
        {
          "type": "p",
          "text": "Kami boleh menyemak semula polisi ini. Bagi perubahan substantif — tujuan baharu, kategori data baharu, penerima baharu atau destinasi pemindahan baharu — kami akan memaklumkan anda melalui pengumuman di laman web dan melalui e-mel sekurang-kurangnya 30 hari sebelum ia berkuat kuasa, dan kami akan meminta persetujuan baharu jika dikehendaki oleh undang-undang."
        },
        {
          "type": "p",
          "text": "Tarikh berkuat kuasa di bahagian atas halaman ini sentiasa mencerminkan versi semasa. Versi terdahulu boleh didapati atas permintaan melalui e-mel."
        }
      ]
    },
    {
      "id": "contact",
      "title": "13. Hubungi dan aduan",
      "blocks": [
        {
          "type": "p",
          "text": "Untuk sebarang pertanyaan, permintaan atau aduan tentang dasar ini atau pengendalian data peribadi anda oleh kami, tulis kepada {__T_E_contactEmail__}. Kami memberi jawapan dalam tempoh satu bulan."
        },
        {
          "type": "p",
          "text": "Sila bawa perkara tersebut kepada kami terlebih dahulu — kebanyakan perkara lebih cepat diselesaikan secara terus. Tetapi anda tidak wajib berbuat demikian, dan anda tidak akan kehilangan hak untuk pergi ke tempat lain:"
        },
        {
          "type": "ul",
          "items": [
            "Jika anda berada di EEA, anda boleh mengemukakan aduan kepada pihak berkuasa perlindungan data di negara tempat anda tinggal, tempat anda bekerja, atau tempat berlakunya pelanggaran yang didakwa;",
            "Jika anda berada di UK, kepada Pejabat Pesuruhjaya Maklumat (Information Commissioner's Office);",
            "Jika anda berada di Hong Kong, kepada Pejabat Pesuruhjaya Privasi untuk Data Peribadi (Office of the Privacy Commissioner for Personal Data);",
            "Di tempat lain, kepada mana-mana pihak berkuasa yang menyelia perlindungan data di tempat anda tinggal."
          ]
        },
        {
          "type": "p",
          "text": "Anda juga boleh menempuh remedi kehakiman, atau menggunakan laluan penyelesaian pertikaian yang dinyatakan dalam Terma Perkhidmatan."
        }
      ]
    }
  ]
});
export default legalDoc;
