// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/ru.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'ru');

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
  "eyebrow": "Юридическая информация",
  "title": "Политика конфиденциальности",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "Документы, проекты и история работы настольного приложения по умолчанию остаются на вашем компьютере; содержимое покидает его только тогда, когда вы решаете воспользоваться онлайн-функциями, такими как ИИ или надстройка Office/WPS. Мы не используем ваше содержимое для обучения моделей и не продаём персональные данные.",
  "intro": "Настоящая политика объясняет, как {__T_E_nameEn__} собирает, использует, хранит и раскрывает персональные данные, когда вы пользуетесь www.workdeck.ai и настольным приложением AI WorkDeck, и какие у вас есть права. Советуем прочитать её полностью; если вам нужна только суть, она изложена в краткой сводке ниже.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**Настольное приложение по умолчанию хранит данные локально.** Когда вы пользуетесь онлайн-функциями, необходимое для них содержимое отправляется на соответствующий сервер или соответствующему поставщику; см. пункт 6. Мы не используем ваше содержимое для обучения моделей.",
    "**Файлы cookie.** Сайт использует файлы cookie только для того, чтобы сохранять ваш вход и запоминать выбранные вами сайт и язык. Аналитических и рекламных файлов cookie нет; см. пункт 4.",
    "**Статистика использования настольного приложения**: в настоящее время международный сайт не принимает статистику использования от настольного приложения. Будущая версия сначала спросит вас и будет отправлять её только в том случае, если вы согласитесь.",
    "**Ваши данные могут обрабатываться за пределами страны, в которой вы находитесь**, в том числе в Сингапуре, Соединённых Штатах и материковом Китае; см. пункты 6 и 7.",
    "**Вы можете самостоятельно удалить свою учётную запись** на странице учётной записи. Мы удаляем или обезличиваем ваши данные в течение 30 дней, за исключением записей о транзакциях, которые мы обязаны хранить по закону, и копий в резервных копиях — см. пункт 8.",
    "**Ваши права** — доступ, исправление, удаление, переносимость, ограничение, возражение, отзыв согласия — изложены в пункте 10. Пишите на {__T_E_contactEmail__}; мы отвечаем в течение одного месяца. Вы также можете подать жалобу в орган по защите данных по месту вашего жительства.",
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
          "text": "По любым вопросам конфиденциальности или защиты данных, включая осуществление ваших прав, пишите на {__T_E_contactEmail__}. Письма на этот адрес поступают лицу, ответственному за защиту данных."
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
          "text": "С даты вступления настоящей политики в силу оператором (контролёром) персональных данных международного сайта являемся мы. До этой даты им была Beijing Gongfu. Мы продолжаем обрабатывать в соответствии с настоящей политикой собранные до этой даты данные учётных записей, транзакций и содержимого. Это не затрагивает ваши права."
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
            "Назначение",
            "Legal basis"
          ],
          "rows": [
            [
              "Registration",
              "Username, email, password, display name, bio (optional)",
              "Create and identify your account, account recovery, public profile",
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Staying signed in",
              "Session token (in the awd_session cookie)",
              "Maintain your session",
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Password storage",
              "Salted scrypt hash only",
              "Verify your password",
              "Исполнение договора (ст. 6(1)(b))"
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
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Authenticate the desktop application and Office add-ins",
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "AI credit",
              "Ключ среды выполнения, выданный вышестоящим провайдером модели (хранится в зашифрованном виде), лимит квоты и итоги использования",
              "Обеспечение и учёт ваших AI Credits",
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Публикации в Plaza",
              "Отправленный вами Skill или плагин и ваша личность автора",
              "Проверка, публикация, распространение, расчёты",
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Использование ИИ, загрузок, общего доступа или резервного копирования",
              "Отправленное вами содержимое и контекст, необходимый функции",
              "Предоставление используемой вами функции",
              "Для данных о вас — исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Обратная связь по продукту",
              "Написанный вами текст, любой прикреплённый файл или скриншот, версия приложения и идентификатор установки",
              "Диагностика проблемы, её устранение и ответ вам",
              "Ваше согласие, выраженное отправкой отзыва (ст. 6(1)(a))"
            ],
            [
              "Статистика использования настольного приложения",
              "Случайный идентификатор установки, дата, версия приложения и платформа; счётчики использования по функциям и по поставщику ИИ, модели, инструменту, Skill и типу дела; расход токенов, стоимость и минуты активности. Подробные события нужно включать отдельно",
              "Измерение активности и использования функций, диагностика сбоев",
              "Ваше согласие (ст. 6(1)(a)). Международный сайт не принимает эту статистику, пока новая версия настольного приложения не запросит ваше согласие; дав согласие, вы можете отключить её отправку в любое время"
            ],
            [
              "Журналы сервера",
              "IP-адрес, время обращения, URL запроса (который может содержать имя пользователя, идентификатор устройства, идентификатор беседы или номер заказа), код состояния, размер ответа, страница-источник и сведения о браузере",
              "Обеспечение безопасности сервиса, отражение атак, диагностика неисправностей",
              "Наш законный интерес в обеспечении безопасной работы сервиса (ст. 6(1)(f))"
            ],
            [
              "Синхронизация хранилища знаний команды/фирмы (Team Vault)",
              "Заметки Markdown, вложения и имена файлов и папок, которые участники помещают в хранилище команды или фирмы; ID аккаунта автора и время каждой версии; блокировки папок",
              "Синхронизация хранилища между участниками команды, хранение истории версий и возможность отката, применение блокировок папок",
              "Исполнение договора (ст. 6(1)(b))"
            ],
            [
              "Панель загрузки команды (необязательно)",
              "По участнику и дню: активные минуты, запуски приложения, обращения к ИИ, вызовы инструментов ИИ, число правок ИИ и вручную, созданные проекты, неназначенные задачи; по проекту: минуты, обращения к ИИ и правки, с названием проекта только если команда делится названиями проектов (иначе анонимный код)",
              "Показывать руководителям команды и фирмы панель загрузки",
              "Исполнение договора (ст. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**О статистике использования:** с даты вступления настоящей политики в силу международный сайт не принимает статистику использования от настольного приложения и отбрасывает любую полученную; в таблице выше указано, что фиксируется в журналах сервера. Будущая версия настольного приложения сначала объяснит, что мы получаем эту статистику и зачем, и спросит, хотите ли вы её включить. После включения вы можете в любое время отключить её в настройках; в остальном в продукте ничего не меняется. Мы не принимаем статистику, накопленную до того, как вы сделаете этот выбор. Статистика использует случайный идентификатор установки, не связана с вашей учётной записью и не содержит содержимого документов."
        },
        {
          "type": "p",
          "text": "Когда мы опираемся на законные интересы, обработка ограничивается обеспечением безопасности и диагностикой неисправностей, и вы можете возразить в любое время согласно пункту 10."
        },
        {
          "type": "p",
          "text": "Вы обязаны предоставить данные, необходимые для создания и ведения учётной записи. Данные, нужные для других функций, требуются только тогда, когда вы ими пользуетесь. Всё, что основано на согласии, является добровольным."
        }
      ]
    },
    {
      "id": "not-collect",
      "title": "3. Что мы не собираем",
      "blocks": [
        {
          "type": "p",
          "text": "Приведённые ниже положения о документах и AI-разговорах касаются локального использования десктопного приложения. Надстройка для Office/WPS обрабатывает документы и разговоры через наш размещённый бэкенд, как описано в пунктах 6 и 8. В остальном мы активно не собираем следующее:"
        },
        {
          "type": "ul",
          "items": [
            "Ваши документы, материалы дел или файлы проектов и их содержимое — по умолчанию они остаются на вашем устройстве, за исключением того, что вы отправляете, когда пользуетесь онлайн-функциями;",
            "Ваши разговоры с ИИ на настольном компьютере — настольное приложение взаимодействует с поставщиком модели напрямую; размещённая обработка и хранение данных для надстройки Office/WPS отдельно описаны в пунктах 6 и 8;",
            "Специальные категории данных по ст. 9 GDPR: мы не запрашиваем и не хотим получать данные о здоровье, этнической принадлежности, политических взглядах, религии, членстве в профсоюзах, половой жизни или биометрических идентификаторах;",
            "Государственные идентификаторы, номера платёжных карт (ими занимается Stripe, а мы их никогда не видим), местоположение, контакты, журналы вызовов, сообщения или фототеки (кроме файлов, которые вы сами решили загрузить);",
            "Ваше поведение вне этого сервиса — мы не используем сторонние SDK для аналитики или рекламы и не покупаем данные о вас у кого-либо."
          ]
        },
        {
          "type": "p",
          "text": "Мы не используем ваш контент для обучения моделей, не продаём персональные данные и не осуществляем профилирование или автоматизированное принятие решений, имеющее юридические или иные значимые для вас последствия."
        }
      ]
    },
    {
      "id": "cookies",
      "title": "4. Cookies",
      "blocks": [
        {
          "type": "p",
          "text": "Сайт устанавливает следующие файлы cookie. Вы можете заблокировать или удалить их в своём браузере:"
        },
        {
          "type": "table",
          "head": [
            "Имя",
            "Назначение",
            "Атрибуты",
            "Срок действия"
          ],
          "rows": [
            [
              "awd_session",
              "Поддерживает вашу авторизацию",
              "HttpOnly, SameSite=Lax, Secure",
              "30 дней"
            ],
            [
              "awd_site",
              "Запоминает выбранный вами сайт",
              "SameSite=Lax",
              "1 год"
            ],
            [
              "awd_lang",
              "Запоминает выбранный вами язык",
              "SameSite=Lax",
              "1 год"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Кроме того, в локальном хранилище вашего браузера сайт сохраняет незаконченный черновик Skill и отметку о том, что вы установили настольное приложение. Страницы с проверкой, что вы человек, отправляют ваш IP-адрес и сигналы браузера и устройства в Cloudflare — для проверки и для улучшения обнаружения ботов."
        }
      ]
    },
    {
      "id": "use",
      "title": "5. Как мы используем данные",
      "blocks": [
        {
          "type": "ul",
          "items": [
            "Работа сервиса: идентификация аккаунтов, проверка прав доступа, расчёт платежей, предоставление купленного вами;",
            "Безопасность: выявление аномальных входов и злоупотреблений, ограничение частоты запросов, защита от атак, диагностика сбоев;",
            "Улучшение продукта: сводные данные из статистики использования, показывающие, какими функциями пользуются и на каком этапе люди прекращают работу;",
            "Обработка ваших отзывов: чтение отправленного вами, воспроизведение проблемы, её исправление и ответ вам;",
            "Юридические обязательства: ведение налоговой и бухгалтерской отчётности, требуемой законом;",
            "Коммуникация с вами: изменения в сервисе, инциденты безопасности, изменения условий."
          ]
        },
        {
          "type": "p",
          "text": "Мы не используем данные ни для чего другого. Если когда-либо возникнет такая необходимость, мы отдельно запросим ваше согласие. Мы не используем персональные данные для таргетированной рекламы или дифференцированного ценообразования и не отправляем маркетинговые письма без вашего запроса."
        }
      ]
    },
    {
      "id": "third-parties",
      "title": "6. Раскрытие данных и третьи стороны",
      "blocks": [
        {
          "type": "callout",
          "text": "**Recipients of add-in AI requests.** Official add-in requests reach the AI WorkDeck cloud backend, then **OpenRouter**, then the inference provider serving the selected model. Available model developers include DeepSeek, Z.ai, Moonshot AI, Alibaba/Qwen, Anthropic, Google, OpenAI and xAI. A model's developer and its inference host can differ depending on routing. Requests include the current question, necessary conversation history, the current document and references the user selects. OpenRouter and each inference provider have their own retention, training and processing-location policies; our transient processing rule does not promise third-party zero retention. See the OpenRouter provider list (https://openrouter.ai/providers/) and OpenRouter privacy policy (https://openrouter.ai/privacy/)."
        },
        {
          "type": "p",
          "text": "Мы не передаём ваши персональные данные третьим лицам, за исключением следующих случаев."
        },
        {
          "type": "table",
          "head": [
            "Получатель",
            "Data",
            "Назначение",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Соединённые Штаты и другие места, которые публикует Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Данные, хранящиеся на серверах международного сайта и в их резервных копиях",
              "Является держателем учётных записей серверов и хранилища резервных копий",
              "Материковый Китай; данные хранятся в Сингапуре"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Гонконг)",
              "Файлы, передаваемые через загрузки с телефона",
              "Является держателем учётной записи хранилища для загрузок с телефона",
              "Гонконг; файлы хранятся в Сингапуре"
            ],
            [
              "OpenRouter, Inc. и поставщик инференса для выбранной вами модели",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Соединённые Штаты; поставщик инференса зависит от модели"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Данные, хранящиеся на сайте, в базах данных, резервных копиях и загруженных файлах",
              "Размещение и хранение",
              "Singapore"
            ],
            [
              "Resend",
              "Адрес электронной почты и сообщение",
              "Отправка кодов и уведомлений",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Адрес электронной почты и код",
              "Отправка кодов на почтовые ящики в материковом Китае",
              "Материковый Китай"
            ],
            [
              "Cloudflare",
              "IP-адрес, сигналы браузера и устройства",
              "Проверка, что вы человек",
              "Соединённые Штаты и глобальная сеть компании"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Поисковые запросы, когда вы пользуетесь поиском",
              "Поиск в интернете, по компаниям, ценным бумагам и правовой информации",
              "Материковый Китай"
            ],
            [
              "Alibaba Cloud OCR и Tingwu",
              "Отправленные вами изображения или записи",
              "Распознавание текста, расшифровка",
              "Материковый Китай"
            ],
            [
              "App Store и его зарегистрированный продавец Beijing Jingwei Zi Yi Technology Co Ltd; Google Play и его зарегистрированный разработчик Zhen Shan Mei Grace Legacy Limited",
              "Записи о ваших покупках в магазине",
              "Обработка покупок в магазине",
              "Соединённые Штаты, материковый Китай, Гонконг"
            ],
            [
              "Ящик для отзывов",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Сингапур; материковый Китай для версий до 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Стоит отдельно пояснить, куда на самом деле попадает содержимое, обрабатываемое ИИ.** Описанное ниже прямое подключение настольного приложения не применяется к надстройке Office/WPS, которая использует размещённый у нас маршрут, изложенный в настоящем пункте. Когда вы пользуетесь каналом платформенного ИИ в настольном приложении, ваше содержимое поступает с вашего компьютера **напрямую** в OpenRouter и никогда не проходит через наши серверы — мы лишь выдаём ключ с квотой и не можем видеть ваши беседы. Когда вы пользуетесь на сайте функцией «составление Skill с помощью ИИ», введённое вами описание задачи передаётся в OpenRouter нашим сервером. Содержимое может обрабатываться за пределами страны, в которой вы находитесь. Когда международный сайт выдаёт ваш ключ платформенного ИИ и список моделей, он определяет вашу страну или регион по вашему IP-адресу по базе данных, хранящейся на нашем собственном сервере, чтобы решить, какие модели доступны в вашем регионе; этот запрос не направляется никаким третьим лицам, ни ваш IP-адрес, ни результат не сохраняются, а код кэшируется только на вашем устройстве не более 24 часов."
        },
        {
          "type": "p",
          "text": "**Проверка обновлений приложения.** После выбора сайта настольное приложение периодически скачивает подписанный манифест обновления и, если есть более новая версия, соответствующий пакет обновления или установщик. Всё скачанное перед использованием проверяется по встроенному в приложение открытому ключу и хешам из манифеста. Эти запросы только получают файлы; никакие документы, данные проектов или учётной записи не загружаются, а сервер получает ваш IP-адрес, время запроса и URL запроса. Используемые узлы: источник обновлений www.aiworkdeck.com (оператор — Beijing Gongfu, путь /update/desktop/) и загрузки GitHub Release на github.com (для выдачи файла GitHub перенаправляет на собственный узел хранения файлов). Китайский сайт сначала обращается к этому источнику обновлений, а затем к GitHub; международный сайт сначала обращается к GitHub и, **если GitHub недоступен (например, в сети материкового Китая), переключается на этот источник обновлений**, который выдаёт те же подписанные файлы. Чистые сборки используют только источник обновлений, записанный в установщике, а изолированные экземпляры (например, с заданной переменной AWD_HOME) не проверяют обновления."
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
          "text": "Отзывы о продукте полностью добровольны. Не включайте в них материалы клиентов, подробности дел или конфиденциальную информацию."
        },
        {
          "type": "p",
          "text": "Вместо этого настольное приложение может использовать вашего собственного поставщика моделей или локальную модель; в таком случае содержимое, обрабатываемое ИИ, не проходит через OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. Как долго мы её храним",
      "blocks": [
        {
          "type": "callout",
          "text": "**Хранение документов и бесед в надстройке.** Встроенные тексты документов и необработанные аргументы и результаты инструментов используются для текущего хода и временных кэшей в памяти и не сохраняются ни в очереди запросов, ни в истории бесед. Надстройка не создаёт автоматически долговременные сводки бесед. Срок хранения тел входных данных в очереди истекает не позднее чем через 30 минут; они могут быть вытеснены раньше или потеряны при перезапуске; тогда требуется новая загрузка. Сообщения пользователя, ответы ИИ и рассуждения остаются в истории бесед, **пока пользователь не удалит беседу; отдельного автоматического срока истечения нет**. Это включает текст документов, вставленный пользователем или процитированный ИИ. Удаление беседы также удаляет запросы из очереди и производные сводки и очищает кэши документов; записи об использовании для расчётов остаются. Копии, уже перенесённые в настольный проект, подчиняются правилам этого проекта и не стираются удалённо при удалении облачной беседы. Более ранние версии сохраняли встроенные тексты в очереди, а выдержки из результатов инструментов и сводки — в хранилище бесед. Эксплуатационные резервные копии и материалы, уже отправленные третьим лицам, рассматриваются отдельно; это не обещание ретроспективного стирания каждой копии."
        },
        {
          "type": "table",
          "head": [
            "Категория",
            "Срок хранения"
          ],
          "rows": [
            [
              "Данные учётной записи",
              "Пока существует учётная запись; удаление или анонимизация в течение 30 дней после её закрытия"
            ],
            [
              "Сессионные токены",
              "30 дней, затем удаляются автоматически"
            ],
            [
              "Хэши ключей учётной записи",
              "Удаляются при отзыве или закрытии учётной записи"
            ],
            [
              "Заказы, записи реестра, налоговые и платёжные документы",
              "{__T_C_financialRetention__}"
            ],
            [
              "Публикации в Plaza",
              "Удаляются в течение 90 дней после снятия с публикации; уже распространённые копии не затрагиваются"
            ],
            [
              "Обратная связь по продукту",
              "24 месяца, либо до закрытия указанной проблемы и отправки вам ответа, в зависимости от того, что позже; удаляются по запросу в любое время"
            ],
            [
              "Статистика использования",
              "24 месяца, затем удаляются по мере ротации"
            ],
            [
              "Журналы сервера",
              "Шесть календарных месяцев"
            ],
            [
              "Синхронизация хранилища знаний команды/фирмы (Team Vault)",
              "Хранится, пока существует команда или фирма; удалённые файлы и прежние версии сохраняются в истории для восстановления; содержимое, написанное участником, остаётся в хранилище команды после его ухода. Чтобы удалить всё хранилище команды или фирмы, свяжитесь с нами. Содержимое хранилища передаётся моделям ИИ только когда участник использует функцию ИИ, которая его читает (например, память команды в чате с ИИ); мы не используем его для обучения моделей"
            ],
            [
              "Панель загрузки команды (необязательно)",
              "Ничего не принимается, пока администратор фирмы (для команды вне фирмы — администратор команды) не включит панель; после включения настольные приложения могут отправить данные до 30 последних дней. Выключение скрывает данные, но сохраняет их. Хранятся, пока существует команда; команда, перешедшая в другую фирму, забирает свою историю, и её могут видеть администраторы головной команды этой фирмы. Когда участник удаляет свой аккаунт, его данные сразу обезличиваются, и у команды остаются только анонимные итоги; удалить их можно также по запросу к нам"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Об удалении.** Вы можете самостоятельно закрыть свою учётную запись на странице учётной записи. В течение 30 дней мы удаляем ваш профиль, учётные данные, хеши ключей учётной записи и данные сеансов и обезличиваем всё остальное, на что не распространяется приведённое выше правило хранения. Помимо журналов сервера и резервных копий, в отношении которых действуют таблица выше и следующий абзац, остаётся финансовая запись: строки заказов и бухгалтерского реестра, сокращённые до идентификатора транзакции, суммы, налоговых данных и дат, необходимых для соблюдения налогового законодательства и законодательства о компаниях. Этот набор данных мы не вправе удалить по запросу, и никакой поставщик в таком положении не может честно обещать иное."
        },
        {
          "type": "p",
          "text": "**История проектов в облачной резервной копии.** Отключение истории версий проекта (удаление его истории) или удаление проекта также удаляет копии истории этого проекта из облачной резервной копии (если вы не в сети — при следующем подключении); на копии в резервных копиях серверов распространяется следующий абзац."
        },
        {
          "type": "p",
          "text": "**Копии данных в резервных копиях.** Копии данных в резервных копиях не исчезают сразу, когда вы удаляете содержимое или закрываете учётную запись. Регулярные резервные копии в хранилище резервных копий удаляются по правилу истечения срока через 21 день, причём старые версии хранятся ещё 7 дней, а регулярные резервные копии на сервере по очереди заменяются новыми."
        },
        {
          "type": "p",
          "text": "По истечении этих сроков мы удаляем или анонимизируем данные. Если закон требует более длительного хранения, действует закон."
        }
      ]
    },
    {
      "id": "security",
      "title": "9. Как мы её защищаем",
      "blocks": [
        {
          "type": "ul",
          "items": [
            "При передаче: HTTPS принудительно используется на всём сайте;",
            "Пароли: хранятся в виде хэшей scrypt с солью — мы не можем восстановить исходный пароль;",
            "Ключи учётной записи: хранятся только хэш и префикс; открытый текст показывается вам один раз при создании и после этого нигде не существует в наших системах;",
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
          "text": "Как осуществить свои права: изменить свои данные, отозвать ключи учётной записи и закрыть учётную запись можно на странице учётной записи; статистику использования отключают в настройках настольного приложения. По всем остальным вопросам пишите на {__T_E_contactEmail__}, указав, о какой учётной записи идёт речь и чего вы хотите. Мы можем попросить вас подтвердить личность и не будем запрашивать для этого больше идентифицирующих данных, чем необходимо."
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
          "text": "Родитель или опекун, которому стало известно о таком случае, может связаться с нами по адресу {__T_E_contactEmail__}, и мы незамедлительно примем меры."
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
          "text": "По любым вопросам, запросам или жалобам, касающимся настоящей политики или обращения с вашими персональными данными, пишите на {__T_E_contactEmail__}. Мы отвечаем в течение одного месяца."
        },
        {
          "type": "p",
          "text": "Сначала сообщите об этом нам — в большинстве случаев решить вопрос напрямую быстрее. Однако вы не обязаны это делать и никогда не теряете право обратиться в другое место:"
        },
        {
          "type": "ul",
          "items": [
            "Если вы находитесь в ЕЭЗ, вы можете подать жалобу в орган по защите данных страны, в которой проживаете, работаете или в которой предположительно произошло нарушение;",
            "Если вы находитесь в Великобритании, в Управление комиссара по информации (Information Commissioner's Office);",
            "Если вы находитесь в Гонконге, в Управление комиссара по вопросам защиты персональных данных;",
            "В других странах — в орган, осуществляющий надзор за защитой данных в стране вашего проживания."
          ]
        },
        {
          "type": "p",
          "text": "Вы также можете обратиться за судебной защитой или использовать порядок разрешения споров, установленный в Условиях предоставления услуг."
        }
      ]
    }
  ]
});
export default legalDoc;
