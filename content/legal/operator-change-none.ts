// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The same exports as operator-change.ts for a brand whose operating company has not changed. */
import type * as own from './operator-change';

export type { PreviousVersion } from './previous-intl';

export const operatorAnnouncement: typeof own.operatorAnnouncement = () => null;
export const withFreeCreditRule: typeof own.withFreeCreditRule = (doc) => doc;
export const withPrivacyAdditions: typeof own.withPrivacyAdditions = (doc) => doc;
export const privacyNotice: typeof own.privacyNotice = () => null;
export const versionLinks: typeof own.versionLinks = () => [];
export const operatorLine: typeof own.operatorLine = () => '';
export const operatorChangeTexts = async (..._: Parameters<typeof own.operatorChangeTexts>): Promise<Record<string, never>> => ({});

// Only pages and accounts of a site with changed terms get here (TERMS_CHANGED in lib/site-config.ts).
const never = (): never => { throw new Error('The company that runs this site has not changed.'); };
export const PREVIOUS_VERSIONS: typeof own.PREVIOUS_VERSIONS = ['hk', 'gongfu'];
export const PREVIOUS_COMPANY: typeof own.PREVIOUS_COMPANY = { hk: { zh: '', en: '' }, gongfu: { zh: '', en: '' } };
export const crossBorderNotice: typeof own.crossBorderNotice = never;
export const loadPreviousTexts: typeof own.loadPreviousTexts = never;
export const correctionsBlocks: typeof own.correctionsBlocks = never;
export const correctionsTitle: typeof own.correctionsTitle = never;
export const previousNote: typeof own.previousNote = never;
export const previousTitle: typeof own.previousTitle = never;
export const previousVersionOf: typeof own.previousVersionOf = never;
