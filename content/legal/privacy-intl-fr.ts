// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/fr.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'fr');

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
  "summaryLead": "Par défaut, les documents, projets et l’historique de travail de l’application de bureau restent sur votre propre machine ; du contenu n’en sort que lorsque vous choisissez d’utiliser des fonctionnalités en ligne telles que l’IA ou le complément Office/WPS. Nous n’utilisons pas votre contenu pour entraîner des modèles et nous ne vendons pas de données personnelles.",
  "intro": "La présente politique explique comment {__T_E_nameEn__} collecte, utilise, conserve et communique les données personnelles lorsque vous utilisez www.workdeck.ai et l’application de bureau AI WorkDeck, et quels sont vos droits. Nous vous suggérons de la lire en entier ; si vous ne voulez que l’essentiel, le résumé ci-dessous le présente.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**L’application de bureau stocke les données localement par défaut.** Lorsque vous utilisez des fonctionnalités en ligne, le contenu dont elles ont besoin est envoyé au serveur ou au prestataire concerné ; voir la clause 6. Nous n’utilisons pas votre contenu pour entraîner des modèles.",
    "**Cookies.** Le site n’utilise des cookies que pour maintenir votre connexion et pour mémoriser votre site et votre langue. Il n’y a aucun cookie de mesure d’audience ni de publicité ; voir la clause 4.",
    "**Statistiques d’utilisation de l’application de bureau** : le site international n’accepte pas actuellement les statistiques d’utilisation de l’application de bureau. Une future version vous demandera d’abord votre accord et ne les enverra que si vous y consentez.",
    "**Vos données peuvent être traitées en dehors du pays dans lequel vous vous trouvez**, notamment à Singapour, aux États-Unis et en Chine continentale ; voir les clauses 6 et 7.",
    "**Vous pouvez supprimer votre compte vous-même** depuis la page de votre compte. Nous supprimons ou anonymisons vos données dans un délai de 30 jours, à l’exception des enregistrements de transactions que la loi nous oblige à conserver et des copies présentes dans les sauvegardes — voir la clause 8.",
    "**Vos droits** — accès, rectification, effacement, portabilité, limitation, opposition, retrait du consentement — sont exposés à la clause 10. Écrivez à {__T_E_contactEmail__} ; nous répondons dans un délai d’un mois. Vous pouvez également introduire une réclamation auprès de l’autorité de protection des données de votre lieu de résidence.",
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
          "text": "Pour toute question relative à la vie privée ou à la protection des données — y compris l’exercice de vos droits — écrivez à {__T_E_contactEmail__}. Cette adresse parvient à la personne responsable de la protection des données."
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
          "text": "À compter de la date d’entrée en vigueur de la présente politique, nous sommes le responsable du traitement pour le site international. Avant cette date, il s’agissait de Beijing Gongfu. Nous continuons de traiter, conformément à la présente politique, les données de compte, de transaction et de contenu collectées avant cette date. Vos droits ne sont pas affectés."
        },
        {
          "type": "p",
          "text": "This policy exists in English and Chinese. In the event of any discrepancy, the English version prevails."
        }
      ]
    },
    {
      "id": "collect",
      "title": "2. Ce que nous collectons, pourquoi, et sur quelle base légale",
      "blocks": [
        {
          "type": "p",
          "text": "Nous appliquons une approche de collecte \"strictement nécessaire\". Le tableau présente chaque catégorie de données personnelles, leur utilisation, ainsi que la base légale sur laquelle nous nous appuyons au titre du RGPD et des lois équivalentes."
        },
        {
          "type": "table",
          "head": [
            "Contexte",
            "Données",
            "Finalité",
            "Base légale"
          ],
          "rows": [
            [
              "Inscription",
              "Nom d'utilisateur, adresse e-mail, mot de passe, nom affiché, biographie (facultative)",
              "Créer et identifier votre compte, récupération de compte, profil public",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Maintien de la connexion",
              "Jeton de session (dans le cookie awd_session)",
              "Maintenir votre session",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Stockage des mots de passe",
              "Empreinte scrypt salée uniquement",
              "Vérifier votre mot de passe",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Paiements",
              "Numéro de commande, identifiant de paiement Stripe, montant, devise, statut fiscal, pays, statut du paiement, horodatages",
              "Encaisser les paiements, calculer la taxe, effectuer le rapprochement, traiter les remboursements et les rétrofacturations",
              "Contrat (art. 6(1)(b)) + obligation légale relative aux registres fiscaux et comptables (art. 6(1)(c))"
            ],
            [
              "Portefeuille et transactions",
              "Solde, écritures de registre, achats, droits acquis, revenus des créateurs",
              "Comptabilité, vérification des droits, règlement",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Authenticate the desktop application and Office add-ins",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "AI credit",
              "Runtime key issued by the upstream model provider (stored encrypted), quota limit and usage totals",
              "Provision and meter your AI credit",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Plaza submissions",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Utilisation de l’IA, envois, partage ou sauvegarde",
              "Le contenu que vous soumettez et le contexte dont la fonctionnalité a besoin",
              "Fournir la fonctionnalité que vous utilisez",
              "Pour les données vous concernant, exécution d’un contrat (art. 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Statistiques d’utilisation de l’application de bureau",
              "Identifiant d’installation aléatoire, date, version de l’application et plateforme ; nombres d’utilisations par fonctionnalité et par fournisseur d’IA, modèle, outil, Skill et type de dossier ; consommation de tokens, coût et minutes d’activité. Les événements détaillés doivent être activés séparément",
              "Measure activity and feature use, diagnose crashes",
              "Votre consentement (art. 6(1)(a)). Le site international ne les accepte pas tant qu’une nouvelle version de l’application de bureau n’a pas demandé votre consentement ; une fois celui-ci donné, vous pouvez les désactiver à tout moment"
            ],
            [
              "Server logs",
              "Adresse IP, heure d’accès, URL de la requête (qui peut contenir un nom d’utilisateur, un identifiant d’appareil, un identifiant de conversation ou un numéro de commande), code d’état, taille de la réponse, page de provenance et informations sur le navigateur",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Synchronisation du coffre de l'équipe/du cabinet (Team Vault)",
              "Notes Markdown, pièces jointes et noms de fichiers/dossiers que les membres placent dans le coffre de l'équipe ou du cabinet ; identifiant de compte de l'auteur et date de chaque révision ; verrous de dossiers",
              "Synchroniser le coffre entre les membres, conserver l'historique des versions et permettre la restauration, appliquer les verrous de dossiers",
              "Exécution d'un contrat (art. 6(1)(b))"
            ],
            [
              "Tableau de charge de l'équipe (facultatif)",
              "Par membre et par jour : minutes d'activité, lancements de l'application, échanges IA, appels d'outils IA, nombre de modifications par l'IA et manuelles, projets créés, tâches non attribuées ; par projet : minutes, échanges IA et modifications, avec le nom du projet seulement si l'équipe partage les noms de projets (sinon un code anonyme)",
              "Afficher un tableau de charge aux responsables de l'équipe et du cabinet",
              "Exécution d'un contrat (art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**À propos des statistiques d’utilisation :** à compter de la date d’entrée en vigueur de la présente politique, le site international n’accepte pas les statistiques d’utilisation de l’application de bureau et rejette toutes celles qu’il reçoit ; le tableau ci-dessus indique ce qu’enregistrent les journaux du serveur. Une future version de l’application de bureau expliquera d’abord que nous recevons ces statistiques et pourquoi, et vous demandera si vous souhaitez les activer. Une fois activées, vous pouvez les désactiver à tout moment dans les paramètres ; rien d’autre ne change dans le produit. Nous n’acceptons pas les statistiques accumulées avant que vous ne fassiez ce choix. Les statistiques utilisent un identifiant d’installation aléatoire, ne sont pas liées à votre compte et ne contiennent aucun contenu de document."
        },
        {
          "type": "p",
          "text": "Lorsque nous nous fondons sur des intérêts légitimes, le traitement est limité à la sécurité et au diagnostic des pannes, et vous pouvez vous y opposer à tout moment au titre de la clause 10."
        },
        {
          "type": "p",
          "text": "Vous devez fournir les données nécessaires à la création et au fonctionnement d’un compte. Les données nécessaires aux autres fonctionnalités ne sont requises que lorsque vous les utilisez. Tout ce qui repose sur le consentement est facultatif."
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
            "Vos documents, fichiers d’affaires ou fichiers de projet et leur contenu — ils restent par défaut sur votre appareil, à l’exception de ce que vous envoyez lorsque vous utilisez des fonctionnalités en ligne ;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Les identifiants officiels, les numéros de carte de paiement (Stripe les traite et nous ne les voyons jamais), la localisation, les contacts, les journaux d’appels, les messages ou les photothèques (hormis les fichiers que vous choisissez de téléverser) ;",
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
          "text": "Le site dépose les cookies suivants. Vous pouvez les bloquer ou les supprimer dans votre navigateur :"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Finalité",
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
              "Mémorise le site que vous choisissez",
              "SameSite=Lax",
              "1 an"
            ],
            [
              "awd_lang",
              "Mémorise la langue que vous choisissez",
              "SameSite=Lax",
              "1 an"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Le site conserve également, dans le stockage local de votre navigateur, un brouillon de Skill inachevé et une indication que vous avez installé l’application de bureau. Les pages comportant une vérification humaine envoient à Cloudflare votre adresse IP et des signaux relatifs à votre navigateur et à votre appareil, à des fins de vérification et pour améliorer sa détection des robots."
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
            "Amélioration du produit : des données agrégées issues des statistiques d’utilisation, montrant quelles fonctionnalités sont utilisées et à quel endroit les personnes abandonnent ;",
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
          "text": "Nous ne communiquons pas vos données personnelles à des tiers, sauf dans les cas suivants."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Données",
            "Finalité",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "États-Unis et autres lieux publiés par Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Les données conservées sur les serveurs du site international et dans ses sauvegardes",
              "Détient les comptes des serveurs et du stockage de sauvegarde",
              "Chine continentale ; les données sont stockées à Singapour"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "Fichiers relayés par les envois depuis le téléphone",
              "Détient le compte de stockage des envois depuis le téléphone",
              "Hong Kong ; fichiers stockés à Singapour"
            ],
            [
              "OpenRouter, Inc. et le fournisseur d’inférence du modèle que vous sélectionnez",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "États-Unis ; le fournisseur d’inférence dépend du modèle"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Données stockées dans le site web, les bases de données, les sauvegardes et les fichiers téléversés",
              "Hébergement et stockage",
              "Singapore"
            ],
            [
              "Resend",
              "Adresse e-mail et message",
              "Envoyer les codes et les notifications",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Adresse e-mail et code",
              "Envoyer les codes aux boîtes e-mail de Chine continentale",
              "Chine continentale"
            ],
            [
              "Cloudflare",
              "Adresse IP, signaux du navigateur et de l’appareil",
              "Vérification humaine",
              "États-Unis et son réseau mondial"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Termes de recherche lorsque vous utilisez la recherche",
              "Recherche sur le web, sur les entreprises, sur les valeurs mobilières et juridique",
              "Chine continentale"
            ],
            [
              "Alibaba Cloud OCR et Tingwu",
              "Images ou enregistrements que vous soumettez",
              "Reconnaissance de texte, transcription",
              "Chine continentale"
            ],
            [
              "L’App Store et son vendeur enregistré, Beijing Jingwei Zi Yi Technology Co Ltd ; Google Play et son développeur enregistré, Zhen Shan Mei Grace Legacy Limited",
              "Relevés de vos achats en boutique",
              "Traiter les achats en boutique",
              "États-Unis, Chine continentale, Hong Kong"
            ],
            [
              "Boîte de réception des retours",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapour ; Chine continentale pour les versions antérieures à 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**La destination réelle du contenu IA mérite une précision.** La connexion directe depuis l’application de bureau décrite ci-dessous ne s’applique pas au complément Office/WPS, qui emprunte la voie hébergée exposée dans la présente clause. Lorsque vous utilisez le canal IA de la plateforme dans l’application de bureau, votre contenu va **directement** de votre machine à OpenRouter et ne passe jamais par nos serveurs — nous ne faisons qu’émettre la clé de quota et ne pouvons pas voir vos conversations. Lorsque vous utilisez la « rédaction de Skills assistée par IA » du site web, les instructions que vous saisissez sont relayées à OpenRouter par notre serveur. Le contenu peut être traité en dehors du pays dans lequel vous vous trouvez. Lorsque le site international émet votre clé d’IA de plateforme et la liste des modèles, il recherche votre pays ou région à partir de votre adresse IP dans une base de données conservée sur notre propre serveur, afin de déterminer quels modèles sont disponibles dans votre région ; cette recherche n’est envoyée à aucun tiers, ni votre adresse IP ni le résultat ne sont stockés, et le code est mis en cache uniquement sur votre appareil pendant 24 heures au maximum."
        },
        {
          "type": "p",
          "text": "**Vérification des mises à jour de l’application.** Une fois un site choisi, l’application de bureau télécharge périodiquement un manifeste de mise à jour signé et, lorsqu’une version plus récente existe, le paquet de mise à jour ou le programme d’installation correspondant. Tout ce qui est téléchargé est vérifié avant utilisation au moyen de la clé publique intégrée à l’application et des empreintes figurant dans le manifeste. Ces requêtes ne font que récupérer des fichiers ; aucune donnée de document, de projet ou de compte n’est téléversée, et le serveur reçoit votre adresse IP, l’heure de la requête et l’URL de la requête. Hôtes utilisés : la source de mise à jour www.aiworkdeck.com (exploitée par Beijing Gongfu, chemin /update/desktop/) et les téléchargements GitHub Release sur github.com (GitHub redirige vers son propre hôte de stockage de fichiers pour servir le fichier). Le site chinois essaie d’abord cette source de mise à jour, puis GitHub ; le site international essaie d’abord GitHub et, **si GitHub est inaccessible (par exemple sur un réseau de Chine continentale), se rabat sur cette source de mise à jour**, qui sert les mêmes fichiers signés. Les builds propres utilisent uniquement la source de mise à jour inscrite dans le programme d’installation, et les instances isolées (par exemple avec AWD_HOME défini) ne recherchent pas de mises à jour."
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
          "text": "Les retours sur le produit sont entièrement facultatifs. N’y incluez pas de documents de clients, de détails d’affaires ni d’informations confidentielles."
        },
        {
          "type": "p",
          "text": "L’application de bureau peut utiliser à la place votre propre fournisseur de modèles ou un modèle local ; le contenu IA ne passe alors pas par OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Conservation des documents et des conversations du complément.** Le corps des documents inclus directement dans les requêtes et les arguments et résultats bruts des outils sont utilisés pour le tour en cours et dans des caches temporaires en mémoire ; ils ne sont pas stockés dans la file des requêtes ni dans l’historique des conversations. Le complément ne crée pas automatiquement de résumés durables des conversations. Le corps des entrées en file d’attente expire au bout de 30 minutes au maximum et peut être évincé plus tôt ou perdu lors d’un redémarrage ; un nouveau téléversement est alors nécessaire. Les messages des utilisateurs, les réponses de l’IA et le raisonnement restent dans l’historique des conversations **jusqu’à ce que l’utilisateur supprime la conversation, sans expiration automatique distincte**. Cela inclut le texte de document collé par l’utilisateur ou cité par l’IA. La suppression d’une conversation supprime également les requêtes en file d’attente et les résumés dérivés et vide les caches de documents ; les enregistrements d’utilisation à des fins de facturation sont conservés. Les copies déjà répliquées dans un projet de l’application de bureau suivent les règles de ce projet et ne sont pas effacées à distance par la suppression de la conversation dans le cloud. Les versions antérieures stockaient le corps des documents inclus directement dans les requêtes dans la file d’attente, et des extraits et résumés des outils dans le stockage des conversations. Les sauvegardes d’exploitation et les éléments déjà envoyés à des tiers constituent des cas distincts ; la présente n’est pas une promesse d’effacement rétroactif de toutes les copies."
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
              "Statistiques d’utilisation",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "Six mois civils"
            ],
            [
              "Synchronisation du coffre de l'équipe/du cabinet (Team Vault)",
              "Conservé tant que l'équipe ou le cabinet existe ; les fichiers supprimés et les versions antérieures sont conservés dans l'historique afin de pouvoir être restaurés ; le contenu rédigé par un membre reste dans le coffre de l'équipe après son départ. Contactez-nous pour supprimer l'intégralité du coffre d'une équipe ou d'un cabinet. Le contenu du coffre n'est envoyé aux modèles d'IA que lorsqu'un membre utilise une fonction d'IA qui le lit (par exemple la mémoire d'équipe dans le chat IA) ; nous ne l'utilisons pas pour entraîner des modèles"
            ],
            [
              "Tableau de charge de l'équipe (facultatif)",
              "Rien n'est accepté tant qu'un administrateur du cabinet (pour une équipe hors cabinet : un administrateur de l'équipe) n'a pas activé le tableau ; une fois activé, les postes peuvent envoyer jusqu'aux 30 derniers jours. Le désactiver masque les données sans les supprimer. Conservé tant que l'équipe existe ; une équipe qui rejoint un autre cabinet emporte son historique, que les administrateurs de l'équipe principale de ce cabinet peuvent alors voir. Lorsqu'un membre supprime son compte, ses données sont immédiatement anonymisées et l'équipe ne conserve que des totaux anonymes ; vous pouvez aussi nous demander de les supprimer"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Lors de la suppression.** Vous pouvez fermer votre compte vous-même depuis la page de votre compte. Dans un délai de 30 jours, nous supprimons votre profil, vos identifiants de connexion, les empreintes de vos clés de compte et les données de session, et nous anonymisons tout le reste qui n’est pas couvert par la règle de conservation ci-dessus. Hormis les journaux du serveur et les copies de sauvegarde, qui relèvent du tableau ci-dessus et du paragraphe suivant, ce qui subsiste est l’enregistrement financier : les lignes de commandes et du grand livre, réduites à l’identifiant de transaction, au montant, aux données fiscales et aux dates nécessaires pour satisfaire au droit fiscal et au droit des sociétés. Nous ne sommes pas autorisés à supprimer ce sous-ensemble sur demande, et aucun prestataire dans cette situation ne peut honnêtement promettre le contraire."
        },
        {
          "type": "p",
          "text": "**Historique des projets dans la sauvegarde cloud.** La désactivation de l’historique des versions d’un projet (suppression de son historique) ou la suppression du projet supprime également les copies de l’historique de ce projet dans la sauvegarde cloud (en cas d’absence de connexion, lors de la prochaine connexion) ; les copies présentes dans les sauvegardes du serveur sont traitées au paragraphe suivant."
        },
        {
          "type": "p",
          "text": "**Copies dans les sauvegardes.** Les copies présentes dans les sauvegardes ne disparaissent pas immédiatement lorsque vous supprimez du contenu ou fermez votre compte. Les sauvegardes courantes dans le stockage de sauvegarde sont supprimées selon une règle d’expiration de 21 jours, les anciennes versions étant conservées 7 jours de plus, et les sauvegardes courantes sur le serveur sont remplacées à leur tour par de nouvelles."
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
          "text": "Comment les exercer : modifiez vos informations, révoquez des clés de compte et fermez votre compte depuis la page de votre compte ; désactivez les statistiques d’utilisation dans les paramètres de l’application de bureau. Pour toute autre demande, écrivez à {__T_E_contactEmail__} en précisant de quel compte il s’agit et ce que vous souhaitez. Nous pouvons vous demander de vérifier votre identité, et nous ne demanderons pas plus de données d’identification que nécessaire à cette fin."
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
          "text": "Un parent ou tuteur qui a connaissance d’un tel cas peut nous contacter à {__T_E_contactEmail__} et nous agirons sans délai."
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
          "text": "Pour toute question, demande ou réclamation concernant la présente politique ou notre traitement de vos données personnelles, écrivez à {__T_E_contactEmail__}. Nous répondons dans un délai d’un mois."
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
