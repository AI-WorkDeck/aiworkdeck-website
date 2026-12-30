// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Everything the default brand says about the change of the company that runs its international site, and its later
 * additions to the terms and the privacy policy. Import it from
 * '@/lib/operator-change.generated' (npm run brand), which leads another brand to operator-change-none.ts instead:
 * that keeps these companies and texts out of its build.
 */
import type { Locale } from '@/i18n-config';
import type en from './operator-change-texts/en.json';

export { operatorAnnouncement } from './announcement-intl';
export { crossBorderNotice } from './cross-border-intl';
export { operatorLine } from './earlier-accounts-intl';
export { withFreeCreditRule } from './free-credit-rule';
export { withPrivacyAdditions } from './privacy-additions';
export { privacyNotice } from './privacy-notice';
export { versionLinks } from './version-links';
export {
    correctionsBlocks, correctionsTitle, loadPreviousTexts, PREVIOUS_COMPANY, PREVIOUS_VERSIONS, previousNote, previousTitle, previousVersionOf,
    type PreviousVersion,
} from './previous-intl';

/** Dictionary entries that name the companies; get-dictionary.ts adds them to the dictionary. */
export const operatorChangeTexts = async (lang: Locale): Promise<typeof en> => (await import(`./operator-change-texts/${lang}.json`)).default;
