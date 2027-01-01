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

if (process.env.MIGRATE_CHILD) {
    const file = process.env.MIGRATE_FILE!;
    await new Promise(r => setTimeout(r, Number(process.env.MIGRATE_START) - Date.now()));
    if (process.env.MIGRATE_CHILD === 'real') { const { openDb } = await import('@/lib/db'); openDb(file).close(); process.exit(0); }
    const own = new Database(file);
    own.pragma('busy_timeout = 5000');
    migrate(own, [{ version: 1, up(db) {
        db.exec('CREATE TABLE ran (pid)'); db.prepare('INSERT INTO ran VALUES (?)').run(process.pid);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700); // slow enough for the others to arrive
    } }]);
    process.exit(0);
}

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
// Real case (dev-board#1890 / #1895): the vault (58) deployed before the team-board opt-in (57).
const shipped = new Database(':memory:');
migrate(shipped);
shipped.exec(`DELETE FROM schema_version WHERE version IN (57, 59, 60, 61, 62, 63, 64, 65, 66, 68, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 89);
    DROP TABLE web_ai_consent;
    ALTER TABLE firm DROP COLUMN workload_board_enabled; ALTER TABLE team DROP COLUMN workload_board_enabled;`);
assert.equal((shipped.prepare('SELECT MAX(version) v FROM schema_version').get() as { v: number }).v, 58);
migrate(shipped);
for (const table of ['firm', 'team']) {
    assert.ok((shipped.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(c => c.name === 'workload_board_enabled'),
        `57 applied after 58: ${table}.workload_board_enabled exists`);
}
assert.equal((shipped.prepare('SELECT COUNT(*) n FROM schema_version WHERE version = 57').get() as { n: number }).n, 1);

// Real case (PR #279): 68 (team_removal) goes live before 66 and 67, which other PRs hold.
for (const arrival of [[66, 67], [67, 66]]) {
    const live = MIGRATIONS.filter(x => x.version !== 66 && x.version !== 67);
    const d68 = new Database(':memory:');
    // From the release before it: everything up to 65 is recorded, 68 is new
    migrate(d68, live.filter(x => x.version <= 65));
    assert.ok(!d68.prepare("SELECT 1 FROM sqlite_master WHERE name = 'team_removal'").get());
    migrate(d68, live);
    const recorded = () => (d68.prepare('SELECT version FROM schema_version WHERE version BETWEEN 65 AND 68 ORDER BY version').all() as { version: number }[]).map(r => r.version);
    assert.deepEqual(recorded(), [65, 68], '68 runs although 66 and 67 are missing');
    d68.exec("INSERT INTO team_removal (teamId, accountId, removedAt) VALUES ('t', 'a', '2026-12-28T00:00:00.000Z')");
    const ran: number[] = [];
    const late = arrival.map(version => ({ version, up: () => { ran.push(version); } }));
    migrate(d68, [...live, late[0]]);
    migrate(d68, [...live, ...late]);
    migrate(d68, [...live, ...late]);
    assert.deepEqual(ran, arrival, `${arrival}: the lower numbers run when they arrive, once each`);
    assert.deepEqual(recorded(), [65, 66, 67, 68]);
    assert.equal((d68.prepare('SELECT COUNT(*) n FROM team_removal').get() as { n: number }).n, 1, 'The table keeps its rows; 68 does not run again');
}

// Real case (PR #305): 78 (account_group) arrives after 77 and 79 are live; 79 is held by another PR.
{
    const sms = { version: 79, up: (d: Database.Database) => d.exec('CREATE TABLE arrived_first (id TEXT PRIMARY KEY)') };
    const live = [...MIGRATIONS.filter(x => x.version !== 78 && x.version !== 79), sms];
    const d78 = new Database(':memory:');
    migrate(d78, live);
    const recorded = () => (d78.prepare('SELECT version FROM schema_version WHERE version >= 77 ORDER BY version').all() as { version: number }[]).map(r => r.version);
    assert.deepEqual(recorded(), [77, 79, 80, 81, 82, 83, 84, 85, 86, 87, 89]);
    d78.exec("INSERT INTO internal_mark (kind, id, internal, markedAt) VALUES ('account', 'a', 1, 'x'); INSERT INTO arrived_first VALUES ('m')");
    const before = d78.prepare('SELECT * FROM schema_version ORDER BY version').all();
    const all = [...MIGRATIONS.filter(x => x.version !== 79), sms];
    migrate(d78, all);
    assert.deepEqual(recorded(), [77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 89], '78 runs although 79 is recorded');
    d78.exec("INSERT INTO account_group (userId, name, updatedAt) VALUES ('a', 'g', 'x')");
    migrate(d78, all);
    for (const t of ['internal_mark', 'arrived_first', 'account_group']) assert.equal((d78.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n, 1, `${t} keeps its row`);
    assert.deepEqual(d78.prepare('SELECT * FROM schema_version WHERE version <> 78 ORDER BY version').all(), before, 'No other version runs again');
}

// Several processes open the same database for the first time after a deployment: one migrates, the others wait.
const self = process.argv[1];
const together = async (mode: string, file: string, n: number) => {
    const { spawn } = await import('node:child_process');
    const start = String(Date.now() + 2500);
    return Promise.all(Array.from({ length: n }, () => new Promise<{ code: number | null; out: string }>(done => {
        const child = spawn(process.execPath, [...process.execArgv, self], { env: { ...process.env, MIGRATE_CHILD: mode, MIGRATE_FILE: file, MIGRATE_START: start } });
        let out = '';
        for (const stream of [child.stdout, child.stderr]) stream.on('data', d => { out += d; });
        child.on('exit', code => done({ code, out }));
    })));
};
for (const mode of ['slow', 'real']) {
    const file = path.join(process.cwd(), `${mode}.db`);
    const before = new Database(file);
    before.pragma('journal_mode = WAL');
    if (mode === 'real') { migrate(before, MIGRATIONS.filter(x => x.version < 65)); before.exec("INSERT INTO orders (id, outTradeNo, kind, amountCents, status, createdAt) VALUES ('o', 'o', 'support', 100, 'pending', '2026-01-01')"); }
    before.close();
    const results = await together(mode, file, 4);
    for (const r of results) assert.equal(r.code, 0, `${mode}: ${r.out.split('\n').filter(l => /Error|SQLITE/.test(l)).slice(0, 3).join(' ')}`);
    const after = new Database(file);
    const count = (sql: string) => (after.prepare(sql).get() as { n: number }).n;
    assert.equal(count('SELECT COUNT(*) n FROM schema_version'), mode === 'real' ? MIGRATIONS.length : 1, `${mode}: every version once`);
    assert.equal(after.pragma('integrity_check', { simple: true }), 'ok');
    if (mode === 'slow') assert.equal(count('SELECT COUNT(*) n FROM ran'), 1, 'the migration ran once');
    else assert.equal(count('SELECT COUNT(*) n FROM orders'), 1);
    after.close();
}
console.log('Migration runner: gaps, order, idempotence, rollback, real chain and 57-after-58, four processes at once PASS');
