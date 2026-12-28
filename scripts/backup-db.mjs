#!/usr/bin/env node
// 备份 SQLite 账本：用 VACUUM INTO 生成一致性快照到 data/backups/，保留最近 14 份。
// 用法：node scripts/backup-db.mjs
// crontab 示例见 DEPLOY.md。
//
// KEEP 是保留期承诺的一部分，只许调小、不许调大。
// 快照是整库副本，里面躺着 /api/admin/telemetry/purge 清理掉的那些遥测行——
// 隐私政策承诺匿名遥测「24 个月，届期滚动删除」，备份里多留一天就是多持有一天。
// 14 天的滞后落在「删除后合理的备份轮换窗口」内（对照口径：账户注销后 30 日内删除），
// 把 KEEP 调到 30 以上就直接违诺了。真要延长备份链，先改隐私政策的保存期限表。

import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'awd.db');
const backupDir = path.join(root, 'data', 'backups');
const KEEP = 14;

if (!fs.existsSync(dbFile)) {
  console.log(`跳过备份：${dbFile} 不存在`);
  process.exit(0);
}

fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = path.join(backupDir, `awd-${stamp}.db`);

const db = new Database(dbFile, { readonly: true });
try {
  // VACUUM INTO 生成的是紧凑、一致的独立快照，WAL 下也安全
  db.prepare('VACUUM INTO ?').run(target);
} finally {
  db.close();
}
console.log(`已备份到 ${target}`);

// 只保留最近 KEEP 份
const backups = fs
  .readdirSync(backupDir)
  .filter((f) => /^awd-.*\.db$/.test(f))
  .sort()
  .reverse();
for (const old of backups.slice(KEEP)) {
  fs.unlinkSync(path.join(backupDir, old));
  console.log(`已清理旧备份 ${old}`);
}

// 站点清空过期内容时会把旧内容覆盖成零，但先写在写前日志里；这里并回主文件并截断日志，
// 库文件里才真正搜不到。独立进程做，不占站点的请求线程。每次最多等半秒（等的时候站点写不了），忙就隔一会儿再试。
const live = new Database(dbFile, { timeout: 500 });
let done = false;
try {
  for (let i = 0; i < 8 && !done; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1000));
    done = live.pragma('wal_checkpoint(TRUNCATE)')[0].busy === 0;
  }
} finally {
  live.close();
}
if (!done) {
  console.error('备份已完成，但数据库一直忙，已清空内容在库文件里的残留这次没有清掉。稍后手动再跑一次本脚本。');
  process.exit(1);
}
console.log('已清空内容在库文件里的残留已清掉');
