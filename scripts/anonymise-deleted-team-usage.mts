// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * dev-board#1913 一次性补跑：本次修复之前就已注销的账户，团队工作量行（team_usage_daily /
 * team_project_daily）还挂着原 accountId。按注销时的同一规则改挂到墓碑上（团队合计保留、不再可归属到人）。
 * 幂等：已改过的行不再匹配原 id。从站点目录运行（读 ./data/users.json 与 ./data/awd.db）：
 *   npx tsx --tsconfig tsconfig.json scripts/anonymise-deleted-team-usage.mts --dry-run
 *   npx tsx --tsconfig tsconfig.json scripts/anonymise-deleted-team-usage.mts
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
if (args.some(a => a !== '--dry-run')) {
    console.error('usage: anonymise-deleted-team-usage.mts [--dry-run]');
    process.exit(2);
}
const dryRun = args.includes('--dry-run');
const usersFile = path.join(process.cwd(), 'data', 'users.json');
const deleted = (JSON.parse(fs.readFileSync(usersFile, 'utf8')) as { id: string; deletedAt?: string }[])
    .filter(u => u.deletedAt).map(u => u.id);
const { withTransaction } = await import('@/lib/db');
const { anonymiseTeamUsage } = await import('@/lib/account-deletion');
class DryRun extends Error {}
let rows = 0, accounts = 0;
try {
    withTransaction(db => {
        for (const id of deleted) {
            const n = anonymiseTeamUsage(db, id);
            if (n > 0) { rows += n; accounts++; }
        }
        if (dryRun) throw new DryRun();
    });
} catch (e) {
    if (!(e instanceof DryRun)) throw e;
}
console.log(`${dryRun ? 'DRY RUN (rolled back): would anonymise' : 'Anonymised'} ${rows} row(s) of ${accounts} deleted account(s) (${deleted.length} deleted accounts checked).`);
