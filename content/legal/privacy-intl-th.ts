// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { siteConfig, siteConfigOf, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import type { LegalDocument } from './types';

import dictionary from '@/dictionaries/th.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'th');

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
  "summaryLead": "โดยค่าเริ่มต้น เอกสาร โปรเจกต์ และประวัติการทำงานบนเดสก์ท็อปจะอยู่ในเครื่องของคุณเอง เนื้อหาจะออกจากเครื่องก็ต่อเมื่อคุณเลือกใช้คุณสมบัติออนไลน์ เช่น AI หรือส่วนเสริม Office/WPS เราไม่ใช้เนื้อหาของคุณในการฝึกโมเดล และเราไม่ขายข้อมูลส่วนบุคคล",
  "intro": "นโยบายนี้อธิบายว่า {__T_E_nameEn__} เก็บรวบรวม ใช้ จัดเก็บ และเปิดเผยข้อมูลส่วนบุคคลอย่างไรเมื่อคุณใช้ www.workdeck.ai และแอปเดสก์ท็อป AI WorkDeck และคุณมีสิทธิอะไรบ้าง เราแนะนำให้อ่านทั้งฉบับ หากต้องการเพียงสาระสำคัญ สรุปด้านล่างครอบคลุมไว้แล้ว",
  "highlightsTitle": "The short version",
  "highlights": [
    "**The Office/WPS add-in uses cloud processing.** The current document, necessary conversation history and references you select reach our hosted backend, then OpenRouter and the inference provider serving your selected model. Raw document bodies use transient memory; user messages, AI replies and reasoning remain until you delete the conversation. See clauses 6 and 8.",
    "**แอปเดสก์ท็อปจัดเก็บข้อมูลไว้ในเครื่องโดยค่าเริ่มต้น** เมื่อคุณใช้คุณสมบัติออนไลน์ เนื้อหาที่คุณสมบัตินั้นต้องใช้จะถูกส่งไปยังเซิร์ฟเวอร์หรือผู้ให้บริการที่เกี่ยวข้อง ดูข้อ 6 เราไม่ใช้เนื้อหาของคุณในการฝึกโมเดล",
    "**คุกกี้** เว็บไซต์ใช้คุกกี้เพียงเพื่อให้คุณอยู่ในสถานะเข้าสู่ระบบ และเพื่อจดจำเว็บไซต์และภาษาของคุณ ไม่มีคุกกี้วิเคราะห์หรือคุกกี้โฆษณา ดูข้อ 4",
    "**สถิติการใช้งานเดสก์ท็อป**: ปัจจุบันเว็บไซต์ระหว่างประเทศไม่รับสถิติการใช้งานจากแอปเดสก์ท็อป เวอร์ชันในอนาคตจะถามคุณก่อน และจะส่งเฉพาะเมื่อคุณยอมรับเท่านั้น",
    "**ข้อมูลของคุณอาจถูกประมวลผลนอกประเทศที่คุณอยู่** รวมถึงในสิงคโปร์ สหรัฐอเมริกา และจีนแผ่นดินใหญ่ ดูข้อ 6 และ 7",
    "**คุณลบบัญชีได้ด้วยตนเอง**จากหน้าบัญชีของคุณ เราจะลบหรือทำให้ข้อมูลของคุณไม่สามารถระบุตัวตนได้ภายใน 30 วัน ยกเว้นบันทึกธุรกรรมที่กฎหมายกำหนดให้เราต้องเก็บไว้และสำเนาในข้อมูลสำรอง ดูข้อ 8",
    "**สิทธิของคุณ** ได้แก่ การเข้าถึง การแก้ไข การลบ การโอนย้ายข้อมูล การจำกัดการประมวลผล การคัดค้าน และการถอนความยินยอม ระบุไว้ในข้อ 10 โปรดเขียนถึง {__T_E_contactEmail__} เราจะตอบกลับภายในหนึ่งเดือน คุณยังร้องเรียนต่อหน่วยงานคุ้มครองข้อมูลในถิ่นที่คุณอาศัยอยู่ได้ด้วย",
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
          "text": "สำหรับเรื่องใด ๆ เกี่ยวกับความเป็นส่วนตัวหรือการคุ้มครองข้อมูล รวมถึงการใช้สิทธิของคุณ โปรดเขียนถึง {__T_E_contactEmail__} ที่อยู่ดังกล่าวส่งถึงผู้รับผิดชอบด้านการคุ้มครองข้อมูล"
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
          "text": "นับตั้งแต่วันที่นโยบายนี้มีผลบังคับใช้ เราเป็นผู้ควบคุมข้อมูลของเว็บไซต์ระหว่างประเทศ ก่อนวันดังกล่าวผู้ควบคุมข้อมูลคือ Beijing Gongfu เรายังคงประมวลผลข้อมูลบัญชี ธุรกรรม และเนื้อหาที่เก็บรวบรวมไว้ก่อนหน้านั้นภายใต้นโยบายนี้ สิทธิของคุณไม่ได้รับผลกระทบ"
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
            "ข้อมูล",
            "วัตถุประสงค์",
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
              "การชำระเงิน",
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
              "การใช้ AI การอัปโหลด การแชร์ หรือการสำรองข้อมูล",
              "เนื้อหาที่คุณส่ง และบริบทที่คุณสมบัตินั้นต้องใช้",
              "ให้บริการคุณสมบัติที่คุณใช้",
              "สำหรับข้อมูลเกี่ยวกับคุณ: การปฏิบัติตามสัญญา (มาตรา 6(1)(b))"
            ],
            [
              "Product feedback",
              "The text you write, any file or screenshot you attach, app version, and an installation identifier",
              "Diagnose the problem, fix it, and reply to you",
              "Your consent, given by choosing to send it (Art. 6(1)(a))"
            ],
            [
              "สถิติการใช้งานเดสก์ท็อป",
              "ตัวระบุการติดตั้งแบบสุ่ม วันที่ เวอร์ชันแอป และแพลตฟอร์ม จำนวนการใช้งานแยกตามคุณสมบัติ และตามผู้ให้บริการ AI โมเดล เครื่องมือ Skill และประเภทเรื่องงาน การใช้โทเคน ค่าใช้จ่าย และจำนวนนาทีที่ใช้งาน ส่วนเหตุการณ์โดยละเอียดต้องเปิดแยกต่างหาก",
              "Measure activity and feature use, diagnose crashes",
              "ความยินยอมของคุณ (มาตรา 6(1)(a)) เว็บไซต์ระหว่างประเทศไม่รับข้อมูลเหล่านี้จนกว่าแอปเดสก์ท็อปเวอร์ชันใหม่จะได้ขอความยินยอมจากคุณ เมื่อให้ความยินยอมแล้ว คุณปิดได้ทุกเมื่อ"
            ],
            [
              "Server logs",
              "ที่อยู่ IP เวลาที่เข้าถึง URL ของคำขอ (ซึ่งอาจมีชื่อผู้ใช้ ตัวระบุอุปกรณ์ ตัวระบุการสนทนา หรือหมายเลขคำสั่งซื้อ) รหัสสถานะ ขนาดการตอบกลับ หน้าอ้างอิง และข้อมูลเบราว์เซอร์",
              "Keep the service secure, mitigate attacks, diagnose faults",
              "Our legitimate interest in operating a secure service (Art. 6(1)(f))"
            ],
            [
              "การซิงก์คลังความรู้ของทีม/สำนักงาน (Team Vault)",
              "โน้ต Markdown ไฟล์แนบ และชื่อไฟล์/โฟลเดอร์ที่สมาชิกใส่ไว้ในคลังความรู้ของทีมหรือสำนักงาน; บัญชี ID ของผู้เขียนและเวลาของทุกเวอร์ชัน; สถานะการล็อกโฟลเดอร์",
              "ซิงก์คลังความรู้ระหว่างสมาชิกทีม เก็บประวัติเวอร์ชันและย้อนกลับได้ และบังคับใช้การล็อกโฟลเดอร์",
              "Performance of a contract (Art. 6(1)(b))"
            ],
            [
              "บอร์ดปริมาณงานของทีม (ไม่บังคับ)",
              "ต่อสมาชิกต่อวัน: จำนวนนาทีที่ใช้งาน จำนวนครั้งที่เปิดแอป จำนวนรอบสนทนา AI จำนวนการเรียกเครื่องมือ AI จำนวนการแก้ไขโดย AI และด้วยตนเอง จำนวนโครงการที่สร้าง จำนวนงานที่ยังไม่มอบหมาย ต่อโครงการ: จำนวนนาที รอบ AI และการแก้ไข โดยมีชื่อโครงการเฉพาะเมื่อทีมเปิด \"แชร์ชื่อโครงการ\" (มิฉะนั้นเป็นรหัสนิรนาม)",
              "แสดงบอร์ดปริมาณงานแก่ผู้จัดการทีมและสำนักงาน",
              "Performance of a contract (Art. 6(1)(b))"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**เกี่ยวกับสถิติการใช้งาน:** นับตั้งแต่วันที่นโยบายนี้มีผลบังคับใช้ เว็บไซต์ระหว่างประเทศไม่รับสถิติการใช้งานจากแอปเดสก์ท็อป และจะทิ้งข้อมูลใด ๆ ที่ได้รับ ตารางข้างต้นระบุสิ่งที่บันทึกของเซิร์ฟเวอร์เก็บไว้ แอปเดสก์ท็อปเวอร์ชันในอนาคตจะอธิบายก่อนว่าเราได้รับสถิติเหล่านี้และเพราะเหตุใด แล้วถามว่าคุณต้องการเปิดใช้หรือไม่ เมื่อเปิดแล้ว คุณปิดได้ทุกเมื่อในการตั้งค่า โดยส่วนอื่นของผลิตภัณฑ์ไม่เปลี่ยนแปลง เราไม่รับสถิติที่สะสมไว้ก่อนคุณตัดสินใจเลือก สถิติใช้ตัวระบุการติดตั้งแบบสุ่ม ไม่เชื่อมโยงกับบัญชีของคุณ และไม่มีเนื้อหาเอกสาร"
        },
        {
          "type": "p",
          "text": "ในกรณีที่เราอาศัยประโยชน์โดยชอบด้วยกฎหมาย การประมวลผลจะจำกัดอยู่ที่การรักษาความปลอดภัยและการวินิจฉัยข้อผิดพลาด และคุณคัดค้านได้ทุกเมื่อตามข้อ 10"
        },
        {
          "type": "p",
          "text": "คุณต้องให้ข้อมูลที่จำเป็นต่อการสร้างและใช้งานบัญชี ข้อมูลที่จำเป็นสำหรับคุณสมบัติอื่นจะต้องให้เฉพาะเมื่อคุณใช้คุณสมบัตินั้น ทุกสิ่งที่อาศัยความยินยอมเป็นเรื่องที่เลือกได้"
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
            "เอกสาร แฟ้มคดี หรือไฟล์โปรเจกต์ของคุณและเนื้อหาภายใน โดยค่าเริ่มต้นสิ่งเหล่านี้อยู่ในอุปกรณ์ของคุณ ยกเว้นสิ่งที่คุณส่งเมื่อใช้คุณสมบัติออนไลน์",
            "Your desktop AI conversations — the desktop application talks to the model provider directly; hosted processing and retention for the Office/WPS add-in are covered separately in clauses 6 and 8;",
            "Special category data under Art. 9 GDPR: we neither ask for nor want data revealing health, ethnicity, political opinions, religion, trade union membership, sex life or biometric identifiers;",
            "หมายเลขประจำตัวที่ออกโดยรัฐ หมายเลขบัตรชำระเงิน (Stripe เป็นผู้จัดการและเราไม่เคยเห็น) ตำแหน่งที่ตั้ง รายชื่อติดต่อ บันทึกการโทร ข้อความ หรือคลังรูปภาพ (นอกเหนือจากไฟล์ที่คุณเลือกอัปโหลด)",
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
          "text": "เว็บไซต์ตั้งคุกกี้ต่อไปนี้ คุณสามารถบล็อกหรือลบได้ในเบราว์เซอร์ของคุณ:"
        },
        {
          "type": "table",
          "head": [
            "ชื่อ",
            "วัตถุประสงค์",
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
              "จดจำเว็บไซต์ที่คุณเลือก",
              "SameSite=Lax",
              "1 ปี"
            ],
            [
              "awd_lang",
              "จดจำภาษาที่คุณเลือก",
              "SameSite=Lax",
              "1 ปี"
            ]
          ]
        },
        {
          "type": "p",
          "text": "เว็บไซต์ยังเก็บฉบับร่าง Skill ที่ยังทำไม่เสร็จ และเครื่องหมายว่าคุณได้ติดตั้งแอปเดสก์ท็อปแล้ว ไว้ในที่จัดเก็บภายในของเบราว์เซอร์ หน้าที่มีการยืนยันว่าเป็นมนุษย์จะส่งที่อยู่ IP และสัญญาณของเบราว์เซอร์และอุปกรณ์ของคุณไปยัง Cloudflare เพื่อการยืนยันและเพื่อปรับปรุงการตรวจจับบอตของ Cloudflare"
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
            "การปรับปรุงผลิตภัณฑ์: ข้อมูลรวมจากสถิติการใช้งานที่แสดงว่าคุณสมบัติใดถูกใช้ และผู้ใช้เลิกใช้กลางคันที่จุดใด",
            "Handling your feedback: reading what you send, reproducing the problem, fixing it and replying to you;",
            "ข้อผูกพันตามกฎหมาย: การเก็บรักษาบันทึกภาษีและบัญชีที่กฎหมายกำหนด;",
            "การสื่อสารกับคุณ: การเปลี่ยนแปลงบริการ เหตุการณ์ด้านความปลอดภัย และการเปลี่ยนแปลงข้อกำหนด"
          ]
        },
        {
          "type": "p",
          "text": "เราไม่ใช้ข้อมูลนี้เพื่อวัตถุประสงค์อื่นใด หากมีความจำเป็นในอนาคต เราจะขอความยินยอมจากคุณแยกต่างหาก เราไม่ใช้ข้อมูลส่วนบุคคลเพื่อการโฆษณาตามเป้าหมายหรือการกำหนดราคาแตกต่างกัน และไม่ส่งอีเมลการตลาดเว้นแต่คุณจะร้องขอ"
        }
      ]
    },
    {
      "id": "third-parties",
      "title": "6. การเปิดเผยข้อมูลและบุคคลที่สาม",
      "blocks": [
        {
          "type": "callout",
          "text": "**ผู้รับคำขอ AI จากส่วนเสริม** คำขอจากส่วนเสริมอย่างเป็นทางการจะไปยังแบ็กเอนด์คลาวด์ของ AI WorkDeck จากนั้นไปยัง **OpenRouter** แล้วจึงไปยังผู้ให้บริการ inference ที่ให้บริการโมเดลที่เลือก ผู้พัฒนาโมเดลที่มีให้ใช้งาน ได้แก่ DeepSeek, Z.ai, Moonshot AI, Alibaba/Qwen, Anthropic, Google, OpenAI และ xAI ผู้พัฒนาโมเดลและผู้ให้บริการ inference อาจแตกต่างกันไปขึ้นอยู่กับเส้นทางการส่งข้อมูล คำขอประกอบด้วยคำถามปัจจุบัน ประวัติบทสนทนาที่จำเป็น เอกสารปัจจุบัน และข้อมูลอ้างอิงที่ผู้ใช้เลือก OpenRouter และผู้ให้บริการ inference แต่ละรายมีนโยบายการเก็บรักษา การฝึกโมเดล และสถานที่ประมวลผลของตนเอง กฎการประมวลผลชั่วคราวของเราไม่รับประกันว่าบุคคลที่สามจะไม่เก็บรักษาข้อมูลเลย ดูรายชื่อผู้ให้บริการของ OpenRouter (https://openrouter.ai/providers/) และนโยบายความเป็นส่วนตัวของ OpenRouter (https://openrouter.ai/privacy/)"
        },
        {
          "type": "p",
          "text": "เราไม่ให้ข้อมูลส่วนบุคคลของคุณแก่บุคคลที่สาม ยกเว้นในกรณีต่อไปนี้"
        },
        {
          "type": "table",
          "head": [
            "ผู้รับข้อมูล",
            "ข้อมูล",
            "วัตถุประสงค์",
            "สถานที่ตั้ง"
          ],
          "rows": [
            [
              "Stripe",
              "หมายเลขคำสั่งซื้อ จำนวนเงิน สกุลเงิน คำอธิบายรายการ ประเทศที่ใช้ในการออกบิลของคุณ และหมายเลขทะเบียนภาษีที่คุณกรอก รายละเอียดบัตรจะถูกส่งไปยัง Stripe โดยตรงและไม่ถึงเราเลย",
              "รับชำระเงิน คำนวณและเก็บภาษี ดำเนินการคืนเงินและ chargeback",
              "สหรัฐอเมริกาและที่ตั้งอื่นตามที่ Stripe เผยแพร่"
            ],
            [
              "{__T_G_nameEn__}",
              "ข้อมูลที่เก็บบนเซิร์ฟเวอร์ของเว็บไซต์ระหว่างประเทศและในข้อมูลสำรอง",
              "เป็นผู้ถือบัญชีเซิร์ฟเวอร์และบัญชีที่เก็บข้อมูลสำรอง",
              "จีนแผ่นดินใหญ่ โดยข้อมูลจัดเก็บในสิงคโปร์"
            ],
            [
              "Zhen Shan Mei Grace Legacy Limited (ฮ่องกง)",
              "ไฟล์ที่ส่งต่อผ่านการอัปโหลดจากโทรศัพท์",
              "เป็นผู้ถือบัญชีที่เก็บข้อมูลสำหรับการอัปโหลดจากโทรศัพท์",
              "ฮ่องกง โดยไฟล์จัดเก็บในสิงคโปร์"
            ],
            [
              "OpenRouter, Inc. และผู้ให้บริการอนุมานของโมเดลที่คุณเลือก",
              "เนื้อหาที่คุณส่งไปยัง AI และคีย์โควตาที่ออกให้แก่คุณ",
              "กำหนดเส้นทางการเรียกใช้โมเดล และวัดปริมาณการใช้งาน",
              "สหรัฐอเมริกา ส่วนผู้ให้บริการอนุมานขึ้นอยู่กับโมเดล"
            ],
            [
              "GitHub, Inc.",
              "ข้อมูลคำขอเครือข่ายขณะดาวน์โหลดตัวติดตั้ง",
              "ให้บริการโฮสต์ตัวติดตั้งและโค้ดโอเพนซอร์ส",
              "สหรัฐอเมริกา"
            ],
            [
              "Alibaba Cloud",
              "ข้อมูลที่จัดเก็บในเว็บไซต์ ฐานข้อมูล ข้อมูลสำรอง และไฟล์ที่อัปโหลด",
              "โฮสติ้งและการจัดเก็บ",
              "สิงคโปร์"
            ],
            [
              "Resend",
              "ที่อยู่อีเมลและข้อความ",
              "ส่งรหัสและการแจ้งเตือน",
              "สหรัฐอเมริกา"
            ],
            [
              "Alibaba Cloud Direct Mail",
              "ที่อยู่อีเมลและรหัส",
              "ส่งรหัสไปยังกล่องจดหมายในจีนแผ่นดินใหญ่",
              "จีนแผ่นดินใหญ่"
            ],
            [
              "Cloudflare",
              "ที่อยู่ IP สัญญาณของเบราว์เซอร์และอุปกรณ์",
              "การยืนยันว่าเป็นมนุษย์",
              "สหรัฐอเมริกาและเครือข่ายทั่วโลกของ Cloudflare"
            ],
            [
              "Bocha, Qichacha, Tushare, PKULaw",
              "คำค้นเมื่อคุณใช้การค้นหา",
              "การค้นหาเว็บ บริษัท หลักทรัพย์ และกฎหมาย",
              "จีนแผ่นดินใหญ่"
            ],
            [
              "Alibaba Cloud OCR และ Tingwu",
              "รูปภาพหรือไฟล์บันทึกเสียงที่คุณส่ง",
              "การรู้จำข้อความ การถอดเสียงเป็นข้อความ",
              "จีนแผ่นดินใหญ่"
            ],
            [
              "App Store และผู้ขายที่ลงทะเบียนไว้คือ Beijing Jingwei Zi Yi Technology Co Ltd; Google Play และผู้พัฒนาที่ลงทะเบียนไว้คือ Zhen Shan Mei Grace Legacy Limited",
              "บันทึกการซื้อผ่านร้านค้าของคุณ",
              "ดำเนินการซื้อผ่านร้านค้า",
              "สหรัฐอเมริกา จีนแผ่นดินใหญ่ ฮ่องกง"
            ],
            [
              "กล่องรับความคิดเห็น",
              "เฉพาะข้อเสนอแนะที่คุณเลือกส่งด้วยตัวเอง พร้อมสิ่งที่คุณแนบมาด้วยเท่านั้น",
              "วินิจฉัยและแก้ไขปัญหาที่คุณรายงาน",
              "สิงคโปร์; จีนแผ่นดินใหญ่สำหรับเวอร์ชันก่อน 0.93.0"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**เรื่องที่ว่าเนื้อหา AI ถูกส่งไปที่ใดจริงควรอธิบายไว้** การเชื่อมต่อโดยตรงจากเดสก์ท็อปที่อธิบายด้านล่างไม่ใช้กับส่วนเสริม Office/WPS ซึ่งใช้เส้นทางผ่านโฮสต์ตามที่ระบุไว้ในข้อนี้ เมื่อคุณใช้ช่องทาง AI ของแพลตฟอร์มในแอปเดสก์ท็อป เนื้อหาของคุณจะส่งจากเครื่องของคุณไปยัง OpenRouter **โดยตรง** และไม่ผ่านเซิร์ฟเวอร์ของเราเลย เราเพียงออกคีย์โควตาและไม่สามารถเห็นการสนทนาของคุณ เมื่อคุณใช้ “การร่าง Skill โดยมี AI ช่วย” บนเว็บไซต์ ข้อความสรุปความต้องการที่คุณพิมพ์จะถูกเซิร์ฟเวอร์ของเราส่งต่อไปยัง OpenRouter เนื้อหาอาจถูกประมวลผลนอกประเทศที่คุณอยู่ เมื่อเว็บไซต์ระหว่างประเทศออกคีย์ AI ของแพลตฟอร์มและรายการโมเดลให้คุณ ระบบจะค้นหาประเทศหรือภูมิภาคของคุณจากที่อยู่ IP ในฐานข้อมูลที่เก็บบนเซิร์ฟเวอร์ของเราเอง เพื่อตัดสินว่าโมเดลใดใช้ได้ในภูมิภาคของคุณ การค้นหานี้ไม่ถูกส่งให้บุคคลที่สาม ทั้งที่อยู่ IP และผลลัพธ์ของคุณไม่ถูกจัดเก็บ และรหัสดังกล่าวถูกแคชไว้เฉพาะในอุปกรณ์ของคุณไม่เกิน 24 ชั่วโมง"
        },
        {
          "type": "p",
          "text": "**การตรวจสอบอัปเดตแอป** เมื่อเลือกเว็บไซต์แล้ว แอปเดสก์ท็อปจะดาวน์โหลดรายการอัปเดตที่ลงลายเซ็นเป็นระยะ และเมื่อมีเวอร์ชันใหม่กว่า จะดาวน์โหลดแพ็กเกจอัปเดตหรือตัวติดตั้งที่ตรงกัน ทุกสิ่งที่ดาวน์โหลดจะถูกตรวจสอบกับกุญแจสาธารณะที่ฝังในแอปและค่าแฮชในรายการอัปเดตก่อนนำไปใช้ คำขอเหล่านี้เพียงดึงไฟล์เท่านั้น ไม่มีการอัปโหลดข้อมูลเอกสาร โปรเจกต์ หรือบัญชี และเซิร์ฟเวอร์จะได้รับที่อยู่ IP ของคุณ เวลาที่ส่งคำขอ และ URL ของคำขอ โฮสต์ที่ใช้ได้แก่ แหล่งอัปเดต www.aiworkdeck.com (ดำเนินการโดย Beijing Gongfu เส้นทาง /update/desktop/) และการดาวน์โหลด GitHub Release บน github.com (GitHub จะเปลี่ยนเส้นทางไปยังโฮสต์จัดเก็บไฟล์ของตนเองเพื่อส่งไฟล์) เว็บไซต์จีนจะลองแหล่งอัปเดตดังกล่าวก่อนและ GitHub เป็นลำดับที่สอง ส่วนเว็บไซต์ระหว่างประเทศจะลอง GitHub ก่อน และ**หากเข้าถึง GitHub ไม่ได้ (เช่น บนเครือข่ายในจีนแผ่นดินใหญ่) จะเปลี่ยนไปใช้แหล่งอัปเดตดังกล่าวแทน** ซึ่งให้บริการไฟล์ที่ลงลายเซ็นชุดเดียวกัน บิลด์แบบคลีนใช้เฉพาะแหล่งอัปเดตที่ประทับไว้ในตัวติดตั้ง และอินสแตนซ์แบบแยก (เช่น ที่ตั้งค่า AWD_HOME) จะไม่ตรวจสอบอัปเดต"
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
          "text": "เราอาจเปิดเผยข้อมูลเมื่อกฎหมายกำหนด: เพื่อปฏิบัติตามคำสั่งที่มีผลผูกพันจากศาลหรือหน่วยงานที่มีอำนาจเหนือเรา เมื่อจำเป็นเพื่อคุ้มครองผลประโยชน์อันสำคัญยิ่งของบุคคลใดๆ หรือเมื่อคุณได้เปิดเผยข้อมูลต่อสาธารณะด้วยตนเอง หากกฎหมายอนุญาตให้เราแจ้งคุณเกี่ยวกับคำขอดังกล่าว เราจะแจ้งให้ทราบ ในกรณีควบรวมกิจการ แบ่งแยก หรือโอนย้ายสินทรัพย์ เราจะโอนข้อมูลส่วนบุคคลไปพร้อมกับธุรกิจ โดยจะแจ้งชื่อและช่องทางติดต่อของผู้รับให้คุณทราบล่วงหน้า และผู้รับต้องปฏิบัติตามนโยบายนี้ต่อไป"
        }
      ]
    },
    {
      "id": "cross-border",
      "title": "7. การโอนข้อมูลระหว่างประเทศ",
      "blocks": [
        {
          "type": "p",
          "text": "{__T_C_crossBorder__}"
        },
        {
          "type": "p",
          "text": "การส่งความคิดเห็นเกี่ยวกับผลิตภัณฑ์เป็นเรื่องที่เลือกได้ทั้งหมด โปรดอย่าใส่เอกสารของลูกค้า รายละเอียดคดี หรือข้อมูลลับลงในความคิดเห็น"
        },
        {
          "type": "p",
          "text": "แอปเดสก์ท็อปสามารถใช้ผู้ให้บริการโมเดลของคุณเองหรือโมเดลในเครื่องแทนได้ ในกรณีนั้นเนื้อหา AI จะไม่ผ่าน OpenRouter"
        }
      ]
    },
    {
      "id": "retention",
      "title": "8. How long we keep it",
      "blocks": [
        {
          "type": "callout",
          "text": "**การเก็บรักษาเอกสารและการสนทนาของส่วนเสริม** เนื้อหาเอกสารที่ส่งแบบอินไลน์และอาร์กิวเมนต์/ผลลัพธ์ดิบของเครื่องมือใช้สำหรับรอบการทำงานปัจจุบันและแคชชั่วคราวในหน่วยความจำ ไม่จัดเก็บในคิวคำขอหรือประวัติการสนทนา ส่วนเสริมไม่สร้างสรุปการสนทนาแบบถาวรโดยอัตโนมัติ เนื้อหาอินพุตที่อยู่ในคิวจะหมดอายุภายในไม่เกิน 30 นาที และอาจถูกนำออกก่อนหน้านั้นหรือสูญหายเมื่อรีสตาร์ต ซึ่งต้องอัปโหลดใหม่ ข้อความของผู้ใช้ คำตอบของ AI และการให้เหตุผลจะคงอยู่เป็นประวัติการสนทนา**จนกว่าผู้ใช้จะลบการสนทนา โดยไม่มีการหมดอายุอัตโนมัติแยกต่างหาก** ซึ่งรวมถึงข้อความจากเอกสารที่ผู้ใช้วางหรือที่ AI ยกมาอ้าง การลบการสนทนายังลบคำขอในคิวและสรุปที่สร้างต่อยอด และล้างแคชเอกสาร ส่วนบันทึกการใช้งานเพื่อการเรียกเก็บเงินยังคงอยู่ สำเนาที่ได้ซิงก์ไปยังโปรเจกต์บนเดสก์ท็อปแล้วจะเป็นไปตามกฎของโปรเจกต์นั้น และจะไม่ถูกลบจากระยะไกลเมื่อลบการสนทนาบนคลาวด์ เวอร์ชันก่อนหน้านี้จัดเก็บเนื้อหาแบบอินไลน์ในคิว และจัดเก็บข้อความตัดตอนจากเครื่องมือและสรุปในที่เก็บการสนทนา ข้อมูลสำรองเพื่อการดำเนินงานและเนื้อหาที่ส่งให้บุคคลที่สามไปแล้วเป็นเรื่องแยกต่างหาก ข้อความนี้ไม่ใช่คำมั่นว่าจะลบสำเนาทุกชุดย้อนหลัง"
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
              "สถิติการใช้งาน",
              "24 months, then deleted on a rolling basis"
            ],
            [
              "Server logs",
              "หกเดือนปฏิทิน"
            ],
            [
              "การซิงก์คลังความรู้ของทีม/สำนักงาน (Team Vault)",
              "เก็บไว้ตราบเท่าที่ทีมหรือสำนักงานยังคงอยู่ ไฟล์ที่ถูกลบและเวอร์ชันก่อนหน้าจะเก็บเป็นประวัติเพื่อให้กู้คืนได้ เนื้อหาที่สมาชิกเขียนยังคงอยู่ในคลังของทีมแม้สมาชิกนั้นออกจากทีม ติดต่อเราเพื่อลบคลังความรู้ทั้งหมดของทีมหรือสำนักงาน เนื้อหาในคลังจะถูกส่งไปยังโมเดล AI เฉพาะเมื่อสมาชิกใช้ฟีเจอร์ AI ที่อ่านเนื้อหานั้น (เช่น หน่วยความจำของทีมในแชต AI) และเราไม่นำไปใช้ฝึกโมเดล"
            ],
            [
              "บอร์ดปริมาณงานของทีม (ไม่บังคับ)",
              "จะไม่รับข้อมูลใดจนกว่าผู้ดูแลสำนักงาน (ทีมที่ไม่อยู่ในสำนักงาน: ผู้ดูแลทีม) จะเปิดบอร์ด เมื่อเปิดแล้วเดสก์ท็อปส่งย้อนหลังได้สูงสุด 30 วัน เมื่อปิด ข้อมูลจะถูกซ่อนแต่ยังเก็บไว้ เก็บไว้ตราบที่ทีมยังอยู่ หากทีมย้ายไปสำนักงานอื่น ประวัติจะย้ายตามไป และผู้ดูแลทีมสำนักงานใหญ่ของสำนักงานนั้นจะเห็นได้ เมื่อสมาชิกลบบัญชี ข้อมูลของสมาชิกจะถูกทำให้เป็นนิรนามทันที ทีมจะเหลือเพียงยอดรวมแบบไม่ระบุตัวตน และสามารถติดต่อเราเพื่อขอลบได้"
            ]
          ]
        },
        {
          "type": "callout",
          "text": "**เรื่องการลบ** คุณปิดบัญชีได้ด้วยตนเองจากหน้าบัญชีของคุณ ภายใน 30 วัน เราจะลบโปรไฟล์ ข้อมูลรับรอง ค่าแฮชของคีย์บัญชี และข้อมูลเซสชันของคุณ และเราจะทำให้ข้อมูลอื่นทั้งหมดที่ไม่อยู่ภายใต้หลักเกณฑ์การเก็บรักษาข้างต้นไม่สามารถระบุตัวตนได้ นอกจากบันทึกของเซิร์ฟเวอร์และสำเนาสำรอง ซึ่งเป็นไปตามตารางข้างต้นและย่อหน้าถัดไป สิ่งที่ยังคงอยู่คือบันทึกทางการเงิน ได้แก่ แถวรายการคำสั่งซื้อและบัญชีแยกประเภท ที่ตัดเหลือเพียงตัวระบุธุรกรรม จำนวนเงิน ข้อมูลภาษี และวันที่ที่จำเป็นต่อการปฏิบัติตามกฎหมายภาษีและกฎหมายบริษัท ข้อมูลส่วนนั้นเราไม่ได้รับอนุญาตให้ลบตามคำขอ และไม่มีผู้ให้บริการรายใดในสถานะเช่นนี้จะสัญญาเป็นอย่างอื่นได้อย่างซื่อตรง"
        },
        {
          "type": "p",
          "text": "**ประวัติโปรเจกต์ในการสำรองข้อมูลบนคลาวด์** การปิดประวัติเวอร์ชันของโปรเจกต์ (ลบประวัติ) หรือการลบโปรเจกต์ จะลบสำเนาประวัติของโปรเจกต์นั้นออกจากการสำรองข้อมูลบนคลาวด์ด้วย (หากออฟไลน์ จะลบเมื่อเชื่อมต่อครั้งถัดไป) สำเนาในข้อมูลสำรองของเซิร์ฟเวอร์เป็นไปตามย่อหน้าถัดไป"
        },
        {
          "type": "p",
          "text": "**สำเนาในข้อมูลสำรอง** สำเนาในข้อมูลสำรองไม่หายไปทันทีเมื่อคุณลบเนื้อหาหรือปิดบัญชี ข้อมูลสำรองตามปกติในที่เก็บข้อมูลสำรองจะถูกลบตามกฎหมดอายุ 21 วัน โดยเวอร์ชันเก่าเก็บไว้อีก 7 วัน และข้อมูลสำรองตามปกติบนเซิร์ฟเวอร์จะถูกแทนที่ด้วยชุดใหม่ตามลำดับ"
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
          "text": "วิธีใช้สิทธิ: แก้ไขรายละเอียดของคุณ เพิกถอนคีย์บัญชี และปิดบัญชีได้จากหน้าบัญชีของคุณ ปิดสถิติการใช้งานได้ในการตั้งค่าของเดสก์ท็อป สำหรับเรื่องอื่น โปรดเขียนถึง {__T_E_contactEmail__} โดยระบุว่าหมายถึงบัญชีใดและต้องการอะไร เราอาจขอให้คุณยืนยันตัวตน และจะไม่ขอข้อมูลระบุตัวตนเกินกว่าที่จำเป็นต่อการนั้น"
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
          "text": "บิดามารดาหรือผู้ปกครองที่ทราบถึงกรณีเช่นนี้สามารถติดต่อเราที่ {__T_E_contactEmail__} และเราจะดำเนินการโดยไม่ชักช้า"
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
          "text": "หากมีคำถาม คำขอ หรือข้อร้องเรียนใด ๆ เกี่ยวกับนโยบายนี้หรือการจัดการข้อมูลส่วนบุคคลของคุณโดยเรา โปรดเขียนถึง {__T_E_contactEmail__} เราจะตอบกลับภายในหนึ่งเดือน"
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
