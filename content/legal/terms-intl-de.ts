// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { FREE_CREDIT_RULE_DATE, siteConfig, siteConfigOf, SITE_LEGAL_EFFECTIVE_DATE } from '@/lib/site-config';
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
  "title": "Allgemeine Geschäftsbedingungen",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "intro": "Diese Nutzungsbedingungen bilden eine Vereinbarung zwischen Ihnen und der {__T_E_nameEn__} („wir“, „uns“) über www.workdeck.ai, die AI WorkDeck Desktop-Anwendung, die Office-Add-ins, die Skill- und Plugin-Marktplätze und damit verbundene Dienste (zusammen der „Dienst“). Indem Sie ein Konto registrieren, einen Kontoschlüssel erzeugen oder den Dienst anderweitig nutzen, bestätigen Sie, dass Sie diese Nutzungsbedingungen gelesen, verstanden und akzeptiert haben. Für Konten, die vor Inkrafttreten dieser Nutzungsbedingungen registriert wurden, siehe Ziffer 1.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**AI output is not legal advice.** We do not provide legal services and no lawyer-client or agency relationship arises from your use of the Service. AI output may contain incorrect facts, repealed provisions and cases that do not exist. You must verify it independently before relying on it.",
    "**You are responsible for what you send to the AI.** Content you send through the platform AI channel is transmitted to a model provider in the United States. Do not submit material you are not permitted to disclose.",
    "**An account key is equivalent to your credentials.** It is shown in full only once; the consequences of disclosure are yours. Revoke it in your account immediately if it leaks.",
    "**Credits granted by us (creator earnings, gifts, redemption codes) expire 24 months after they are credited and cannot be withdrawn.** Credits you top up yourself never expire and can be refunded when you close your account. Spending draws on the expiring balance first. Credits given to new accounts at sign-up are for the AI and other services charged by use; they cannot buy features or plugins.",
    "**If you are a consumer in the EU, EEA or UK, buying Credits starts immediate performance and ends your 14-day right of withdrawal for that purchase.** You are asked to confirm this at checkout. We still refund a purchase whose Credits you have not spent — see clause 7.",
    "**Our liability is capped** — see clause 12. The cap does not exclude liability for our wilful misconduct or gross negligence, for death or personal injury, or for anything the law does not allow us to exclude.",
    "**Streitigkeiten werden durch ein Schiedsverfahren vor dem Hong Kong International Arbitration Centre (HKIAC) nach dem Recht der Sonderverwaltungsregion Hongkong entschieden** – siehe Ziffer 16. Wenn Sie Verbraucher sind, nimmt Ihnen diese Ziffer nicht den Schutz der zwingenden Rechtsvorschriften Ihres Wohnorts.",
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
          "text": "Ab dem Tag des Inkrafttretens dieser Nutzungsbedingungen betreiben wir die internationale Website. Vor diesem Tag wurde sie von Beijing Gongfu betrieben. Beijing Gongfu ist Inhaber der Server- und Backup-Speicherkonten der internationalen Website; siehe Ziffer 6 der Datenschutzerklärung. Beijing Gongfu ist nicht Partei dieser Nutzungsbedingungen."
        },
        {
          "type": "p",
          "text": "**Früher registrierte Konten.** Wenn Sie sich registriert haben, bevor diese Nutzungsbedingungen in Kraft getreten sind, gelten sie für Sie ab dem Zeitpunkt, zu dem Sie ihnen ausdrücklich zustimmen. Die weitere Nutzung des Dienstes gilt nicht als Zustimmung, und bis Sie zustimmen, bleibt Ihr früherer Vertrag in Kraft. Unabhängig davon, ob Sie zustimmen oder nicht, bleiben Ihr Konto, Ihr Credits-Guthaben, Ihre erworbenen Nutzungsrechte und Ihre Kontoschlüssel gültig, und Erstattungen erfolgen auf das ursprüngliche Zahlungsmittel. Beträge, die Sie zuvor für die internationale Website gezahlt haben, werden auf die Haftungshöchstgrenze nach Ziffer 12 angerechnet."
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
          "text": "Die Ausnahmen sind Funktionen, die Sie selbst auslösen. Wenn Sie den KI-Kanal der Plattform nutzen, werden die Inhalte, die Sie senden möchten, von einem Modellanbieter verarbeitet. Wenn Sie Plugins verwenden, die Netzwerkzugriff benötigen (Sprachsynthese, Dokumentenanalyse), gehen die betreffenden Inhalte an diesen Anbieter. Wenn Sie den Team-Tresor, mobile Uploads oder das Cloud-Backup nutzen, werden die betreffenden Inhalte auf einem Server gespeichert. Wenn Sie uns Produktfeedback senden, werden der Text und jeder von Ihnen beigefügte Anhang in unseren Feedback-Eingang hochgeladen. Die Datenschutzerklärung beschreibt jeden dieser Datenflüsse und die Standorte der Server."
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
          "text": "**Eingereichte kostenpflichtige Beiträge sind auf dieser Website derzeit nicht möglich.** Der Plaza listet derzeit nur kostenlose und eigene Ersteinträge. Sie können jetzt einen kostenlosen Beitrag einreichen; die unten beschriebene Umsatzbeteiligung für Creator gilt ab dem Zeitpunkt, zu dem wir kostenpflichtige Einreichungen öffnen, und wir werden dies vorher ankündigen."
        },
        {
          "type": "p",
          "text": "Sie können Beiträge zum Skill- oder Plugin-Plaza einreichen. Mit der Einreichung versichern und gewährleisten Sie, dass der Inhalt von Ihnen stammt oder vollständig an Sie lizenziert ist, dass er keine geistigen Eigentumsrechte, Geschäftsgeheimnisse oder sonstigen Rechte Dritter verletzt und dass er keinen bösartigen Code enthält."
        },
        {
          "type": "p",
          "text": "Damit wir den Plaza betreiben können, räumen Sie uns eine weltweite, nicht exklusive, unterlizenzierbare und lizenzgebührenfreie Lizenz ein, Ihre Einreichung zu speichern, zu vervielfältigen, anzuzeigen und zu verbreiten, sie zur Installation und Aktualisierung verfügbar zu machen und sie im für die Bewerbung des Dienstes angemessenen Umfang zu zitieren und darzustellen. Die Lizenz endet, wenn Ihr Inhalt aus dem Plaza entfernt wird, ohne bestehende, bereits verbreitete Kopien zu berühren."
        },
        {
          "type": "p",
          "text": "Wir können Einreichungen prüfen und Inhalte, die eine Verletzung vermuten lassen, bösartigen Code enthalten, nicht veröffentlichungsreif sind oder gegen Gesetze oder diese Bedingungen verstoßen, ablehnen oder entfernen. Die Prüfung ist keine Empfehlung oder Zusicherung bezüglich Qualität, Sicherheit oder Rechtmäßigkeit."
        },
        {
          "type": "callout",
          "text": "**Beurteilen Sie Inhalte Dritter selbst.** Von der Community beigesteuerte Skills und Plugins stammen nicht von uns, und wir übernehmen keine Gewähr für deren Funktion, Richtigkeit oder Sicherheit. Verluste aus deren Nutzung sind vom Beitragenden zu verantworten."
        },
        {
          "type": "p",
          "text": "Sobald kostenpflichtige Einreichungen geöffnet sind: Beim Verkauf eines kostenpflichtigen Eintrags erhält der Creator sofort 70 % des Transaktionswerts als Credits (die Plattform behält 30 %). Die Gutschrift erfolgt im Moment des Verkaufs — kein Antrag, kein Warten auf manuelle Abrechnung. Durch Einlösecodes gewährte Ansprüche sind plattformfinanzierte Aktionen und erzeugen keine Creator-Beteiligung."
        },
        {
          "type": "callout",
          "text": "**Creator-Einnahmen werden in Credits abgerechnet. Sie können nicht in Bargeld umgewandelt oder ausgezahlt werden.** Credits können für Plaza-Angebote, Funktion Freischaltungen und Plattform-KI ausgegeben werden und sind ab Gutschrift 24 Monate gültig. Berücksichtigen Sie dies bei der Preisgestaltung Ihrer Einreichung; ist diese Abrechnungsmethode für Sie nicht akzeptabel, reichen Sie bitte keine kostenpflichtigen Einträge ein."
        },
        {
          "type": "p",
          "text": "Sie sind für Ihre eigene Steuersituation bei allem, was Sie über den Plaza verdienen, selbst verantwortlich. Wir behalten keine Steuern ein und stellen keine Steuerbescheinigungen für Sie aus."
        }
      ]
    },
    {
      "id": "payment",
      "title": "7. Credits: Zahlung, Ausgabe, Steuern und Kündigung",
      "blocks": [
        {
          "type": "p",
          "text": "Credits sind die einheitliche Verrechnungseinheit im gesamten Dienst. Durch Aufladen erhalten Sie Credits, die unmittelbar für Plattform-KI, den Kauf von Skills und Plugins sowie die Freischaltung von Funktionen verwendet werden – es gibt keinen gesonderten Schritt der „Zuteilung“. Zahlungen auf der internationalen Website erhalten wir über Stripe; maßgeblich sind der Betrag und die Beschreibung, die an der Kasse angezeigt werden. Käufe innerhalb der mobilen App werden vom App-Store und seinem registrierten Entwickler oder Verkäufer abgewickelt: Beijing Jingwei Zi Yi Technology Co Ltd im App Store und Zhen Shan Mei Grace Legacy Limited (ein Unternehmen aus Hongkong) bei Google Play. Sie können die Erstattung dieser Käufe über das Verfahren des Stores beantragen; Ihre Rechte aus diesen Nutzungsbedingungen oder aus dem Gesetz bleiben davon unberührt."
        },
        {
          "type": "p",
          "text": "Credits fallen in zwei Klassen mit unterschiedlichen Rechten:"
        },
        {
          "type": "table",
          "head": [
            "Klasse",
            "Quelle",
            "Ablauf",
            "Erstattungsfähig"
          ],
          "rows": [
            [
              "Aufgeladene Credits",
              "Ihre eigene Aufladung",
              "Nie ablaufend",
              "Erstattbar bei Kontoschließung"
            ],
            [
              "Gewährte Credits",
              "Creator-Einnahmen, Geschenke, Einlösecodes",
              "24 Monate ab Gutschrift",
              "Nicht auszahlbar oder erstattungsfähig"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**Bei der Registrierung geschenkte Credits können nur für nutzungsabhängig berechnete Dienste verwendet werden**, etwa die AI der Plattform, die Rechtsrecherche, Sprachtranskription und Texterkennung. Skills, Plugins oder Funktionsfreischaltungen lassen sich damit nicht kaufen. Vor dem {__T_FREE_CREDIT_RULE_DATE__} gewährte Credits sind davon nicht betroffen."
        },
        {
          "type": "callout",
          "text": "**Ausgaben werden zuerst von den gewährten Credits abgezogen, und innerhalb jeder Klasse zuerst von den frühest ablaufenden.** Diese Reihenfolge ist zu Ihrem Vorteil: Der saldo, der ablaufen würde, wird zuerst verbraucht. Ihre Kontoseite zeigt beide Guthaben und das nächste Ablaufdatum. Beim Kauf von Skills, Plugins oder Funktionsfreischaltungen werden die bei der Registrierung geschenkten Credits nicht verwendet, ausgenommen vor dem {__T_FREE_CREDIT_RULE_DATE__} gewährte Credits."
        },
        {
          "type": "p",
          "text": "Credits sind ein Buchhaltungsnachweis über gezahltes Entgelt. Sie sind keine Prepaid-Karte oder eine Form von elektronischem Geld: Sie verzinsen sich nicht, können nicht auf andere Personen übertragen werden und können nirgendwo außerhalb des Dienstes auf dieser Website verwendet werden."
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
          "text": "Soweit eine Open-Source-Lizenz nichts anderes bestimmt, liegen die Rechte des geistigen Eigentums am Dienst und an seiner Software, seinen Schnittstellen, seiner Dokumentation, seinen Marken und Logos bei Beijing Gongfu oder anderen Rechteinhabern und werden von uns mit Erlaubnis genutzt. Die Domain workdeck.ai ist auf Beijing Gongfu registriert. „AI WorkDeck“ und sein Logo dürfen ohne schriftliche Erlaubnis des Rechteinhabers nicht in einer Weise verwendet werden, die geeignet ist, Verwechslungen hervorzurufen."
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
          "text": "Die Desktop-Anwendung läuft auf Ihrem eigenen Rechner und hängt von ihm ab. Außer wenn Sie sich für die Nutzung der Cloud-Backup-Funktion entscheiden, sichern wir Ihre lokalen Dokumente und Ihren Arbeitsverlauf nicht – dafür müssen Sie selbst sorgen."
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
          "text": "This clause applies only to losses actually caused by your breach, and only so far as the law that applies to you allows. If you are a consumer, it does not extend beyond the liability you would have at law in any event."
        }
      ]
    },
    {
      "id": "termination",
      "title": "14. Termination",
      "blocks": [
        {
          "type": "p",
          "text": "You may stop using the Service and close your account at any time from your account page. We will then handle your personal information as set out in the Privacy Policy, and your account keys stop working immediately. Unspent topped-up Credits can be refunded under clause 7."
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
          "text": "Diese Nutzungsbedingungen – ihr Zustandekommen, ihre Wirksamkeit, Auslegung, Erfüllung und jede Streitigkeit über sie – unterliegen dem Recht der Sonderverwaltungsregion Hongkong."
        },
        {
          "type": "p",
          "text": "Bevor Sie ein förmliches Verfahren einleiten, schreiben Sie bitte an {__T_E_contactEmail__} und schildern Sie das Problem. Die meisten Angelegenheiten lassen sich auf diesem Weg klären, und wir verpflichten uns, innerhalb von 30 Tagen inhaltlich zu antworten."
        },
        {
          "type": "callout",
          "text": "**Jede Streitigkeit, die sich aus oder im Zusammenhang mit diesen Nutzungsbedingungen ergibt, wird an ein Schiedsverfahren verwiesen und durch dieses endgültig entschieden, das vom Hong Kong International Arbitration Centre (HKIAC) nach dessen zum Zeitpunkt der Einreichung der Schiedsanzeige geltenden Regeln administriert wird. Der Sitz des Schiedsverfahrens ist Hongkong, das Schiedsgericht besteht aus einem Einzelschiedsrichter, und die Verfahrenssprache ist Englisch. Der Schiedsspruch ist endgültig und für beide Parteien bindend.**"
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
          "text": "Bei Fragen zu diesen Nutzungsbedingungen schreiben Sie an {__T_E_contactEmail__}."
        }
      ]
    }
  ]
});
export default legalDoc;
