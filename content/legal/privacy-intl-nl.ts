// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/nl.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'nl');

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
  "summaryLead": "Documenten, projecten en werkgeschiedenis van de desktopapplicatie blijven standaard op uw eigen computer; inhoud verlaat deze alleen wanneer u ervoor kiest online functies te gebruiken, zoals AI of de Office/WPS-invoegtoepassing. Wij gebruiken uw inhoud niet om modellen te trainen en wij verkopen geen persoonsgegevens.",
  "intro": "In dit beleid wordt uitgelegd hoe {__T_E_nameEn__} persoonsgegevens verzamelt, gebruikt, opslaat en verstrekt wanneer u www.workdeck.ai en de AI WorkDeck-desktopapplicatie gebruikt, en welke rechten u hebt. Wij raden u aan het volledig te lezen; wilt u alleen de kern, dan vindt u die in de samenvatting hieronder.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**De desktopapplicatie slaat gegevens standaard lokaal op.** Wanneer u online functies gebruikt, wordt de daarvoor benodigde inhoud naar de betreffende server of aanbieder gestuurd; zie clausule 6. Wij gebruiken uw inhoud niet om modellen te trainen.",
    "**Cookies.** De site gebruikt cookies uitsluitend om u ingelogd te houden en om uw site en taal te onthouden. Er zijn geen analytische of advertentiecookies; zie clausule 4.",
    "**Gebruiksstatistieken van de desktopapplicatie**: de internationale site accepteert momenteel geen gebruiksstatistieken van de desktopapplicatie. Een toekomstige versie zal u dit eerst vragen en ze alleen verzenden als u akkoord gaat.",
    "**Uw gegevens kunnen worden verwerkt buiten het land waarin u zich bevindt**, onder meer in Singapore, de Verenigde Staten en op het Chinese vasteland; zie clausules 6 en 7.",
    "**U kunt uw account zelf verwijderen** vanaf uw accountpagina. Wij verwijderen of anonimiseren uw gegevens binnen 30 dagen, behalve transactiegegevens die wij wettelijk moeten bewaren en kopieën in back-ups — zie clausule 8.",
    "**Uw rechten** — inzage, rectificatie, wissing, overdraagbaarheid, beperking, bezwaar, intrekking van toestemming — zijn beschreven in clausule 10. Schrijf naar {__T_E_contactEmail__}; wij reageren binnen één maand. U kunt ook een klacht indienen bij de gegevensbeschermingsautoriteit van de plaats waar u woont.",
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
          "text": "Voor alles wat privacy of gegevensbescherming betreft — ook voor het uitoefenen van uw rechten — schrijft u naar {__T_E_contactEmail__}. Dat adres komt aan bij de persoon die verantwoordelijk is voor gegevensbescherming."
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
          "text": "Vanaf de ingangsdatum van dit beleid zijn wij de verwerkingsverantwoordelijke voor de internationale site. Vóór die datum was dat Beijing Gongfu. Wij blijven de vóór die datum verzamelde account-, transactie- en inhoudsgegevens op grond van dit beleid verwerken. Uw rechten worden niet aangetast."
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
              "AI, uploads, delen of back-up gebruiken",
              "De inhoud die u indient en de context die de functie nodig heeft",
              "De functie leveren die u gebruikt",
              "Voor gegevens over uzelf: uitvoering van een overeenkomst (Art. 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Gebruiksstatistieken van de desktopapplicatie",
              "Willekeurige installatie-ID, datum, appversie en platform; gebruiksaantallen per functie en per AI-aanbieder, model, tool, Skill en type zaak; tokengebruik, kosten en actieve minuten. Gedetailleerde gebeurtenissen moeten afzonderlijk worden ingeschakeld",
              "Measure activity and feature use, diagnose crashes",
              "Uw toestemming (Art. 6(1)(a)). De internationale site accepteert ze pas nadat een nieuwe versie van de desktopapplicatie om uw toestemming heeft gevraagd; na het geven ervan kunt u ze op elk moment uitschakelen"
            ],
            [
              "Server logs",
              "IP-adres, tijdstip van toegang, opgevraagde URL (die een gebruikersnaam, apparaat-ID, gespreks-ID of bestelnummer kan bevatten), statuscode, omvang van het antwoord, verwijzende pagina en browsergegevens",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Synchronisatie van de kennisopslag van team/kantoor (Team Vault)",
              "Markdown-notities, bijlagen en bestands-/mapnamen die leden in de opslag van het team of kantoor plaatsen; account-ID van de auteur en tijdstip van elke revisie; mapvergrendelingen",
              "De opslag synchroniseren tussen teamleden, versiegeschiedenis bewaren en terugzetten mogelijk maken, mapvergrendelingen afdwingen",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Werklastbord van het team (optioneel)",
              "Per lid en dag: actieve minuten, app-starts, AI-beurten, AI-toolaanroepen, aantal AI- en handmatige bewerkingen, aangemaakte projecten, niet-toegewezen taken; per project: minuten, AI-beurten en bewerkingen, met de projectnaam alleen als het team projectnamen deelt (anders een anonieme code)",
              "Team- en kantoorbeheerders een werklastbord tonen",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Over gebruiksstatistieken:** vanaf de ingangsdatum van dit beleid accepteert de internationale site geen gebruiksstatistieken van de desktopapplicatie en verwijdert zij alle statistieken die zij ontvangt; de tabel hierboven vermeldt wat de serverlogboeken vastleggen. Een toekomstige versie van de desktopapplicatie zal eerst uitleggen dat wij deze statistieken ontvangen en waarom, en u vragen of u ze wilt inschakelen. Eenmaal ingeschakeld kunt u ze op elk moment in de instellingen uitschakelen; verder verandert er niets aan het product. Wij accepteren geen statistieken die zijn opgebouwd voordat u die keuze maakt. De statistieken gebruiken een willekeurige installatie-ID, zijn niet aan uw account gekoppeld en bevatten geen documentinhoud."
        },
        {
          "type": "p",
          "text": "Waar wij ons op gerechtvaardigde belangen baseren, is de verwerking beperkt tot beveiliging en foutdiagnose, en kunt u op elk moment bezwaar maken op grond van clausule 10."
        },
        {
          "type": "p",
          "text": "U moet de gegevens verstrekken die nodig zijn om een account aan te maken en te beheren. Gegevens die voor andere functies nodig zijn, zijn alleen vereist wanneer u die functies gebruikt. Alles wat op toestemming berust, is optioneel."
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
            "Uw documenten, dossierbestanden of projectbestanden en de inhoud daarvan — deze blijven standaard op uw apparaat, behalve wat u verzendt wanneer u online functies gebruikt;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Door de overheid uitgegeven identificatienummers, betaalkaartnummers (die verwerkt Stripe en wij zien ze nooit), locatie, contacten, oproeplogboeken, berichten of fotobibliotheken (anders dan bestanden die u ervoor kiest te uploaden);",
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
          "text": "De site plaatst de volgende cookies. U kunt ze in uw browser blokkeren of verwijderen:"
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
              "Onthoudt de site die u kiest",
              "SameSite=Lax",
              "1 jaar"
            ],
            [
              "awd_lang",
              "Onthoudt de taal die u kiest",
              "SameSite=Lax",
              "1 jaar"
            ]
          ]
        },
        {
          "type": "p",
          "text": "De site bewaart daarnaast in de lokale opslag van uw browser een onvoltooid Skill-concept en een markering dat u de desktopapplicatie hebt geïnstalleerd. Pagina’s met menselijke verificatie sturen uw IP-adres en browser- en apparaatsignalen naar Cloudflare, voor verificatie en om de botdetectie van Cloudflare te verbeteren."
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
            "Het product verbeteren: geaggregeerde gegevens uit gebruiksstatistieken die laten zien welke functies worden gebruikt en waar mensen afhaken;",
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
          "text": "Wij verstrekken uw persoonsgegevens niet aan derden, behalve in de volgende gevallen."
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
              "Verenigde Staten en andere door Stripe gepubliceerde locaties"
            ],
            [
              "{__T_G_nameEn__}",
              "Gegevens die op de servers van de internationale site en in de back-ups daarvan worden bewaard",
              "Houder van de server- en back-upopslagaccounts",
              "Chinees vasteland; de gegevens worden in Singapore opgeslagen"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hongkong)",
              "Bestanden die via uploads vanaf de telefoon worden doorgegeven",
              "Houder van het opslagaccount voor uploads vanaf de telefoon",
              "Hongkong; bestanden worden in Singapore opgeslagen"
            ],
            [
              "OpenRouter, Inc. en de inferentieaanbieder van het model dat u selecteert",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Verenigde Staten; de inferentieaanbieder hangt af van het model"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Gegevens die zijn opgeslagen in de website, databases, back-ups en geüploade bestanden",
              "Hosting en opslag",
              "Singapore"
            ],
            [
              "Resend",
              "E-mailadres en bericht",
              "Codes en meldingen verzenden",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "E-mailadres en code",
              "Codes verzenden naar mailboxen op het Chinese vasteland",
              "Chinees vasteland"
            ],
            [
              "Cloudflare",
              "IP-adres, browser- en apparaatsignalen",
              "Menselijke verificatie",
              "Verenigde Staten en het wereldwijde netwerk van Cloudflare"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Zoektermen wanneer u de zoekfunctie gebruikt",
              "Zoeken op het web, naar bedrijven, effecten en juridische bronnen",
              "Chinees vasteland"
            ],
            [
              "Alibaba Cloud OCR en Tingwu",
              "Afbeeldingen of opnamen die u indient",
              "Tekstherkenning, transcriptie",
              "Chinees vasteland"
            ],
            [
              "De App Store en de daar geregistreerde verkoper, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play en de daar geregistreerde ontwikkelaar, Zhen Shan Mei Grace Legacy Limited",
              "Gegevens over uw aankopen in de store",
              "Aankopen in de store afhandelen",
              "Verenigde Staten, Chinees vasteland, Hongkong"
            ],
            [
              "Feedbackinbox",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapore; Chinees vasteland voor versies ouder dan 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Waar AI-inhoud daadwerkelijk naartoe gaat, verdient een toelichting.** De hieronder beschreven directe desktopverbinding geldt niet voor de Office/WPS-invoegtoepassing, die de in deze clausule beschreven gehoste route gebruikt. Wanneer u het AI-kanaal van het platform in de desktopapplicatie gebruikt, gaat uw inhoud **rechtstreeks** van uw computer naar OpenRouter en passeert deze nooit onze servers — wij geven alleen de quotasleutel uit en kunnen uw gesprekken niet zien. Wanneer u het “AI-ondersteund opstellen van Skills” van de website gebruikt, geeft onze server de door u getypte opdrachtomschrijving door aan OpenRouter. De inhoud kan worden verwerkt buiten het land waarin u zich bevindt. Wanneer de internationale site uw AI-sleutel voor het platform en de modellenlijst afgeeft, zoekt zij aan de hand van uw IP-adres uw land of regio op in een database die op onze eigen server staat, om te bepalen welke modellen in uw regio beschikbaar zijn; de opzoeking wordt aan geen enkele derde gestuurd, noch uw IP-adres noch het resultaat wordt opgeslagen, en de code wordt alleen op uw apparaat gedurende maximaal 24 uur in de cache bewaard."
        },
        {
          "type": "p",
          "text": "**Controles op app-updates.** Zodra een site is gekozen, downloadt de desktopapp periodiek een ondertekend updatemanifest en, wanneer er een nieuwere versie bestaat, het bijbehorende updatepakket of installatieprogramma. Alles wat wordt gedownload, wordt vóór gebruik geverifieerd aan de hand van de in de app ingebouwde openbare sleutel en de hashes in het manifest. Deze verzoeken halen alleen bestanden op; er worden geen document-, project- of accountgegevens geüpload, en de server ontvangt uw IP-adres, het tijdstip van het verzoek en de opgevraagde URL. Gebruikte hosts: de updatebron www.aiworkdeck.com (beheerd door Beijing Gongfu, het pad /update/desktop/) en GitHub Release-downloads op github.com (GitHub stuurt door naar zijn eigen host voor bestandsopslag om het bestand te leveren). De Chinese site probeert eerst die updatebron en daarna GitHub; de internationale site probeert eerst GitHub en **valt, als GitHub niet bereikbaar is (bijvoorbeeld op een netwerk op het Chinese vasteland), terug op die updatebron**, die dezelfde ondertekende bestanden aanbiedt. Schone builds gebruiken alleen de updatebron die in het installatieprogramma is vastgelegd, en geïsoleerde instanties (bijvoorbeeld met AWD_HOME ingesteld) controleren niet op updates."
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
          "text": "Productfeedback is volledig optioneel. Neem daarin geen cliëntmateriaal, zaakgegevens of vertrouwelijke informatie op."
        },
        {
          "type": "p",
          "text": "De desktopapplicatie kan in plaats daarvan uw eigen modelaanbieder of een lokaal model gebruiken; AI-inhoud gaat dan niet via OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Bewaring van documenten en gesprekken in de invoegtoepassing.** Inline meegestuurde documentteksten en onbewerkte toolargumenten en -resultaten worden gebruikt voor de huidige beurt en tijdelijke geheugencaches, en niet opgeslagen in de verzoekwachtrij of de gespreksgeschiedenis. De invoegtoepassing maakt niet automatisch duurzame gesprekssamenvattingen aan. Invoerinhoud in de wachtrij verloopt na uiterlijk 30 minuten en kan eerder worden verwijderd of bij een herstart verloren gaan; dan is opnieuw uploaden nodig. Berichten van gebruikers, AI-antwoorden en redeneringen blijven als gespreksgeschiedenis bewaard **totdat de gebruiker het gesprek verwijdert, zonder afzonderlijke automatische vervaltermijn**. Dit omvat ook documenttekst die door de gebruiker is geplakt of door de AI is geciteerd. Het verwijderen van een gesprek verwijdert ook verzoeken in de wachtrij en afgeleide samenvattingen en wist documentcaches; verbruiksgegevens voor facturering blijven bewaard. Kopieën die al naar een desktopproject zijn gespiegeld, volgen de regels van dat project en worden niet op afstand gewist door het cloudgesprek te verwijderen. Eerdere versies sloegen inline teksten op in de wachtrij en toolfragmenten en samenvattingen in de gespreksopslag. Operationele back-ups en materiaal dat al naar derden is verzonden, staan hier los van; dit is geen belofte dat elke kopie met terugwerkende kracht wordt gewist."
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
              "Gebruiksstatistieken",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "Zes kalendermaanden"
            ],
            [
              "Synchronisatie van de kennisopslag van team/kantoor (Team Vault)",
              "Bewaard zolang het team of kantoor bestaat; verwijderde bestanden en eerdere versies blijven als geschiedenis bewaard zodat ze kunnen worden hersteld; inhoud die een lid schreef blijft na diens vertrek in de teamopslag. Neem contact met ons op om de volledige opslag van een team of kantoor te verwijderen. Opslaginhoud wordt alleen naar AI-modellen gestuurd wanneer een lid een AI-functie gebruikt die deze leest (bijvoorbeeld het teamgeheugen in de AI-chat); wij gebruiken deze niet om modellen te trainen"
            ],
            [
              "Werklastbord van het team (optioneel)",
              "Er wordt niets aangenomen tot een kantoorbeheerder (voor een team zonder kantoor: een teambeheerder) het bord aanzet; daarna kunnen desktops tot de laatste 30 dagen nasturen. Uitzetten verbergt de gegevens maar bewaart ze. Bewaard zolang het team bestaat; een team dat naar een ander kantoor gaat neemt zijn geschiedenis mee, die de beheerders van het hoofdteam van dat kantoor dan kunnen zien. Verwijdert een lid zijn account, dan worden zijn gegevens direct geanonimiseerd en houdt het team alleen anonieme totalen; u kunt ons ook vragen ze te verwijderen"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Over verwijdering.** U kunt uw account zelf sluiten vanaf uw accountpagina. Binnen 30 dagen verwijderen wij uw profiel, inloggegevens, hashes van accountsleutels en sessiegegevens, en anonimiseren wij al het overige dat niet onder de bovenstaande bewaarregel valt. Afgezien van serverlogboeken en back-upkopieën, waarvoor de tabel hierboven en de volgende alinea gelden, blijft alleen de financiële administratie over: order- en grootboekregels, teruggebracht tot de transactie-ID, het bedrag, de belastinggegevens en de datums die nodig zijn om te voldoen aan het belasting- en vennootschapsrecht. Dat deel mogen wij niet op verzoek verwijderen, en geen enkele aanbieder in deze positie kan eerlijk iets anders beloven."
        },
        {
          "type": "p",
          "text": "**Projectgeschiedenis in de cloudback-up.** Wanneer u de versiegeschiedenis van een project uitschakelt (de geschiedenis verwijdert) of het project verwijdert, worden ook de geschiedeniskopieën van dat project uit de cloudback-up verwijderd (als u offline bent, bij de volgende verbinding); voor kopieën in serverback-ups geldt de volgende alinea."
        },
        {
          "type": "p",
          "text": "**Kopieën in back-ups.** Kopieën in back-ups verdwijnen niet meteen wanneer u inhoud verwijdert of uw account sluit. Routineback-ups in de back-upopslag worden verwijderd volgens een vervalregel van 21 dagen, waarbij oudere versies nog 7 dagen worden bewaard, en routineback-ups op de server worden achtereenvolgens door nieuwe vervangen."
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
          "text": "Zo oefent u ze uit: wijzig uw gegevens, trek accountsleutels in en sluit uw account vanaf uw accountpagina; schakel gebruiksstatistieken uit in de desktopinstellingen. Voor al het overige schrijft u naar {__T_E_contactEmail__}, met vermelding van het account dat u bedoelt en wat u wilt. Wij kunnen u vragen uw identiteit te verifiëren en zullen daarvoor niet meer identificerende gegevens vragen dan noodzakelijk is."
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
          "text": "Een ouder of voogd die van een dergelijk geval op de hoogte raakt, kan ons bereiken via {__T_E_contactEmail__}, en wij zullen onverwijld actie ondernemen."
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
          "text": "Voor elke vraag, elk verzoek of elke klacht over dit beleid of onze omgang met uw persoonsgegevens kunt u schrijven naar {__T_E_contactEmail__}. Wij antwoorden binnen één maand."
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
