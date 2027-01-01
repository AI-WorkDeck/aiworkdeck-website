// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** For a brand other than the default one: its legal texts stay as they are in its brand folder. */
import type * as own from './changes-cn';

export const laterUpdateOn: typeof own.laterUpdateOn = () => false;
export const withLaterUpdates: typeof own.withLaterUpdates = (_page, doc) => doc;
export const cnAnnouncements: typeof own.cnAnnouncements = () => [];
export const labelTermsVersion: typeof own.labelTermsVersion = () => null;
export const labelTermsVersions: typeof own.labelTermsVersions = () => [];
export const withCnRecords: typeof own.withCnRecords = (doc) => doc;
export const withCnReturnedContent: typeof own.withCnReturnedContent = (doc) => doc;
export const withCnTerms: typeof own.withCnTerms = (doc) => doc;
export const withCnMobile: typeof own.withCnMobile = (doc) => doc;
export const withDeletedBackups: typeof own.withDeletedBackups = (doc) => doc;
export const withWechatPay: typeof own.withWechatPay = (doc) => doc;
export const withClientVersion: typeof own.withClientVersion = (doc) => doc;
export const cnCurrentVersionLabel: typeof own.cnCurrentVersionLabel = () => undefined;
export const cnUpdateNote: typeof own.cnUpdateNote = () => undefined;
export const cnCorrections: (...of: Parameters<typeof own.cnCorrections>) => ReturnType<typeof own.cnCorrections> | null = () => null;
export const cnFaq: (...of: Parameters<typeof own.cnFaq>) => ReturnType<typeof own.cnFaq> | null = () => null;
export const aiModels: (...of: Parameters<typeof own.aiModels>) => ReturnType<typeof own.aiModels> | null = () => null;
