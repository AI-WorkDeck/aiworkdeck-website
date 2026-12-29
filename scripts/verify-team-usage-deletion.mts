// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * dev-board#1913：注销账户时，该成员的团队工作量行（team_usage_daily / team_project_daily）
 * 当场改挂到墓碑上——团队/律所合计不变，但不再能归到这个人；一次性补跑脚本对「修复前已注销」的账户同样处理。
 * 合成数据，必须在空目录里跑：npm run test:team-usage-deletion
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

process.env.AWD_KEY_ENCRYPTION_SECRET ||= 'synthetic-test-secret'; // 注销要用它登记旧用户名
assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), 'Run in an isolated directory');
fs.mkdirSync('data', { recursive: true });
const now = new Date().toISOString();
const users = ['owner', 'member', 'legacy'].map((id, i) => ({
    id, username: id, displayName: `${id}-name`, phone: `1390000040${i}`, passwordHash: '',
    email: `${id}@usage-deletion.test.local`, emailVerifiedAt: now, createdAt: now,
}));
fs.writeFileSync('data/users.json', JSON.stringify(users));
const { createTeam, getMyTeamView, joinByCode, updateTeam, recordUsage, summarizeTeam } = await import('@/lib/team');
const { deleteAccount, tombstoneUserId } = await import('@/lib/account-deletion');
const { getDb } = await import('@/lib/db');
let passed = 0;
const ok = (m: string) => { passed++; console.log('  PASS', m); };

createTeam(users[0], 'Usage team');
const view = getMyTeamView(users[0]);
assert.ok(view.team);
joinByCode(users[1], view.joinCode);
joinByCode(users[2], view.joinCode);
updateTeam('owner', { workloadBoardEnabled: true, shareProjectNames: true });
const earlierIso = new Date(Date.now() - 5 * 86_400_000).toISOString();
getDb().prepare('UPDATE team SET workload_board_enabled_at = ? WHERE id = ?').run(earlierIso, view.team.id);
getDb().prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run(earlierIso, view.team.id);
const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const upload = (id: string, minutes: number, turns: number) => recordUsage(id, {
    date: day, activeMinutes: minutes, appStarts: 1, aiTurns: turns, aiToolCalls: 2, agentEditActions: 3, manualEditActions: 1,
    projectsCreated: 0, unassignedTasks: 0, projects: [{ projectKey: 'p-1', label: 'Matter A', minutes, aiTurns: turns, editActions: 4 }],
});
upload('owner', 60, 5);
upload('member', 90, 7);
upload('legacy', 30, 2);
const rowsOf = (id: string) => ({
    daily:
        (getDb().prepare('SELECT COUNT(*) n FROM team_usage_daily WHERE accountId = ?').get(id) as { n: number }).n +
        (getDb().prepare('SELECT COUNT(*) n FROM team_usage_daily_device WHERE accountId = ?').get(id) as { n: number }).n,
    projects:
        (getDb().prepare('SELECT COUNT(*) n FROM team_project_daily WHERE accountId = ?').get(id) as { n: number }).n +
        (getDb().prepare('SELECT COUNT(*) n FROM team_project_daily_device WHERE accountId = ?').get(id) as { n: number }).n,
});
const before = summarizeTeam('owner', 7);
assert.equal(before.kpi.activeMinutes, 180);
assert.ok(before.members.some(m => m.accountId === 'member' && m.activeMinutes === 90));

// 1. Self-service deletion anonymises immediately.
getDb().prepare('INSERT INTO team_removal (teamId, accountId, removedAt) VALUES (?, ?, ?)').run('former-team', 'member', new Date().toISOString());
const result = await deleteAccount('member');
assert.ok('deletedAt' in result, JSON.stringify(result));
assert.deepEqual(rowsOf('member'), { daily: 0, projects: 0 }, 'No workload row carries the deleted account id');
assert.deepEqual(rowsOf(tombstoneUserId('member')), { daily: 1, projects: 1 }, 'Rows are kept under the tombstone');
assert.equal((getDb().prepare('SELECT COUNT(*) n FROM team_removal').get() as { n: number }).n, 0, 'The record of an earlier removal goes with the account');
ok('deleteAccount moves the member\'s daily and per-project rows to the tombstone at once');

const after = summarizeTeam('owner', 7);
assert.equal(after.kpi.activeMinutes, before.kpi.activeMinutes, 'Team totals unchanged');
assert.equal(after.kpi.aiTurns, before.kpi.aiTurns);
assert.equal(after.projects.find(p => p.projectKey === 'p-1')?.minutes, before.projects.find(p => p.projectKey === 'p-1')?.minutes,
    'Per-project team totals unchanged');
assert.ok(!after.members.some(m => m.accountId === 'member' && m.activeMinutes > 0), 'No per-member figures for the deleted account');
assert.ok(!JSON.stringify(after).includes('member-name'), 'Deleted member\'s name is not in the summary');
ok('Team keeps anonymous totals; nothing is attributable to the deleted member');

// 2. Backfill for accounts deleted before this fix (simulated: mark deleted without the new step).
const stored = JSON.parse(fs.readFileSync('data/users.json', 'utf8')) as Array<{ id: string; deletedAt?: string }>;
stored.find(u => u.id === 'legacy')!.deletedAt = now;
fs.writeFileSync('data/users.json', JSON.stringify(stored));
const script = path.join(import.meta.dirname, 'anonymise-deleted-team-usage.mts');
const tsx = path.join(import.meta.dirname, '..', 'node_modules', '.bin', 'tsx');
const tsconfig = path.join(import.meta.dirname, '..', 'tsconfig.json');
const runTsx = (...args: string[]) => execFileSync(tsx, ['--tsconfig', tsconfig, script, ...args], { encoding: 'utf8' });
let out = runTsx('--dry-run');
assert.match(out, /DRY RUN .* would anonymise 2 row\(s\) of 1 deleted account/);
assert.deepEqual(rowsOf('legacy'), { daily: 1, projects: 1 }, 'Dry run changes nothing');
out = runTsx();
assert.match(out, /Anonymised 2 row\(s\) of 1 deleted account/);
assert.deepEqual(rowsOf('legacy'), { daily: 0, projects: 0 });
assert.deepEqual(rowsOf(tombstoneUserId('legacy')), { daily: 1, projects: 1 });
out = runTsx();
assert.match(out, /Anonymised 0 row\(s\) of 0 deleted account/, 'Second run is a no-op');
assert.deepEqual(rowsOf('owner'), { daily: 1, projects: 1 }, 'Active members are untouched');
assert.equal(summarizeTeam('owner', 7).kpi.activeMinutes, 180, 'Totals still unchanged after backfill');
ok('Backfill script: dry run, real run, idempotent re-run; active members untouched');

console.log(`全部通过：${passed} 项`);
