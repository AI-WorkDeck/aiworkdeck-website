// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/de.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'de');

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
  "title": "Datenschutzerklärung",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "Dokumente, Projekte und Arbeitsverlauf der Desktop-Anwendung bleiben standardmäßig auf Ihrem eigenen Rechner; Inhalte verlassen ihn nur, wenn Sie sich für die Nutzung von Online-Funktionen wie KI oder dem Office/WPS-Add-in entscheiden. Wir verwenden Ihre Inhalte nicht zum Trainieren von Modellen und verkaufen keine personenbezogenen Daten.",
  "intro": "Diese Erklärung erläutert, wie die {__T_E_nameEn__} personenbezogene Daten erhebt, verwendet, speichert und offenlegt, wenn Sie www.workdeck.ai und die AI WorkDeck Desktop-Anwendung nutzen, und welche Rechte Sie haben. Wir empfehlen, sie vollständig zu lesen; wenn Sie nur das Wesentliche wissen möchten, finden Sie es in der folgenden Zusammenfassung.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**Die Desktop-Anwendung speichert Daten standardmäßig lokal.** Wenn Sie Online-Funktionen nutzen, werden die dafür benötigten Inhalte an den jeweiligen Server oder Anbieter gesendet; siehe Ziffer 6. Wir verwenden Ihre Inhalte nicht zum Trainieren von Modellen.",
    "**Cookies.** Die Website verwendet Cookies nur, um Sie angemeldet zu halten und sich Ihre Website und Sprache zu merken. Es gibt keine Analyse- oder Werbe-Cookies; siehe Ziffer 4.",
    "**Nutzungsstatistiken der Desktop-Anwendung**: Die internationale Website nimmt derzeit keine Nutzungsstatistiken der Desktop-Anwendung an. Eine künftige Version wird Sie zuvor fragen und sie nur senden, wenn Sie zustimmen.",
    "**Ihre Daten können außerhalb des Landes verarbeitet werden, in dem Sie sich befinden**, unter anderem in Singapur, den Vereinigten Staaten und Festlandchina; siehe Ziffern 6 und 7.",
    "**Sie können Ihr Konto selbst löschen**, und zwar auf Ihrer Kontoseite. Wir löschen oder anonymisieren Ihre Daten innerhalb von 30 Tagen, ausgenommen Transaktionsunterlagen, die wir gesetzlich aufbewahren müssen, und Kopien in Backups – siehe Ziffer 8.",
    "**Ihre Rechte** – Auskunft, Berichtigung, Löschung, Datenübertragbarkeit, Einschränkung, Widerspruch, Widerruf der Einwilligung – sind in Ziffer 10 dargestellt. Schreiben Sie an {__T_E_contactEmail__}; wir antworten innerhalb eines Monats. Sie können sich auch bei der Datenschutzbehörde Ihres Wohnorts beschweren.",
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
          "text": "In allen Angelegenheiten des Datenschutzes – einschließlich der Ausübung Ihrer Rechte – schreiben Sie an {__T_E_contactEmail__}. Diese Adresse erreicht die für den Datenschutz verantwortliche Person."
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
          "text": "Ab dem Tag des Inkrafttretens dieser Erklärung sind wir der für die Datenverarbeitung Verantwortliche für die internationale Website. Vor diesem Tag war es Beijing Gongfu. Die zuvor erhobenen Konto-, Transaktions- und Inhaltsdaten verarbeiten wir nach dieser Erklärung weiter. Ihre Rechte bleiben unberührt."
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
              "Nutzung von KI, Uploads, Freigaben oder Backups",
              "Die von Ihnen übermittelten Inhalte und der Kontext, den die Funktion benötigt",
              "Bereitstellung der von Ihnen genutzten Funktion",
              "Bei Daten über Sie: Erfüllung eines Vertrags (Art. 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Nutzungsstatistiken der Desktop-Anwendung",
              "Zufällige Installationskennung, Datum, App-Version und Plattform; Nutzungszahlen nach Funktion sowie nach KI-Anbieter, Modell, Werkzeug, Skill und Art der Angelegenheit; Token-Verbrauch, Kosten und aktive Minuten. Detaillierte Ereignisse müssen gesondert aktiviert werden",
              "Measure activity and feature use, diagnose crashes",
              "Ihre Einwilligung (Art. 6(1)(a)). Die internationale Website nimmt sie erst an, wenn eine neue Version der Desktop-Anwendung Sie um Ihre Einwilligung gebeten hat; nach deren Erteilung können Sie sie jederzeit abschalten"
            ],
            [
              "Server logs",
              "IP-Adresse, Zugriffszeit, angefragte URL (die einen Benutzernamen, eine Gerätekennung, eine Gesprächskennung oder eine Bestellnummer enthalten kann), Statuscode, Antwortgröße, verweisende Seite und Browserinformationen",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Synchronisierung des Team-/Kanzlei-Wissensspeichers (Team Vault)",
              "Markdown-Notizen, Anhänge sowie Datei- und Ordnernamen, die Mitglieder im Team- oder Kanzleispeicher ablegen; Konto-ID des Autors und Zeitpunkt jeder Revision; Ordnersperren",
              "Speicher zwischen Teammitgliedern synchronisieren, Versionsverlauf aufbewahren und Wiederherstellung ermöglichen, Ordnersperren durchsetzen",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "Team-Arbeitslast-Board (optional)",
              "Pro Mitglied und Tag: aktive Minuten, App-Starts, KI-Runden, KI-Werkzeugaufrufe, Anzahl KI- und manueller Bearbeitungen, angelegte Projekte, nicht zugewiesene Aufgaben; pro Projekt: Minuten, KI-Runden und Bearbeitungen, mit Projektname nur, wenn das Team Projektnamen teilt (sonst ein anonymer Code)",
              "Team- und Kanzleiverantwortlichen ein Arbeitslast-Board anzeigen",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Zu den Nutzungsstatistiken:** Ab dem Tag des Inkrafttretens dieser Erklärung nimmt die internationale Website keine Nutzungsstatistiken der Desktop-Anwendung an und verwirft alle, die sie erhält; die Tabelle oben gibt an, was die Serverprotokolle erfassen. Eine künftige Version der Desktop-Anwendung wird zunächst erläutern, dass wir diese Statistiken erhalten und warum, und Sie fragen, ob Sie sie aktivieren möchten. Sind sie aktiviert, können Sie sie jederzeit in den Einstellungen abschalten; sonst ändert sich nichts am Produkt. Statistiken, die sich angesammelt haben, bevor Sie diese Wahl treffen, nehmen wir nicht an. Die Statistiken verwenden eine zufällige Installationskennung, sind nicht mit Ihrem Konto verknüpft und enthalten keine Dokumentinhalte."
        },
        {
          "type": "p",
          "text": "Soweit wir uns auf berechtigte Interessen stützen, ist die Verarbeitung auf Sicherheit und Fehlerdiagnose beschränkt, und Sie können jederzeit nach Ziffer 10 widersprechen."
        },
        {
          "type": "p",
          "text": "Die Daten, die zum Anlegen und Führen eines Kontos erforderlich sind, müssen Sie bereitstellen. Daten für andere Funktionen sind nur erforderlich, wenn Sie diese nutzen. Alles, was auf einer Einwilligung beruht, ist freiwillig."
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
            "Ihre Dokumente, Fallakten oder Projektdateien und deren Inhalte – diese bleiben standardmäßig auf Ihrem Gerät, mit Ausnahme dessen, was Sie senden, wenn Sie Online-Funktionen nutzen;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Amtliche Identifikationsnummern, Zahlungskartennummern (diese verarbeitet Stripe, und wir sehen sie nie), Standort, Kontakte, Anruflisten, Nachrichten oder Fotomediatheken (außer Dateien, die Sie selbst hochladen);",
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
          "text": "Die Website setzt die folgenden Cookies. Sie können sie in Ihrem Browser blockieren oder löschen:"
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
              "Merkt sich die von Ihnen gewählte Website",
              "SameSite=Lax",
              "1 Jahr"
            ],
            [
              "awd_lang",
              "Merkt sich die von Ihnen gewählte Sprache",
              "SameSite=Lax",
              "1 Jahr"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Die Website speichert außerdem im lokalen Speicher Ihres Browsers einen noch nicht fertiggestellten Skill-Entwurf und einen Vermerk, dass Sie die Desktop-Anwendung installiert haben. Seiten mit Verifizierung, dass Sie ein Mensch sind, senden Ihre IP-Adresse sowie Browser- und Gerätesignale an Cloudflare, zur Verifizierung und zur Verbesserung von dessen Bot-Erkennung."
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
            "Verbesserung des Produkts: aggregierte Daten aus Nutzungsstatistiken, die zeigen, welche Funktionen genutzt werden und wo Nutzer abbrechen;",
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
          "text": "Wir geben Ihre personenbezogenen Daten nicht an Dritte weiter, außer in den folgenden Fällen."
        },
        {
          "type": "table",
          "head": [
            "Empfänger",
            "Data",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Vereinigte Staaten und weitere von Stripe veröffentlichte Standorte"
            ],
            [
              "{__T_G_nameEn__}",
              "Auf den Servern der internationalen Website und in deren Backups gespeicherte Daten",
              "Ist Inhaber der Server- und Backup-Speicherkonten",
              "Festlandchina; die Daten werden in Singapur gespeichert"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hongkong)",
              "Über Uploads vom Smartphone weitergeleitete Dateien",
              "Ist Inhaber des Speicherkontos für Uploads vom Smartphone",
              "Hongkong; Dateien werden in Singapur gespeichert"
            ],
            [
              "OpenRouter, Inc. und der Inferenzanbieter des von Ihnen gewählten Modells",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Vereinigte Staaten; der Inferenzanbieter hängt vom Modell ab"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "In der Website, den Datenbanken, den Backups und den hochgeladenen Dateien gespeicherte Daten",
              "Hosting und Speicherung",
              "Singapore"
            ],
            [
              "Resend",
              "E-Mail-Adresse und Nachricht",
              "Versand von Codes und Benachrichtigungen",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "E-Mail-Adresse und Code",
              "Versand von Codes an Postfächer in Festlandchina",
              "Festlandchina"
            ],
            [
              "Cloudflare",
              "IP-Adresse, Browser- und Gerätesignale",
              "Verifizierung, dass Sie ein Mensch sind",
              "Vereinigte Staaten und dessen weltweites Netzwerk"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Suchbegriffe, wenn Sie die Suche nutzen",
              "Web-, Unternehmens-, Wertpapier- und Rechtsrecherche",
              "Festlandchina"
            ],
            [
              "Alibaba Cloud OCR und Tingwu",
              "Von Ihnen übermittelte Bilder oder Aufnahmen",
              "Texterkennung, Transkription",
              "Festlandchina"
            ],
            [
              "Der App Store und sein registrierter Verkäufer, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play und sein registrierter Entwickler, Zhen Shan Mei Grace Legacy Limited",
              "Aufzeichnungen über Ihre Käufe im Store",
              "Abwicklung von Käufen im Store",
              "Vereinigte Staaten, Festlandchina, Hongkong"
            ],
            [
              "Feedback-Eingang",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapur; bei Versionen vor 0.93.0 Festlandchina"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Wohin KI-Inhalte tatsächlich gehen, verdient eine Anmerkung.** Die nachstehend beschriebene direkte Desktop-Verbindung gilt nicht für das Office/WPS-Add-in, das den in dieser Ziffer dargestellten gehosteten Weg nutzt. Wenn Sie den KI-Kanal der Plattform in der Desktop-Anwendung nutzen, gehen Ihre Inhalte **direkt** von Ihrem Rechner an OpenRouter und laufen zu keinem Zeitpunkt über unsere Server – wir stellen lediglich den Kontingentschlüssel aus und können Ihre Gespräche nicht sehen. Wenn Sie den „KI-gestützten Skill-Entwurf“ der Website nutzen, leitet unser Server die von Ihnen eingegebene Kurzbeschreibung an OpenRouter weiter. Die Inhalte können außerhalb des Landes verarbeitet werden, in dem Sie sich befinden. Wenn die internationale Website Ihren Plattform-KI-Schlüssel und die Modellliste ausgibt, ermittelt sie anhand Ihrer IP-Adresse in einer Datenbank, die auf unserem eigenen Server liegt, Ihr Land oder Ihre Region, um zu entscheiden, welche Modelle in Ihrer Region verfügbar sind; die Abfrage wird an keinen Dritten gesendet, weder Ihre IP-Adresse noch das Ergebnis werden gespeichert, und der Code wird nur auf Ihrem Gerät für bis zu 24 Stunden zwischengespeichert."
        },
        {
          "type": "p",
          "text": "**Prüfung auf App-Updates.** Sobald eine Website gewählt ist, lädt die Desktop-App in regelmäßigen Abständen ein signiertes Update-Manifest und, wenn eine neuere Version vorhanden ist, das passende Update-Paket oder Installationsprogramm herunter. Alles Heruntergeladene wird vor der Verwendung anhand des in die App eingebauten öffentlichen Schlüssels und der Hashwerte im Manifest überprüft. Diese Anfragen rufen nur Dateien ab; es werden keine Dokument-, Projekt- oder Kontodaten hochgeladen, und der Server erhält Ihre IP-Adresse, den Zeitpunkt der Anfrage und die angefragte URL. Verwendete Hosts: die Update-Quelle www.aiworkdeck.com (betrieben von Beijing Gongfu, Pfad /update/desktop/) und GitHub-Release-Downloads auf github.com (GitHub leitet zum Ausliefern der Datei auf seinen eigenen Dateispeicher-Host weiter). Die China-Website versucht zuerst diese Update-Quelle und danach GitHub; die internationale Website versucht zuerst GitHub und **greift, wenn GitHub nicht erreichbar ist (zum Beispiel in einem Netzwerk in Festlandchina), auf diese Update-Quelle zurück**, die dieselben signierten Dateien bereitstellt. Saubere Builds verwenden nur die in das Installationsprogramm eingetragene Update-Quelle, und isolierte Instanzen (zum Beispiel mit gesetztem AWD_HOME) suchen nicht nach Updates."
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
          "text": "Produktfeedback ist vollständig freiwillig. Nehmen Sie darin keine Mandantenunterlagen, Falldetails oder vertraulichen Informationen auf."
        },
        {
          "type": "p",
          "text": "Die Desktop-Anwendung kann stattdessen Ihren eigenen Modellanbieter oder ein lokales Modell verwenden; KI-Inhalte laufen dann nicht über OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Aufbewahrung von Dokumenten und Gesprächen im Add-in.** Inline übermittelte Dokumentinhalte und rohe Werkzeugargumente bzw. -ergebnisse werden für den laufenden Gesprächsschritt und flüchtige Speicher-Caches verwendet, nicht in der Anfragewarteschlange oder im Gesprächsverlauf gespeichert. Das Add-in erstellt nicht automatisch dauerhafte Gesprächszusammenfassungen. Eingabeinhalte in der Warteschlange verfallen nach höchstens 30 Minuten und können früher verdrängt werden oder bei einem Neustart verloren gehen; dann ist ein erneutes Hochladen erforderlich. Nutzernachrichten, KI-Antworten und Begründungsschritte bleiben als Gesprächsverlauf erhalten, **bis der Nutzer das Gespräch löscht, ohne gesonderten automatischen Ablauf**. Dies umfasst auch Dokumenttext, der vom Nutzer eingefügt oder von der KI zitiert wurde. Das Löschen eines Gesprächs entfernt auch Anfragen in der Warteschlange und abgeleitete Zusammenfassungen und leert Dokument-Caches; Abrechnungsdaten zur Nutzung bleiben erhalten. Bereits in ein Desktop-Projekt gespiegelte Kopien unterliegen den Regeln dieses Projekts und werden durch das Löschen des Cloud-Gesprächs nicht aus der Ferne gelöscht. Frühere Versionen speicherten Inline-Inhalte in der Warteschlange sowie Werkzeugauszüge und Zusammenfassungen im Gesprächsspeicher. Betriebliche Backups und bereits an Dritte gesendetes Material sind davon getrennt zu betrachten; dies ist keine Zusage, jede Kopie rückwirkend zu löschen."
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
              "Nutzungsstatistiken",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "Sechs Kalendermonate"
            ],
            [
              "Synchronisierung des Team-/Kanzlei-Wissensspeichers (Team Vault)",
              "Gespeichert, solange das Team oder die Kanzlei besteht; gelöschte Dateien und frühere Versionen bleiben als Verlauf erhalten, damit sie wiederhergestellt werden können; von einem Mitglied verfasste Inhalte bleiben nach dessen Austritt im Teamspeicher. Kontaktieren Sie uns, um den gesamten Speicher eines Teams oder einer Kanzlei zu löschen. Speicherinhalte werden nur dann an KI-Modelle gesendet, wenn ein Mitglied eine KI-Funktion nutzt, die sie liest (zum Beispiel das Team-Gedächtnis im KI-Chat); wir verwenden sie nicht zum Trainieren von Modellen"
            ],
            [
              "Team-Arbeitslast-Board (optional)",
              "Es wird nichts angenommen, bis ein Kanzlei-Admin (bei Teams ohne Kanzlei: ein Team-Admin) das Board einschaltet; danach können Desktops bis zu 30 Tage nachreichen. Ausschalten blendet die Daten aus, behält sie aber. Gespeichert, solange das Team besteht; ein Team, das in eine andere Kanzlei wechselt, nimmt seinen Verlauf mit, den die Admins des Hauptteams dieser Kanzlei dann sehen können. Löscht ein Mitglied sein Konto, werden seine Daten sofort anonymisiert und das Team behält nur anonyme Summen; Sie können uns auch um Löschung bitten"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Zur Löschung.** Sie können Ihr Konto selbst auf Ihrer Kontoseite schließen. Innerhalb von 30 Tagen löschen wir Ihr Profil, Ihre Zugangsdaten, die Hashwerte Ihrer Kontoschlüssel und die Sitzungsdaten, und wir anonymisieren alles Übrige, das nicht von der obigen Aufbewahrungsregel erfasst wird. Abgesehen von Serverprotokollen und Backup-Kopien, für die die obige Tabelle und der nächste Absatz gelten, bleiben die Finanzunterlagen erhalten: Bestell- und Buchungszeilen, reduziert auf die Transaktionskennung, den Betrag, die Steuerdaten und die Datumsangaben, die zur Erfüllung des Steuer- und Gesellschaftsrechts erforderlich sind. Diesen Teil dürfen wir auf Verlangen nicht löschen, und kein Anbieter in dieser Lage kann redlich etwas anderes versprechen."
        },
        {
          "type": "p",
          "text": "**Projektverlauf im Cloud-Backup.** Wenn Sie den Versionsverlauf eines Projekts deaktivieren (seinen Verlauf löschen) oder das Projekt löschen, werden auch die Verlaufskopien dieses Projekts aus dem Cloud-Backup gelöscht (wenn Sie offline sind, bei der nächsten Verbindung); für Kopien in Server-Backups gilt der nächste Absatz."
        },
        {
          "type": "p",
          "text": "**Kopien in Backups.** Kopien in Backups verschwinden nicht sofort, wenn Sie Inhalte löschen oder Ihr Konto schließen. Routine-Backups im Backup-Speicher werden nach einer Ablaufregel von 21 Tagen gelöscht, wobei ältere Versionen 7 weitere Tage aufbewahrt werden, und Routine-Backups auf dem Server werden nach und nach durch neue ersetzt."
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
          "text": "So üben Sie sie aus: Bearbeiten Sie Ihre Angaben, widerrufen Sie Kontoschlüssel und schließen Sie Ihr Konto auf Ihrer Kontoseite; schalten Sie Nutzungsstatistiken in den Desktop-Einstellungen ab. In allen anderen Fällen schreiben Sie an {__T_E_contactEmail__} und geben an, welches Konto Sie meinen und was Sie wünschen. Wir können Sie bitten, Ihre Identität nachzuweisen, und werden dafür nicht mehr identifizierende Daten verlangen als erforderlich."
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
          "text": "Ein Elternteil oder Erziehungsberechtigter, der von einem solchen Fall erfährt, kann uns unter {__T_E_contactEmail__} erreichen, und wir werden unverzüglich handeln."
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
          "text": "Bei Fragen, Anliegen oder Beschwerden zu dieser Erklärung oder zu unserem Umgang mit Ihren personenbezogenen Daten schreiben Sie an {__T_E_contactEmail__}. Wir antworten innerhalb eines Monats."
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
