// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/el.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'el');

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
  "summaryLead": "Τα έγγραφα, τα έργα και το ιστορικό εργασίας της εφαρμογής υπολογιστή παραμένουν από προεπιλογή στον δικό σας υπολογιστή· περιεχόμενο φεύγει από αυτόν μόνο όταν επιλέγετε να χρησιμοποιήσετε διαδικτυακές λειτουργίες, όπως το AI ή το πρόσθετο Office/WPS. Δεν χρησιμοποιούμε το περιεχόμενό σας για την εκπαίδευση μοντέλων και δεν πωλούμε δεδομένα προσωπικού χαρακτήρα.",
  "intro": "Η παρούσα πολιτική εξηγεί πώς η {__T_E_nameEn__} συλλέγει, χρησιμοποιεί, αποθηκεύει και γνωστοποιεί δεδομένα προσωπικού χαρακτήρα όταν χρησιμοποιείτε το www.workdeck.ai και την εφαρμογή υπολογιστή AI WorkDeck, καθώς και ποια δικαιώματα έχετε. Σας προτείνουμε να τη διαβάσετε ολόκληρη· αν θέλετε μόνο την ουσία, την καλύπτει η παρακάτω σύνοψη.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**Η εφαρμογή υπολογιστή αποθηκεύει τα δεδομένα τοπικά από προεπιλογή.** Όταν χρησιμοποιείτε διαδικτυακές λειτουργίες, το περιεχόμενο που χρειάζονται αποστέλλεται στον σχετικό διακομιστή ή πάροχο· βλ. τη ρήτρα 6. Δεν χρησιμοποιούμε το περιεχόμενό σας για την εκπαίδευση μοντέλων.",
    "**Cookies.** Ο ιστότοπος χρησιμοποιεί cookies μόνο για να παραμένετε συνδεδεμένοι και για να θυμάται τον ιστότοπο και τη γλώσσα σας. Δεν υπάρχουν cookies ανάλυσης ή διαφήμισης· βλ. τη ρήτρα 4.",
    "**Στατιστικά χρήσης της εφαρμογής υπολογιστή**: ο διεθνής ιστότοπος δεν δέχεται προς το παρόν στατιστικά χρήσης από την εφαρμογή υπολογιστή. Μια μελλοντική έκδοση θα σας ρωτήσει πρώτα και θα τα στέλνει μόνο αν συμφωνήσετε.",
    "**Τα δεδομένα σας μπορεί να υποβάλλονται σε επεξεργασία εκτός της χώρας στην οποία βρίσκεστε**, μεταξύ άλλων στη Σιγκαπούρη, στις Ηνωμένες Πολιτείες και στην ηπειρωτική Κίνα· βλ. τις ρήτρες 6 και 7.",
    "**Μπορείτε να διαγράψετε οι ίδιοι τον λογαριασμό σας** από τη σελίδα του λογαριασμού σας. Διαγράφουμε ή ανωνυμοποιούμε τα δεδομένα σας εντός 30 ημερών, εκτός από τα αρχεία συναλλαγών που υποχρεούμαστε εκ του νόμου να διατηρούμε και τα αντίγραφα σε αντίγραφα ασφαλείας — βλ. τη ρήτρα 8.",
    "**Τα δικαιώματά σας** — πρόσβαση, διόρθωση, διαγραφή, φορητότητα, περιορισμός, εναντίωση, ανάκληση της συγκατάθεσης — παρατίθενται στη ρήτρα 10. Γράψτε στο {__T_E_contactEmail__}· απαντάμε εντός ενός μηνός. Μπορείτε επίσης να υποβάλετε καταγγελία στην αρχή προστασίας δεδομένων του τόπου όπου ζείτε.",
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
          "text": "Για οτιδήποτε αφορά το απόρρητο ή την προστασία δεδομένων — συμπεριλαμβανομένης της άσκησης των δικαιωμάτων σας — γράψτε στο {__T_E_contactEmail__}. Η διεύθυνση αυτή φτάνει στο πρόσωπο που είναι υπεύθυνο για την προστασία δεδομένων."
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
          "text": "Από την ημερομηνία έναρξης ισχύος της παρούσας πολιτικής, υπεύθυνος επεξεργασίας για τον διεθνή ιστότοπο είμαστε εμείς. Πριν από την ημερομηνία αυτή ήταν η Beijing Gongfu. Συνεχίζουμε να επεξεργαζόμαστε, βάσει της παρούσας πολιτικής, τα δεδομένα λογαριασμού, συναλλαγών και περιεχομένου που συλλέχθηκαν έως τότε. Τα δικαιώματά σας δεν επηρεάζονται."
        },
        {
          "type": "p",
          "text": "This policy exists in English and Chinese. In the event of any discrepancy, the English version prevails."
        }
      ]
    },
    {
      "id": "collect",
      "title": "2. Τι συλλέγουμε, γιατί και με βάση ποια νομική αιτία",
      "blocks": [
        {
          "type": "p",
          "text": "Συλλέγουμε δεδομένα με βάση την αρχή «όχι περισσότερα από όσα χρειάζονται». Ο πίνακας παρουσιάζει κάθε κατηγορία προσωπικών δεδομένων, τον σκοπό χρήσης τους και τη νομική βάση στην οποία βασιζόμαστε δυνάμει του GDPR και ισοδύναμων νόμων."
        },
        {
          "type": "table",
          "head": [
            "Πλαίσιο",
            "Δεδομένα",
            "Σκοπός",
            "Νομική βάση"
          ],
          "rows": [
            [
              "Εγγραφή",
              "Όνομα χρήστη, email, κωδικός πρόσβασης, εμφανιζόμενο όνομα, βιογραφικό σημείωμα (προαιρετικό)",
              "Δημιουργία και αναγνώριση του λογαριασμού σας, ανάκτηση λογαριασμού, δημόσιο προφίλ",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Διατήρηση σύνδεσης",
              "Session token (στο cookie awd_session)",
              "Συντήρηση της συνεδρίας σας",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Αποθήκευση κωδικού πρόσβασης",
              "Μόνο hash scrypt με salt",
              "Επαλήθευση του κωδικού πρόσβασής σας",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Πληρωμές",
              "Αριθμός παραγγελίας, αναγνωριστικό πληρωμής Stripe, ποσό, νόμισμα, φορολογική κατάσταση, χώρα, κατάσταση πληρωμής, χρονικές σημάνσεις",
              "Εισπραγμή πληρωμής, υπολογισμός φόρου, συμφωνία λογαριασμών, διαχείριση επιστροφών χρημάτων και chargebacks",
              "Σύμβαση (Άρθρο 6(1)(β)) + νομική υποχρέωση για φορολογικά και λογιστικά αρχεία (Άρθρο 6(1)(γ))"
            ],
            [
              "Πορτοφόλι και συναλλαγές",
              "Υπόλοιπο, εγγραφές καθολικού, αγορές, δικαιώματα χρήσης, κέρδη δημιουργών",
              "Λογιστική, έλεγχος δικαιωμάτων χρήσης, εκκαθάριση",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Authenticate the desktop application and Office add-ins",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "AI credit",
              "Runtime key issued by the upstream model provider (stored encrypted), quota limit and usage totals",
              "Provision and meter your AI credit",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Plaza submissions",
              "The Skill or plugin you submit and your author identity",
              "Review, publication, distribution, settlement",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Χρήση AI, μεταφορτώσεων, κοινοποίησης ή αντιγράφων ασφαλείας",
              "Το περιεχόμενο που υποβάλλετε και τα συμφραζόμενα που χρειάζεται η λειτουργία",
              "Παροχή της λειτουργίας που χρησιμοποιείτε",
              "Για δεδομένα που αφορούν εσάς, εκτέλεση σύμβασης (άρθρο 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "Στατιστικά χρήσης της εφαρμογής υπολογιστή",
              "Τυχαίο αναγνωριστικό εγκατάστασης, ημερομηνία, έκδοση εφαρμογής και πλατφόρμα· πλήθος χρήσεων ανά λειτουργία και ανά πάροχο AI, μοντέλο, εργαλείο, Skill και τύπο υπόθεσης· χρήση token, κόστος και λεπτά δραστηριότητας. Τα αναλυτικά συμβάντα πρέπει να ενεργοποιηθούν χωριστά",
              "Measure activity and feature use, diagnose crashes",
              "Η συγκατάθεσή σας (άρθρο 6(1)(a)). Ο διεθνής ιστότοπος δεν τα δέχεται έως ότου μια νέα έκδοση της εφαρμογής υπολογιστή ζητήσει τη συγκατάθεσή σας· αφού τη δώσετε, μπορείτε να τα απενεργοποιήσετε ανά πάσα στιγμή"
            ],
            [
              "Server logs",
              "Διεύθυνση IP, χρόνος πρόσβασης, διεύθυνση URL του αιτήματος (που μπορεί να περιέχει όνομα χρήστη, αναγνωριστικό συσκευής, αναγνωριστικό συνομιλίας ή αριθμό παραγγελίας), κωδικός κατάστασης, μέγεθος απόκρισης, σελίδα παραπομπής και πληροφορίες προγράμματος περιήγησης",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "Συγχρονισμός αποθετηρίου γνώσης ομάδας/γραφείου (Team Vault)",
              "Σημειώσεις Markdown, συνημμένα και ονόματα αρχείων/φακέλων που τα μέλη τοποθετούν στο αποθετήριο της ομάδας ή του γραφείου· αναγνωριστικό λογαριασμού του συντάκτη και χρόνος κάθε έκδοσης· κλειδώματα φακέλων",
              "Συγχρονισμός του αποθετηρίου μεταξύ των μελών, διατήρηση ιστορικού εκδόσεων και δυνατότητα επαναφοράς, εφαρμογή κλειδωμάτων φακέλων",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ],
            [
              "Πίνακας φόρτου εργασίας ομάδας (προαιρετικός)",
              "Ανά μέλος και ημέρα: ενεργά λεπτά, εκκινήσεις εφαρμογής, γύροι ΤΝ, κλήσεις εργαλείων ΤΝ, αριθμός επεξεργασιών από ΤΝ και χειροκίνητων, έργα που δημιουργήθηκαν, μη ανατεθειμένες εργασίες· ανά έργο: λεπτά, γύροι ΤΝ και επεξεργασίες, με το όνομα του έργου μόνο όταν η ομάδα κοινοποιεί ονόματα έργων (αλλιώς ανώνυμος κωδικός)",
              "Εμφάνιση πίνακα φόρτου εργασίας στους υπευθύνους ομάδας και γραφείου",
              "Εκτέλεση σύμβασης (Άρθρο 6(1)(β))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Σχετικά με τα στατιστικά χρήσης:** από την ημερομηνία έναρξης ισχύος της παρούσας πολιτικής, ο διεθνής ιστότοπος δεν δέχεται στατιστικά χρήσης από την εφαρμογή υπολογιστή και απορρίπτει όσα λαμβάνει· ο παραπάνω πίνακας παραθέτει όσα καταγράφουν τα αρχεία καταγραφής του διακομιστή. Μια μελλοντική έκδοση της εφαρμογής υπολογιστή θα εξηγήσει πρώτα ότι λαμβάνουμε αυτά τα στατιστικά και για ποιον λόγο και θα ρωτήσει αν θέλετε να τα ενεργοποιήσετε. Αφού ενεργοποιηθούν, μπορείτε να τα απενεργοποιήσετε από τις ρυθμίσεις ανά πάσα στιγμή· τίποτε άλλο στο προϊόν δεν αλλάζει. Δεν δεχόμαστε στατιστικά που συγκεντρώθηκαν πριν κάνετε αυτή την επιλογή. Τα στατιστικά χρησιμοποιούν τυχαίο αναγνωριστικό εγκατάστασης, δεν συνδέονται με τον λογαριασμό σας και δεν περιέχουν περιεχόμενο εγγράφων."
        },
        {
          "type": "p",
          "text": "Όπου βασιζόμαστε σε έννομα συμφέροντα, η επεξεργασία περιορίζεται στην ασφάλεια και στη διάγνωση σφαλμάτων και μπορείτε να αντιταχθείτε ανά πάσα στιγμή σύμφωνα με τη ρήτρα 10."
        },
        {
          "type": "p",
          "text": "Πρέπει να παράσχετε τα δεδομένα που απαιτούνται για τη δημιουργία και τη λειτουργία λογαριασμού. Τα δεδομένα που χρειάζονται για άλλες λειτουργίες απαιτούνται μόνο όταν τις χρησιμοποιείτε. Ό,τι βασίζεται στη συγκατάθεση είναι προαιρετικό."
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
            "Τα έγγραφά σας, τους φακέλους υποθέσεων ή τα αρχεία έργων και το περιεχόμενό τους — αυτά παραμένουν από προεπιλογή στη συσκευή σας, εκτός από όσα στέλνετε όταν χρησιμοποιείτε διαδικτυακές λειτουργίες·",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Κρατικά αναγνωριστικά, αριθμούς καρτών πληρωμής (τους διαχειρίζεται η Stripe και δεν τους βλέπουμε ποτέ), τοποθεσία, επαφές, αρχεία κλήσεων, μηνύματα ή βιβλιοθήκες φωτογραφιών (εκτός από τα αρχεία που επιλέγετε να μεταφορτώσετε)·",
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
          "text": "Ο ιστότοπος ορίζει τα ακόλουθα cookies. Μπορείτε να τα αποκλείσετε ή να τα διαγράψετε στο πρόγραμμα περιήγησής σας:"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Σκοπός",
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
              "Θυμάται τον ιστότοπο που επιλέγετε",
              "SameSite=Lax",
              "1 έτος"
            ],
            [
              "awd_lang",
              "Θυμάται τη γλώσσα που επιλέγετε",
              "SameSite=Lax",
              "1 έτος"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Ο ιστότοπος διατηρεί επίσης στον τοπικό χώρο αποθήκευσης του προγράμματος περιήγησής σας ένα ημιτελές πρόχειρο Skill και μια ένδειξη ότι έχετε εγκαταστήσει την εφαρμογή υπολογιστή. Οι σελίδες με επαλήθευση ανθρώπου στέλνουν τη διεύθυνση IP σας και σήματα του προγράμματος περιήγησης και της συσκευής στην Cloudflare, για επαλήθευση και για τη βελτίωση του εντοπισμού bot από αυτήν."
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
            "Βελτίωση του προϊόντος: συγκεντρωτικά δεδομένα από στατιστικά χρήσης που δείχνουν ποιες λειτουργίες χρησιμοποιούνται και σε ποιο σημείο οι χρήστες εγκαταλείπουν·",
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
          "text": "Δεν παρέχουμε τα δεδομένα προσωπικού χαρακτήρα σας σε τρίτους, εκτός από τις ακόλουθες περιπτώσεις."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Δεδομένα",
            "Σκοπός",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Ηνωμένες Πολιτείες και άλλες τοποθεσίες που δημοσιεύει η Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Δεδομένα που τηρούνται στους διακομιστές του διεθνούς ιστοτόπου και στα αντίγραφα ασφαλείας του",
              "Κατέχει τους λογαριασμούς των διακομιστών και της αποθήκευσης αντιγράφων ασφαλείας",
              "Ηπειρωτική Κίνα· τα δεδομένα αποθηκεύονται στη Σιγκαπούρη"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Χονγκ Κονγκ)",
              "Αρχεία που αναμεταδίδονται μέσω μεταφορτώσεων από τηλέφωνο",
              "Κατέχει τον λογαριασμό αποθήκευσης των μεταφορτώσεων από τηλέφωνο",
              "Χονγκ Κονγκ· τα αρχεία αποθηκεύονται στη Σιγκαπούρη"
            ],
            [
              "OpenRouter, Inc. και ο πάροχος συμπερασμού (inference) για το μοντέλο που επιλέγετε",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Ηνωμένες Πολιτείες· ο πάροχος συμπερασμού εξαρτάται από το μοντέλο"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Δεδομένα που αποθηκεύονται στον ιστότοπο, στις βάσεις δεδομένων, στα αντίγραφα ασφαλείας και στα μεταφορτωμένα αρχεία",
              "Φιλοξενία και αποθήκευση",
              "Σιγκαπούρη"
            ],
            [
              "Resend",
              "Διεύθυνση email και μήνυμα",
              "Αποστολή κωδικών και ειδοποιήσεων",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Διεύθυνση email και κωδικός",
              "Αποστολή κωδικών σε γραμματοκιβώτια της ηπειρωτικής Κίνας",
              "Ηπειρωτική Κίνα"
            ],
            [
              "Cloudflare",
              "Διεύθυνση IP, σήματα προγράμματος περιήγησης και συσκευής",
              "Επαλήθευση ανθρώπου",
              "Ηνωμένες Πολιτείες και το παγκόσμιο δίκτυό της"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Όροι αναζήτησης όταν χρησιμοποιείτε την αναζήτηση",
              "Αναζήτηση στον ιστό, εταιρειών, κινητών αξιών και νομική αναζήτηση",
              "Ηπειρωτική Κίνα"
            ],
            [
              "Alibaba Cloud OCR και Tingwu",
              "Εικόνες ή ηχογραφήσεις που υποβάλλετε",
              "Αναγνώριση κειμένου, απομαγνητοφώνηση",
              "Ηπειρωτική Κίνα"
            ],
            [
              "Το App Store και ο εγγεγραμμένος σε αυτό πωλητής, Beijing Jingwei Zi Yi Technology Co Ltd· το Google Play και ο εγγεγραμμένος σε αυτό προγραμματιστής, Zhen Shan Mei Grace Legacy Limited",
              "Αρχεία των αγορών σας από το κατάστημα",
              "Διαχείριση αγορών από το κατάστημα",
              "Ηνωμένες Πολιτείες, ηπειρωτική Κίνα, Χονγκ Κονγκ"
            ],
            [
              "Εισερχόμενα σχολίων",
              "Μόνο τα σχόλια που επιλέγετε ενεργά να στείλετε, μαζί με ό,τι επισυνάψετε σε αυτά",
              "Διάγνωση και επίλυση του προβλήματος που αναφέρατε",
              "Σιγκαπούρη· ηπειρωτική Κίνα για εκδόσεις πριν από την 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Το πού καταλήγει πραγματικά το περιεχόμενο του AI χρήζει επισήμανσης.** Η απευθείας σύνδεση της εφαρμογής υπολογιστή που περιγράφεται παρακάτω δεν ισχύει για το πρόσθετο Office/WPS, το οποίο χρησιμοποιεί τη φιλοξενούμενη διαδρομή που ορίζεται στην παρούσα ρήτρα. Όταν χρησιμοποιείτε το κανάλι AI της πλατφόρμας στην εφαρμογή υπολογιστή, το περιεχόμενό σας πηγαίνει **απευθείας** από τον υπολογιστή σας στην OpenRouter και δεν περνά ποτέ από τους διακομιστές μας — εμείς απλώς εκδίδουμε το κλειδί ορίου χρήσης και δεν μπορούμε να δούμε τις συνομιλίες σας. Όταν χρησιμοποιείτε τη «σύνταξη Skill με υποβοήθηση AI» του ιστοτόπου, η περιγραφή που πληκτρολογείτε αναμεταδίδεται στην OpenRouter από τον διακομιστή μας. Το περιεχόμενο μπορεί να υποβάλλεται σε επεξεργασία εκτός της χώρας στην οποία βρίσκεστε. Όταν ο διεθνής ιστότοπος εκδίδει το κλειδί AI της πλατφόρμας και τον κατάλογο μοντέλων σας, αναζητεί τη χώρα ή την περιοχή σας με βάση τη διεύθυνση IP σας σε βάση δεδομένων που τηρείται στον δικό μας διακομιστή, για να αποφασίσει ποια μοντέλα είναι διαθέσιμα στην περιοχή σας· η αναζήτηση δεν αποστέλλεται σε κανέναν τρίτο, ούτε η διεύθυνση IP σας ούτε το αποτέλεσμα αποθηκεύονται, και ο κωδικός χώρας ή περιοχής διατηρείται σε προσωρινή μνήμη μόνο στη συσκευή σας για έως 24 ώρες."
        },
        {
          "type": "p",
          "text": "**Έλεγχοι ενημερώσεων της εφαρμογής.** Αφού επιλεγεί ιστότοπος, η εφαρμογή υπολογιστή λαμβάνει περιοδικά ένα υπογεγραμμένο αρχείο δήλωσης ενημέρωσης (manifest) και, όταν υπάρχει νεότερη έκδοση, το αντίστοιχο πακέτο ενημέρωσης ή πρόγραμμα εγκατάστασης. Ό,τι λαμβάνεται επαληθεύεται πριν από τη χρήση με το δημόσιο κλειδί που είναι ενσωματωμένο στην εφαρμογή και με τα hash του manifest. Τα αιτήματα αυτά μόνο ανακτούν αρχεία· δεν μεταφορτώνονται έγγραφα, έργα ή δεδομένα λογαριασμού, και ο διακομιστής λαμβάνει τη διεύθυνση IP σας, τον χρόνο του αιτήματος και τη διεύθυνση URL του αιτήματος. Κεντρικοί υπολογιστές που χρησιμοποιούνται: η πηγή ενημερώσεων www.aiworkdeck.com (τη λειτουργεί η Beijing Gongfu, διαδρομή /update/desktop/) και οι λήψεις GitHub Release στο github.com (το GitHub ανακατευθύνει στον δικό του κεντρικό υπολογιστή αποθήκευσης αρχείων για τη διάθεση του αρχείου). Ο κινεζικός ιστότοπος δοκιμάζει πρώτα αυτή την πηγή ενημερώσεων και δεύτερα το GitHub· ο διεθνής ιστότοπος δοκιμάζει πρώτα το GitHub και, **αν δεν είναι δυνατή η πρόσβαση στο GitHub (για παράδειγμα σε δίκτυο της ηπειρωτικής Κίνας), καταφεύγει σε αυτή την πηγή ενημερώσεων**, η οποία διαθέτει τα ίδια υπογεγραμμένα αρχεία. Οι καθαρές εκδόσεις (clean builds) χρησιμοποιούν μόνο την πηγή ενημερώσεων που είναι αποτυπωμένη στο πρόγραμμα εγκατάστασης, και οι απομονωμένες εγκαταστάσεις (για παράδειγμα με ορισμένο το AWD_HOME) δεν ελέγχουν για ενημερώσεις."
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
          "text": "Ενδέχεται επίσης να αποκαλύπτουμε δεδομένα όταν το απαιτεί ο νόμος: για συμμόρφωση με δεσμευτική απόφαση δικαστηρίου ή αρχής με δικαιοδοσία επί ημών, όταν είναι απαραίτητο για την προστασία ζωτικών συμφερόντων οποιουδήποτε προσώπου, ή όταν έχετε κοινοποιήσει сами сами τις πληροφορίες δημόσια. Όταν μας επιτρέπεται νομικά να σας ενημερώσουμε για τέτοιο αίτημα, θα το πράξουμε. Σε περίπτωση συγχώνευσης, διαίρεσης ή μεταβίβασης περιουσιακών στοιχείων, θα μεταβιβάζαμε τα προσωπικά δεδομένα μαζί με την επιχείρηση, ενημερώνοντας εκ των προτέρων για το όνομα και τα στοιχεία επικοινωνίας του παραλήπτη· ο παραλήπτης πρέπει να συνεχίσει να τηρεί την παρούσα πολιτική."
        }
      ]
    },
    {
      "id": "cross-border",
      "title": "7. Διεθνείς μεταφορές δεδομένων",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_crossBorder__}"
        },
        {
          "type": "p",
          "text": "Τα σχόλια για το προϊόν είναι απολύτως προαιρετικά. Μην περιλαμβάνετε σε αυτά υλικό πελατών, λεπτομέρειες υποθέσεων ή εμπιστευτικές πληροφορίες."
        },
        {
          "type": "p",
          "text": "Η εφαρμογή υπολογιστή μπορεί αντ’ αυτού να χρησιμοποιήσει τον δικό σας πάροχο μοντέλου ή ένα τοπικό μοντέλο· τότε το περιεχόμενο του AI δεν περνά από την OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Διατήρηση εγγράφων και συνομιλιών του πρόσθετου.** Τα ενσωματωμένα σώματα εγγράφων και τα ακατέργαστα ορίσματα/αποτελέσματα εργαλείων χρησιμοποιούνται για τον τρέχοντα γύρο και σε παροδικές κρυφές μνήμες στη μνήμη του συστήματος, και δεν αποθηκεύονται στην ουρά αιτημάτων ούτε στο ιστορικό συνομιλιών. Το πρόσθετο δεν δημιουργεί αυτόματα μόνιμες συνόψεις συνομιλιών. Τα σώματα εισόδου σε ουρά λήγουν το αργότερο μετά από 30 λεπτά και μπορεί να εκτοπιστούν νωρίτερα ή να χαθούν κατά την επανεκκίνηση· τότε απαιτείται νέα μεταφόρτωση. Τα μηνύματα του χρήστη, οι απαντήσεις του AI και ο συλλογισμός παραμένουν ως ιστορικό συνομιλίας **έως ότου ο χρήστης διαγράψει τη συνομιλία, χωρίς χωριστή αυτόματη λήξη**. Αυτό περιλαμβάνει κείμενο εγγράφων που επικολλήθηκε από τον χρήστη ή παρατέθηκε από το AI. Η διαγραφή της συνομιλίας αφαιρεί επίσης τα αιτήματα της ουράς και τις παράγωγες συνόψεις και εκκαθαρίζει τις κρυφές μνήμες εγγράφων· τα αρχεία χρήσης για τη χρέωση παραμένουν. Αντίγραφα που έχουν ήδη αντικατοπτριστεί σε έργο της εφαρμογής υπολογιστή ακολουθούν τους κανόνες του εν λόγω έργου και δεν διαγράφονται εξ αποστάσεως με τη διαγραφή της συνομιλίας στο cloud. Προηγούμενες εκδόσεις αποθήκευαν τα ενσωματωμένα σώματα στην ουρά και αποσπάσματα εργαλείων και συνόψεις στον χώρο αποθήκευσης συνομιλιών. Τα λειτουργικά αντίγραφα ασφαλείας και το υλικό που έχει ήδη σταλεί σε τρίτους αποτελούν χωριστό ζήτημα· το παρόν δεν αποτελεί υπόσχεση αναδρομικής διαγραφής κάθε αντιγράφου."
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
              "Στατιστικά χρήσης",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "Έξι ημερολογιακοί μήνες"
            ],
            [
              "Συγχρονισμός αποθετηρίου γνώσης ομάδας/γραφείου (Team Vault)",
              "Διατηρείται όσο υφίσταται η ομάδα ή το γραφείο· τα διαγραμμένα αρχεία και οι προηγούμενες εκδόσεις διατηρούνται ως ιστορικό ώστε να μπορούν να επαναφερθούν· το περιεχόμενο που έγραψε ένα μέλος παραμένει στο αποθετήριο της ομάδας μετά την αποχώρησή του. Επικοινωνήστε μαζί μας για να διαγράψετε ολόκληρο το αποθετήριο μιας ομάδας ή ενός γραφείου. Το περιεχόμενο του αποθετηρίου αποστέλλεται σε μοντέλα ΤΝ μόνο όταν ένα μέλος χρησιμοποιεί μια λειτουργία ΤΝ που το διαβάζει (για παράδειγμα τη μνήμη ομάδας στη συνομιλία ΤΝ)· δεν το χρησιμοποιούμε για εκπαίδευση μοντέλων"
            ],
            [
              "Πίνακας φόρτου εργασίας ομάδας (προαιρετικός)",
              "Δεν γίνεται δεκτό τίποτα μέχρι διαχειριστής του γραφείου (για ομάδα εκτός γραφείου: διαχειριστής της ομάδας) να ενεργοποιήσει τον πίνακα· μετά την ενεργοποίηση οι εφαρμογές υπολογιστή μπορούν να στείλουν έως τις τελευταίες 30 ημέρες. Η απενεργοποίηση κρύβει τα δεδομένα αλλά τα διατηρεί. Διατηρούνται όσο υπάρχει η ομάδα· ομάδα που μεταφέρεται σε άλλο γραφείο παίρνει μαζί το ιστορικό της, το οποίο μπορούν να δουν οι διαχειριστές της κεντρικής ομάδας εκείνου του γραφείου. Όταν ένα μέλος διαγράφει τον λογαριασμό του, τα δεδομένα του ανωνυμοποιούνται αμέσως και η ομάδα διατηρεί μόνο ανώνυμα σύνολα· μπορείτε επίσης να μας ζητήσετε τη διαγραφή τους"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Σχετικά με τη διαγραφή.** Μπορείτε να κλείσετε οι ίδιοι τον λογαριασμό σας από τη σελίδα του λογαριασμού σας. Εντός 30 ημερών διαγράφουμε το προφίλ σας, τα διαπιστευτήρια, τα hash των κλειδιών λογαριασμού και τα δεδομένα συνεδριών και ανωνυμοποιούμε όλα τα υπόλοιπα που δεν καλύπτονται από τον παραπάνω κανόνα διατήρησης. Πέρα από τα αρχεία καταγραφής του διακομιστή και τα αντίγραφα ασφαλείας, για τα οποία ισχύουν ο παραπάνω πίνακας και η επόμενη παράγραφος, αυτό που απομένει είναι το οικονομικό αρχείο: εγγραφές παραγγελιών και καθολικού, περιορισμένες στο αναγνωριστικό συναλλαγής, το ποσό, τα φορολογικά δεδομένα και τις ημερομηνίες που απαιτούνται για τη συμμόρφωση με τη φορολογική και την εταιρική νομοθεσία. Το υποσύνολο αυτό δεν μας επιτρέπεται να το διαγράψουμε κατόπιν αιτήματος, και κανένας πάροχος σε αυτή τη θέση δεν μπορεί ειλικρινά να υποσχεθεί το αντίθετο."
        },
        {
          "type": "p",
          "text": "**Ιστορικό έργων στα αντίγραφα ασφαλείας στο cloud.** Η απενεργοποίηση του ιστορικού εκδόσεων ενός έργου (διαγραφή του ιστορικού του) ή η διαγραφή του έργου διαγράφει επίσης τα αντίγραφα του ιστορικού του έργου αυτού από τα αντίγραφα ασφαλείας στο cloud (όταν είστε εκτός σύνδεσης, κατά την επόμενη σύνδεση)· τα αντίγραφα στα αντίγραφα ασφαλείας του διακομιστή καλύπτονται από την επόμενη παράγραφο."
        },
        {
          "type": "p",
          "text": "**Αντίγραφα σε αντίγραφα ασφαλείας.** Τα αντίγραφα που υπάρχουν σε αντίγραφα ασφαλείας δεν εξαφανίζονται αμέσως όταν διαγράφετε περιεχόμενο ή κλείνετε τον λογαριασμό σας. Τα τακτικά αντίγραφα ασφαλείας στον χώρο αποθήκευσης αντιγράφων διαγράφονται βάσει κανόνα λήξης 21 ημερών, με τις παλαιότερες εκδόσεις να διατηρούνται για άλλες 7 ημέρες, και τα τακτικά αντίγραφα ασφαλείας στον διακομιστή αντικαθίστανται διαδοχικά από νέα."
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
          "text": "Πώς να ασκήσετε τα δικαιώματά σας: Επεξεργαστείτε τα στοιχεία σας, ανακαλέστε κλειδιά λογαριασμού και κλείστε τον λογαριασμό σας από τη σελίδα του λογαριασμού σας· απενεργοποιήστε τα στατιστικά χρήσης στις ρυθμίσεις της εφαρμογής υπολογιστή. Για οτιδήποτε άλλο, γράψτε στο {__T_E_contactEmail__} αναφέροντας ποιον λογαριασμό εννοείτε και τι θέλετε. Ενδέχεται να σας ζητήσουμε να επαληθεύσετε την ταυτότητά σας και δεν θα ζητήσουμε περισσότερα στοιχεία ταυτοποίησης από όσα είναι αναγκαία για τον σκοπό αυτό."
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
          "text": "Γονέας ή κηδεμόνας που αντιλαμβάνεται μια τέτοια περίπτωση μπορεί να επικοινωνήσει μαζί μας στο {__T_E_contactEmail__} και θα ενεργήσουμε χωρίς καθυστέρηση."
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
          "text": "Για κάθε ερώτηση, αίτημα ή καταγγελία σχετικά με την παρούσα πολιτική ή τον χειρισμό των δεδομένων προσωπικού χαρακτήρα σας από εμάς, γράψτε στο {__T_E_contactEmail__}. Απαντάμε εντός ενός μηνός."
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
