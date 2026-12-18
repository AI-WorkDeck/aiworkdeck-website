// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Which OpenRouter account a user's sub-key lives on (item 302, intl site behind the region gate).
 *
 * Two-account mode = `OPENROUTER_REGION_GATED_ACCOUNT=1` and both `OPENROUTER_PROVISIONING_KEY` (the new account, may
 * use closed-weight models) and `OPENROUTER_PROVISIONING_KEY_RETIRED` (the old account, open-weight only) are configured
 * and differ. Outside it everything is as before: one account, or the plain rotation in doc/openrouter-account-rotation.md
 * (every new key on the current account).
 *
 * In two-account mode:
 *   - a new-account sub-key is minted lazily, only for an /api/account/ai-key request whose trusted country header is
 *     present and supported for at least one closed-weight family (lib/platform-ai/ai-region.ts);
 *   - CN, HK, MO, an unknown country or no header → the old account (open-weight path);
 *   - users listed in `OPENROUTER_RETIRED_ONLY_USERS` (comma-separated user ids: eval-ci, QA) always stay on the old
 *     account;
 *   - every other mint (account page, reconcile, purchase, web AI…) uses the old account: no bulk minting on the new one.
 * A user has one active key at a time. Moving between accounts queues the active key for replacement: the old key is
 * disabled and its final usage settled before the new one is minted, so the remaining allowance carries over (the new
 * limit is derived from the wallet balance after settlement) and is never doubled.
 */
import * as mgmt from './openrouter-mgmt';
import { CLOSED_FAMILIES, countryAllowed, type AiRegion } from './platform-ai/ai-region';
import type { OrKeyRow } from './openrouter-keys';

export type KeyAccount = 'current' | 'retired';

export function twoAccountMode(): boolean {
    if (process.env.OPENROUTER_REGION_GATED_ACCOUNT !== '1') return false;
    const current = mgmt.currentMgmtAccount(), retired = mgmt.retiredMgmtAccount();
    return !!current && !!retired && current !== retired;
}

/** Account for mints that are not tied to a region-checked ai-key request. */
export function defaultMintAccount(): KeyAccount {
    return twoAccountMode() ? 'retired' : 'current';
}

export function retiredOnlyUser(userId: string, env: Record<string, string | undefined> = process.env): boolean {
    return (env.OPENROUTER_RETIRED_ONLY_USERS ?? '').split(/[,\s]+/).filter(Boolean).includes(userId);
}

/** Account the ai-key request should be served from. */
export function keyAccountFor(userId: string, region: AiRegion | null): KeyAccount {
    if (!twoAccountMode()) return 'current';
    if (retiredOnlyUser(userId)) return 'retired';
    const country = region?.country ?? null;
    return CLOSED_FAMILIES.some(f => countryAllowed(f, country)) ? 'current' : 'retired';
}

export function accountFingerprintOf(account: KeyAccount): string | null {
    return account === 'retired' && twoAccountMode() ? mgmt.retiredMgmtAccount() : mgmt.currentMgmtAccount();
}

/** Account a stored key row belongs to (NULL mgmtAccount = minted before tagging, i.e. the old account when configured). */
export function accountOfRow(row: Pick<OrKeyRow, 'mgmtAccount'>): KeyAccount {
    if (!twoAccountMode()) return 'current';
    const fp = row.mgmtAccount ?? mgmt.retiredMgmtAccount();
    return fp === mgmt.currentMgmtAccount() ? 'current' : 'retired';
}
