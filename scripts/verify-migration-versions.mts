// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 迁移版本号唯一性：`lib/db.ts` 的 MIGRATIONS 每项带 version，migrate() 会静默跳过
 * schema_version 里已有的版本号。两个 PR 各加了同号迁移时，后合并的那条永远不会执行，
 * 也不报错。这里在 CI 里把它变成构建失败。
 *
 *   npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-migration-versions.mts
 */
const { MIGRATIONS } = await import('@/lib/db');

const seen = new Set<number>();
let prev = 0;
for (const m of MIGRATIONS) {
  const v = m.version;
  if (!Number.isInteger(v) || v <= 0) {
    console.error(`FAIL: migration version ${String(v)} is not a positive integer`);
    process.exit(1);
  }
  if (seen.has(v)) {
    console.error(`FAIL: migration version ${v} is used by more than one entry (migrate() would silently skip one of them); renumber the newer one`);
    process.exit(1);
  }
  if (v <= prev) {
    console.error(`FAIL: migration version ${v} follows ${prev}; versions must be strictly increasing in array order`);
    process.exit(1);
  }
  seen.add(v);
  prev = v;
}
console.log(`OK: ${MIGRATIONS.length} migrations, unique and increasing, highest version ${prev}`);
