// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/pt.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'pt');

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
  "title": "Política de Privacidade",
  "effectiveLabel": "Effective {__T_SITE_LEGAL_EFFECTIVE_DATE__} · {__T_C_revision__}",
  "summaryLead": "Os documentos, projetos e o histórico de trabalho do desktop permanecem por padrão na sua própria máquina; o conteúdo só sai dela quando você opta por usar recursos on-line, como a IA ou o suplemento do Office/WPS. Não usamos o seu conteúdo para treinar modelos e não vendemos dados pessoais.",
  "intro": "Esta política explica como a {__T_E_nameEn__} coleta, usa, armazena e divulga dados pessoais quando você usa www.workdeck.ai e o aplicativo de desktop AI WorkDeck, e quais são os seus direitos. Sugerimos que você a leia na íntegra; se quiser apenas o essencial, o resumo abaixo o apresenta.",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**O aplicativo de desktop armazena os dados localmente por padrão.** Quando você usa recursos on-line, o conteúdo de que eles precisam é enviado ao servidor ou provedor pertinente; consulte a cláusula 6. Não usamos o seu conteúdo para treinar modelos.",
    "**Cookies.** O site usa cookies apenas para manter você conectado e para lembrar o site e o idioma que você usa. Não há cookies de análise nem de publicidade; consulte a cláusula 4.",
    "**Estatísticas de uso do desktop**: atualmente, o site internacional não aceita estatísticas de uso do aplicativo de desktop. Uma versão futura perguntará a você primeiro e só as enviará se você concordar.",
    "**Seus dados podem ser processados fora do país em que você está**, inclusive em Singapura, nos Estados Unidos e na China continental; consulte as cláusulas 6 e 7.",
    "**Você mesmo pode excluir sua conta** pela página da sua conta. Excluímos ou anonimizamos os seus dados em até 30 dias, exceto os registros de transações que somos legalmente obrigados a conservar e as cópias em backups — consulte a cláusula 8.",
    "**Os seus direitos** — acesso, retificação, eliminação, portabilidade, limitação, oposição, revogação do consentimento — estão descritos na cláusula 10. Escreva para {__T_E_contactEmail__}; respondemos em até um mês. Você também pode apresentar reclamação à autoridade de proteção de dados do lugar onde você mora.",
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
          "text": "Para qualquer assunto relativo a privacidade ou proteção de dados — inclusive o exercício dos seus direitos — escreva para {__T_E_contactEmail__}. Esse endereço chega à pessoa responsável pela proteção de dados."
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
          "text": "A partir da data de vigência desta política, somos a empresa responsável pelo tratamento dos dados do site internacional. Antes dessa data, era a Beijing Gongfu. Continuamos a tratar, nos termos desta política, os dados de conta, de transações e de conteúdo coletados até então. Os seus direitos não são afetados."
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
            "Contexto",
            "Dados",
            "Finalidade",
            "Base legal"
          ],
          "rows": [
            [
              "Cadastro",
              "Nome de usuário, e-mail, senha, nome de exibição, bio (opcional)",
              "Criar e identificar sua conta, recuperação de conta, perfil público",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Manter sessão ativa",
              "Token de sessão (no cookie awd_session)",
              "Manter sua sessão",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Armazenamento de senha",
              "Apenas hash scrypt com salt",
              "Verificar sua senha",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Pagamentos",
              "Número do pedido, identificador de pagamento do Stripe, valor, moeda, situação tributária, país, status do pagamento, registros de data e hora",
              "Receber pagamentos, calcular impostos, conciliar, lidar com reembolsos e chargebacks",
              "Contrato (Art. 6(1)(b)) + obrigação legal de registros fiscais e contábeis (Art. 6(1)(c))"
            ],
            [
              "Carteira e transações",
              "Saldo, lançamentos contábeis, compras, direitos de uso, ganhos de criadores",
              "Contabilidade, verificação de direitos de uso, liquidação",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Chaves de conta",
              "Apenas hash e prefixo SHA-256; nenhum texto puro é retido",
              "Autenticar o aplicativo desktop e os add-ins do Office",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Crédito de IA",
              "Chave de runtime emitida pelo provedor do modelo upstream (armazenada criptografada), limite de cota e totais de uso",
              "Provisionar e medir seu crédito de IA",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Envios na Plaza",
              "O Skill ou plugin que você envia e sua identidade de autor",
              "Revisão, publicação, distribuição, liquidação",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Uso de IA, envios, compartilhamento ou backup",
              "O conteúdo que você envia e o contexto de que o recurso precisa",
              "Fornecer o recurso que você usa",
              "Para dados sobre você, execução de um contrato (Art. 6(1)(b))"
            ],
            [
              "Feedback de produto",
              "O texto que você escreve, qualquer arquivo ou captura de tela anexado, versão do aplicativo e um identificador de instalação",
              "Diagnosticar o problema, corrigi-lo e responder a você",
              "Seu consentimento, dado ao optar por enviar (Art. 6(1)(a))"
            ],
            [
              "Estatísticas de uso do desktop",
              "Identificador aleatório de instalação, data, versão do aplicativo e plataforma; contagens de uso por recurso e por provedor de IA, modelo, ferramenta, Skill e tipo de caso; uso de tokens, custo e minutos ativos. Os eventos detalhados precisam ser ativados separadamente",
              "Medir atividade e uso de funcionalidades, diagnosticar falhas",
              "O seu consentimento (Art. 6(1)(a)). O site internacional não as aceita até que uma nova versão do aplicativo de desktop tenha pedido o seu consentimento; uma vez dado, você pode desativá-las a qualquer momento"
            ],
            [
              "Logs do servidor",
              "Endereço IP, horário de acesso, URL solicitada (que pode conter um nome de usuário, identificador de dispositivo, identificador de conversa ou número de pedido), código de status, tamanho da resposta, página de origem e informações do navegador",
              "Manter o serviço seguro, mitigar ataques e diagnosticar falhas",
              "Nosso interesse legítimo em operar um serviço seguro (Art. 6(1)(f))"
            ],
            [
              "Sincronização do repositório da equipe/escritório (Team Vault)",
              "Notas Markdown, anexos e nomes de arquivos/pastas que os membros colocam no repositório da equipe ou do escritório; ID da conta do autor e horário de cada revisão; bloqueios de pastas",
              "Sincronizar o repositório entre os membros da equipe, manter o histórico de versões e permitir reverter, aplicar bloqueios de pastas",
              "Execução de contrato (Art. 6(1)(b))"
            ],
            [
              "Painel de carga de trabalho da equipe (opcional)",
              "Por membro e dia: minutos ativos, aberturas do app, turnos de IA, chamadas de ferramentas de IA, número de edições por IA e manuais, projetos criados, tarefas não atribuídas; por projeto: minutos, turnos de IA e edições, com o nome do projeto só quando a equipe compartilha nomes de projetos (caso contrário, um código anônimo)",
              "Mostrar um painel de carga de trabalho aos gestores da equipe e do escritório",
              "Execução de contrato (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Sobre as estatísticas de uso:** a partir da data de vigência desta política, o site internacional não aceita estatísticas de uso do aplicativo de desktop e descarta as que receber; a tabela acima indica o que os logs do servidor registram. Uma versão futura do aplicativo de desktop primeiro explicará que nós recebemos essas estatísticas e por quê, e perguntará se você deseja ativá-las. Depois de ativadas, você pode desativá-las nas configurações a qualquer momento; nada mais no produto muda. Não aceitamos estatísticas acumuladas antes de você fazer essa escolha. As estatísticas usam um identificador aleatório de instalação, não são vinculadas à sua conta e não contêm conteúdo de documentos."
        },
        {
          "type": "p",
          "text": "Quando nos baseamos em interesses legítimos, o tratamento se limita à segurança e ao diagnóstico de falhas, e você pode se opor a qualquer momento nos termos da cláusula 10."
        },
        {
          "type": "p",
          "text": "Você precisa fornecer os dados necessários para criar e manter uma conta. Os dados necessários para outros recursos só são exigidos quando você os usa. Tudo o que se baseia em consentimento é opcional."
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
            "Seus documentos, arquivos de casos ou arquivos de projetos e o respectivo conteúdo — eles permanecem no seu dispositivo por padrão, exceto o que você envia ao usar recursos on-line;",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "Números de identificação emitidos por órgãos públicos, números de cartões de pagamento (a Stripe cuida deles e nós nunca os vemos), localização, contatos, registros de chamadas, mensagens ou bibliotecas de fotos (além dos arquivos que você optar por enviar);",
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
          "text": "O site define os cookies a seguir. Você pode bloqueá-los ou excluí-los no seu navegador:"
        },
        {
          "type": "table",
          "head": [
            "Name",
            "Finalidade",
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
              "Lembra o site que você escolhe",
              "SameSite=Lax",
              "1 ano"
            ],
            [
              "awd_lang",
              "Lembra o idioma que você escolhe",
              "SameSite=Lax",
              "1 ano"
            ]
          ]
        },
        {
          "type": "p",
          "text": "O site também mantém no armazenamento local do seu navegador um rascunho inacabado de Skill e uma marcação de que você instalou o aplicativo de desktop. As páginas com verificação humana enviam o seu endereço IP e sinais do navegador e do dispositivo à Cloudflare, para verificação e para aprimorar a detecção de bots dela."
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
            "Melhoria do produto: dados agregados das estatísticas de uso que mostram quais recursos são usados e onde as pessoas desistem;",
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
          "text": "Não fornecemos os seus dados pessoais a terceiros, exceto nos casos a seguir."
        },
        {
          "type": "table",
          "head": [
            "Recipient",
            "Dados",
            "Finalidade",
            "Location"
          ],
          "rows": [
            [
              "Stripe",
              "Order number, amount, currency, item description, your billing country and any tax registration number you enter; card details go to Stripe directly and never reach us",
              "Take payment, calculate and collect tax, handle refunds and chargebacks",
              "Estados Unidos e outros locais publicados pela Stripe"
            ],
            [
              "{__T_G_nameEn__}",
              "Dados mantidos nos servidores do site internacional e em seus backups",
              "Titular das contas de servidor e de armazenamento de backup",
              "China continental; os dados são armazenados em Singapura"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (Hong Kong)",
              "Arquivos retransmitidos por envios pelo celular",
              "Titular da conta de armazenamento dos envios pelo celular",
              "Hong Kong; arquivos armazenados em Singapura"
            ],
            [
              "OpenRouter, Inc. e o provedor de inferência do modelo que você selecionar",
              "Content you send to the AI; the quota key issued for you",
              "Route model calls, meter usage",
              "Estados Unidos; o provedor de inferência depende do modelo"
            ],
            [
              "GitHub, Inc.",
              "Network request data when downloading installers",
              "Host installers and open-source code",
              "United States"
            ],
            [
              "Alibaba Cloud",
              "Dados armazenados no site, nos bancos de dados, nos backups e nos arquivos enviados",
              "Hospedagem e armazenamento",
              "Singapore"
            ],
            [
              "Resend",
              "Endereço de e-mail e mensagem",
              "Enviar códigos e avisos",
              "United States"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "Endereço de e-mail e código",
              "Enviar códigos a caixas de e-mail da China continental",
              "China continental"
            ],
            [
              "Cloudflare",
              "Endereço IP, sinais do navegador e do dispositivo",
              "Verificação humana",
              "Estados Unidos e a rede global da Cloudflare"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "Termos de pesquisa quando você usa a busca",
              "Pesquisa na web, de empresas, de valores mobiliários e jurídica",
              "China continental"
            ],
            [
              "Alibaba Cloud OCR e Tingwu",
              "Imagens ou gravações que você envia",
              "Reconhecimento de texto, transcrição",
              "China continental"
            ],
            [
              "A App Store e seu vendedor registrado, Beijing Jingwei Zi Yi Technology Co Ltd; o Google Play e seu desenvolvedor registrado, Zhen Shan Mei Grace Legacy Limited",
              "Registros das suas compras na loja",
              "Processar compras na loja",
              "Estados Unidos, China continental, Hong Kong"
            ],
            [
              "Caixa de feedback",
              "Only the feedback you actively choose to send, with anything you attach to it",
              "Diagnose and fix the problem you reported",
              "Singapura; China continental para versões anteriores à 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Para onde o conteúdo de IA realmente vai merece uma observação.** A conexão direta do desktop descrita abaixo não se aplica ao suplemento do Office/WPS, que usa a rota hospedada prevista nesta cláusula. Quando você usa o canal de IA da plataforma no aplicativo de desktop, o seu conteúdo vai **diretamente** da sua máquina para a OpenRouter e nunca passa pelos nossos servidores — apenas emitimos a chave de cota e não temos como ver as suas conversas. Quando você usa a “redação de Skills assistida por IA” do site, a descrição que você digita é retransmitida à OpenRouter pelo nosso servidor. O conteúdo pode ser processado fora do país em que você está. Quando o site internacional emite a sua chave de IA da plataforma e a lista de modelos, ele consulta o seu país ou região a partir do seu endereço IP em um banco de dados mantido no nosso próprio servidor, para decidir quais modelos estão disponíveis na sua região; a consulta não é enviada a nenhum terceiro, nem o seu endereço IP nem o resultado são armazenados, e o código fica em cache somente no seu dispositivo por até 24 horas."
        },
        {
          "type": "p",
          "text": "**Verificações de atualização do aplicativo.** Depois que um site é escolhido, o aplicativo de desktop baixa periodicamente um manifesto de atualização assinado e, quando existe uma versão mais nova, o pacote de atualização ou instalador correspondente. Tudo o que é baixado é verificado, antes do uso, com a chave pública incorporada ao aplicativo e os hashes do manifesto. Essas solicitações apenas obtêm arquivos; nenhum dado de documento, projeto ou conta é enviado, e o servidor recebe o seu endereço IP, o horário da solicitação e a URL solicitada. Hosts utilizados: a fonte de atualização www.aiworkdeck.com (operada pela Beijing Gongfu, no caminho /update/desktop/) e os downloads de GitHub Release em github.com (o GitHub redireciona para o seu próprio host de armazenamento de arquivos para entregar o arquivo). O site da China tenta primeiro essa fonte de atualização e depois o GitHub; o site internacional tenta primeiro o GitHub e, **se não for possível acessar o GitHub (por exemplo, em uma rede da China continental), recorre a essa fonte de atualização**, que disponibiliza os mesmos arquivos assinados. Builds limpos usam somente a fonte de atualização gravada no instalador, e instâncias isoladas (por exemplo, com AWD_HOME definido) não verificam atualizações."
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
          "text": "O feedback sobre o produto é totalmente opcional. Não inclua nele material de clientes, detalhes de casos nem informações confidenciais."
        },
        {
          "type": "p",
          "text": "O aplicativo de desktop pode, em vez disso, usar o seu próprio provedor de modelos ou um modelo local; nesse caso, o conteúdo de IA não passa pela OpenRouter."
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**Retenção de documentos e conversas no suplemento.** Os conteúdos de documentos enviados em linha e os argumentos e resultados brutos de ferramentas são usados no turno atual e em caches transitórios em memória, não sendo armazenados na fila de solicitações nem no histórico de conversas. O suplemento não cria automaticamente resumos duráveis das conversas. Os conteúdos de entrada em fila expiram após no máximo 30 minutos e podem ser descartados antes disso ou perdidos em uma reinicialização; nesse caso, é necessário um novo envio. As mensagens do usuário, as respostas da IA e o raciocínio permanecem como histórico da conversa **até que o usuário exclua a conversa, sem expiração automática separada**. Isso inclui o texto de documentos colado pelo usuário ou citado pela IA. A exclusão da conversa também remove as solicitações em fila e os resumos derivados e limpa os caches de documentos; os registros de uso para cobrança permanecem. As cópias já espelhadas em um projeto do desktop seguem as regras desse projeto e não são apagadas remotamente pela exclusão da conversa na nuvem. Versões anteriores armazenavam os conteúdos em linha na fila e trechos de ferramentas e resumos no armazenamento de conversas. Os backups operacionais e o material já enviado a terceiros são tratados à parte; esta não é uma promessa de apagamento retroativo de todas as cópias."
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
              "Envios na Plaza",
              "Deleted within 90 days of removal; copies already distributed are unaffected"
            ],
            [
              "Feedback de produto",
              "24 months, or until the reported issue is closed and any reply to you is sent, whichever is later; deleted on request at any time"
            ],
            [
              "Estatísticas de uso",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Logs do servidor",
              "Seis meses civis"
            ],
            [
              "Sincronização do repositório da equipe/escritório (Team Vault)",
              "Mantido enquanto a equipe ou o escritório existir; arquivos excluídos e versões anteriores são mantidos como histórico para que possam ser restaurados; o conteúdo escrito por um membro permanece no repositório da equipe após sua saída. Entre em contato para excluir todo o repositório de uma equipe ou escritório. O conteúdo do repositório só é enviado a modelos de IA quando um membro usa um recurso de IA que o lê (por exemplo, a memória da equipe no chat de IA); não o usamos para treinar modelos"
            ],
            [
              "Painel de carga de trabalho da equipe (opcional)",
              "Nada é aceito até que um administrador do escritório (para equipe fora de escritório: um administrador da equipe) ative o painel; ao ativar, os desktops podem enviar até os últimos 30 dias. Desativá-lo oculta os dados, mas os mantém. Mantido enquanto a equipe existir; uma equipe que muda de escritório leva seu histórico, que os administradores da equipe principal desse escritório podem então ver. Quando um membro exclui a conta, seus dados são anonimizados imediatamente e a equipe mantém apenas totais anônimos; você também pode pedir que os excluamos"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**Sobre a exclusão.** Você mesmo pode encerrar sua conta pela página da sua conta. Em até 30 dias, excluímos o seu perfil, as credenciais, os hashes das chaves de conta e os dados de sessão, e anonimizamos todo o restante que não esteja abrangido pela regra de retenção acima. Além dos logs do servidor e das cópias de backup, que seguem a tabela acima e o parágrafo seguinte, o que permanece é o registro financeiro: linhas de pedidos e de razão contábil, reduzidas ao identificador da transação, ao valor, aos dados fiscais e às datas necessários para cumprir a legislação tributária e societária. Não nos é permitido excluir esse subconjunto mediante solicitação, e nenhum provedor nessa posição pode honestamente prometer o contrário."
        },
        {
          "type": "p",
          "text": "**Histórico de projetos no backup na nuvem.** Desativar o histórico de versões de um projeto (excluir o seu histórico) ou excluir o projeto também exclui do backup na nuvem as cópias do histórico desse projeto (se você estiver off-line, na próxima conexão); as cópias nos backups do servidor são tratadas no parágrafo seguinte."
        },
        {
          "type": "p",
          "text": "**Cópias em backups.** As cópias em backups não desaparecem de imediato quando você exclui conteúdo ou encerra sua conta. Os backups de rotina no armazenamento de backup são excluídos segundo uma regra de expiração de 21 dias, com as versões mais antigas mantidas por mais 7 dias, e os backups de rotina no servidor são substituídos sucessivamente por novos."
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
          "text": "Como exercê-los: edite os seus dados, revogue chaves de conta e encerre sua conta pela página da sua conta; desative as estatísticas de uso nas configurações do desktop. Para qualquer outra coisa, escreva para {__T_E_contactEmail__} informando a qual conta você se refere e o que deseja. Podemos pedir que você comprove a sua identidade e, para isso, não pediremos mais dados de identificação do que o necessário."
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
          "text": "Um pai, mãe ou responsável que tome conhecimento de um caso assim pode entrar em contato conosco pelo endereço {__T_E_contactEmail__}, e tomaremos providências sem demora."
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
          "text": "Para qualquer dúvida, solicitação ou reclamação sobre esta política ou sobre o nosso tratamento dos seus dados pessoais, escreva para {__T_E_contactEmail__}. Respondemos em até um mês."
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
