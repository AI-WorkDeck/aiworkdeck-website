// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { SITE_ID } from './site-config';

/** Shared with the form, so nothing here may open the database. */
export const REQUEST_KINDS = ['refund', 'export', 'other'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export const REQUEST_STATUSES = ['received', 'processing', 'done'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const DETAILS_MAX = 1000;

export interface OwnRequest { id: string; kind: RequestKind; status: RequestStatus; createdAt: string }

/** ACCOUNT_REQUESTS_ENABLED, read on every request. Unset: on for the international site, off for the mainland site. */
export function accountRequestsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env.ACCOUNT_REQUESTS_ENABLED ?? '').trim().toLowerCase();
  if (['true', '1', 'on', 'yes'].includes(v)) return true;
  if (['false', '0', 'off', 'no'].includes(v)) return false;
  return SITE_ID === 'intl';
}

/** Under this key wrong codes are counted (lib/login-throttle.ts), apart from sign-in. */
export const THROTTLE_PREFIX = 'account-request:';

/** Stands in the account column once the account is closed. One word for everybody, so it leads to nobody. */
export const CLOSED_SENDER = 'closed';
/** What a completed request of a closed account loses: only number, type, dates and status remain. */
export const CLEARED_REQUEST = `userId = '${CLOSED_SENDER}', email = NULL, emailVerified = 0, details = NULL, note = NULL`;
