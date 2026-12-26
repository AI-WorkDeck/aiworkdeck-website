// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/it.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'it');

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
  "summaryLead": "Per impostazione predefinita, documenti, progetti e cronologia del lavoro dell’applicazione desktop restano sul tuo computer; i contenuti ne escono solo quando scegli di usare funzionalità online come l’IA o il componente aggiuntivo Office/WPS. Non usiamo i tuoi contenuti per addestrare modelli e non vendiamo dati personali.",
  "intro": "La presente informativa spiega come {__T_E_nameEn__} raccoglie, utilizza, conserva e comunica i dati personali quando usi www.workdeck.ai e l’applicazione desktop AI WorkDeck, e quali diritti hai. Ti consigliamo di leggerla per intero; se ti interessa solo l’essenziale, lo trovi nel riepilogo qui sotto.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**L’applicazione desktop archivia i dati in locale per impostazione predefinita.** Quando usi funzionalità online, i contenuti di cui hanno bisogno vengono inviati al server o al fornitore pertinente; vedi la clausola 6. Non usiamo i tuoi contenuti per addestrare modelli.",
    "**Cookie.** Il sito usa i cookie solo per mantenere attivo il tuo accesso e per ricordare il sito e la lingua scelti. Non ci sono cookie di analisi o pubblicitari; vedi la clausola 4.",
    "**Statistiche di utilizzo dell’applicazione desktop**: il sito internazionale attualmente non accetta statistiche di utilizzo dall’applicazione desktop. Una versione futura te lo chiederà prima e le invierà solo se acconsenti.",
    "**I tuoi dati possono essere trattati al di fuori del Paese in cui ti trovi**, anche a Singapore, negli Stati Uniti e nella Cina continentale; vedi le clausole 6 e 7.",
    "**Puoi eliminare tu stesso il tuo account** dalla pagina del tuo account. Eliminiamo o anonimizziamo i tuoi dati entro 30 giorni, ad eccezione delle registrazioni delle transazioni che siamo obbligati per legge a conservare e delle copie nei backup — vedi la clausola 8.",
    "**I tuoi diritti** — accesso, rettifica, cancellazione, portabilità, limitazione, opposizione, revoca del consenso — sono illustrati nella clausola 10. Scrivi a {__T_E_contactEmail__}; rispondiamo entro un mese. Puoi anche presentare reclamo all’autorità per la protezione dei dati del luogo in cui risiedi.",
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
          "text": "Per qualsiasi questione relativa alla privacy o alla protezione dei dati — compreso l’esercizio dei tuoi diritti — scrivi a {__T_E_contactEmail__}. Tale indirizzo raggiunge la persona responsabile della protezione dei dati."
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
          "text": "Dalla data di entrata in vigore della presente informativa, siamo il titolare del trattamento per il sito internazionale. Prima di tale data lo era Beijing Gongfu. Continuiamo a trattare ai sensi della presente informativa i dati dell’account, delle transazioni e dei contenuti raccolti prima di allora. I tuoi diritti restano invariati."
        },
        {
          "type": "p",
          "text": "This policy exists in English and Chinese. In the event of any discrepancy, the English version prevails."
        }
      ]
    },
    {
      "id": "collect",
      "title": "2. Cosa raccogliamo, perché e su quale base giuridica",
      "blocks": [
        {
          "type": "p",
          "text": "Raccogliamo i dati secondo il principio della \"minimizzazione\", ossia solo lo stretto necessario. La tabella riporta ogni categoria di dati personali, le finalità del loro utilizzo e la base giuridica su cui ci fondiamo ai sensi del GDPR e delle norme equivalenti."
        },
        {
          "type": "table",
          "head": [
            "Contesto",
            "Dati",
            "Finalità",
            "Base giuridica"
          ],
          "rows": [
            [
              "Registrazione",
              "Nome utente, email, password, nome visualizzato, biografia (facoltativa)",
              "Creazione e identificazione del tuo account, recupero dell'account, profilo pubblico",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Permanenza della sessione attiva",
              "Token di sessione (nel cookie awd_session)",
              "Mantenere attiva la tua sessione",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Archiviazione della password",
              "Solo hash scrypt con salt",
              "Verificare la tua password",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Pagamenti",
              "Numero d'ordine, identificatore di pagamento Stripe, importo, valuta, stato fiscale, paese, stato del pagamento, timestamp",
              "Ricevere pagamenti, calcolare le imposte, riconciliare, gestire rimborsi e chargeback",
              "Contratto (Art. 6(1)(b)) + obbligo legale per gli adempimenti fiscali e contabili (Art. 6(1)(c))"
            ],
            [
              "Wallet e transazioni",
              "Saldo, movimenti del registro, acquisti, diritti acquisiti, guadagni dei creator",
              "Contabilità, verifica dei diritti, liquidazione",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Chiavi dell'account",
              "Solo hash SHA-256 e prefisso; nessun testo in chiaro conservato",
              "Autenticare l'applicazione desktop e i componenti aggiuntivi di Office",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Credit AI",
              "Chiave di runtime rilasciata dal fornitore del modello upstream (memorizzata in forma cifrata), limite di quota e totali di utilizzo",
              "Fornire e misurare i tuoi credit AI",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Invii su Plaza",
              "La Skill o il plugin che invii e la tua identità di autore",
              "Revisione, pubblicazione, distribuzione, liquidazione",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Uso dell’IA, caricamenti, condivisione o backup",
              "I contenuti che invii e il contesto necessario alla funzionalità",
              "Fornire la funzionalità che usi",
              "Per i dati che ti riguardano, esecuzione di un contratto (art. 6(1)(b))"
            ],
            [
              "Feedback sul prodotto",
              "Il testo che scrivi, qualsiasi file o screenshot allegato, la versione dell'app e un identificatore di installazione",
              "Diagnosticare il problema, risolverlo e risponderti",
              "Il tuo consenso, dato scegliendo di inviarlo (art. 6, par. 1, lett. a)"
            ],
            [
              "Statistiche di utilizzo dell’applicazione desktop",
              "Identificatore casuale dell’installazione, data, versione dell’app e piattaforma; conteggi di utilizzo per funzionalità e per fornitore di IA, modello, strumento, Skill e tipo di pratica; consumo di token, costo e minuti di attività. Gli eventi dettagliati devono essere attivati separatamente",
              "Misurare l'attività e l'utilizzo delle funzionalità, diagnosticare i crash",
              "Il tuo consenso (art. 6(1)(a)). Il sito internazionale non le accetta finché una nuova versione dell’applicazione desktop non avrà chiesto il tuo consenso; una volta prestato, puoi disattivarle in qualsiasi momento"
            ],
            [
              "Log del server",
              "Indirizzo IP, ora di accesso, URL della richiesta (che può contenere un nome utente, un identificatore del dispositivo, un identificatore della conversazione o un numero d’ordine), codice di stato, dimensione della risposta, pagina di provenienza e informazioni sul browser",
              "Mantenere il servizio sicuro, mitigare gli attacchi, diagnosticare i guasti",
              "Il nostro legittimo interesse nel gestire un servizio sicuro (art. 6, par. 1, lett. f)"
            ],
            [
              "Sincronizzazione dell'archivio del team/studio (Team Vault)",
              "Note Markdown, allegati e nomi di file/cartelle che i membri inseriscono nell'archivio del team o dello studio; ID account dell'autore e ora di ogni revisione; blocchi delle cartelle",
              "Sincronizzare l'archivio tra i membri del team, conservare la cronologia delle versioni e consentire il ripristino, applicare i blocchi delle cartelle",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ],
            [
              "Bacheca del carico di lavoro del team (facoltativa)",
              "Per membro e giorno: minuti di attività, avvii dell'app, turni IA, chiamate a strumenti IA, numero di modifiche IA e manuali, progetti creati, attività non assegnate; per progetto: minuti, turni IA e modifiche, con il nome del progetto solo se il team condivide i nomi dei progetti (altrimenti un codice anonimo)",
              "Mostrare una bacheca del carico di lavoro ai responsabili del team e dello studio",
              "Esecuzione di un contratto (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Informazioni sulle statistiche di utilizzo:** dalla data di entrata in vigore della presente informativa, il sito internazionale non accetta statistiche di utilizzo dall’applicazione desktop e scarta quelle che riceve; la tabella qui sopra indica cosa registrano i log del server. Una versione futura dell’applicazione desktop spiegherà prima che riceviamo queste statistiche e perché, e ti chiederà se vuoi attivarle. Una volta attivate, puoi disattivarle in qualsiasi momento nelle impostazioni; nient’altro del prodotto cambia. Non accettiamo statistiche accumulate prima che tu compia tale scelta. Le statistiche usano un identificatore casuale dell’installazione, non sono collegate al tuo account e non contengono contenuti di documenti."
        },
        {
          "type": "p",
          "text": "Quando ci basiamo sul legittimo interesse, il trattamento è limitato alla sicurezza e alla diagnosi dei guasti, e puoi opporti in qualsiasi momento ai sensi della clausola 10."
        },
        {
          "type": "p",
          "text": "Devi fornire i dati necessari per creare e gestire un account. I dati necessari per altre funzionalità sono richiesti solo quando le usi. Tutto ciò che si basa sul consenso è facoltativo."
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
            "I tuoi documenti, fascicoli o file di progetto e il loro contenuto — per impostazione predefinita restano sul tuo dispositivo, ad eccezione di ciò che invii quando usi funzionalità online;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Identificativi rilasciati da autorità pubbliche, numeri di carte di pagamento (li gestisce Stripe e noi non li vediamo mai), posizione, contatti, registri delle chiamate, messaggi o librerie di foto (salvo i file che scegli di caricare);",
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
          "text": "Il sito imposta i seguenti cookie. Puoi bloccarli o eliminarli nel tuo browser:"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Finalità",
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
              "Ricorda il sito che scegli",
              "SameSite=Lax",
              "1 anno"
            ],
            [
              "awd_lang",
              "Ricorda la lingua che scegli",
              "SameSite=Lax",
              "1 anno"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Il sito conserva inoltre nella memoria locale del tuo browser una bozza di Skill non completata e un contrassegno che indica che hai installato l’applicazione desktop. Le pagine con verifica umana inviano a Cloudflare il tuo indirizzo IP e segnali relativi al browser e al dispositivo, per la verifica e per migliorare il suo rilevamento dei bot."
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
            "Migliorare il prodotto: dati aggregati ricavati dalle statistiche di utilizzo che mostrano quali funzionalità vengono usate e in quale punto le persone abbandonano;",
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
          "text": "Non forniamo i tuoi dati personali a terzi, salvo quanto segue."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Dati",
            "Finalità",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Stati Uniti e altre sedi pubblicate da Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Dati conservati sui server del sito internazionale e nei suoi backup",
              "Detiene gli account dei server e dello storage di backup",
              "Cina continentale; i dati sono archiviati a Singapore"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "File inoltrati tramite i caricamenti dal telefono",
              "Detiene l’account di storage dei caricamenti dal telefono",
              "Hong Kong; file archiviati a Singapore"
            ],
            [
              "OpenRouter, Inc. e il fornitore di inferenza del modello che selezioni",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Stati Uniti; il fornitore di inferenza dipende dal modello"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Dati archiviati nel sito web, nei database, nei backup e nei file caricati",
              "Hosting e archiviazione",
              "Singapore"
            ],
            [
              "Resend",
              "Indirizzo e-mail e messaggio",
              "Invio di codici e avvisi",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Indirizzo e-mail e codice",
              "Invio di codici alle caselle e-mail della Cina continentale",
              "Cina continentale"
            ],
            [
              "Cloudflare",
              "Indirizzo IP, segnali del browser e del dispositivo",
              "Verifica umana",
              "Stati Uniti e la sua rete globale"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Termini di ricerca quando usi la ricerca",
              "Ricerca sul web, su società, su titoli e giuridica",
              "Cina continentale"
            ],
            [
              "Alibaba Cloud OCR e Tingwu",
              "Immagini o registrazioni che invii",
              "Riconoscimento del testo, trascrizione",
              "Cina continentale"
            ],
            [
              "L’App Store e il suo venditore registrato, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play e il suo sviluppatore registrato, Zhen Shan Mei Grace Legacy Limited",
              "Registrazioni dei tuoi acquisti nello store",
              "Gestione degli acquisti nello store",
              "Stati Uniti, Cina continentale, Hong Kong"
            ],
            [
              "Casella dei feedback",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapore; Cina continentale per le versioni precedenti alla 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Merita una precisazione dove vanno effettivamente i contenuti IA.** La connessione diretta dall’applicazione desktop descritta di seguito non si applica al componente aggiuntivo Office/WPS, che usa il percorso ospitato indicato in questa clausola. Quando usi il canale IA della piattaforma nell’applicazione desktop, i tuoi contenuti vanno **direttamente** dal tuo computer a OpenRouter e non passano mai per i nostri server — noi emettiamo soltanto la chiave di quota e non possiamo vedere le tue conversazioni. Quando usi la «stesura di Skill assistita dall’IA» del sito web, le indicazioni che digiti vengono inoltrate a OpenRouter dal nostro server. I contenuti possono essere trattati al di fuori del Paese in cui ti trovi. Quando il sito internazionale emette la tua chiave IA della piattaforma e l’elenco dei modelli, ricava il tuo Paese o la tua regione dal tuo indirizzo IP in un database conservato sul nostro server, per stabilire quali modelli sono disponibili nella tua regione; la consultazione non viene inviata ad alcun terzo, né il tuo indirizzo IP né il risultato vengono archiviati, e il codice è memorizzato nella cache solo sul tuo dispositivo per un massimo di 24 ore."
        },
        {
          "type": "p",
          "text": "**Controlli degli aggiornamenti dell’app.** Una volta scelto un sito, l’app desktop scarica periodicamente un manifesto di aggiornamento firmato e, quando esiste una versione più recente, il corrispondente pacchetto di aggiornamento o programma di installazione. Tutto ciò che viene scaricato è verificato prima dell’uso con la chiave pubblica integrata nell’app e con gli hash presenti nel manifesto. Queste richieste si limitano a prelevare file; non viene caricato alcun dato di documenti, progetti o account, e il server riceve il tuo indirizzo IP, l’ora della richiesta e l’URL della richiesta. Host utilizzati: la fonte di aggiornamento www.aiworkdeck.com (gestita da Beijing Gongfu, percorso /update/desktop/) e i download di GitHub Release su github.com (GitHub reindirizza al proprio host di archiviazione file per fornire il file). Il sito cinese prova prima tale fonte di aggiornamento e poi GitHub; il sito internazionale prova prima GitHub e, **se GitHub non è raggiungibile (ad esempio su una rete della Cina continentale), ripiega su tale fonte di aggiornamento**, che fornisce gli stessi file firmati. Le build pulite usano solo la fonte di aggiornamento impressa nel programma di installazione, e le istanze isolate (ad esempio con AWD_HOME impostato) non controllano la presenza di aggiornamenti."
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
          "text": "Il feedback sul prodotto è del tutto facoltativo. Non includervi materiale dei clienti, dettagli sui casi o informazioni riservate."
        },
        {
          "type": "p",
          "text": "L’applicazione desktop può usare invece il tuo fornitore di modelli o un modello locale; in tal caso i contenuti IA non passano per OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Conservazione di documenti e conversazioni del componente aggiuntivo.** I corpi dei documenti inclusi direttamente nelle richieste e gli argomenti e risultati grezzi degli strumenti sono usati per il turno corrente e per cache temporanee in memoria, e non vengono archiviati nella coda delle richieste né nella cronologia delle conversazioni. Il componente aggiuntivo non crea automaticamente riepiloghi durevoli delle conversazioni. I corpi degli input in coda scadono dopo un massimo di 30 minuti e possono essere rimossi prima o andare persi al riavvio; è quindi necessario un nuovo caricamento. I messaggi dell’utente, le risposte dell’IA e il ragionamento restano come cronologia della conversazione **finché l’utente non elimina la conversazione, senza una scadenza automatica separata**. Ciò include il testo di documenti incollato dall’utente o citato dall’IA. L’eliminazione della conversazione rimuove anche le richieste in coda e i riepiloghi derivati e svuota le cache dei documenti; le registrazioni di utilizzo ai fini della fatturazione restano. Le copie già replicate in un progetto desktop seguono le regole di quel progetto e non vengono cancellate a distanza eliminando la conversazione nel cloud. Le versioni precedenti archiviavano i corpi inclusi direttamente nelle richieste nella coda, ed estratti e riepiloghi degli strumenti nell’archivio delle conversazioni. I backup operativi e il materiale già inviato a terzi sono casi distinti; questa non è una promessa di cancellazione retroattiva di ogni copia."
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
              "Invii su Plaza",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "Feedback sul prodotto",
              "24 months, or until the reported issue is closed and any reply to you is sent, whichever is later; deleted on request at any time"
            ],
            [
              "Statistiche di utilizzo",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Log del server",
              "Sei mesi solari"
            ],
            [
              "Sincronizzazione dell'archivio del team/studio (Team Vault)",
              "Conservato finché esiste il team o lo studio; i file eliminati e le versioni precedenti restano nella cronologia per poter essere ripristinati; i contenuti scritti da un membro restano nell'archivio del team dopo la sua uscita. Contattaci per eliminare l'intero archivio di un team o di uno studio. I contenuti dell'archivio vengono inviati ai modelli di IA solo quando un membro usa una funzione di IA che li legge (ad esempio la memoria del team nella chat IA); non li usiamo per addestrare modelli"
            ],
            [
              "Bacheca del carico di lavoro del team (facoltativa)",
              "Non viene accettato nulla finché un amministratore dello studio (per un team fuori da uno studio: un amministratore del team) non attiva la bacheca; una volta attivata, le app desktop possono inviare fino agli ultimi 30 giorni. Disattivarla nasconde i dati ma li conserva. Conservati finché il team esiste; un team che passa a un altro studio porta con sé la propria cronologia, che gli amministratori del team principale di quello studio possono vedere. Quando un membro elimina il proprio account, i suoi dati vengono anonimizzati subito e il team conserva solo totali anonimi; puoi anche chiederci di eliminarli"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**In caso di eliminazione.** Puoi chiudere tu stesso il tuo account dalla pagina del tuo account. Entro 30 giorni eliminiamo il tuo profilo, le credenziali, gli hash delle chiavi dell’account e i dati di sessione, e anonimizziamo tutto il resto che non rientra nella regola di conservazione di cui sopra. A parte i log del server e le copie di backup, che seguono la tabella qui sopra e il paragrafo successivo, ciò che rimane è la documentazione finanziaria: le righe degli ordini e del registro contabile, ridotte all’identificativo della transazione, all’importo, ai dati fiscali e alle date necessarie per rispettare il diritto tributario e societario. Questo sottoinsieme non ci è consentito eliminarlo su richiesta, e nessun fornitore in questa posizione può onestamente promettere il contrario."
        },
        {
          "type": "p",
          "text": "**Cronologia dei progetti nel backup cloud.** Disattivare la cronologia delle versioni di un progetto (eliminandone la cronologia) o eliminare il progetto cancella anche le copie della cronologia di quel progetto dal backup cloud (se sei offline, alla connessione successiva); le copie nei backup dei server sono trattate nel paragrafo successivo."
        },
        {
          "type": "p",
          "text": "**Copie nei backup.** Le copie nei backup non scompaiono subito quando elimini contenuti o chiudi il tuo account. I backup ordinari nello storage di backup vengono eliminati secondo una regola di scadenza di 21 giorni, con le versioni precedenti conservate per altri 7 giorni, e i backup ordinari sul server vengono a loro volta sostituiti da nuovi."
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
          "text": "Come esercitarli: modifica i tuoi dati, revoca le chiavi dell’account e chiudi il tuo account dalla pagina del tuo account; disattiva le statistiche di utilizzo nelle impostazioni dell’applicazione desktop. Per qualsiasi altra richiesta, scrivi a {__T_E_contactEmail__} indicando a quale account ti riferisci e cosa desideri. Potremmo chiederti di verificare la tua identità, e non chiederemo più dati identificativi di quanto necessario a tal fine."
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
          "text": "Un genitore o tutore che venga a conoscenza di un caso del genere può contattarci a {__T_E_contactEmail__} e interverremo senza indugio."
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
          "text": "Per qualsiasi domanda, richiesta o reclamo relativo alla presente informativa o al modo in cui trattiamo i tuoi dati personali, scrivi a {__T_E_contactEmail__}. Rispondiamo entro un mese."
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
