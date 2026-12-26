// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/es.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'es');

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
  "summaryLead": "De forma predeterminada, los documentos, proyectos e historial de trabajo de la aplicación de escritorio permanecen en su propio equipo; el contenido solo sale de él cuando usted decide utilizar funciones en línea como la IA o el complemento de Office/WPS. No utilizamos su contenido para entrenar modelos ni vendemos datos personales.",
  "intro": "Esta política explica cómo {__T_E_nameEn__} recoge, utiliza, almacena y comunica datos personales cuando usted utiliza www.workdeck.ai y la aplicación de escritorio AI WorkDeck, y qué derechos tiene. Le recomendamos leerla completa; si solo quiere lo esencial, el resumen siguiente lo recoge.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**La aplicación de escritorio almacena los datos localmente de forma predeterminada.** Cuando utiliza funciones en línea, el contenido que necesitan se envía al servidor o proveedor correspondiente; consulte la cláusula 6. No utilizamos su contenido para entrenar modelos.",
    "**Cookies.** El sitio utiliza cookies únicamente para mantener su sesión iniciada y para recordar su sitio y su idioma. No hay cookies analíticas ni publicitarias; consulte la cláusula 4.",
    "**Estadísticas de uso de la aplicación de escritorio**: el sitio internacional no acepta actualmente estadísticas de uso de la aplicación de escritorio. Una versión futura se lo preguntará antes y solo las enviará si usted está de acuerdo.",
    "**Sus datos pueden tratarse fuera del país en el que se encuentra**, incluidos Singapur, Estados Unidos y China continental; consulte las cláusulas 6 y 7.",
    "**Puede eliminar su cuenta usted mismo** desde la página de su cuenta. Eliminamos o anonimizamos sus datos en un plazo de 30 días, salvo los registros de transacciones que estamos obligados por ley a conservar y las copias presentes en las copias de seguridad; consulte la cláusula 8.",
    "**Sus derechos** (acceso, rectificación, supresión, portabilidad, limitación, oposición y retirada del consentimiento) se exponen en la cláusula 10. Escriba a {__T_E_contactEmail__}; respondemos en el plazo de un mes. También puede presentar una reclamación ante la autoridad de protección de datos del lugar donde reside.",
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
          "text": "Para cualquier cuestión relativa a la privacidad o la protección de datos, incluido el ejercicio de sus derechos, escriba a {__T_E_contactEmail__}. Esa dirección llega a la persona responsable de la protección de datos."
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
          "text": "Desde la fecha de entrada en vigor de esta política, somos el responsable del tratamiento en el sitio internacional. Antes de esa fecha lo era Beijing Gongfu. Seguimos tratando conforme a esta política los datos de cuenta, transacciones y contenido recogidos hasta entonces. Sus derechos no se ven afectados."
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
            "Datos",
            "Purpose",
            "Legal basis"
          ],
          "rows": [
            [
              "Registration",
              "Username, email, password, display name, bio (optional)",
              "Create and identify your account, account recovery, public profile",
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Staying signed in",
              "Session token (in the awd_session cookie)",
              "Maintain your session",
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Password storage",
              "Salted scrypt hash only",
              "Verify your password",
              "Ejecución de un contrato (art. 6(1)(b))"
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
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Account keys",
              "SHA-256 hash and prefix only; no plaintext retained",
              "Autenticar la aplicación de escritorio y los complementos de Office",
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Crédito de IA",
              "Clave de runtime emitida por el proveedor del modelo upstream (almacenada cifrada), límite de cuota y totales de uso",
              "Aprovisionar y medir su crédito de IA",
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Envíos a la Plaza",
              "El Skill o plugin que envíe y su identidad de autor",
              "Revisión, publicación, distribución, liquidación",
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Uso de la IA, subidas, uso compartido o copia de seguridad",
              "El contenido que envía y el contexto que la función necesita",
              "Prestar la función que utiliza",
              "Para los datos sobre usted, ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Comentarios sobre el producto",
              "El texto que escriba, cualquier archivo o captura de pantalla que adjunte, la versión de la aplicación y un identificador de instalación",
              "Diagnosticar el problema, corregirlo y responderle",
              "Su consentimiento, otorgado al elegir enviarlo (art. 6(1)(a))"
            ],
            [
              "Estadísticas de uso de la aplicación de escritorio",
              "Identificador de instalación aleatorio, fecha, versión de la aplicación y plataforma; recuentos de uso por función y por proveedor de IA, modelo, herramienta, Skill y tipo de asunto; consumo de tokens, coste y minutos de actividad. Los eventos detallados deben activarse por separado",
              "Medir la actividad y el uso de funciones, diagnosticar fallos",
              "Su consentimiento (art. 6(1)(a)). El sitio internacional no las acepta hasta que una nueva versión de la aplicación de escritorio haya solicitado su consentimiento; una vez otorgado, puede desactivarlas en cualquier momento"
            ],
            [
              "Registros del servidor",
              "Dirección IP, hora de acceso, URL de la solicitud (que puede contener un nombre de usuario, un identificador de dispositivo, un identificador de conversación o un número de pedido), código de estado, tamaño de la respuesta, página de referencia e información del navegador",
              "Mantener la seguridad del servicio, mitigar ataques y diagnosticar fallos",
              "Nuestro interés legítimo en operar un servicio seguro (art. 6(1)(f))"
            ],
            [
              "Sincronización del repositorio del equipo/despacho (Team Vault)",
              "Notas Markdown, adjuntos y nombres de archivos/carpetas que los miembros colocan en el repositorio del equipo o del despacho; ID de cuenta del autor y hora de cada revisión; bloqueos de carpetas",
              "Sincronizar el repositorio entre los miembros del equipo, conservar el historial de versiones y permitir revertir, aplicar bloqueos de carpetas",
              "Ejecución de un contrato (art. 6(1)(b))"
            ],
            [
              "Panel de carga de trabajo del equipo (opcional)",
              "Por miembro y día: minutos activos, inicios de la app, turnos de IA, llamadas a herramientas de IA, número de ediciones por IA y manuales, proyectos creados, tareas sin asignar; por proyecto: minutos, turnos de IA y ediciones, con el nombre del proyecto solo si el equipo comparte los nombres de proyectos (si no, un código anónimo)",
              "Mostrar un panel de carga de trabajo a los responsables del equipo y del despacho",
              "Ejecución de un contrato (art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Sobre las estadísticas de uso:** desde la fecha de entrada en vigor de esta política, el sitio internacional no acepta estadísticas de uso de la aplicación de escritorio y descarta las que recibe; la tabla anterior indica lo que anotan los registros del servidor. Una versión futura de la aplicación de escritorio explicará primero que recibimos estas estadísticas y por qué, y le preguntará si desea activarlas. Una vez activadas, puede desactivarlas en la configuración en cualquier momento; nada más del producto cambia. No aceptamos estadísticas acumuladas antes de que usted tome esa decisión. Las estadísticas utilizan un identificador de instalación aleatorio, no están vinculadas a su cuenta y no contienen contenido de documentos."
        },
        {
          "type": "p",
          "text": "Cuando nos basamos en intereses legítimos, el tratamiento se limita a la seguridad y al diagnóstico de fallos, y usted puede oponerse en cualquier momento conforme a la cláusula 10."
        },
        {
          "type": "p",
          "text": "Debe facilitar los datos necesarios para crear y gestionar una cuenta. Los datos necesarios para otras funciones solo se requieren cuando las utiliza. Todo lo que se basa en el consentimiento es opcional."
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
            "Sus documentos, expedientes o archivos de proyecto y su contenido: permanecen en su dispositivo de forma predeterminada, salvo lo que envíe cuando utilice funciones en línea;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Identificadores oficiales, números de tarjetas de pago (de ellos se encarga Stripe y nosotros nunca los vemos), ubicación, contactos, registros de llamadas, mensajes o bibliotecas de fotos (salvo los archivos que usted decida subir);",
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
          "text": "El sitio instala las siguientes cookies. Puede bloquearlas o eliminarlas en su navegador:"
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
              "Recuerda el sitio que usted elige",
              "SameSite=Lax",
              "1 año"
            ],
            [
              "awd_lang",
              "Recuerda el idioma que usted elige",
              "SameSite=Lax",
              "1 año"
            ]
          ]
        },
        {
          "type": "p",
          "text": "El sitio también guarda en el almacenamiento local de su navegador un borrador de Skill sin terminar y una marca de que ha instalado la aplicación de escritorio. Las páginas con verificación humana envían a Cloudflare su dirección IP y señales del navegador y del dispositivo, para la verificación y para mejorar su detección de bots."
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
            "Mejorar el producto: datos agregados de las estadísticas de uso que muestran qué funciones se utilizan y en qué punto abandonan las personas;",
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
          "text": "No facilitamos sus datos personales a terceros, salvo en los casos siguientes."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Datos",
            "Purpose",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Estados Unidos y otras ubicaciones que Stripe publica"
            ],
            [
              "{__T_G_nameEn__}",
              "Datos conservados en los servidores del sitio internacional y en sus copias de seguridad",
              "Es titular de las cuentas de los servidores y del almacenamiento de copias de seguridad",
              "China continental; los datos se almacenan en Singapur"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "Archivos retransmitidos mediante las subidas desde el teléfono",
              "Es titular de la cuenta de almacenamiento de las subidas desde el teléfono",
              "Hong Kong; archivos almacenados en Singapur"
            ],
            [
              "OpenRouter, Inc. y el proveedor de inferencia del modelo que usted seleccione",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Estados Unidos; el proveedor de inferencia depende del modelo"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "Estados Unidos"
            ],
            [
              "Alibaba Cloud",
              "Datos almacenados en el sitio web, las bases de datos, las copias de seguridad y los archivos subidos",
              "Alojamiento y almacenamiento",
              "Singapore"
            ],
            [
              "Resend",
              "Dirección de correo electrónico y mensaje",
              "Enviar códigos y avisos",
              "Estados Unidos"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Dirección de correo electrónico y código",
              "Enviar códigos a buzones de China continental",
              "China continental"
            ],
            [
              "Cloudflare",
              "Dirección IP, señales del navegador y del dispositivo",
              "Verificación humana",
              "Estados Unidos y su red mundial"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Términos de búsqueda cuando utiliza la búsqueda",
              "Búsqueda web, de empresas, de valores y jurídica",
              "China continental"
            ],
            [
              "Alibaba Cloud OCR y Tingwu",
              "Imágenes o grabaciones que usted envía",
              "Reconocimiento de texto, transcripción",
              "China continental"
            ],
            [
              "App Store y su vendedor registrado, Beijing Jingwei Zi Yi Technology Co Ltd; Google Play y su desarrollador registrado, Zhen Shan Mei Grace Legacy Limited",
              "Registros de sus compras en la tienda",
              "Gestionar las compras en la tienda",
              "Estados Unidos, China continental, Hong Kong"
            ],
            [
              "Buzón de comentarios",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapur; China continental para las versiones anteriores a la 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Conviene precisar adónde va realmente el contenido de IA.** La conexión directa desde la aplicación de escritorio que se describe a continuación no se aplica al complemento de Office/WPS, que utiliza la ruta alojada indicada en esta cláusula. Cuando utiliza el canal de IA de la plataforma en la aplicación de escritorio, su contenido va **directamente** desde su equipo a OpenRouter y nunca pasa por nuestros servidores; nosotros solo emitimos la clave de cuota y no podemos ver sus conversaciones. Cuando utiliza la «redacción de Skills asistida por IA» del sitio web, las indicaciones que escribe las retransmite nuestro servidor a OpenRouter. El contenido puede tratarse fuera del país en el que se encuentra. Cuando el sitio internacional emite su clave de IA de la plataforma y la lista de modelos, consulta su país o región a partir de su dirección IP en una base de datos conservada en nuestro propio servidor, para decidir qué modelos están disponibles en su región; la consulta no se envía a ningún tercero, ni su dirección IP ni el resultado se almacenan, y el código solo se guarda en caché en su dispositivo durante un máximo de 24 horas."
        },
        {
          "type": "p",
          "text": "**Comprobación de actualizaciones de la aplicación.** Una vez elegido un sitio, la aplicación de escritorio descarga periódicamente un manifiesto de actualización firmado y, cuando existe una versión más reciente, el paquete de actualización o instalador correspondiente. Todo lo descargado se verifica antes de usarse con la clave pública incorporada en la aplicación y los hashes del manifiesto. Estas solicitudes solo obtienen archivos; no se sube ningún dato de documentos, proyectos o cuentas, y el servidor recibe su dirección IP, la hora de la solicitud y la URL de la solicitud. Hosts utilizados: la fuente de actualización www.aiworkdeck.com (operada por Beijing Gongfu, ruta /update/desktop/) y las descargas de GitHub Release en github.com (GitHub redirige a su propio host de almacenamiento de archivos para servir el archivo). El sitio de China prueba primero esa fuente de actualización y después GitHub; el sitio internacional prueba primero GitHub y, **si no se puede acceder a GitHub (por ejemplo, en una red de China continental), recurre a esa fuente de actualización**, que sirve los mismos archivos firmados. Las compilaciones limpias utilizan solo la fuente de actualización grabada en el instalador, y las instancias aisladas (por ejemplo, con AWD_HOME definido) no buscan actualizaciones."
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
          "text": "Los comentarios sobre el producto son totalmente opcionales. No incluya en ellos material de clientes, detalles de casos ni información confidencial."
        },
        {
          "type": "p",
          "text": "La aplicación de escritorio puede utilizar en su lugar su propio proveedor de modelos o un modelo local; en ese caso, el contenido de IA no pasa por OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Conservación de documentos y conversaciones del complemento.** El cuerpo de los documentos incluidos directamente en las solicitudes y los argumentos y resultados sin procesar de las herramientas se utilizan para el turno en curso y en cachés temporales en memoria, y no se almacenan en la cola de solicitudes ni en el historial de conversaciones. El complemento no crea automáticamente resúmenes duraderos de las conversaciones. Los cuerpos de las entradas en cola caducan como máximo a los 30 minutos y pueden ser desalojados antes o perderse al reiniciar; en ese caso se requiere una nueva subida. Los mensajes del usuario, las respuestas de la IA y el razonamiento permanecen como historial de la conversación **hasta que el usuario elimine la conversación, sin una caducidad automática independiente**. Esto incluye el texto de documentos pegado por el usuario o citado por la IA. La eliminación de una conversación también elimina las solicitudes en cola y los resúmenes derivados y vacía las cachés de documentos; los registros de uso para facturación se conservan. Las copias ya replicadas en un proyecto de la aplicación de escritorio siguen las reglas de ese proyecto y no se borran a distancia al eliminar la conversación en la nube. Las versiones anteriores almacenaban los cuerpos incluidos directamente en las solicitudes en la cola, y extractos y resúmenes de herramientas en el almacenamiento de conversaciones. Las copias de seguridad operativas y el material ya enviado a terceros son casos aparte; esto no es una promesa de borrado retroactivo de todas las copias."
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
              "Envíos a la Plaza",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "Comentarios sobre el producto",
              "24 months, or until the reported issue is closed and any reply to you is sent, whichever is later; deleted on request at any time"
            ],
            [
              "Estadísticas de uso",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Registros del servidor",
              "Seis meses naturales"
            ],
            [
              "Sincronización del repositorio del equipo/despacho (Team Vault)",
              "Se conserva mientras exista el equipo o el despacho; los archivos eliminados y las versiones anteriores se conservan como historial para poder restaurarlos; el contenido escrito por un miembro permanece en el repositorio del equipo cuando ese miembro se va. Contáctenos para eliminar todo el repositorio de un equipo o despacho. El contenido del repositorio solo se envía a modelos de IA cuando un miembro usa una función de IA que lo lee (por ejemplo, la memoria del equipo en el chat de IA); no lo usamos para entrenar modelos"
            ],
            [
              "Panel de carga de trabajo del equipo (opcional)",
              "No se acepta nada hasta que un administrador del despacho (para un equipo sin despacho: un administrador del equipo) active el panel; al activarlo, las apps de escritorio pueden enviar hasta los últimos 30 días. Desactivarlo oculta los datos pero los conserva. Se conserva mientras exista el equipo; un equipo que se cambia a otro despacho se lleva su historial, que los administradores del equipo principal de ese despacho pueden ver. Cuando un miembro elimina su cuenta, sus datos se anonimizan de inmediato y el equipo solo conserva totales anónimos; también puede pedirnos que los eliminemos"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Sobre la eliminación.** Puede cerrar su cuenta usted mismo desde la página de su cuenta. En un plazo de 30 días eliminamos su perfil, sus credenciales, los hashes de sus claves de cuenta y los datos de sesión, y anonimizamos todo lo demás que no esté cubierto por la regla de conservación anterior. Aparte de los registros del servidor y las copias de seguridad, que se rigen por la tabla anterior y el párrafo siguiente, lo que subsiste es el registro financiero: las filas de pedidos y del libro contable, reducidas al identificador de la transacción, el importe, los datos fiscales y las fechas necesarios para cumplir la legislación fiscal y mercantil. Ese subconjunto no es algo que se nos permita eliminar a petición, y ningún proveedor en esta situación puede prometer honestamente lo contrario."
        },
        {
          "type": "p",
          "text": "**Historial de proyectos en la copia de seguridad en la nube.** Desactivar el historial de versiones de un proyecto (eliminando su historial) o eliminar el proyecto también elimina de la copia de seguridad en la nube las copias del historial de ese proyecto (sin conexión, en la siguiente conexión); las copias presentes en las copias de seguridad del servidor se tratan en el párrafo siguiente."
        },
        {
          "type": "p",
          "text": "**Copias en las copias de seguridad.** Las copias presentes en las copias de seguridad no desaparecen de inmediato cuando usted elimina contenido o cierra su cuenta. Las copias de seguridad rutinarias del almacenamiento de copias de seguridad se eliminan conforme a una regla de caducidad de 21 días, y las versiones anteriores se conservan 7 días más, y las copias de seguridad rutinarias del servidor se van sustituyendo a su vez por otras nuevas."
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
          "text": "Cómo ejercerlos: edite sus datos, revoque claves de cuenta y cierre su cuenta desde la página de su cuenta; desactive las estadísticas de uso en la configuración de la aplicación de escritorio. Para cualquier otra cosa, escriba a {__T_E_contactEmail__} indicando a qué cuenta se refiere y qué desea. Podemos pedirle que verifique su identidad, y no le pediremos más datos identificativos de los necesarios para ello."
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
          "text": "Un padre, madre o tutor que tenga conocimiento de un caso así puede contactarnos en {__T_E_contactEmail__} y actuaremos sin demora."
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
          "text": "Para cualquier pregunta, solicitud o reclamación sobre esta política o sobre nuestro tratamiento de sus datos personales, escriba a {__T_E_contactEmail__}. Respondemos en el plazo de un mes."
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
