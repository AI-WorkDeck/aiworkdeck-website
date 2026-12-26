// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { FREE_CREDIT_RULE_DATE, siteConfig, siteConfigOf, SITE_LEGAL_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/id.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'id');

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
  "eyebrow": "Legal",
  "title": "Ketentuan Layanan",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "intro": "Ketentuan ini merupakan perjanjian antara Anda dan {__T_E_nameEn__} (“kami”) yang mencakup www.workdeck.ai, aplikasi desktop AI WorkDeck, add-in Office, plaza Skill dan plugin, serta layanan terkait (bersama-sama disebut “Layanan”). Dengan mendaftarkan akun, membuat kunci akun, atau menggunakan Layanan dengan cara lain, Anda menyatakan bahwa Anda telah membaca, memahami, dan menerima Ketentuan ini. Untuk akun yang didaftarkan sebelum Ketentuan ini berlaku, lihat klausul 1.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**AI output is not legal advice.** We do not provide legal services and no lawyer-client or agency relationship arises from your use of the Service. AI output may contain incorrect facts, repealed provisions and cases that do not exist. You must verify it independently before relying on it.",
    "**You are responsible for what you send to the AI.** Content you send through the platform AI channel is transmitted to a model provider in the United States. Do not submit material you are not permitted to disclose.",
    "**An account key is equivalent to your credentials.** It is shown in full only once; the consequences of disclosure are yours. Revoke it in your account immediately if it leaks.",
    "**Credits granted by us (creator earnings, gifts, redemption codes) expire 24 months after they are credited and cannot be withdrawn.** Credits you top up yourself never expire and can be refunded when you close your account. Spending draws on the expiring balance first. Credits given to new accounts at sign-up are for the AI and other services charged by use; they cannot buy features or plugins.",
    "**If you are a consumer in the EU, EEA or UK, buying Credits starts immediate performance and ends your 14-day right of withdrawal for that purchase.** You are asked to confirm this at checkout. We still refund a purchase whose Credits you have not spent — see clause 7.",
    "**Our liability is capped** — see clause 12. The cap does not exclude liability for our wilful misconduct or gross negligence, for death or personal injury, or for anything the law does not allow us to exclude.",
    "**Sengketa dibawa ke arbitrase di Hong Kong International Arbitration Centre (HKIAC) berdasarkan hukum Daerah Administratif Khusus Hong Kong** — lihat klausul 16. Jika Anda seorang konsumen, klausul tersebut tidak menghilangkan pelindungan dari hukum yang bersifat memaksa di tempat Anda tinggal.",
    "{__T_C_separateServices__}"
  ],
  "tocTitle": "Contents",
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
          "text": "Sejak tanggal berlakunya Ketentuan ini, kami mengoperasikan situs internasional. Sebelum tanggal tersebut, situs itu dioperasikan oleh Beijing Gongfu. Beijing Gongfu memegang akun server dan akun penyimpanan cadangan situs internasional; lihat klausul 6 Kebijakan Privasi. Beijing Gongfu bukan pihak dalam Ketentuan ini."
        },
        {
          "type": "p",
          "text": "**Akun yang didaftarkan lebih awal.** Jika Anda mendaftar sebelum Ketentuan ini berlaku, Ketentuan ini berlaku bagi Anda sejak saat Anda secara tegas menyetujuinya. Terus menggunakan Layanan tidak dianggap sebagai persetujuan terhadapnya, dan sampai Anda menyetujuinya, kontrak Anda sebelumnya tetap berlaku. Baik Anda menyetujui maupun tidak, akun Anda, saldo Credits, hak yang telah dibeli, dan kunci akun tetap sah, dan pengembalian dana disalurkan ke metode pembayaran semula. Jumlah yang Anda bayarkan sebelumnya untuk situs internasional diperhitungkan dalam batas tanggung jawab pada klausul 12."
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
          "text": "Pengecualiannya adalah fitur yang Anda picu sendiri. Saat Anda menggunakan kanal AI platform, konten yang Anda pilih untuk dikirim diproses oleh penyedia model. Saat Anda menggunakan plugin yang memerlukan akses jaringan (sintesis suara, penguraian dokumen), konten terkait dikirim ke penyedia tersebut. Saat Anda menggunakan brankas tim, unggahan dari ponsel, atau cadangan cloud, konten terkait disimpan di server. Saat Anda mengirimkan umpan balik produk kepada kami, teks dan lampiran apa pun yang Anda sertakan diunggah ke kotak masuk umpan balik kami. Kebijakan Privasi menjelaskan setiap aliran data tersebut dan lokasi server-servernya."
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
          "text": "Credits adalah satu-satunya satuan hitung di seluruh Layanan. Pengisian saldo memberi Anda Credits, yang digunakan langsung untuk AI platform, pembelian Skill dan plugin, serta pembukaan fitur — tidak ada langkah “alokasi” terpisah. Kami menerima pembayaran di situs web internasional melalui Stripe; jumlah dan deskripsi yang ditampilkan saat checkout yang berlaku. Pembelian di dalam aplikasi seluler ditangani oleh toko aplikasi beserta pengembang atau penjual terdaftarnya: Beijing Jingwei Zi Yi Technology Co Ltd di App Store dan Zhen Shan Mei Grace Legacy Limited (sebuah perusahaan Hong Kong) di Google Play. Anda dapat meminta pengembalian dana atas pembelian tersebut melalui proses toko, tanpa memengaruhi hak Anda berdasarkan Ketentuan ini atau hukum."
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
          "text": "**Credits yang diberikan saat pendaftaran hanya dapat digunakan untuk layanan yang dikenai biaya menurut pemakaian**, seperti AI platform, pencarian hukum, transkripsi suara, dan pengenalan teks. Credits ini tidak dapat dipakai membeli Skill, plugin, atau pembukaan fitur. Credits yang diberikan sebelum {__T_FREE_CREDIT_RULE_DATE__} tidak terpengaruh."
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
          "text": "Kecuali lisensi sumber terbuka menentukan lain, hak kekayaan intelektual atas Layanan serta perangkat lunak, antarmuka, dokumentasi, merek dagang, dan logonya dimiliki oleh Beijing Gongfu atau pemegang hak lainnya dan digunakan oleh kami dengan izin. Domain workdeck.ai terdaftar atas nama Beijing Gongfu. “AI WorkDeck” dan logonya tidak boleh digunakan dengan cara yang berpotensi menimbulkan kebingungan tanpa izin tertulis dari pemegang hak."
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
          "text": "Aplikasi desktop berjalan di mesin Anda sendiri dan bergantung padanya. Kecuali ketika Anda memilih menggunakan fitur cadangan cloud, kami tidak mencadangkan dokumen lokal atau riwayat kerja Anda — hal itu menjadi urusan Anda untuk mengaturnya."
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
          "text": "Klausul ini hanya berlaku untuk kerugian yang benar-benar disebabkan oleh pelanggaran Anda, dan hanya sejauh hukum yang berlaku bagi Anda mengizinkannya. Jika Anda adalah konsumen, klausul ini tidak melampaui tanggung jawab yang secara hukum sudah Anda miliki."
        }
      ]
    },
    {
      "id": "termination",
      "title": "14. Pengakhiran",
      "blocks": [
        {
          "type": "p",
          "text": "Anda dapat berhenti menggunakan Layanan dan menutup akun Anda kapan saja melalui halaman akun Anda. Kami kemudian akan menangani informasi pribadi Anda sebagaimana diatur dalam Kebijakan Privasi, dan kunci akun Anda langsung berhenti berfungsi. Credits yang sudah diisi namun belum terpakai dapat dikembalikan sesuai klausul 7."
        },
        {
          "type": "p",
          "text": "Kami dapat mengakhiri Layanan kepada Anda jika Anda melakukan pelanggaran serius terhadap Ketentuan ini. Pengakhiran tidak memengaruhi hak dan kewajiban yang telah timbul sebelumnya. Klausul 5, 8, 11 hingga 13 dan 16 tetap berlaku setelah pengakhiran."
        }
      ]
    },
    {
      "id": "changes",
      "title": "15. Perubahan Ketentuan ini",
      "blocks": [
        {
          "type": "p",
          "text": "Kami dapat merevisi Ketentuan ini. Untuk revisi substantif yang memengaruhi hak dan kewajiban utama Anda, kami akan memberikan pemberitahuan setidaknya 30 hari sebelum revisi berlaku, melalui pengumuman di situs web dan email ke alamat yang terdaftar di akun Anda."
        },
        {
          "type": "p",
          "text": "Terus menggunakan Layanan setelah suatu revisi berlaku berarti Anda menerimanya. Jika Anda menerimanya, hentikan penggunaan Layanan dan tutup akun Anda sebelum tanggal efektif; Anda kemudian dapat meminta pengembalian dana untuk Credits yang sudah diisi namun belum terpakai serta pengembalian dana proporsional untuk hal yang telah dibeli namun belum dilaksanakan."
        }
      ]
    },
    {
      "id": "disputes",
      "title": "16. Hukum yang berlaku dan sengketa",
      "blocks": [
        {
          "type": "p",
          "text": "Ketentuan ini — pembentukan, keabsahan, penafsiran, pelaksanaannya, dan sengketa apa pun mengenainya — diatur oleh hukum Daerah Administratif Khusus Hong Kong."
        },
        {
          "type": "p",
          "text": "Sebelum memulai proses formal, silakan kirim surel ke {__T_E_contactEmail__} untuk menjelaskan masalahnya. Sebagian besar hal terselesaikan dengan cara ini, dan kami berjanji akan memberikan jawaban yang substantif dalam 30 hari."
        },
        {
          "type": "callout",
          "text": "**Setiap sengketa yang timbul dari atau sehubungan dengan Ketentuan ini wajib diajukan kepada dan diselesaikan secara final melalui arbitrase yang diadministrasikan oleh Hong Kong International Arbitration Centre (HKIAC) berdasarkan peraturannya yang berlaku pada saat pemberitahuan arbitrase diajukan. Tempat kedudukan arbitrase adalah Hong Kong, majelis arbitrase terdiri atas satu arbiter, dan bahasa yang digunakan adalah bahasa Inggris. Putusan bersifat final dan mengikat kedua belah pihak.**"
        },
        {
          "type": "p",
          "text": "Perlu diketahui bahwa menerima klausul ini berarti Anda dan kami melepaskan hak untuk membawa sengketa yang termasuk dalam cakupan ini ke pengadilan, dan melepaskan hak untuk mengajukannya secara kelompok atau kolektif."
        },
        {
          "type": "callout",
          "text": "**Jika Anda adalah konsumen, klausul arbitrase ini tidak mengurangi hak-hak yang diberikan oleh hukum wajib di negara tempat Anda tinggal.** Jika hukum tersebut memberi Anda hak untuk mengajukan gugatan di pengadilan negara Anda sendiri, atau memberi Anda perlindungan dari aturan konsumen negara Anda, Anda tetap memiliki hak tersebut dan kami tidak akan berargumen sebaliknya. Secara khusus, konsumen di UE dan EEA dapat menggunakan saluran penyelesaian sengketa daring dan di luar pengadilan yang berlaku di negara mereka masing-masing."
        },
        {
          "type": "p",
          "text": "Ketentuan di atas tidak menghalangi salah satu pihak untuk mengajukan permohonan ke pengadilan yang berwenang guna memperoleh tindakan sementara atau perlindungan sementara."
        }
      ]
    },
    {
      "id": "misc",
      "title": "17. Ketentuan Umum",
      "blocks": [
        {
          "type": "p",
          "text": "Ketentuan ini dan Kebijakan Privasi merupakan keseluruhan perjanjian antara kami terkait Layanan, dan menggantikan setiap kesepahaman sebelumnya mengenai hal tersebut."
        },
        {
          "type": "p",
          "text": "Jika ada ketentuan yang dinyatakan tidak sah atau tidak dapat dilaksanakan, ketentuan lainnya tetap berlaku, dan ketentuan tersebut akan ditafsirkan dengan cara yang paling mendekati maksud aslinya dan tetap dapat dilaksanakan."
        },
        {
          "type": "p",
          "text": "Kegagalan atau keterlambatan kami dalam menggunakan hak berdasarkan Ketentuan ini bukan merupakan pengesampingan hak tersebut."
        },
        {
          "type": "p",
          "text": "Anda tidak boleh mengalihkan hak atau kewajiban Anda berdasarkan Ketentuan ini tanpa persetujuan tertulis dari kami. Kami dapat mengalihkannya kepada penerus dalam merger, pemisahan, atau pengalihan aset, dengan pemberitahuan sebelumnya kepada Anda."
        },
        {
          "type": "p",
          "text": "Tidak ada pihak lain selain Anda dan kami yang memiliki hak untuk menegakkan Ketentuan ini."
        },
        {
          "type": "p",
          "text": "Untuk pertanyaan apa pun tentang Ketentuan ini, kirim surel ke {__T_E_contactEmail__}."
        }
      ]
    }
  ]
});
export default legalDoc;
