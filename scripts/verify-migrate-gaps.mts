// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * migrate() applies every unrecorded version, not only versions above the maximum (dev-board#1895 review):
 * two open PRs adding N and N+1 may deploy in either order without N being skipped forever.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), 'Run in an isolated directory');
const { migrate, MIGRATIONS } = await import('@/lib/db');

const d = new Database(':memory:');
const runs: number[] = [];
const m = (version: number) => ({ version, up: () => { runs.push(version); d.exec(`CREATE TABLE t${version} (x)`); } });
const versions = () => (d.prepare('SELECT version FROM schema_version ORDER BY version').all() as { version: number }[]).map(r => r.version);

migrate(d, [m(1), m(3)]);                 // PR with 3 deploys first
assert.deepEqual(runs, [1, 3]);
migrate(d, [m(1), m(2), m(3)]);           // PR with 2 deploys later
assert.deepEqual(runs, [1, 3, 2], 'Lower unrecorded version still runs, exactly once');
assert.deepEqual(versions(), [1, 2, 3]);
migrate(d, [m(3), m(1), m(2)]);
assert.deepEqual(runs, [1, 3, 2], 'Recorded versions never re-run, list order irrelevant');
migrate(d, [m(1), m(2), m(3), m(5), m(4)]);
assert.deepEqual(runs, [1, 3, 2, 4, 5], 'Pending versions run in ascending order');

const failing = new Database(':memory:');
assert.throws(() => migrate(failing, [{ version: 1, up: () => { failing.exec('CREATE TABLE a (x)'); throw new Error('boom'); } }]));
assert.equal((failing.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name = 'a'").get() as { n: number }).n, 0, 'A failing migration rolls back');
assert.equal((failing.prepare('SELECT COUNT(*) n FROM schema_version').get() as { n: number }).n, 0);

const full = new Database(':memory:');
migrate(full);
assert.equal((full.prepare('SELECT COUNT(*) n FROM schema_version').get() as { n: number }).n, MIGRATIONS.length, 'Whole real chain applies on a fresh DB');
full.exec('DELETE FROM schema_version WHERE version = 58; DROP TABLE vault_legacy_path;');
migrate(full);
assert.ok(full.prepare("SELECT 1 FROM sqlite_master WHERE name = 'vault_legacy_path'").get(), 'Highest version re-applies when unrecorded');
console.log('Migration runner: gaps, order, idempotence, rollback and real chain PASS');
