// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Move sub-keys from the old OpenRouter account to the new one (item 302). Design in
 * lib/openrouter-new-account-migration.ts and doc/openrouter-account-rotation.md.
 *   Default: dry run. Reads the local database only (no OpenRouter call), prints a before/after report per user and
 *   in total, no key material. `--users id1,id2` limits it to those users. `--apply` performs the move (idempotent).
 *   Needs OPENROUTER_PROVISIONING_KEY (new) and OPENROUTER_PROVISIONING_KEY_RETIRED (old) in the environment.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { migrateToNewAccount } = require('../lib/openrouter-new-account-migration') as typeof import('../lib/openrouter-new-account-migration');
const apply = process.argv.includes('--apply');
const usersArg = process.argv.find(a => a.startsWith('--users='))?.slice('--users='.length)
    ?? (process.argv.includes('--users') ? process.argv[process.argv.indexOf('--users') + 1] : undefined);
try {
    const report = await migrateToNewAccount({ apply, userIds: usersArg ? usersArg.split(',').map(s => s.trim()).filter(Boolean) : undefined });
    console.log(JSON.stringify(report, null, 2));
    const failed = report.lines.filter(l => l.action === 'failed').length;
    console.log(apply ? `applied: ${report.total.users} moved, ${failed} failed` : 'dry-run: nothing written, no OpenRouter call; re-run with --apply');
    process.exit(failed ? 1 : 0);
} catch (e) {
    console.error(e instanceof Error ? e.message.replace(/sk-or-[A-Za-z0-9_-]+/g, 'sk-or-***') : 'migration failed');
    process.exit(2);
}
