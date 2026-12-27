// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 没办结的用户请求有几件、最早一件是哪天提交的（北京时间）。只读；不打印编号、邮箱和说明。
 * 在站点目录下运行，node v22：node scripts/open-requests.mjs（DEPLOY.md「用户请求入口」）
 */
import path from 'node:path';
import Database from 'better-sqlite3';

try {
  const db = new Database(path.join(process.cwd(), 'data', 'awd.db'), { readonly: true, fileMustExist: true, timeout: 5000 });
  const rows = db.prepare("SELECT createdAt FROM account_request WHERE status <> 'done'").pluck().all();
  db.close();
  const times = rows.filter(t => /^\d{4}-\d{2}-\d{2}T/.test(t)).map(t => Date.parse(t)).filter(t => !Number.isNaN(t));
  const unknown = rows.length - times.length;
  const day = () => new Date(Math.min(...times)).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  if (!rows.length) console.log('未办结 0 件。');
  else if (!times.length) console.log(`未办结 ${rows.length} 件，提交日期未知。`);
  else console.log(`未办结 ${rows.length} 件，最早一件提交于 ${day()}${unknown ? `，另有 ${unknown} 件日期未知` : ''}。`);
} catch (e) {
  console.error(`读不到用户请求：${e.code ?? e.message}`);
  process.exit(1);
}
