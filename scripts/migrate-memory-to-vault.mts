// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Imports legacy team/firm shared memory (table shared_memory_document) into the Team Vault under
 * `AI Memory/` (dev-board#1895, docs/vault-sync.md §9). Idempotent: imported spaces are marked and
 * skipped; files that already exist in the vault are never overwritten. The memory API performs the
 * same import lazily per space, so running this is optional but makes the switch observable.
 *
 * Run from the site directory (it uses ./data/awd.db):
 *   npx tsx --tsconfig tsconfig.json scripts/migrate-memory-to-vault.mts --dry-run
 *   npx tsx --tsconfig tsconfig.json scripts/migrate-memory-to-vault.mts
 */
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--dry-run')) {
    console.error('usage: migrate-memory-to-vault.mts [--dry-run]');
    process.exit(2);
}
const dryRun = args.includes('--dry-run');
const { migrateLegacyMemory } = await import('@/lib/vault');
const reports = migrateLegacyMemory(dryRun);
let imported = 0;
for (const r of reports) {
    imported += r.imported.length;
    const state = r.alreadyImported ? 'already imported' :
        `${r.imported.length} imported, ${r.skippedExisting.length} already in vault, ${r.skippedInvalid.length} invalid path`;
    console.log(`${r.vaultId}: ${state}`);
    for (const p of r.skippedInvalid) console.log(`  invalid vault path, not imported: ${JSON.stringify(p)}`);
}
console.log(`${dryRun ? 'DRY RUN (rolled back): would import' : 'Imported'} ${imported} file(s) in ${reports.length} space(s).`);
