// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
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
  "title": "Kebijakan Privasi",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "Secara default, dokumen, proyek, dan riwayat kerja di desktop tetap berada di mesin Anda sendiri; konten hanya keluar dari mesin tersebut ketika Anda memilih menggunakan fitur online seperti AI atau add-in Office/WPS. Kami tidak menggunakan konten Anda untuk melatih model dan kami tidak menjual data pribadi.",
  "intro": "Kebijakan ini menjelaskan bagaimana {__T_E_nameEn__} mengumpulkan, menggunakan, menyimpan, dan mengungkapkan data pribadi saat Anda menggunakan www.workdeck.ai dan aplikasi desktop AI WorkDeck, serta hak apa saja yang Anda miliki. Kami menyarankan Anda membacanya secara lengkap; jika Anda hanya ingin intinya, ringkasan di bawah ini mencakupnya.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**Aplikasi desktop menyimpan data secara lokal secara default.** Saat Anda menggunakan fitur online, konten yang dibutuhkan fitur tersebut dikirim ke server atau penyedia terkait; lihat klausul 6. Kami tidak menggunakan konten Anda untuk melatih model.",
    "**Cookie.** Situs ini menggunakan cookie hanya untuk menjaga Anda tetap masuk serta mengingat situs dan bahasa Anda. Tidak ada cookie analitik atau iklan; lihat klausul 4.",
    "**Statistik penggunaan desktop**: situs internasional saat ini tidak menerima statistik penggunaan dari aplikasi desktop. Versi mendatang akan bertanya kepada Anda terlebih dahulu dan hanya akan mengirimkannya jika Anda setuju.",
    "**Data Anda dapat diproses di luar negara tempat Anda berada**, termasuk di Singapura, Amerika Serikat, dan Tiongkok daratan; lihat klausul 6 dan 7.",
    "**Anda dapat menghapus akun Anda sendiri** dari halaman akun Anda. Kami menghapus atau menganonimkan data Anda dalam 30 hari, kecuali catatan transaksi yang wajib kami simpan menurut hukum dan salinan dalam cadangan — lihat klausul 8.",
    "**Hak Anda** — akses, perbaikan, penghapusan, portabilitas, pembatasan, keberatan, penarikan persetujuan — diuraikan dalam klausul 10. Kirim surel ke {__T_E_contactEmail__}; kami menjawab dalam satu bulan. Anda juga dapat mengajukan pengaduan kepada otoritas pelindungan data di tempat Anda tinggal.",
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
          "text": "Untuk hal apa pun yang menyangkut privasi atau pelindungan data — termasuk penggunaan hak Anda — kirim surel ke {__T_E_contactEmail__}. Alamat tersebut sampai kepada orang yang bertanggung jawab atas pelindungan data."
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
          "text": "Sejak tanggal berlakunya kebijakan ini, kami adalah pengendali data untuk situs internasional. Sebelum tanggal tersebut, pengendali datanya adalah Beijing Gongfu. Kami terus memproses data akun, transaksi, dan konten yang dikumpulkan sebelumnya berdasarkan kebijakan ini. Hak Anda tidak terpengaruh."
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
            "Tujuan",
            "Dasar hukum"
          ],
          "rows": [
            [
              "Pendaftaran",
              "Nama pengguna, email, kata sandi, nama tampilan, bio (opsional)",
              "Membuat dan mengidentifikasi akun Anda, pemulihan akun, profil publik",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Tetap masuk (signed in)",
              "Token sesi (dalam cookie awd_session)",
              "Mempertahankan sesi Anda",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Penyimpanan kata sandi",
              "Hanya hash scrypt dengan salt",
              "Memverifikasi kata sandi Anda",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Pembayaran",
              "Nomor pesanan, identifikasi pembayaran Stripe, jumlah, mata uang, status pajak, negara, status pembayaran, penanda waktu",
              "Menerima pembayaran, menghitung pajak, melakukan rekonsiliasi, menangani pengembalian dana dan chargeback",
              "Kontrak (Art. 6(1)(b)) + kewajiban hukum untuk catatan pajak dan akuntansi (Art. 6(1)(c))"
            ],
            [
              "Dompet dan transaksi",
              "Saldo, catatan buku besar, pembelian, hak akses, pendapatan kreator",
              "Akuntansi, pemeriksaan hak akses, penyelesaian",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Kunci akun",
              "Hanya hash SHA-256 dan prefiks; tidak ada teks asli yang disimpan",
              "Mengautentikasi aplikasi desktop dan add-in Office",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "AI Credits",
              "Runtime key yang diterbitkan oleh penyedia model hulu (disimpan terenkripsi), batas kuota, dan total penggunaan",
              "Sediakan dan ukur AI Credits Anda",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Kiriman Plaza",
              "Skill atau plugin yang Anda kirimkan beserta identitas Anda sebagai penulis",
              "Tinjauan, publikasi, distribusi, penyelesaian",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Menggunakan AI, unggahan, berbagi, atau cadangan",
              "Konten yang Anda kirimkan dan konteks yang dibutuhkan fitur tersebut",
              "Menyediakan fitur yang Anda gunakan",
              "Untuk data tentang Anda, pelaksanaan kontrak (Pasal 6(1)(b))"
            ],
            [
              "Masukan produk",
              "Teks yang Anda tulis, berkas atau tangkapan layar yang dilampirkan, versi aplikasi, dan pengenal instalasi",
              "Mendiagnosis masalah, memperbaikinya, dan membalas Anda",
              "Persetujuan Anda, yang diberikan dengan memilih untuk mengirimkannya (Art. 6(1)(a))"
            ],
            [
              "Statistik penggunaan desktop",
              "Pengenal instalasi acak, tanggal, versi aplikasi, dan platform; jumlah penggunaan menurut fitur serta menurut penyedia AI, model, alat, Skill, dan jenis perkara; penggunaan token, biaya, dan menit aktif. Peristiwa terperinci harus diaktifkan secara terpisah",
              "Mengukur aktivitas dan penggunaan fitur, mendiagnosis crash",
              "Persetujuan Anda (Pasal 6(1)(a)). Situs internasional tidak menerimanya sampai versi baru aplikasi desktop telah meminta persetujuan Anda; setelah diberikan, Anda dapat menonaktifkannya kapan saja"
            ],
            [
              "Log server",
              "Alamat IP, waktu akses, URL permintaan (yang dapat berisi nama pengguna, pengenal perangkat, pengenal percakapan, atau nomor pesanan), kode status, ukuran respons, halaman perujuk, dan informasi peramban",
              "Menjaga layanan tetap aman, mengurangi serangan, mendiagnosis kerusakan",
              "Kepentingan sah kami dalam mengoperasikan layanan yang aman (Art. 6(1)(f))"
            ],
            [
              "Sinkronisasi vault pengetahuan tim/firma (Team Vault)",
              "Catatan Markdown, lampiran, serta nama file/folder yang dimasukkan anggota ke vault tim atau firma; ID akun penulis dan waktu setiap revisi; penguncian folder",
              "Menyinkronkan vault antar anggota tim, menyimpan riwayat versi dan memungkinkan pemulihan, menerapkan penguncian folder",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ],
            [
              "Papan beban kerja tim (opsional)",
              "Per anggota dan hari: menit aktif, jumlah aplikasi dibuka, giliran AI, panggilan alat AI, jumlah suntingan AI dan manual, proyek dibuat, tugas belum ditugaskan; per proyek: menit, giliran AI, dan suntingan, dengan nama proyek hanya jika tim membagikan nama proyek (selain itu kode anonim)",
              "Menampilkan papan beban kerja kepada pengelola tim dan firma",
              "Pelaksanaan kontrak (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Tentang statistik penggunaan:** sejak tanggal berlakunya kebijakan ini, situs internasional tidak menerima statistik penggunaan dari aplikasi desktop dan membuang statistik apa pun yang diterimanya; tabel di atas menjelaskan apa yang dicatat oleh log server. Versi mendatang aplikasi desktop akan terlebih dahulu menjelaskan bahwa kami menerima statistik ini beserta alasannya, dan menanyakan apakah Anda ingin mengaktifkannya. Setelah aktif, Anda dapat menonaktifkannya di pengaturan kapan saja; tidak ada hal lain pada produk yang berubah. Kami tidak menerima statistik yang terkumpul sebelum Anda menentukan pilihan tersebut. Statistik ini menggunakan pengenal instalasi acak, tidak ditautkan ke akun Anda, dan tidak berisi konten dokumen."
        },
        {
          "type": "p",
          "text": "Dalam hal kami mengandalkan kepentingan yang sah, pemrosesan terbatas pada keamanan dan diagnosis gangguan, dan Anda dapat mengajukan keberatan kapan saja berdasarkan klausul 10."
        },
        {
          "type": "p",
          "text": "Anda wajib memberikan data yang diperlukan untuk membuat dan menjalankan akun. Data yang diperlukan untuk fitur lain hanya diwajibkan saat Anda menggunakan fitur tersebut. Segala sesuatu yang berdasarkan persetujuan bersifat opsional."
        }
      ]
    },
    {
      "id": "not-collect",
      "title": "3. Data yang tidak kami kumpulkan",
      "blocks": [
        {
          "type": "p",
          "text": "Pernyataan dokumen dan percakapan AI di bawah ini berkaitan dengan penggunaan desktop lokal. Add-in Office/WPS memproses dokumen dan percakapan melalui backend yang kami host, sebagaimana dijelaskan dalam klausul 6 dan 8. Selain itu, kami tidak secara aktif mengumpulkan hal-hal berikut:"
        },
        {
          "type": "ul",
          "items": [
            "Dokumen, berkas perkara atau berkas proyek Anda beserta isinya — semua ini secara default tetap berada di perangkat Anda, kecuali apa yang Anda kirim saat menggunakan fitur online;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Nomor identitas pemerintah, nomor kartu pembayaran (Stripe yang menanganinya dan kami tidak pernah melihatnya), lokasi, kontak, log panggilan, pesan, atau galeri foto (selain berkas yang Anda pilih untuk diunggah);",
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
          "text": "Situs ini memasang cookie berikut. Anda dapat memblokir atau menghapusnya di peramban Anda:"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Tujuan",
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
              "Mengingat situs yang Anda pilih",
              "SameSite=Lax",
              "1 tahun"
            ],
            [
              "awd_lang",
              "Mengingat bahasa yang Anda pilih",
              "SameSite=Lax",
              "1 tahun"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Situs ini juga menyimpan draf Skill yang belum selesai dan penanda bahwa Anda telah memasang aplikasi desktop di penyimpanan lokal peramban Anda. Halaman dengan verifikasi manusia mengirimkan alamat IP Anda serta sinyal peramban dan perangkat ke Cloudflare, untuk verifikasi dan untuk meningkatkan deteksi botnya."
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
            "Meningkatkan produk: data agregat dari statistik penggunaan yang menunjukkan fitur mana yang digunakan dan di mana pengguna berhenti;",
            "Handling your feedback: reading what you send, reproducing the problem, fixing it and replying to you;",
            "Legal obligations: keeping the tax and accounting records the law requires;",
            "Communicating with you: service changes, security incidents, changes to the terms."
          ]
        },
        {
          "type": "p",
          "text": "Kami tidak menggunakan data tersebut untuk tujuan lain apa pun. Jika suatu saat kami membutuhkannya, kami akan meminta persetujuan Anda secara terpisah. Kami tidak menggunakan data pribadi untuk iklan tertarget atau penetapan harga yang berbeda, dan kami tidak mengirim email pemasaran kecuali Anda memintanya."
        }
      ]
    },
    {
      "id": "third-parties",
      "title": "6. Pengungkapan dan pihak ketiga",
      "blocks": [
        {
          "type": "callout",
          "text": "**Penerima permintaan AI dari add-in.** Permintaan add-in resmi mencapai backend cloud AI WorkDeck, kemudian **OpenRouter**, kemudian penyedia inferensi yang melayani model yang dipilih. Pengembang model yang tersedia meliputi DeepSeek, Z.ai, Moonshot AI, Alibaba/Qwen, Anthropic, Google, OpenAI dan xAI. Pengembang model dan penyedia inferensinya dapat berbeda tergantung pada perutean. Permintaan mencakup pertanyaan saat ini, riwayat percakapan yang diperlukan, dokumen saat ini serta referensi yang dipilih oleh pengguna. OpenRouter dan setiap penyedia inferensi memiliki kebijakan retensi, pelatihan, dan lokasi pemrosesan masing-masing; aturan pemrosesan sementara kami tidak menjamin retensi nol dari pihak ketiga. Lihat daftar penyedia OpenRouter (https://openrouter.ai/providers/) dan kebijakan privasi OpenRouter (https://openrouter.ai/privacy/)."
        },
        {
          "type": "p",
          "text": "Kami tidak memberikan data pribadi Anda kepada pihak ketiga kecuali sebagai berikut."
        },
        {
          "type": "table",
          "head": [
            "Penerima",
            "Data",
            "Tujuan",
            "Lokasi"
          ],
          "rows": [
            [
              "Stripe",
              "Nomor pesanan, jumlah, mata uang, deskripsi item, negara penagihan Anda dan nomor registrasi pajak apa pun yang Anda masukkan; detail kartu langsung dikirim ke Stripe dan tidak pernah sampai kepada kami",
              "Menerima pembayaran, menghitung dan memungut pajak, menangani pengembalian dana dan chargeback",
              "Amerika Serikat dan lokasi lain yang dipublikasikan Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Data yang disimpan di server situs internasional dan dalam cadangannya",
              "Memegang akun server dan akun penyimpanan cadangan",
              "Tiongkok daratan; data disimpan di Singapura"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "Berkas yang diteruskan melalui unggahan dari ponsel",
              "Memegang akun penyimpanan unggahan dari ponsel",
              "Hong Kong; berkas disimpan di Singapura"
            ],
            [
              "OpenRouter, Inc. dan penyedia inferensi untuk model yang Anda pilih",
              "Konten yang Anda kirimkan ke AI; kunci kuota yang diterbitkan untuk Anda",
              "Merutekan panggilan model, mengukur penggunaan",
              "Amerika Serikat; penyedia inferensi bergantung pada model"
            ],
            [
              "GitHub, Inc.",
              "Data permintaan jaringan saat mengunduh penginstal",
              "Menyediakan hosting untuk penginstal dan kode sumber terbuka",
              "Amerika Serikat"
            ],
            [
              "Alibaba Cloud",
              "Data yang disimpan di situs web, basis data, cadangan, dan berkas unggahan",
              "Hosting dan penyimpanan",
              "Singapura"
            ],
            [
              "Resend",
              "Alamat surel dan pesan",
              "Mengirim kode dan pemberitahuan",
              "Amerika Serikat"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Alamat surel dan kode",
              "Mengirim kode ke kotak surat Tiongkok daratan",
              "Tiongkok daratan"
            ],
            [
              "Cloudflare",
              "Alamat IP, sinyal peramban dan perangkat",
              "Verifikasi manusia",
              "Amerika Serikat dan jaringan globalnya"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Kata kunci pencarian saat Anda menggunakan pencarian",
              "Pencarian web, perusahaan, sekuritas, dan hukum",
              "Tiongkok daratan"
            ],
            [
              "Alibaba Cloud OCR dan Tingwu",
              "Gambar atau rekaman yang Anda kirimkan",
              "Pengenalan teks, transkripsi",
              "Tiongkok daratan"
            ],
            [
              "App Store dan penjual terdaftarnya, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play dan pengembang terdaftarnya, Zhen Shan Mei Grace Legacy Limited",
              "Catatan pembelian Anda di toko aplikasi",
              "Menangani pembelian di toko aplikasi",
              "Amerika Serikat, Tiongkok daratan, Hong Kong"
            ],
            [
              "Kotak masuk umpan balik",
              "Hanya umpan balik yang Anda kirimkan secara aktif, beserta semua yang Anda lampirkan ke dalamnya",
              "Mendiagnosis dan memperbaiki masalah yang Anda laporkan",
              "Singapura; Tiongkok daratan untuk versi sebelum 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Ke mana konten AI sebenarnya pergi perlu dijelaskan.** Koneksi langsung dari desktop yang dijelaskan di bawah ini tidak berlaku untuk add-in Office/WPS, yang menggunakan jalur ter-hosting yang diuraikan dalam klausul ini. Saat Anda menggunakan kanal AI platform di aplikasi desktop, konten Anda dikirim **langsung** dari mesin Anda ke OpenRouter dan tidak pernah melewati server kami — kami hanya menerbitkan kunci kuota dan tidak dapat melihat percakapan Anda. Saat Anda menggunakan “penyusunan Skill berbantuan AI” di situs web, uraian singkat yang Anda ketik diteruskan ke OpenRouter oleh server kami. Konten tersebut dapat diproses di luar negara tempat Anda berada. Ketika situs internasional menerbitkan kunci AI platform dan daftar model Anda, situs mencari negara atau wilayah Anda berdasarkan alamat IP Anda dalam basis data yang disimpan di server kami sendiri, untuk menentukan model mana yang tersedia di wilayah Anda; pencarian tersebut tidak dikirim ke pihak ketiga mana pun, baik alamat IP Anda maupun hasilnya tidak disimpan, dan kodenya hanya disimpan sementara di perangkat Anda hingga 24 jam."
        },
        {
          "type": "p",
          "text": "**Pemeriksaan pembaruan aplikasi.** Setelah situs dipilih, aplikasi desktop secara berkala mengunduh manifes pembaruan yang ditandatangani dan, jika ada versi yang lebih baru, paket pembaruan atau penginstal yang sesuai. Semua yang diunduh diverifikasi terhadap kunci publik yang tertanam dalam aplikasi dan hash dalam manifes sebelum digunakan. Permintaan ini hanya mengambil berkas; tidak ada data dokumen, proyek, atau akun yang diunggah, dan server menerima alamat IP Anda, waktu permintaan, dan URL permintaan. Host yang digunakan: sumber pembaruan www.aiworkdeck.com (dioperasikan oleh Beijing Gongfu, path /update/desktop/) dan unduhan GitHub Release di github.com (GitHub mengalihkan ke host penyimpanan berkas miliknya sendiri untuk menyajikan berkas). Situs Tiongkok mencoba sumber pembaruan tersebut terlebih dahulu dan GitHub setelahnya; situs internasional mencoba GitHub terlebih dahulu dan, **jika GitHub tidak dapat dijangkau (misalnya pada jaringan Tiongkok daratan), beralih ke sumber pembaruan tersebut**, yang menyajikan berkas bertanda tangan yang sama. Clean build hanya menggunakan sumber pembaruan yang dicantumkan ke dalam penginstal, dan instans terisolasi (misalnya dengan AWD_HOME yang disetel) tidak memeriksa pembaruan."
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
          "text": "Umpan balik produk sepenuhnya opsional. Jangan sertakan materi klien, rincian perkara, atau informasi rahasia di dalamnya."
        },
        {
          "type": "p",
          "text": "Aplikasi desktop dapat menggunakan penyedia model Anda sendiri atau model lokal sebagai gantinya; konten AI dalam hal ini tidak melewati OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Retensi dokumen dan percakapan add-in.** Isi dokumen sebaris serta argumen/hasil alat mentah digunakan untuk giliran saat ini dan cache memori sementara, tidak disimpan dalam antrean permintaan atau riwayat percakapan. Add-in tidak secara otomatis membuat ringkasan percakapan yang bertahan lama. Isi masukan yang antre kedaluwarsa setelah paling lama 30 menit dan dapat dikeluarkan lebih awal atau hilang saat dimulai ulang; unggahan baru kemudian diperlukan. Pesan pengguna, balasan AI, dan penalaran tetap ada sebagai riwayat percakapan **sampai pengguna menghapus percakapan, tanpa kedaluwarsa otomatis terpisah**. Ini mencakup teks dokumen yang ditempelkan oleh pengguna atau dikutip oleh AI. Penghapusan percakapan juga menghapus permintaan dalam antrean dan ringkasan turunan serta membersihkan cache dokumen; catatan penggunaan untuk penagihan tetap ada. Salinan yang sudah dicerminkan ke proyek desktop mengikuti aturan proyek tersebut dan tidak dihapus dari jarak jauh dengan menghapus percakapan cloud. Versi sebelumnya menyimpan isi sebaris dalam antrean serta cuplikan dan ringkasan alat dalam penyimpanan percakapan. Cadangan operasional dan materi yang sudah dikirim ke pihak ketiga merupakan hal terpisah; ini bukan janji penghapusan surut atas setiap salinan."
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
              "Kiriman Plaza",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "Masukan produk",
              "24 months, or until the reported issue is closed and any reply to you is sent, whichever is later; deleted on request at any time"
            ],
            [
              "Statistik penggunaan",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Log server",
              "Enam bulan kalender"
            ],
            [
              "Sinkronisasi vault pengetahuan tim/firma (Team Vault)",
              "Disimpan selama tim atau firma masih ada; file yang dihapus dan versi sebelumnya disimpan sebagai riwayat agar dapat dipulihkan; konten yang ditulis anggota tetap berada di vault tim setelah anggota tersebut keluar. Hubungi kami untuk menghapus seluruh vault tim atau firma. Konten vault dikirim ke model AI hanya ketika anggota menggunakan fitur AI yang membacanya (misalnya memori tim dalam obrolan AI); kami tidak menggunakannya untuk melatih model"
            ],
            [
              "Papan beban kerja tim (opsional)",
              "Tidak ada yang diterima sampai admin firma (untuk tim di luar firma: admin tim) mengaktifkan papan; setelah aktif, desktop dapat mengirim hingga 30 hari terakhir. Menonaktifkannya menyembunyikan data tetapi tetap menyimpannya. Disimpan selama tim ada; tim yang pindah ke firma lain membawa riwayatnya, dan admin tim kantor pusat firma tersebut dapat melihatnya. Saat anggota menghapus akunnya, datanya langsung dianonimkan dan tim hanya menyimpan total anonim; Anda juga dapat menghubungi kami untuk menghapusnya"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Tentang penghapusan.** Anda dapat menutup akun Anda sendiri dari halaman akun Anda. Dalam 30 hari kami menghapus profil, kredensial, hash kunci akun, dan data sesi Anda, dan kami menganonimkan semua hal lain yang tidak tercakup oleh aturan retensi di atas. Selain log server dan salinan cadangan, yang mengikuti tabel di atas dan paragraf berikutnya, yang tersisa adalah catatan keuangan: baris pesanan dan buku besar, yang dipangkas hingga hanya berisi pengenal transaksi, jumlah, data pajak, dan tanggal yang diperlukan untuk memenuhi hukum pajak dan hukum perusahaan. Bagian data tersebut tidak boleh kami hapus atas permintaan, dan tidak ada penyedia dalam posisi ini yang dapat dengan jujur menjanjikan sebaliknya."
        },
        {
          "type": "p",
          "text": "**Riwayat proyek dalam cadangan cloud.** Menonaktifkan riwayat versi suatu proyek (menghapus riwayatnya) atau menghapus proyek tersebut juga menghapus salinan riwayat proyek itu dari cadangan cloud (saat offline, pada koneksi berikutnya); salinan dalam cadangan server dibahas dalam paragraf berikutnya."
        },
        {
          "type": "p",
          "text": "**Salinan dalam cadangan.** Salinan dalam cadangan tidak langsung hilang ketika Anda menghapus konten atau menutup akun Anda. Cadangan rutin di penyimpanan cadangan dihapus berdasarkan aturan kedaluwarsa 21 hari, dengan versi lama disimpan 7 hari lagi, dan cadangan rutin di server secara bergiliran digantikan oleh yang baru."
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
          "text": "Cara menggunakannya: Ubah data Anda, cabut kunci akun, dan tutup akun Anda dari halaman akun Anda; nonaktifkan statistik penggunaan di pengaturan desktop. Untuk hal lain, kirim surel ke {__T_E_contactEmail__} dengan menyebutkan akun yang Anda maksud dan apa yang Anda inginkan. Kami dapat meminta Anda memverifikasi identitas Anda, dan kami tidak akan meminta data identifikasi lebih dari yang diperlukan untuk itu."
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
          "text": "Orang tua atau wali yang mengetahui adanya kasus seperti itu dapat menghubungi kami di {__T_E_contactEmail__} dan kami akan menindaklanjutinya tanpa penundaan."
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
          "text": "Untuk pertanyaan, permintaan, atau keluhan apa pun tentang kebijakan ini atau cara kami menangani data pribadi Anda, kirim surel ke {__T_E_contactEmail__}. Kami menjawab dalam satu bulan."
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
