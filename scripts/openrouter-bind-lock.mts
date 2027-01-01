// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Bind existing customer keys to the policies that carry the retention lock (dev-board#2286). Logic in
 * lib/platform-ai/closed-block-bind.ts, steps in doc/openrouter-account-rotation.md.
 *   Default: read only (OpenRouter GETs), prints what each key needs. `--users=id1,id2` limits it to those users.
 *   `--apply --record=<new file>` binds one key at a time and stops at the first failure.
 *   `--restore=<record file>` shows what would go back; with `--apply` it puts the keys back. `--users` applies here too.
 *   Exit code 0 = nothing wrong, 1 = conflict, failure or a policy not ready, 2 = could not run.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { bindRetentionLock, restoreBindings } = require('../lib/platform-ai/closed-block-bind') as typeof import('../lib/platform-ai/closed-block-bind');
const apply = process.argv.includes('--apply');
const value = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
try {
    const unknown = process.argv.slice(2).filter(a => a !== '--apply' && !/^--(users|record|restore)=./.test(a));
    if (unknown.length) throw new Error(`unknown argument: ${unknown.join(' ')}`);
    const restore = value('restore');
    const userIds = value('users')?.split(',').map(s => s.trim()).filter(Boolean);
    const report = restore ? await restoreBindings(restore, { apply, userIds }) : await bindRetentionLock({ apply, record: value('record'), userIds });
    console.log(JSON.stringify(report, null, 2));
    console.log(!apply ? 'read only: nothing changed; re-run with --apply' : report.stopped ? 'stopped: see the lines above' : 'done');
    process.exit(report.stopped || report.problems.length || report.lines.some(l => l.action === 'conflict' || l.action === 'failed') ? 1 : 0);
} catch (e) {
    console.error(e instanceof Error ? e.message.replace(/sk-or-[A-Za-z0-9_-]+/g, 'sk-or-***') : 'failed');
    process.exit(2);
}
