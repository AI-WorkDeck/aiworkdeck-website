import dictionary from '@/dictionaries/en.json';
import { companyLegalContent } from './company-content';
const C = companyLegalContent(dictionary.companyEntity, 'en');

import { FREE_CREDIT_RULE_DATE, gongfuCanMove, INTL_LAUNCH_DATE, SITE_LEGAL_EFFECTIVE_DATE, siteConfig } from '@/lib/site-config';
import { longDate } from '@/lib/long-date';
import { previousTextsPath } from './previous-link';
import type { LegalDocument } from './types';

/**
 * 国际站（workdeck.ai）的服务条款——英文版，本站的准据文本。
 *
 * 与境内版同构、同 section id，缔约主体为美国公司，保留原适用香港法、争议提交 HKIAC 的约定。
 * 主体信息一律从 siteConfig.legalEntity 插值，**不在文本里写死任何公司名**。
 */

const E = siteConfig.legalEntity;

export const termsIntlEn: LegalDocument = {
    eyebrow: 'Legal',
    title: 'Terms of Service',
    effectiveLabel: `Effective ${SITE_LEGAL_EFFECTIVE_DATE} · ${C.revision}`,
    intro: `These Terms form an agreement between you and ${E.nameEn} ("we", "us") covering ${siteConfig.host}, the AI WorkDeck desktop application, the Office add-ins, the Skill and plugin plazas and related services (together, the "Service"). By registering an account, generating an account key or otherwise using the Service, you confirm that you have read, understood and accepted these Terms. For accounts registered before these Terms took effect, see clause 1.`,
    highlightsTitle: 'The short version',
    highlights: [
        '**AI output is not legal advice.** We do not provide legal services and no lawyer-client or agency relationship arises from your use of the Service. AI output may contain incorrect facts, repealed provisions and cases that do not exist. You must verify it independently before relying on it.',
        '**You are responsible for what you send to the AI.** Content you send through the platform AI channel is transmitted to a model provider in the United States. Do not submit material you are not permitted to disclose.',
        '**An account key is equivalent to your credentials.** It is shown in full only once; the consequences of disclosure are yours. Revoke it in your account immediately if it leaks.',
        '**Credits granted by us (creator earnings, gifts, redemption codes) expire 24 months after they are credited and cannot be withdrawn.** Credits you top up yourself never expire and can be refunded when you close your account. Spending draws on the expiring balance first. Credits given to new accounts at sign-up are for the AI and other services charged by use; they cannot buy features or plugins.',
        '**If you are a consumer in the EU, EEA or UK, buying Credits starts immediate performance and ends your 14-day right of withdrawal for that purchase.** You are asked to confirm this at checkout. We still refund a purchase whose Credits you have not spent — see clause 7.',
        '**Our liability is capped** — see clause 12. The cap does not exclude liability for our wilful misconduct or gross negligence, for death or personal injury, or for anything the law does not allow us to exclude.',
        `**Disputes go to arbitration before ${E.forum.en} under ${E.governingLaw.en}** — see clause 16. If you are a consumer, that clause does not take away the protections of the mandatory law where you live.`,
        C.separateServices,
    ],
    tocTitle: 'Contents',
    sections: [
        {
            id: 'parties',
            title: '1. Parties and scope',
            blocks: [
                {
                    type: 'p',
                    text: C.operator,
                },
                {
                    type: 'p',
                    text: `These Terms cover ${siteConfig.host}, the desktop application, the Office add-ins, the Skill and plugin plazas, and other related services we may offer. Parts of the desktop application released under an open-source license (see the LICENSE file in the code repository) are additionally governed by that license; where the license conflicts with these Terms, the license prevails for those parts.`,
                },
                {
                    type: 'callout',
                    text: C.separateServices,
                },
                {
                    type: 'p',
                    text: `Original contracting parties for accounts registered before 21:00 on ${longDate(INTL_LAUNCH_DATE, 'en')} (Beijing time) are the Hong Kong company or Beijing Gongfu, as identified in [previously applicable texts](${previousTextsPath('en')}). The US company provides the new service under these Terms to new accounts and accounts that validly change contract. Beijing Gongfu holds the server and backup accounts; that does not make it another party to the new contract.`,
                },
                {
                    type: 'p',
                    text: `**Accounts registered earlier.** For an existing account, your previous service relationship ends and the US company takes over your account, balance and purchased entitlements under these Terms only when you expressly agree to the change of contract. Continued use is not agreement, and the previous company's accrued liabilities and your existing claims are not waived. If you do not agree, your previous contract and current services continue; you must agree first to make a new payment on the website.${gongfuCanMove() ? '' : ' Accounts whose original contracting party is Beijing Gongfu cannot change contract or make new payments on the website for now.'} Buying with your existing balance continues as before. Amounts you paid for the international site earlier count towards the liability cap in clause 12.`,
                },
                {
                    type: 'p',
                    text: 'These Terms exist in English and Chinese. In the event of any discrepancy, the English version prevails.',
                },
            ],
        },
        {
            id: 'eligibility',
            title: '2. Who may use the Service',
            blocks: [
                {
                    type: 'p',
                    text: 'The Service is designed for practitioners and organizations working in law, compliance and adjacent fields, and assumes users capable of exercising professional judgement. You confirm that you have the legal capacity to enter into these Terms, or that you are duly authorised to accept them on behalf of your organization.',
                },
                {
                    type: 'p',
                    text: 'The Service is not offered to anyone under 18. We do not knowingly provide it to, or collect information from, children.',
                },
                {
                    type: 'p',
                    text: 'You are responsible for checking that your use of the Service is lawful where you are, including any export control, sanctions or professional-practice restriction that applies to you. We may decline or discontinue service where providing it would breach sanctions or export control rules binding on us.',
                },
            ],
        },
        {
            id: 'account',
            title: '3. Accounts and account keys',
            blocks: [
                {
                    type: 'p',
                    text: 'Registration requires a username, an email address and a password. You must provide accurate information and keep your credentials secure. Losses caused by your own failure to do so are yours to bear.',
                },
                {
                    type: 'p',
                    text: 'An account key (a string beginning with awdk_) connects the desktop application and the Office add-ins to your website account. We store only its hash, never the plaintext, so a lost key cannot be recovered — only replaced. Each account may hold at most ten active keys.',
                },
                {
                    type: 'callout',
                    text: '**Whoever holds your account key is treated as you.** Guard it as you would a password; do not transfer, sell or publish it. If it leaks, revoke it in your account immediately. Everything done, and every charge incurred, with that key before revocation is your responsibility.',
                },
                {
                    type: 'p',
                    text: 'We may suspend or close an account where reasonably necessary: breach of these Terms or of the law, use of the account to attack or abuse the Service, prolonged anomalous activity, or suspected fraud. Except in urgent cases we will notify you first and give you a chance to put the matter right. If we close your account without cause, we refund unspent topped-up Credits.',
                },
            ],
        },
        {
            id: 'ai',
            title: '4. What the AI features are, and are not',
            blocks: [
                {
                    type: 'callout',
                    text: '**The Service is a tool, not a legal service.** We are not a law firm, we do not give legal advice, and no lawyer-client, agency or other professional relationship arises from your use of the Service. Everything the AI produces — drafts, review comments, risk ratings, citation-check results — is working material for your consideration and is not a substitute for your own professional judgement.',
                },
                {
                    type: 'p',
                    text: 'You accept the inherent limits of large language models: output is generated statistically rather than retrieved, and may contain statements contrary to fact, provisions that have been repealed or amended, and cases that do not exist or do not say what is claimed (commonly called "hallucination"). Features such as citation checking reduce but cannot eliminate this risk.',
                },
                {
                    type: 'p',
                    text: 'The models available through the platform AI channel are trained predominantly on materials in English and Chinese and reflect that bias. Output about any particular jurisdiction — including your own — may be wrong in ways that are not obvious. Nothing in the Service is tuned to the law of any specific country.',
                },
                {
                    type: 'p',
                    text: 'Accordingly, you undertake to verify AI output independently before using it in any external deliverable, any advice to a client, or any filing with a court or administrative authority. Consequences of using unverified output are yours.',
                },
                {
                    type: 'p',
                    text: 'You must also observe the professional conduct and confidentiality rules that apply to you. Before submitting client or matter materials to the AI, you are responsible for deciding whether client consent is required and whether doing so is permitted in your jurisdiction and by your firm.',
                },
            ],
        },
        {
            id: 'content',
            title: '5. Your content and data',
            blocks: [
                {
                    type: 'p',
                    text: 'The desktop application uses a local-first design. Your documents, projects and work records are stored on your own device by default. Except for project-catalogue information and the computer name uploaded automatically after sign-in, and content handled under the Privacy Policy when you use online or cloud features or send feedback, we do not upload, retain or access them.',
                },
                {
                    type: 'p',
                    text: 'The exceptions are features you trigger yourself. When you use the platform AI channel, the content you choose to send is processed by a model provider. When you use plugins that require network access (speech synthesis, document parsing), the relevant content goes to that provider. When you use the team vault, mobile uploads or cloud backup, the relevant content is stored on a server. When you send us product feedback, the text and any attachment you include are uploaded to our feedback inbox. The Privacy Policy sets out each of these flows and where the servers are.',
                },
                {
                    type: 'p',
                    text: 'You warrant that what you submit to the Service contains no information you are not permitted to disclose, no material infringing third-party intellectual property or trade secrets, and nothing unlawful. Claims, disputes or penalties arising from your content are yours to bear.',
                },
                {
                    type: 'p',
                    text: 'You keep all rights in your own content. We do not use your documents to train models, and we do not pass them to anyone except as the Privacy Policy describes.',
                },
            ],
        },
        {
            id: 'marketplace',
            title: '6. Skill plaza and plugin plaza',
            blocks: [
                {
                    type: 'callout',
                    text: '**Paid submissions are not open on this site yet.** The plaza here currently lists free and first-party entries only. You can submit a free entry now; the creator revenue share described below applies from the point at which we open paid submissions, and we will announce that before it happens.',
                },
                {
                    type: 'p',
                    text: 'You may submit entries to the Skill or plugin plaza. By submitting, you represent and warrant that the content is your own or fully licensed to you, that it infringes no third-party intellectual property, trade secret or other right, and that it contains no malicious code.',
                },
                {
                    type: 'p',
                    text: 'So that we can run the plaza, you grant us a worldwide, non-exclusive, sublicensable, royalty-free license to store, reproduce, display and distribute your submission, to make it available for installation and update, and to quote and display it as reasonably needed to promote the Service. The license ends when your content is removed from the plaza, without affecting copies already distributed.',
                },
                {
                    type: 'p',
                    text: 'We may review submissions and may decline to publish, or remove, content that appears to infringe, contains malicious code, is not fit to ship, or breaches the law or these Terms. Review is not an endorsement or warranty of quality, security or legality.',
                },
                {
                    type: 'callout',
                    text: '**Judge third-party content for yourself.** Community-contributed Skills and plugins are not built by us and we make no warranty as to their function, accuracy or security. Losses arising from their use are for the contributor to answer for.',
                },
                {
                    type: 'p',
                    text: 'Once paid submissions open: when a paid entry sells, the creator immediately receives 70% of the transaction value as Credits (the platform retains 30%). Crediting happens at the moment of sale — no request, no waiting for manual settlement. Entitlements granted by redemption code are platform-funded promotion and generate no creator share.',
                },
                {
                    type: 'callout',
                    text: '**Creator earnings are settled in Credits. They cannot be converted to cash or withdrawn.** Credits can be spent on plaza items, feature unlocks and platform AI, and are valid for 24 months from crediting. Factor this in when you price a submission; if this settlement method is not acceptable to you, please do not submit paid entries.',
                },
                {
                    type: 'p',
                    text: 'You are responsible for your own tax position on anything you earn through the plaza. We do not withhold, and we do not issue tax documents on your behalf.',
                },
            ],
        },
        {
            id: 'payment',
            title: '7. Credits: payment, spending, tax and cancellation',
            blocks: [
                {
                    type: 'p',
                    text: `Credits are the single unit of account across the Service. Topping up gives you Credits, which are used directly for platform AI, Skill and plugin purchases and feature unlocks — there is no separate "allocation" step. Website payments on the international site are collected by Zhen Shan Mei Grace Legacy US Limited through its Stripe account. From 21:00 on ${longDate(INTL_LAUNCH_DATE, 'en')} (Beijing time), payments are taken only from new accounts and accounts that have agreed to the change of contract. The change of contract does not release the original contracting party from its refund obligations for earlier payments. The amount and description shown at checkout govern. Purchases inside the mobile app are handled by the app store and its registered developer or seller: Zhen Shan Mei Grace Legacy Limited (a Hong Kong company) on Google Play. You may request a refund of those purchases through the store's process, without affecting your rights under these Terms or the law.`,
                },
                { type: 'p', text: 'Credits fall into two classes with different rights:' },
                {
                    type: 'table',
                    head: ['Class', 'Source', 'Expiry', 'Refundable'],
                    rows: [
                        ['Topped-up Credits', 'Your own top-up', 'Never expire', 'Refundable on account closure'],
                        [
                            'Granted Credits',
                            'Creator earnings, gifts, redemption codes',
                            '24 months from crediting',
                            'Not withdrawable or refundable',
                        ],
                    ],
                },
                {
                    type: 'p',
                    text: `**Credits given at sign-up can only be used for services charged by use**, such as platform AI, law search, speech transcription and text recognition. They cannot buy Skills, plugins or feature unlocks. Credits given before ${FREE_CREDIT_RULE_DATE} are not affected.`,
                },
                {
                    type: 'callout',
                    text: `**Spending draws on granted Credits first, and within each class the soonest to expire goes first.** This order works in your favor: the balance that would expire is used up first. Your account page shows both balances and the next expiry date. Buying Skills, plugins or feature unlocks does not draw on the Credits given at sign-up, except Credits given before ${FREE_CREDIT_RULE_DATE}.`,
                },
                {
                    type: 'p',
                    text: 'Credits are an accounting record of consideration paid. They are not a prepaid card or any form of electronic money: they bear no interest, cannot be transferred to another person, and cannot be used anywhere except within the Service on this site.',
                },
                {
                    type: 'callout',
                    text: '**Platform AI is charged against Credits by actual usage.** We set a usage cap with the upstream model provider based on your Credits balance and periodically deduct usage that has occurred. Any excess arising from synchronisation lag is borne by us — we will not bill you for it, and your Credits will never go negative.',
                },
                {
                    type: 'p',
                    text: '**Tax.** Prices are shown exclusive of tax unless the checkout page says otherwise. Where value added tax, goods and services tax, sales tax or a similar tax is due on your purchase, it is determined by your location, calculated by our payment provider and added at checkout, so you see the final amount before you pay. If you are buying as a business and hold a valid VAT or GST registration number, you may enter it at checkout; where the reverse charge applies, no tax is added and you account for it yourself. Any tax you owe on your own use of the Service, and any withholding your own jurisdiction imposes, is yours to handle.',
                },
                {
                    type: 'callout',
                    text: '**Right of withdrawal (EU, EEA and UK consumers).** As a consumer you normally have 14 days to withdraw from a distance contract for digital content. Credits are digital content delivered instantly: the moment your payment succeeds, they are in your balance and available to spend. At checkout you are therefore asked to expressly request that we begin performance immediately and to acknowledge that you thereby lose the right of withdrawal for that purchase. **If you do not give that confirmation, we cannot deliver the Credits immediately.** If you do give it, the right of withdrawal for that top-up ends when the Credits are credited.',
                },
                {
                    type: 'p',
                    text: 'Whatever the position on withdrawal, we go further than the law requires in one respect: **if you have not spent any of the Credits from a top-up, you may ask us to reverse that top-up within 14 days and we will refund it in full to the original payment method.** Once part of a top-up has been spent, that top-up is no longer reversible, but any unspent balance remains refundable on account closure under the paragraph below.',
                },
                {
                    type: 'p',
                    text: 'Digital goods (Skills, plugins, feature unlocks) are treated as performed once available for download. Within 14 days of purchase you may request a refund if the item has a material defect — it cannot be installed, or differs substantially from its description — and we fail to remedy it within a reasonable period; where you paid in Credits, the Credits are returned. Problems caused by your own device, network or manner of use are not grounds for refund. This does not affect your statutory rights as a consumer in respect of goods or digital content that are not as described or not of satisfactory quality.',
                },
                {
                    type: 'p',
                    text: 'On closing your account you may ask for unspent topped-up Credits to be returned to the original payment method. We refund the amount you paid; where the payment provider does not return its processing fee on a refund made long after the original payment, we may deduct that fee, and we tell you the figure before proceeding. Granted Credits are not refundable.',
                },
                {
                    type: 'p',
                    text: 'We may change prices and plans. Changes apply only to orders placed after they take effect, never to completed transactions, and never to Credits you already hold.',
                },
            ],
        },
        {
            id: 'ip',
            title: '8. Intellectual property',
            blocks: [
                {
                    type: 'p',
                    text: 'Except as an open-source license provides otherwise, intellectual property in the Service and its software, interfaces, documentation, trade marks and logos is held by Beijing Gongfu or other right holders and is used by us with permission. The workdeck.ai domain is registered to Beijing Gongfu. "AI WorkDeck" and its logo may not be used in ways likely to cause confusion without the right holder\'s written permission.',
                },
                {
                    type: 'p',
                    text: 'We grant you a non-exclusive, non-transferable, revocable license to use the Service, subject to these Terms, for your own or your organization\'s business purposes. You may not reverse-engineer the Service (except as an open-source license or mandatory law permits), circumvent its licensing or billing mechanisms, scrape it in bulk, or resell, rent or timeshare it to third parties.',
                },
            ],
        },
        {
            id: 'thirdparty',
            title: '9. Third-party services',
            blocks: [
                {
                    type: 'p',
                    text: 'The Service depends on third parties: Stripe for payments, OpenRouter for model routing, GitHub for installer and source hosting, and cloud providers for infrastructure. Each operates under its own terms.',
                },
                {
                    type: 'p',
                    text: 'If a third-party service is interrupted, changed or discontinued, the corresponding features may be affected. We will make reasonable efforts to find alternatives but are not responsible for the conduct of those third parties. Where a model you rely on is withdrawn by its provider, we will point you at the nearest available substitute; we cannot guarantee any particular model stays available.',
                },
            ],
        },
        {
            id: 'availability',
            title: '10. Availability and changes',
            blocks: [
                {
                    type: 'p',
                    text: 'We work to keep the Service stable but do not promise it will be uninterrupted or error-free. We are not liable for interruptions caused by maintenance, upgrades, third-party failures, network attacks or force majeure. Planned maintenance will be announced in advance.',
                },
                {
                    type: 'p',
                    text: 'We may add, change or discontinue parts of the Service. If we discontinue something you have paid for, we will refund the unperformed portion pro rata. If we discontinue this site altogether, we will give you at least 30 days\' notice and refund unspent topped-up Credits.',
                },
                {
                    type: 'p',
                    text: 'Desktop updates come as in-app patches or as full installers, per the release notes page. You may decline updates, but older versions may lose online functionality as interfaces change.',
                },
                {
                    type: 'p',
                    text: 'The desktop application runs on your own machine and depends on it. Except when you choose to use the cloud-backup feature, we do not back up your local documents or work history — that is yours to arrange.',
                },
            ],
        },
        {
            id: 'warranty',
            title: '11. No warranties',
            blocks: [
                {
                    type: 'p',
                    text: 'To the maximum extent permitted by law, the Service is provided "as is". We make no express or implied warranty of merchantability, fitness for a particular purpose, uninterrupted or error-free operation, nor any warranty as to the accuracy, completeness or suitability of AI output.',
                },
                {
                    type: 'p',
                    text: 'This clause does not exclude any warranty, condition or guarantee that cannot be excluded by law, including the statutory rights of consumers under the law of their own country.',
                },
            ],
        },
        {
            id: 'liability',
            title: '12. Limitation of liability',
            blocks: [
                {
                    type: 'callout',
                    text: '**To the maximum extent permitted by law, our total liability to you under these Terms and in connection with the Service is capped at the fees you actually paid us for the Service in the twelve months before the loss arose; if you have never paid, the cap is USD 100.**',
                },
                {
                    type: 'p',
                    text: 'To the maximum extent permitted by law, we are not liable for lost profits, business interruption, loss of goodwill, data loss, or any other indirect, incidental or consequential loss — even if we were told such loss was possible.',
                },
                {
                    type: 'callout',
                    text: '**This clause does not apply to, and we remain fully liable for: our wilful misconduct; our gross negligence; death or personal injury caused by our negligence; fraud or fraudulent misrepresentation; and any other liability that may not be limited or excluded by the law that applies to you.**',
                },
                {
                    type: 'p',
                    text: 'If you are a consumer, nothing in these Terms limits the rights the mandatory law of your country of residence gives you, and this clause takes effect only so far as that law allows.',
                },
                {
                    type: 'p',
                    text: 'You understand that this clause and clause 4 together form part of the basis on which the Service is offered: the price reflects the fact that liability is bounded in this way.',
                },
            ],
        },
        {
            id: 'indemnity',
            title: '13. Your indemnity',
            blocks: [
                {
                    type: 'p',
                    text: 'If we face a third-party claim, regulatory penalty or proceeding because you breached these Terms or the law, infringed a third-party right, or because of content you submitted to the Service, you will compensate us for the losses actually incurred, including reasonable legal and arbitration costs.',
                },
                {
                    type: 'p',
                    text: 'This clause applies only to losses actually caused by your breach, and only so far as the law that applies to you allows. If you are a consumer, it does not extend beyond the liability you would have at law in any event.',
                },
            ],
        },
        {
            id: 'termination',
            title: '14. Termination',
            blocks: [
                {
                    type: 'p',
                    text: 'You may stop using the Service and close your account at any time from your account page. We will then handle your personal information as set out in the Privacy Policy, and your account keys stop working immediately. Closure ends your account and access. Customer-workspace and shared materials are handled separately under clause 8 of this site\'s Privacy Policy; sharing does not automatically exempt them from deletion. Contact us for help transferring a sole administrator\'s role; that process must not unreasonably delay your closure request. Unspent topped-up Credits can be refunded under clause 7.',
                },
                {
                    type: 'p',
                    text: 'We may terminate the Service to you if you seriously breach these Terms. Termination does not affect rights and obligations already accrued. Clauses 5, 8, 11 to 13 and 16 survive termination.',
                },
            ],
        },
        {
            id: 'changes',
            title: '15. Changes to these Terms',
            blocks: [
                {
                    type: 'p',
                    text: 'We may revise these Terms. For substantive revisions affecting your main rights and obligations, we will give at least 30 days\' notice before they take effect, by website announcement and by email to the address on your account.',
                },
                {
                    type: 'p',
                    text: 'Continuing to use the Service after a revision takes effect means you accept it. If you do not accept it, stop using the Service and close your account before the effective date; you may then request a refund of unspent topped-up Credits and a pro rata refund of anything purchased but not yet performed.',
                },
            ],
        },
        {
            id: 'disputes',
            title: '16. Governing law and disputes',
            blocks: [
                {
                    type: 'p',
                    text: `These Terms — their formation, validity, interpretation, performance and any dispute about them — are governed by ${E.governingLaw.en}.`,
                },
                {
                    type: 'p',
                    text: `Before starting formal proceedings, please write to ${E.contactEmail} setting out the problem. Most things are resolved this way, and we undertake to reply substantively within 30 days.`,
                },
                {
                    type: 'callout',
                    text: `**Any dispute arising out of or in connection with these Terms shall be referred to and finally resolved by arbitration administered by ${E.forum.en} under its rules in force when the notice of arbitration is submitted. The seat of arbitration is Hong Kong, the tribunal consists of one arbitrator, and the language is English. The award is final and binding on both parties.**`,
                },
                {
                    type: 'p',
                    text: 'Note that accepting this clause means both you and we give up the right to bring covered disputes before a court, and give up the right to proceed on a class or collective basis.',
                },
                {
                    type: 'callout',
                    text: '**If you are a consumer, this arbitration clause does not deprive you of anything the mandatory law of your country of residence gives you.** Where that law entitles you to bring proceedings in the courts of your own country, or entitles you to the protection of its own consumer rules, you keep that entitlement and we will not argue otherwise. In particular, consumers in the EU and EEA may use the applicable online and out-of-court dispute resolution channels in their own country.',
                },
                {
                    type: 'p',
                    text: 'Nothing above prevents either party from applying to a competent court for interim or conservatory measures.',
                },
            ],
        },
        {
            id: 'misc',
            title: '17. General',
            blocks: [
                {
                    type: 'p',
                    text: 'These Terms and the Privacy Policy are the whole agreement between us about the Service, and replace any earlier understanding about it.',
                },
                {
                    type: 'p',
                    text: 'If any provision is held invalid or unenforceable, the rest remain in force, and that provision is to be read in the way closest to its original intent that is enforceable.',
                },
                {
                    type: 'p',
                    text: 'Our failure or delay in exercising a right under these Terms is not a waiver of it.',
                },
                {
                    type: 'p',
                    text: 'You may not assign your rights or obligations under these Terms without our written consent. We may assign them to a successor in a merger, division or transfer of assets, with prior notice to you.',
                },
                {
                    type: 'p',
                    text: 'Nobody other than you and us has any right to enforce these Terms.',
                },
                {
                    type: 'p',
                    text: `For any question about these Terms, write to ${E.contactEmail}.`,
                },
            ],
        },
    ],
};
