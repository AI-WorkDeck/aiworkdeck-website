// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/tr.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'tr');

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
  "eyebrow": "Yasal",
  "title": "Gizlilik Politikası",
  "effectiveLabel": "{__T_SITE_LEGAL_EFFECTIVE_DATE__} tarihinde yürürlüktedir · {__T_C_revision__}",
  "summaryLead": "Masaüstü uygulamasındaki belgeler, projeler ve çalışma geçmişi varsayılan olarak kendi bilgisayarınızda kalır; içerik yalnızca yapay zekâ veya Office/WPS eklentisi gibi çevrimiçi özellikleri kullanmayı seçtiğinizde bilgisayarınızdan çıkar. İçeriğinizi model eğitmek için kullanmayız ve kişisel verileri satmayız.",
  "intro": "Bu politika, www.workdeck.ai’yi ve AI WorkDeck masaüstü uygulamasını kullandığınızda {__T_E_nameEn__}’in kişisel verileri nasıl topladığını, kullandığını, sakladığını ve açıkladığını ve hangi haklara sahip olduğunuzu anlatır. Tamamını okumanızı öneririz; yalnızca özünü istiyorsanız aşağıdaki özet bunu kapsar.",
  "highlightsTitle": "Kısa versiyon",
  "highlights": [
    "**Office/WPS eklentisi bulut işlemeyi kullanır.** Geçerli belge, gerekli görüşme geçmişi ve seçtiğiniz referanslar barındırılan arka ucumuza, ardından OpenRouter'a ve seçtiğiniz modeli sunan çıkarım sağlayıcısına iletilir. Ham belge gövdeleri geçici bellek kullanır; kullanıcı mesajları, AI yanıtları ve akıl yürütme, görüşmeyi silene kadar saklanır. 6. ve 8. maddelere bakın.",
    "**Masaüstü uygulaması verileri varsayılan olarak yerelde saklar.** Çevrimiçi özellikleri kullandığınızda, bunların gerektirdiği içerik ilgili sunucuya veya sağlayıcıya gönderilir; 6. maddeye bakın. İçeriğinizi model eğitmek için kullanmayız.",
    "**Çerezler.** Site, çerezleri yalnızca oturumunuzu açık tutmak ve site ile dil tercihinizi hatırlamak için kullanır. Analiz veya reklam çerezi yoktur; 4. maddeye bakın.",
    "**Masaüstü kullanım istatistikleri**: uluslararası site şu anda masaüstü uygulamasından kullanım istatistiği kabul etmemektedir. Gelecekteki bir sürüm önce size soracak ve yalnızca kabul ederseniz bunları gönderecektir.",
    "**Verileriniz bulunduğunuz ülkenin dışında işlenebilir**; buna Singapur, Amerika Birleşik Devletleri ve Çin anakarası dahildir; 6. ve 7. maddelere bakın.",
    "**Hesabınızı hesap sayfanızdan kendiniz silebilirsiniz.** Yasal olarak saklamak zorunda olduğumuz işlem kayıtları ve yedeklerdeki kopyalar dışında, verilerinizi 30 gün içinde siler veya anonimleştiririz; 8. maddeye bakın.",
    "**Haklarınız** — erişim, düzeltme, silme, taşınabilirlik, kısıtlama, itiraz, rızanın geri çekilmesi — 10. maddede belirtilmiştir. {__T_E_contactEmail__} adresine yazın; bir ay içinde yanıt veririz. Ayrıca yaşadığınız yerdeki veri koruma makamına şikâyette bulunabilirsiniz.",
    "{__T_C_separateServices__}"
  ],
  "tocTitle": "İçindekiler",
  "sections": [
    {
      "id": "controller",
      "title": "1. Biz kimiz",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_controller__}"
        },
        {
          "type": "p",
          "text": "Haklarınızı kullanmak dahil, gizlilik veya veri korumayla ilgili her konuda {__T_E_contactEmail__} adresine yazın. Bu adres, veri korumadan sorumlu kişiye ulaşır."
        },
        {
          "type": "p",
          "text": "Bu politika {__T_siteConfig_host__}, masaüstü uygulaması, Office eklentileri ve ilgili hizmetleri kapsar."
        },
        {
          "type": "callout",
          "text": "{__T_C_separateServices__}"
        },
        {
          "type": "p",
          "text": "Bu politikanın yürürlük tarihinden itibaren uluslararası sitenin veri sorumlusu biziz. Bu tarihten önce veri sorumlusu Beijing Gongfu idi. O tarihten önce toplanan hesap, işlem ve içerik verilerini bu politika uyarınca işlemeye devam ederiz. Haklarınız etkilenmez."
        },
        {
          "type": "p",
          "text": "Bu politika İngilizce ve Çince olarak mevcuttur. Herhangi bir tutarsızlık durumunda İngilizce versiyon geçerlidir."
        }
      ]
    },
    {
      "id": "collect",
      "title": "2. Hangi verileri topluyoruz, neden ve hangi yasal dayanakla",
      "blocks": [
        {
          "type": "p",
          "text": "\"Gerektiğinden fazlasını toplamama\" ilkesiyle hareket ediyoruz. Tablo, her bir kişisel veri kategorisini, hangi amaçla kullandığımızı ve GDPR ile eşdeğer mevzuatlar kapsamında dayandığımız yasal dayanağı gösterir."
        },
        {
          "type": "table",
          "head": [
            "Bağlam",
            "Veri",
            "Amaç",
            "Yasal dayanak"
          ],
          "rows": [
            [
              "Kayıt olma",
              "Kullanıcı adı, e-posta, şifre, görünen ad, bio (isteğe bağlı)",
              "Hesabınızı oluşturmak ve tanımlamak, hesap kurtarma, herkese açık profil",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Oturumun açık kalması",
              "Oturum belirteci (awd_session çerezindeki)",
              "Oturumunuzu sürdürmek",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Şifre saklama",
              "Yalnızca salted scrypt hash",
              "Şifrenizi doğrulamak",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Ödemeler",
              "Sipariş numarası, Stripe ödeme tanımlayıcısı, tutar, para birimi, vergi durumu, ülke, ödeme durumu, zaman damgaları",
              "Ödeme almak, vergi hesaplamak, mutabakat yapmak, iade ve chargeback işlemlerini yürütmek",
              "Sözleşme (Madde 6(1)(b)) + vergi ve muhasebe kayıtları için yasal yükümlülük (Madde 6(1)(c))"
            ],
            [
              "Cüzdan ve işlemler",
              "Bakiye, defter kayıtları, satın alımlar, haklar (entitlements), üretici kazançları",
              "Muhasebe, hak kontrolleri, tahsilat/ödeme",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Authenticate the desktop application and Office add-ins",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "AI credit",
              "Runtime key issued by the upstream model provider (stored encrypted), quota limit and usage totals",
              "Provision and meter your AI credit",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Plaza submissions",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Yapay zekâ, yükleme, paylaşım veya yedekleme kullanımı",
              "Gönderdiğiniz içerik ve özelliğin ihtiyaç duyduğu bağlam",
              "Kullandığınız özelliği sunmak",
              "Size ilişkin veriler için sözleşmenin ifası (md. 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Masaüstü kullanım istatistikleri",
              "Rastgele kurulum tanımlayıcısı, tarih, uygulama sürümü ve platform; özelliğe ve yapay zekâ sağlayıcısına, modele, araca, Skill’e ve dava türüne göre kullanım sayıları; token kullanımı, maliyet ve etkin dakikalar. Ayrıntılı olaylar ayrıca açılmalıdır",
              "Measure activity and feature use, diagnose crashes",
              "Rızanız (md. 6(1)(a)). Masaüstü uygulamasının yeni bir sürümü rızanızı isteyene kadar uluslararası site bunları kabul etmez; rıza verdikten sonra istediğiniz zaman kapatabilirsiniz"
            ],
            [
              "Server logs",
              "IP adresi, erişim zamanı, istek URL’si (kullanıcı adı, cihaz tanımlayıcısı, görüşme tanımlayıcısı veya sipariş numarası içerebilir), durum kodu, yanıt boyutu, yönlendiren sayfa ve tarayıcı bilgileri",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Ekip/büro bilgi kasası (Team Vault) eşitlemesi",
              "Üyelerin ekip veya büro kasasına koyduğu Markdown notları, ekler ve dosya/klasör adları; her sürümün yazar hesap kimliği ve zamanı; klasör kilitleri",
              "Kasayı ekip üyeleri arasında eşitlemek, sürüm geçmişini saklamak ve geri almaya izin vermek, klasör kilitlerini uygulamak",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ],
            [
              "Ekip iş yükü panosu (isteğe bağlı)",
              "Üye ve gün başına: etkin dakika, uygulama açılışları, yapay zekâ turları, yapay zekâ araç çağrıları, yapay zekâ ve elle düzenleme sayıları, oluşturulan projeler, atanmamış görevler; proje başına: dakika, yapay zekâ turları ve düzenlemeler; proje adı yalnızca ekip proje adlarını paylaşıyorsa (aksi halde anonim kod)",
              "Ekip ve büro yöneticilerine iş yükü panosu göstermek",
              "Sözleşmenin ifası (Madde 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Kullanım istatistikleri hakkında:** bu politikanın yürürlük tarihinden itibaren uluslararası site masaüstü uygulamasından kullanım istatistiği kabul etmez ve aldıklarını atar; sunucu günlüklerinin neleri kaydettiği yukarıdaki tabloda belirtilmiştir. Masaüstü uygulamasının gelecekteki bir sürümü önce bu istatistikleri bizim aldığımızı ve nedenini açıklayacak, ardından bunları açmak isteyip istemediğinizi soracaktır. Açtıktan sonra istediğiniz zaman ayarlardan kapatabilirsiniz; üründe başka hiçbir şey değişmez. Siz bu seçimi yapmadan önce birikmiş istatistikleri kabul etmeyiz. İstatistikler rastgele bir kurulum tanımlayıcısı kullanır, hesabınızla ilişkilendirilmez ve belge içeriği barındırmaz."
        },
        {
          "type": "p",
          "text": "Meşru menfaatlere dayandığımız durumlarda işleme, güvenlik ve arıza teşhisiyle sınırlıdır ve 10. madde uyarınca istediğiniz zaman itiraz edebilirsiniz."
        },
        {
          "type": "p",
          "text": "Hesap oluşturmak ve işletmek için gereken verileri sağlamanız zorunludur. Diğer özellikler için gereken veriler yalnızca onları kullandığınızda istenir. Rızaya dayanan her şey isteğe bağlıdır."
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
            "Belgeleriniz, dava dosyalarınız veya proje dosyalarınız ve bunların içeriği — çevrimiçi özellikleri kullandığınızda gönderdikleriniz dışında, bunlar varsayılan olarak cihazınızda kalır;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Resmî kimlik numaraları, ödeme kartı numaraları (bunlarla Stripe ilgilenir ve biz hiçbir zaman görmeyiz), konum, kişiler, arama kayıtları, mesajlar veya fotoğraf arşivleri (yüklemeyi seçtiğiniz dosyalar dışında);",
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
          "text": "Site şu çerezleri yerleştirir. Bunları tarayıcınızdan engelleyebilir veya silebilirsiniz:"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Amaç",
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
              "Seçtiğiniz siteyi hatırlar",
              "SameSite=Lax",
              "1 yıl"
            ],
            [
              "awd_lang",
              "Seçtiğiniz dili hatırlar",
              "SameSite=Lax",
              "1 yıl"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Site ayrıca tarayıcınızın yerel depolama alanında tamamlanmamış bir Skill taslağını ve masaüstü uygulamasını kurduğunuza dair bir işareti tutar. İnsan doğrulaması bulunan sayfalar, doğrulama ve Cloudflare’in bot tespitini geliştirmesi için IP adresinizi ve tarayıcı ile cihaz sinyallerini Cloudflare’e gönderir."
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
            "Ürünü geliştirmek: hangi özelliklerin kullanıldığını ve insanların nerede bıraktığını gösteren, kullanım istatistiklerinden elde edilen toplu veriler;",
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
          "text": "Kişisel verilerinizi aşağıdaki haller dışında üçüncü taraflara vermeyiz."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Veri",
            "Amaç",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Amerika Birleşik Devletleri ve Stripe’ın yayımladığı diğer konumlar"
            ],
            [
              "{__T_G_nameEn__}",
              "Uluslararası sitenin sunucularında ve yedeklerinde tutulan veriler",
              "Sunucu ve yedek depolama hesaplarını elinde bulundurur",
              "Çin anakarası; veriler Singapur’da saklanır"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "Telefondan yüklemeler yoluyla aktarılan dosyalar",
              "Telefondan yükleme depolama hesabını elinde bulundurur",
              "Hong Kong; dosyalar Singapur’da saklanır"
            ],
            [
              "OpenRouter, Inc. ve seçtiğiniz modelin çıkarım sağlayıcısı",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Amerika Birleşik Devletleri; çıkarım sağlayıcısı modele bağlıdır"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Web sitesinde, veritabanlarında, yedeklerde ve yüklenen dosyalarda saklanan veriler",
              "Barındırma ve depolama",
              "Singapore"
            ],
            [
              "Resend",
              "E-posta adresi ve ileti",
              "Kod ve bildirim göndermek",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "E-posta adresi ve kod",
              "Çin anakarasındaki posta kutularına kod göndermek",
              "Çin anakarası"
            ],
            [
              "Cloudflare",
              "IP adresi, tarayıcı ve cihaz sinyalleri",
              "İnsan doğrulaması",
              "Amerika Birleşik Devletleri ve küresel ağı"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Aramayı kullandığınızda arama terimleri",
              "Web, şirket, menkul kıymet ve hukuk araması",
              "Çin anakarası"
            ],
            [
              "Alibaba Cloud OCR ve Tingwu",
              "Gönderdiğiniz görüntüler veya ses kayıtları",
              "Metin tanıma, yazıya döküm",
              "Çin anakarası"
            ],
            [
              "App Store ve mağazada kayıtlı satıcısı Beijing Jingwei Zi Yi Technology Co Ltd; Google Play ve mağazada kayıtlı geliştiricisi Zhen Shan Mei Grace Legacy Limited",
              "Mağaza satın alımlarınızın kayıtları",
              "Mağaza satın alımlarını yürütmek",
              "Amerika Birleşik Devletleri, Çin anakarası, Hong Kong"
            ],
            [
              "Geri bildirim kutusu",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapur; 0.93.0 öncesi sürümler için Çin anakarası"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Yapay zekâ içeriğinin gerçekte nereye gittiği ayrıca belirtilmeye değer.** Aşağıda anlatılan doğrudan masaüstü bağlantısı, bu maddede belirtilen barındırılan yolu kullanan Office/WPS eklentisi için geçerli değildir. Masaüstü uygulamasında platform yapay zekâ kanalını kullandığınızda içeriğiniz bilgisayarınızdan **doğrudan** OpenRouter’a gider ve sunucularımızdan hiçbir zaman geçmez; biz yalnızca kota anahtarını veririz ve görüşmelerinizi göremeyiz. Web sitesindeki “yapay zekâ destekli Skill taslağı” özelliğini kullandığınızda, yazdığınız kısa açıklama sunucumuz tarafından OpenRouter’a aktarılır. İçerik, bulunduğunuz ülkenin dışında işlenebilir. Uluslararası site platform yapay zekâ anahtarınızı ve model listenizi verirken, bölgenizde hangi modellerin kullanılabileceğine karar vermek için kendi sunucumuzda tutulan bir veritabanında IP adresinizden ülkenizi veya bölgenizi sorgular; bu sorgu hiçbir üçüncü tarafa gönderilmez, ne IP adresiniz ne de sonuç saklanır ve kod yalnızca cihazınızda en fazla 24 saat önbellekte tutulur."
        },
        {
          "type": "p",
          "text": "**Uygulama güncelleme denetimleri.** Bir site seçildikten sonra masaüstü uygulaması belirli aralıklarla imzalı bir güncelleme bildirim dosyası (manifest) ve daha yeni bir sürüm varsa buna karşılık gelen güncelleme paketini veya yükleyiciyi indirir. İndirilen her şey kullanılmadan önce uygulamaya gömülü açık anahtar ve manifestteki özet (hash) değerleriyle doğrulanır. Bu istekler yalnızca dosya getirir; hiçbir belge, proje veya hesap verisi yüklenmez ve sunucu IP adresinizi, istek zamanını ve istek URL’sini alır. Kullanılan sunucular: güncelleme kaynağı www.aiworkdeck.com (Beijing Gongfu tarafından işletilir, /update/desktop/ yolu) ve github.com üzerindeki GitHub Release indirmeleri (GitHub dosyayı sunmak için kendi dosya depolama sunucusuna yönlendirir). Çin sitesi önce bu güncelleme kaynağını, sonra GitHub’ı dener; uluslararası site önce GitHub’ı dener ve **GitHub’a ulaşılamazsa (örneğin Çin anakarasındaki bir ağda) bu güncelleme kaynağına geçer**; bu kaynak aynı imzalı dosyaları sunar. Temiz derlemeler yalnızca yükleyiciye işlenmiş güncelleme kaynağını kullanır ve yalıtılmış örnekler (örneğin AWD_HOME ayarlanmış olanlar) güncelleme denetimi yapmaz."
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
          "text": "Ürün geri bildirimi tamamen isteğe bağlıdır. Geri bildirime müvekkil veya müşteri materyali, dava ayrıntıları ya da gizli bilgi eklemeyin."
        },
        {
          "type": "p",
          "text": "Masaüstü uygulaması bunun yerine kendi model sağlayıcınızı veya yerel bir modeli kullanabilir; bu durumda yapay zekâ içeriği OpenRouter’dan geçmez."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Eklentide belge ve görüşmelerin saklanması.** Satır içi belge gövdeleri ve ham araç argümanları/sonuçları geçerli tur ve geçici bellek önbellekleri için kullanılır; istek kuyruğunda veya görüşme geçmişinde saklanmaz. Eklenti, kalıcı görüşme özetlerini otomatik olarak oluşturmaz. Kuyruktaki girdi gövdelerinin süresi en geç 30 dakika sonra dolar; daha erken çıkarılabilir veya yeniden başlatmada kaybolabilir; bu durumda yeni bir yükleme gerekir. Kullanıcı mesajları, yapay zekâ yanıtları ve akıl yürütme, **kullanıcı görüşmeyi silene kadar, ayrı bir otomatik süre sonu olmaksızın** görüşme geçmişi olarak kalır. Buna kullanıcının yapıştırdığı veya yapay zekânın alıntıladığı belge metni de dahildir. Görüşmenin silinmesi ayrıca kuyruktaki istekleri ve türetilmiş özetleri kaldırır ve belge önbelleklerini temizler; faturalandırma kullanım kayıtları kalır. Bir masaüstü projesine hâlihazırda yansıtılmış kopyalar o projenin kurallarına tabidir ve bulut görüşmesinin silinmesiyle uzaktan silinmez. Önceki sürümler satır içi gövdeleri kuyrukta, araç alıntılarını ve özetleri ise görüşme deposunda saklıyordu. Operasyonel yedekler ve üçüncü taraflara hâlihazırda gönderilmiş materyal ayrıdır; bu, her kopyanın geriye dönük olarak silineceğine dair bir taahhüt değildir."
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
              "Kullanım istatistikleri",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "Altı takvim ayı"
            ],
            [
              "Ekip/büro bilgi kasası (Team Vault) eşitlemesi",
              "Ekip veya büro var olduğu sürece saklanır; silinen dosyalar ve önceki sürümler geri yüklenebilmeleri için geçmiş olarak tutulur; bir üyenin yazdığı içerik, üye ayrıldıktan sonra da ekip kasasında kalır. Bir ekibin veya büronun kasasının tamamını silmek için bizimle iletişime geçin. Kasa içeriği yapay zekâ modellerine yalnızca bir üye onu okuyan bir yapay zekâ özelliğini kullandığında (örneğin yapay zekâ sohbetinde ekip belleği) gönderilir; onu model eğitmek için kullanmayız"
            ],
            [
              "Ekip iş yükü panosu (isteğe bağlı)",
              "Bir büro yöneticisi (büroya bağlı olmayan ekipte: ekip yöneticisi) panoyu açana kadar hiçbir şey kabul edilmez; açıldığında masaüstleri son 30 güne kadar gönderebilir. Kapatmak verileri gizler ama saklar. Ekip var olduğu sürece saklanır; başka bir büroya geçen ekip geçmişini de götürür ve o büronun merkez ekip yöneticileri bunu görebilir. Bir üye hesabını sildiğinde verileri hemen anonimleştirilir ve ekipte yalnızca anonim toplamlar kalır; silinmeleri için bizimle de iletişime geçebilirsiniz"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Silme hakkında.** Hesabınızı hesap sayfanızdan kendiniz kapatabilirsiniz. 30 gün içinde profilinizi, kimlik bilgilerinizi, hesap anahtarı özetlerinizi (hash) ve oturum verilerinizi sileriz ve yukarıdaki saklama kuralının kapsamadığı diğer her şeyi anonimleştiririz. Yukarıdaki tabloya ve bir sonraki paragrafa tabi olan sunucu günlükleri ve yedek kopyalar dışında geriye kalan, mali kayıttır: vergi ve şirketler hukukuna uymak için gereken işlem tanımlayıcısı, tutar, vergi verileri ve tarihlere indirgenmiş sipariş ve defter satırları. Bu alt kümeyi talep üzerine silmemize izin verilmez ve bu konumdaki hiçbir sağlayıcı dürüstçe aksini vaat edemez."
        },
        {
          "type": "p",
          "text": "**Bulut yedeklemede proje geçmişi.** Bir projenin sürüm geçmişini kapatmak (geçmişini silmek) veya projeyi silmek, o projenin geçmiş kopyalarını bulut yedeklemeden de siler (çevrimdışıyken, bir sonraki bağlantıda); sunucu yedeklerindeki kopyalar bir sonraki paragrafın kapsamındadır."
        },
        {
          "type": "p",
          "text": "**Yedeklerdeki kopyalar.** İçerik sildiğinizde veya hesabınızı kapattığınızda yedeklerdeki kopyalar hemen ortadan kalkmaz. Yedek depolamadaki rutin yedekler 21 günlük süre sonu kuralıyla silinir, eski sürümler 7 gün daha tutulur ve sunucudaki rutin yedeklerin yerini sırayla yenileri alır."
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
          "text": "Haklarınızı nasıl kullanırsınız: Bilgilerinizi düzenlemek, hesap anahtarlarını iptal etmek ve hesabınızı kapatmak için hesap sayfanızı kullanın; kullanım istatistiklerini masaüstü ayarlarından kapatın. Diğer her konu için, hangi hesabı kastettiğinizi ve ne istediğinizi belirterek {__T_E_contactEmail__} adresine yazın. Kimliğinizi doğrulamanızı isteyebiliriz ve bunun için gerekenden daha fazla tanımlayıcı veri istemeyiz."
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
          "text": "Böyle bir durumdan haberdar olan ebeveyn veya vasi bize {__T_E_contactEmail__} adresinden ulaşabilir; gecikmeksizin gereğini yaparız."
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
          "text": "Bu politika veya kişisel verilerinizi işleyişimiz hakkındaki her türlü soru, talep veya şikâyet için {__T_E_contactEmail__} adresine yazın. Bir ay içinde yanıt veririz."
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
