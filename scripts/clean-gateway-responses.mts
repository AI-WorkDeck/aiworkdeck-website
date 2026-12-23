// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 清掉到期清理上线之前留下的网关返回内容，计费信息保留。上线之后的行会自动清，更早的只由这个脚本处理。
 * 默认只读：按服务和月份列出行数，不打印内容。加 --apply 才执行，执行前先备份。可重复跑，只由人手动运行。
 * 先部署新版本，再从站点目录运行（node v22）：
 *   npx tsx --tsconfig tsconfig.json scripts/clean-gateway-responses.mts [--apply]
 * 备份与每日备份同名同目录，随每日备份一起轮换删除。
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { getDb, withTransaction } from '@/lib/db';
import { overwritingOldContent, withoutContent } from '@/lib/gateway/idempotency';

const args = process.argv.slice(2);
if (args.some(a => a !== '--apply') || args.length > 1) {
    console.error('usage: clean-gateway-responses.mts [--apply]');
    process.exit(2);
}
const dbFile = path.join(process.cwd(), 'data', 'awd.db');
const OLD = `status = 'done' AND keepUntil IS NULL AND CASE WHEN json_valid(responseJson) THEN json_type(responseJson, '$.data') END IS NOT NULL`;

const reader = new Database(dbFile, { readonly: true, timeout: 5000 });
if (!reader.prepare('SELECT 1 FROM schema_version WHERE version = 73').get()) {
    console.error('数据库还没有升级到这个版本，先部署再运行。');
    process.exit(1);
}
const lines = (reader.prepare(`SELECT service, substr(createdAt, 1, 7) AS month, COUNT(*) AS n FROM gateway_request WHERE ${OLD} GROUP BY 1, 2 ORDER BY 1, 2`)
    .all() as { service: string; month: string; n: number }[]).map(r => `gateway_request  ${r.service.padEnd(10)}  ${r.month}  ${r.n}`);
if (lines.length === 0) {
    console.log('没有需要处理的行。');
    process.exit(0);
}
console.log(lines.join('\n'));
if (args.length === 0) {
    console.log('以上只是清单，没有改动。加 --apply 执行。');
    process.exit(0);
}

process.umask(0o077);
fs.mkdirSync(path.join(process.cwd(), 'data', 'backups'), { recursive: true });
const backup = path.join('data', 'backups', `awd-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
reader.prepare('VACUUM INTO ?').run(path.join(process.cwd(), backup));
reader.close();
console.log(`已备份到 ${backup}。`);

// 分批：单行可能很大（文字识别），一次全读进内存、长时间占着写锁都不合适
let cleared = 0;
for (;;) {
    const n = overwritingOldContent(() => withTransaction(db => {
        const rows = db.prepare(`SELECT id, responseJson FROM gateway_request WHERE ${OLD} LIMIT 100`).all() as { id: number; responseJson: string }[];
        const update = db.prepare('UPDATE gateway_request SET responseJson = ? WHERE id = ?');
        for (const r of rows) update.run(withoutContent(r.responseJson), r.id);
        return rows.length;
    }));
    if (n === 0) break;
    cleared += n;
}
// 日志文件里也有旧内容：并回主文件并截断。站点正在读写时可能做不完，不影响结果，之后会被新的写入覆盖
getDb().pragma('wal_checkpoint(TRUNCATE)');
console.log(`处理完成，共 ${cleared} 行。`);
