// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { FREE_CREDIT_RULE_DATE, siteConfig, siteConfigOf, SITE_LEGAL_EFFECTIVE_DATE } from '@/lib/site-config';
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
  "eyebrow": "Юридическая информация",
  "title": "Условия использования",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "intro": "Настоящие Условия образуют соглашение между вами и {__T_E_nameEn__} («мы», «нас»), охватывающее www.workdeck.ai, настольное приложение AI WorkDeck, надстройки Office, площадки Skill и плагинов и связанные услуги (вместе — «Сервис»). Регистрируя учётную запись, создавая ключ учётной записи или иным образом пользуясь Сервисом, вы подтверждаете, что прочитали, поняли и приняли настоящие Условия. Об учётных записях, зарегистрированных до вступления настоящих Условий в силу, см. пункт 1.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**AI output is not legal advice.** We do not provide legal services and no lawyer-client or agency relationship arises from your use of the Service. AI output may contain incorrect facts, repealed provisions and cases that do not exist. You must verify it independently before relying on it.",
    "**You are responsible for what you send to the AI.** Content you send through the platform AI channel is transmitted to a model provider in the United States. Do not submit material you are not permitted to disclose.",
    "**An account key is equivalent to your credentials.** It is shown in full only once; the consequences of disclosure are yours. Revoke it in your account immediately if it leaks.",
    "**Credits granted by us (creator earnings, gifts, redemption codes) expire 24 months after they are credited and cannot be withdrawn.** Credits you top up yourself never expire and can be refunded when you close your account. Spending draws on the expiring balance first. Credits given to new accounts at sign-up are for the AI and other services charged by use; they cannot buy features or plugins.",
    "**If you are a consumer in the EU, EEA or UK, buying Credits starts immediate performance and ends your 14-day right of withdrawal for that purchase.** You are asked to confirm this at checkout. We still refund a purchase whose Credits you have not spent — see clause 7.",
    "**Our liability is capped** — see clause 12. The cap does not exclude liability for our wilful misconduct or gross negligence, for death or personal injury, or for anything the law does not allow us to exclude.",
    "**Споры разрешаются в арбитраже при Гонконгском международном арбитражном центре (HKIAC) по праву САР Гонконг** — см. пункт 16. Если вы потребитель, этот пункт не лишает вас защиты, предоставляемой императивными нормами права по месту вашего жительства.",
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
          "text": "С даты вступления настоящих Условий в силу оператором международного сайта являемся мы. До этой даты его оператором была Beijing Gongfu. Beijing Gongfu является держателем учётных записей серверов и хранилища резервных копий международного сайта; см. пункт 6 Политики конфиденциальности. Beijing Gongfu не является стороной настоящих Условий."
        },
        {
          "type": "p",
          "text": "**Ранее зарегистрированные учётные записи.** Если вы зарегистрировались до вступления настоящих Условий в силу, они применяются к вам с момента, когда вы прямо выразите согласие с ними. Продолжение использования Сервиса не считается согласием с ними, и до тех пор, пока вы не согласитесь, ваш прежний договор продолжает действовать. Независимо от того, согласитесь вы или нет, ваша учётная запись, баланс Credits, приобретённые права и ключи учётной записи остаются действительными, а возвраты производятся на первоначальный способ оплаты. Суммы, уплаченные вами ранее за международный сайт, учитываются при определении предела ответственности по пункту 12."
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
          "text": "Исключение составляют функции, которые вы запускаете сами. Когда вы пользуетесь каналом платформенного ИИ, содержимое, которое вы решили отправить, обрабатывается поставщиком модели. Когда вы пользуетесь плагинами, которым требуется доступ к сети (синтез речи, разбор документов), соответствующее содержимое передаётся этому поставщику. Когда вы пользуетесь командным хранилищем знаний, загрузками с мобильного устройства или резервным копированием в облако, соответствующее содержимое хранится на сервере. Когда вы отправляете нам отзыв о продукте, текст и приложенные вами вложения загружаются в наш ящик для отзывов. В Политике конфиденциальности описан каждый из этих потоков и указано, где находятся серверы."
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
          "text": "Credits — это единая расчётная единица во всём Сервисе. Пополняя баланс, вы получаете Credits, которые напрямую расходуются на платформенный ИИ, покупку Skill и плагинов и разблокировку функций — отдельного этапа «распределения» нет. Платежи на международном сайте мы принимаем через Stripe; определяющими являются сумма и описание, показанные при оформлении оплаты. Покупки внутри мобильного приложения обрабатывают магазин приложений и его зарегистрированный разработчик или продавец: Beijing Jingwei Zi Yi Technology Co Ltd в App Store и Zhen Shan Mei Grace Legacy Limited (гонконгская компания) в Google Play. Вы можете запросить возврат средств за такие покупки в порядке, предусмотренном магазином, что не затрагивает ваших прав по настоящим Условиям или по закону."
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
          "text": "**Credits, полученные при регистрации, можно использовать только для услуг с оплатой по факту использования**, таких как AI платформы, поиск по законодательству, расшифровка речи и распознавание текста. Купить на них Skills, плагины или разблокировку функций нельзя. На Credits, выданные до {__T_FREE_CREDIT_RULE_DATE__}, это не распространяется."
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
      "title": "8. Интеллектуальная собственность",
      "blocks": [
        {
          "type": "p",
          "text": "За исключением случаев, когда лицензия с открытым исходным кодом предусматривает иное, интеллектуальная собственность на Сервис и его программное обеспечение, интерфейсы, документацию, товарные знаки и логотипы принадлежит Beijing Gongfu или другим правообладателям и используется нами с разрешения. Домен workdeck.ai зарегистрирован на Beijing Gongfu. Без письменного разрешения правообладателя не допускается использовать «AI WorkDeck» и его логотип способами, способными вызвать смешение."
        },
        {
          "type": "p",
          "text": "Мы предоставляем вам неисключительную, непередаваемую и отзывную лицензию на использование Сервиса на условиях настоящих Условий для ваших собственных или деловых целей вашей организации. Вы не вправе осуществлять обратную разработку Сервиса (за исключением случаев, когда это разрешено лицензией с открытым исходным кодом или императивными нормами права), обходить механизмы лицензирования или тарификации, осуществлять его массовый сбор данных либо перепродавать, сдавать в аренду или предоставлять во временное пользование третьим лицам."
        }
      ]
    },
    {
      "id": "thirdparty",
      "title": "9. Сторонние сервисы",
      "blocks": [
        {
          "type": "p",
          "text": "Сервис зависит от третьих сторон: Stripe — для платежей, OpenRouter — для маршрутизации моделей, GitHub — для размещения установщика и исходного кода, а также облачные провайдеры — для инфраструктуры. Каждый из них работает на собственных условиях."
        },
        {
          "type": "p",
          "text": "Если работа стороннего сервиса прерывается, изменяется или прекращается, соответствующие функции могут пострадать. Мы приложим разумные усилия для поиска альтернатив, но не несём ответственности за действия этих третьих сторон. Если модель, на которую вы полагаетесь, отзывается её провайдером, мы укажем вам ближайшую доступную замену; мы не можем гарантировать доступность какой-либо конкретной модели."
        }
      ]
    },
    {
      "id": "availability",
      "title": "10. Доступность и изменения",
      "blocks": [
        {
          "type": "p",
          "text": "Мы стремимся поддерживать стабильность Сервиса, но не гарантируем его бесперебойной и безошибочной работы. Мы не несём ответственности за перерывы, вызванные техническим обслуживанием, обновлениями, сбоями третьих сторон, сетевыми атаками или форс-мажором. Плановое обслуживание объявляется заранее."
        },
        {
          "type": "p",
          "text": "Мы можем добавлять, изменять или прекращать отдельные части Сервиса. Если мы прекращаем то, за что вы заплатили, мы вернём неисполненную часть пропорционально. Если мы полностью прекращаем работу этого сайта, мы уведомим вас не менее чем за 30 дней и вернём неизрасходованные пополненные Credits."
        },
        {
          "type": "p",
          "text": "Обновления настольного приложения поступают в виде внутриприложенческих патчей или полных установщиков, как указано на странице примечаний к релизам. Вы можете отказаться от обновлений, но более старые версии могут утратить онлайн-функциональность по мере изменения интерфейсов."
        },
        {
          "type": "p",
          "text": "Настольное приложение работает на вашем собственном компьютере и зависит от него. За исключением случаев, когда вы решаете воспользоваться функцией резервного копирования в облако, мы не создаём резервные копии ваших локальных документов или истории работы — вы должны позаботиться об этом сами."
        }
      ]
    },
    {
      "id": "warranty",
      "title": "11. Отсутствие гарантий",
      "blocks": [
        {
          "type": "p",
          "text": "В максимальной степени, допускаемой законом, Сервис предоставляется «как есть». Мы не даём явных или подразумеваемых гарантий товарной пригодности, пригодности для конкретной цели, бесперебойной или безошибочной работы, а также каких-либо гарантий относительно точности, полноты или пригодности результатов работы AI."
        },
        {
          "type": "p",
          "text": "Настоящий пункт не исключает каких-либо гарантий, условий или заверений, которые не могут быть исключены законом, включая установленные законом права потребителей по законодательству их страны."
        }
      ]
    },
    {
      "id": "liability",
      "title": "12. Ограничение ответственности",
      "blocks": [
        {
          "type": "callout",
          "text": "**В максимальной степени, допускаемой законом, наша совокупная ответственность перед вами по настоящим Условиям и в связи с Сервисом ограничивается суммами сборов, фактически уплаченных вами нам за Сервис за двенадцать месяцев, предшествовавших возникновению убытка; если вы никогда не платили, лимит составляет 100 долларов США.**"
        },
        {
          "type": "p",
          "text": "В максимальной степени, допускаемой законом, мы не несём ответственности за упущенную выгоду, перерывы в коммерческой деятельности, утрату деловой репутации, потерю данных или любой иной косвенный, случайный или последующий ущерб — даже если мы были предупреждены о возможности такого ущерба."
        },
        {
          "type": "callout",
          "text": "**Настоящий пункт не применяется, и мы остаёмся полностью ответственными за: наш умышленный проступок; нашу грубую неосторожность; смерть или телесные повреждения, причинённые нашей неосторожностью; мошенничество или заведомо ложное представление; а также любую иную ответственность, которая не может быть ограничена или исключена применимым к вам правом.**"
        },
        {
          "type": "p",
          "text": "Если вы являетесь потребителем, ничто в настоящих Условиях не ограничивает права, предоставленные вам императивными нормами права вашей страны проживания, и настоящий пункт действует лишь в той мере, в какой это позволяет такое право."
        },
        {
          "type": "p",
          "text": "Вы понимаете, что настоящий пункт и пункт 4 вместе составляют часть основы, на которой предоставляется Сервис: цена отражает факт того, что ответственность ограничена таким образом."
        }
      ]
    },
    {
      "id": "indemnity",
      "title": "13. Возмещение ваших убытков",
      "blocks": [
        {
          "type": "p",
          "text": "Если мы столкнёмся с претензией третьей стороны, регуляторным штрафом или разбирательством из-за нарушения вами настоящих Условий или закона, нарушения прав третьей стороны либо из-за контента, который вы отправили в Сервис, вы возместите нам фактически понесённые убытки, включая разумные судебные и арбитражные расходы."
        },
        {
          "type": "p",
          "text": "Настоящий пункт применяется только к убыткам, фактически вызванным вашим нарушением, и лишь в той мере, в какой это позволяет применимое к вам право. Если вы являетесь потребителем, он не выходит за пределы ответственности, которую вы в любом случае имели бы по закону."
        }
      ]
    },
    {
      "id": "termination",
      "title": "14. Прекращение действия",
      "blocks": [
        {
          "type": "p",
          "text": "Вы можете в любой момент прекратить использование Сервиса и закрыть свою учётную запись со страницы аккаунта. После этого мы обработаем ваши персональные данные в соответствии с Политикой конфиденциальности, а ключи вашей учётной записи немедленно перестанут действовать. Неизрасходованные пополненные Credits могут быть возвращены согласно пункту 7."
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
          "text": "Настоящие Условия — их заключение, действительность, толкование, исполнение и любые споры о них — регулируются правом САР Гонконг."
        },
        {
          "type": "p",
          "text": "Прежде чем начинать формальное разбирательство, напишите на {__T_E_contactEmail__} и опишите проблему. Большинство вопросов решается именно так, и мы обязуемся дать ответ по существу в течение 30 дней."
        },
        {
          "type": "callout",
          "text": "**Любой спор, возникающий из настоящих Условий или в связи с ними, передаётся на рассмотрение и окончательное разрешение в арбитраж, администрируемый Гонконгским международным арбитражным центром (HKIAC) в соответствии с его регламентом, действующим на момент подачи уведомления об арбитраже. Местом арбитража является Гонконг, состав арбитража — один арбитр, язык — английский. Арбитражное решение является окончательным и обязательным для обеих сторон.**"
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
          "text": "По любым вопросам о настоящих Условиях пишите на {__T_E_contactEmail__}."
        }
      ]
    }
  ]
});
export default legalDoc;
