// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 补清以前注销的账户：按现在注销时的同一份清单（lib/account-leftovers.ts）处理留下的行，并把旧用户名换成匿名代号。
 * 默认只读：列出注销日期、位置、处理方式、行数，不打印编号、姓名、邮箱。加 --apply 才执行，执行前先备份。
 * 可重复跑，第二次没有要处理的行。只由人手动运行，不接定时任务。从站点目录运行：
 *   npx tsx --tsconfig tsconfig.json scripts/clean-closed-accounts.mts
 *   npx tsx --tsconfig tsconfig.json scripts/clean-closed-accounts.mts --apply
 * --apply 需要环境里有 AWD_KEY_ENCRYPTION_SECRET（与站点进程同一个值），否则旧用户名留不下指纹，脚本拒绝执行。
 * 备份与每日备份同名同目录，随每日备份一起轮换删除。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { deletedDisplayName, tombstoneUserId } from '@/lib/account-deletion';
import { clearLeftoverRows, countLeftoverRows, leftoverFiles, type ClosedAccount, type LeftoverCount } from '@/lib/account-leftovers';
import { canRetireUsernames, isPlaceholderUsername } from '@/lib/retired-usernames';
import { cleanClosedRows, closedRowNeedsCleaning, type User } from '@/lib/users';
import { withTransaction } from '@/lib/db';

const args = process.argv.slice(2);
if (args.some(a => a !== '--apply') || args.length > 1) {
    console.error('usage: clean-closed-accounts.mts [--apply]');
    process.exit(2);
}
const apply = args.length === 1;
const root = process.cwd();
const dbFile = path.join(root, 'data', 'awd.db');
const label = deletedDisplayName();
const closed = (JSON.parse(fs.readFileSync(path.join(root, 'data', 'users.json'), 'utf8')) as User[]).filter(u => u.deletedAt);
const accountOf = (u: User): ClosedAccount => ({
    id: u.id, tombstone: tombstoneUserId(u.id), authorLabel: label,
    // 旧版注销留下的联系方式（如果有）也按注销当时处理
    phone: u.phone, email: u.email, username: isPlaceholderUsername(u.username) ? undefined : u.username,
});

const ACTION = { delete: '删除', unlink: '去标识', clear: '清空内容' } as const;
const totals = new Map<string, number>();
const note = (u: User, counts: LeftoverCount[]) => {
    for (const c of counts) {
        const key = [u.deletedAt!.slice(0, 10), c.place.padEnd(30), ACTION[c.action]].join('  ');
        totals.set(key, (totals.get(key) ?? 0) + c.rows);
    }
};

// 清点：数据库以只读方式打开，不触发迁移
const reader = new Database(dbFile, { readonly: true, timeout: 5000 });
for (const u of closed) {
    if (closedRowNeedsCleaning(u, label)) note(u, [{ place: 'users.json', action: 'unlink', rows: 1 }]);
    note(u, [...countLeftoverRows(reader, accountOf(u)), ...leftoverFiles(accountOf(u), false)]);
}
reader.close();

console.log(`已注销账户 ${closed.length} 个。`);
if (totals.size === 0) {
    console.log('没有需要处理的行。');
    process.exit(0);
}
console.log('注销日期    位置                            处理      行数');
for (const [key, rows] of [...totals].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`${key}  ${rows}`);
if (!apply) {
    console.log('以上只是清单，没有改动。加 --apply 执行。');
    process.exit(0);
}
if (!canRetireUsernames() && closed.some(u => !isPlaceholderUsername(u.username))) {
    console.error('环境里没有 AWD_KEY_ENCRYPTION_SECRET，没有执行。');
    process.exit(1);
}

// 备份：库用一致性快照，文件打包；都含个人信息，只给本用户读
process.umask(0o077);
const backups = path.join(root, 'data', 'backups');
fs.mkdirSync(backups, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const source = new Database(dbFile, { readonly: true, timeout: 5000 });
source.prepare('VACUUM INTO ?').run(path.join(backups, `awd-${stamp}.db`));
source.close();
execFileSync('tar', ['-czf', path.join(backups, `data-${stamp}.tar.gz`), '-C', root,
    ...['backups', 'vault-blobs', 'awd.db', 'awd.db-wal', 'awd.db-shm'].map(f => `--exclude=data/${f}`), 'data']);
console.log(`已备份到 data/backups/（awd-${stamp}.db、data-${stamp}.tar.gz）。`);

withTransaction(db => { for (const u of closed) clearLeftoverRows(db, accountOf(u)); });
// 账户行放在最后：流水里的旧用户名要先换掉，中途失败重跑时还认得出来
for (const u of closed) leftoverFiles(accountOf(u), true);
cleanClosedRows(label);
console.log('处理完成。');
