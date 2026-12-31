// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The default brand's December 2026 changes to its mainland texts, and its list of AI models. `npm run brand` writes
 * lib/changes-cn.generated.ts, which leads here for the default brand and to changes-cn-none.ts for every other one.
 */
export { cnAnnouncements, laterUpdateOn, withLaterUpdates } from './later-updates-cn';
export { labelTermsVersion, labelTermsVersions } from './label-choice-cn';
export { cnCurrentVersionLabel, withCnRecords } from './records-cn';
export { withDeletedBackups } from './deleted-backups';
export { withWechatPay } from './wechat-pay';
export { withClientVersion } from './client-version';
export { cnFaq, withCnMobile, withCnReturnedContent, withCnTerms } from './returned-content-cn';
export { cnCorrections, cnUpdateNote } from './update-note-cn';
export { aiModels } from './ai-models-cn';
