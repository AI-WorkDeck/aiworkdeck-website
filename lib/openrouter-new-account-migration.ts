// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Moving users' sub-keys from the old OpenRouter account to the new one (item 302). Design:
 *
 *   per user, under the quota lock: queue the active old-account key for replacement → the next sync disables it
 *   remotely, reads its final usage and settles it into the wallet → mints a new-account key whose limit is the
 *   wallet allowance after that settlement.
 *
 * Money: wallet debits come only from settled remote usage, so the remaining allowance carries over exactly
 * (old remaining = old limit − final usage = allowance; new limit = allowance) and is never doubled: the old key is
 * disabled before the new one exists. Late usage on the old key is read back by the existing rotated-key reconcile.
 * Idempotent: a user whose active key is already on the new account is skipped.
 *
 * The plan (dry run) reads the local database only: last-settled usage, stored limit and wallet balance. It makes no
 * OpenRouter call and prints no key material (key hashes are shown as an 8-character prefix).
 */
import { getDb, withTransaction } from './db';
import { getActiveKeyRow, queueKeyReplacement, type OrKeyRow } from './openrouter-keys';
import { accountOfRow, twoAccountMode } from './openrouter-account-routing';
import { openRouterAllowanceUsd, syncAiQuota, withQuotaLock } from './ai-quota';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface MigrationLine {
    userId: string;
    action: 'would_move' | 'moved' | 'skip_already_new' | 'skip_no_key' | 'skip_postpaid' | 'failed';
    before?: { account: 'old'; keyHashPrefix: string; limitUsd: number; settledUsageUsd: number; remainingUsd: number };
    after?: { account: 'new'; limitUsd: number; oldKey: 'disabled' };
    error?: string;
}
export interface MigrationReport {
    dryRun: boolean;
    source: 'local-db';
    lines: MigrationLine[];
    total: { users: number; beforeRemainingUsd: number; afterLimitUsd: number; deltaUsd: number };
}

function isPostpaid(userId: string): boolean {
    return !!getDb().prepare('SELECT 1 FROM postpaid_external_budget WHERE userId = ?').get(userId);
}

function plan(userId: string): MigrationLine {
    const row = getActiveKeyRow(userId);
    if (!row) return { userId, action: 'skip_no_key' };
    if (accountOfRow(row) === 'current') return { userId, action: 'skip_already_new' };
    if (isPostpaid(userId)) return { userId, action: 'skip_postpaid' };
    const settled = row.settledUsageUsd ?? 0;
    return {
        userId, action: 'would_move',
        before: { account: 'old', keyHashPrefix: row.orKeyHash.slice(0, 8), limitUsd: r2(row.limitUsd), settledUsageUsd: r2(settled),
            remainingUsd: r2(Math.max(0, row.limitUsd - settled)) },
        after: { account: 'new', limitUsd: r2(openRouterAllowanceUsd(userId)), oldKey: 'disabled' },
    };
}

/** Default: dry run over the given users (or every user with an active old-account key). */
export async function migrateToNewAccount(opts: { userIds?: string[]; apply?: boolean } = {}): Promise<MigrationReport> {
    if (!twoAccountMode()) throw new Error('two_account_mode_off: set OPENROUTER_PROVISIONING_KEY and OPENROUTER_PROVISIONING_KEY_RETIRED');
    const userIds = opts.userIds?.length ? opts.userIds
        : (getDb().prepare('SELECT DISTINCT userId FROM openrouter_keys WHERE disabledAt IS NULL ORDER BY userId').all() as { userId: string }[]).map(r => r.userId);
    const lines: MigrationLine[] = [];
    for (const userId of userIds) {
        const line = plan(userId);
        lines.push(line);
        if (!opts.apply || line.action !== 'would_move') continue;
        try {
            await withQuotaLock(userId, async () => {
                const row = getActiveKeyRow(userId) as OrKeyRow | undefined;
                if (row && accountOfRow(row) === 'retired') withTransaction(db => queueKeyReplacement(db, userId, new Date().toISOString()));
            });
            const state = await syncAiQuota(userId, { mintAccount: 'current' });
            const row = getActiveKeyRow(userId);
            if (!row || accountOfRow(row) !== 'current') throw new Error('not_minted');
            line.action = 'moved';
            line.after = { account: 'new', limitUsd: r2(state.limitUsd), oldKey: 'disabled' };
        } catch (e) {
            line.action = 'failed';
            line.error = e instanceof Error ? e.message.replace(/sk-or-[A-Za-z0-9_-]+/g, 'sk-or-***') : 'failed';
        }
    }
    const moving = lines.filter(l => l.before && l.after && l.action !== 'failed');
    const beforeRemainingUsd = r2(moving.reduce((a, l) => a + l.before!.remainingUsd, 0));
    const afterLimitUsd = r2(moving.reduce((a, l) => a + l.after!.limitUsd, 0));
    return { dryRun: !opts.apply, source: 'local-db', lines,
        total: { users: moving.length, beforeRemainingUsd, afterLimitUsd, deltaUsd: r2(afterLimitUsd - beforeRemainingUsd) } };
}
