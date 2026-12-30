// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 补清以前注销的账户：按现在注销时的同一份清单（lib/account-leftovers.ts）处理留下的行，并把旧用户名换成匿名代号。
 * 默认只读：列出注销日期、位置、处理方式、行数，不打印编号、姓名、邮箱。加 --apply 才执行，执行前先备份。
 * 可重复跑，第二次没有要处理的行。只由人手动运行，不接定时任务。从站点目录运行：
 *   npx tsx --tsconfig tsconfig.json scripts/clean-closed-accounts.mts --site cn|intl [--apply]
 * 站点配置按站点进程同样的方式从当前目录加载（.env.local 等）。--site 与配置或库里的数据不符就退出，什么都不写：
 * 指纹带站点，用错站点登记的旧用户名在本站查不到。--apply 还需要 AWD_KEY_ENCRYPTION_SECRET，没有就不执行。
 * 备份与每日备份同名同目录，随每日备份一起轮换删除。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';
import nextEnv from '@next/env';
import type { ClosedAccount, LeftoverCount } from '@/lib/account-leftovers';
import type { User } from '@/lib/users';

const args = process.argv.slice(2);
const apply = args.at(-1) === '--apply';
const site = args[1];
if (args[0] !== '--site' || !['cn', 'intl'].includes(site) || args.length !== (apply ? 3 : 2)) {
    console.error('usage: clean-closed-accounts.mts --site cn|intl [--apply]');
    process.exit(2);
}
// 站点在模块加载时就定下来，所以先读配置再加载业务代码
nextEnv.loadEnvConfig(process.cwd(), false, { info: () => undefined, error: console.error });
const { SITE_ID } = await import('@/lib/site-config');
const { deletedDisplayName, tombstoneUserId } = await import('@/lib/account-deletion');
const { clearLeftoverRows, countLeftoverRows, leftoverFiles } = await import('@/lib/account-leftovers');
const { canRetireUsernames, isPlaceholderUsername } = await import('@/lib/retired-usernames');
const { cleanClosedRows, closedRowNeedsCleaning, closingTime } = await import('@/lib/users');
const { withTransaction } = await import('@/lib/db');
const { oldCodes } = await import('@/lib/contact-logs');
const root = process.cwd();
const dbFile = path.join(root, 'data', 'awd.db');
const label = deletedDisplayName();
const users = JSON.parse(fs.readFileSync(path.join(root, 'data', 'users.json'), 'utf8')) as User[];
const closed = users.filter(u => u.deletedAt);
/** 旧账户上残留的手机号或邮箱若已被现有账户使用，就不再算它的。 */
const unlessReused = (key: 'phone' | 'email', value?: string) => value && !users.some(u => !u.deletedAt && u[key] === value) ? value : undefined;
const accountOf = (u: User): ClosedAccount => ({
    id: u.id, tombstone: tombstoneUserId(u.id), authorLabel: label,
    // 旧版注销留下的联系方式（如果有）也按注销当时处理
    phone: unlessReused('phone', u.phone), email: unlessReused('email', u.email), username: isPlaceholderUsername(u.username) ? undefined : u.username,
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
const refuse = (why: string): never => { console.error(`${why}没有执行，也没有备份。`); process.exit(1); };
if (site !== SITE_ID) refuse(`--site ${site} 与当前配置（${SITE_ID}）不符。`);
if (!reader.prepare('SELECT 1 FROM schema_version WHERE version = 72').get()) refuse('数据库还没有升级到这个版本，先部署再运行。');
// 币种看「有没有本站的」：早期订单一律默认记成 CNY
const orders = reader.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(currency = ?), 0) AS ours FROM orders').get(site === 'intl' ? 'USD' : 'CNY') as { total: number; ours: number };
if (reader.prepare('SELECT 1 FROM trial_balance WHERE region IS NOT NULL AND region <> ?').get(site) || (orders.total > 0 && orders.ours === 0)) refuse(`库里有另一站的数据，不像是 ${site} 站。`);
for (const u of closed) {
    if (closedRowNeedsCleaning(u, label)) note(u, [{ place: 'users.json', action: 'unlink', rows: 1 }]);
    note(u, [...countLeftoverRows(reader, accountOf(u)), ...leftoverFiles(accountOf(u), false)]);
}
// AI 出境同意留作证明，不处理；没有这张表的库（还没升级到那个版本）就是 0
const kept = reader.prepare("SELECT 1 FROM sqlite_master WHERE name = 'web_ai_consent'").get()
    ? closed.filter(u => closingTime(u.deletedAt)).reduce((n, u) => n + (reader.prepare('SELECT COUNT(*) AS n FROM web_ai_consent WHERE userId = ?').get(u.id) as { n: number }).n, 0) : 0;
// 有能用的注销时间，或者没注销，才说得清以后怎么处理；其余的（找不到账户、时间是空的或看不懂）都要人看
const known = new Set(users.filter(u => u.deletedAt === undefined || closingTime(u.deletedAt)).map(u => u.id));
const unknown = reader.prepare("SELECT 1 FROM sqlite_master WHERE name = 'web_ai_consent'").get()
    ? (reader.prepare('SELECT userId FROM web_ai_consent').all() as { userId: string }[]).filter(r => !known.has(r.userId)).length : 0;
// 不加 AI 可见标识的申请记录，同上；期限见 lib/label-request.ts
const labelRows = reader.prepare("SELECT 1 FROM sqlite_master WHERE name = 'visible_label_request'").get()
    ? (reader.prepare('SELECT userId FROM visible_label_request').all() as { userId: string }[]).map(r => r.userId) : [];
const closedIds = new Set(closed.filter(u => closingTime(u.deletedAt)).map(u => u.id));
const labelKept = labelRows.filter(id => closedIds.has(id)).length, labelUnknown = labelRows.filter(id => !known.has(id)).length;
// 更早版本留下的过期验证码行：不分账户
for (const [table, rows] of Object.entries(oldCodes(reader, false))) if (rows) totals.set(['过期验证码', table.padEnd(30), '删除'].join('  '), rows);
reader.close();

console.log(`已注销账户 ${closed.length} 个。`);
if (kept) console.log(`按规则保留、不处理：web_ai_consent（AI 出境同意）${kept} 行，注销满 3 年由定期清理删除。`);
if (unknown) console.log(`找不到账户、或注销时间缺失、看不懂的同意记录 ${unknown} 行：不会自动删，请人工核对。`);
if (labelKept) console.log(`按规则保留、不处理：visible_label_request（不加 AI 可见标识的申请）${labelKept} 行，注销满 184 天由定期清理删除。`);
if (labelUnknown) console.log(`找不到账户、或注销时间缺失、看不懂的不加可见标识申请 ${labelUnknown} 行：不会自动删，请人工核对。`);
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
    refuse('环境里没有 AWD_KEY_ENCRYPTION_SECRET。');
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

withTransaction(db => { for (const u of closed) clearLeftoverRows(db, accountOf(u)); oldCodes(db, true); });
// 账户行放在最后：流水里的旧用户名要先换掉，中途失败重跑时还认得出来
for (const u of closed) leftoverFiles(accountOf(u), true);
cleanClosedRows(label);
console.log('处理完成。');
