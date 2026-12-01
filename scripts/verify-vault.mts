// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Team Vault sync contract (dev-board#1895, docs/vault-sync.md). Synthetic fixtures only. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), 'Run in an isolated directory');
fs.mkdirSync('data', { recursive: true });
const ids = ['boss', 'member', 'branch', 'branchmate', 'outsider', 'legacy', 'deleted'];
const users = ids.map((id, i) => ({
    id, username: id, displayName: `${id}-name`, phone: `1390000001${i}`, passwordHash: '',
    email: `${id}@vault.test.local`, emailVerifiedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(), ...(id === 'deleted' ? { deletedAt: new Date().toISOString() } : {}),
}));
fs.writeFileSync('data/users.json', JSON.stringify(users));
const { generateApiKey } = await import('@/lib/api-keys');
const { createTeam, getMyTeamView, joinByCode, createFirm, joinFirmByCode, removeMember } = await import('@/lib/team');
const { getDb } = await import('@/lib/db');
const { migrateLegacyMemory } = await import('@/lib/vault');
const { NextRequest } = await import('next/server');
const route = await import('@/app/api/account/vault/[operation]/route');
const memoryRoute = await import('@/app/api/account/memory/[operation]/route');
const keys = Object.fromEntries(users.map(u => [u.id, generateApiKey(u.id).key!.plaintextKey]));
const user = (id: string) => users.find(u => u.id === id)!;

const head = createTeam(user('boss'), 'Head team');
const headView = getMyTeamView(user('boss'));
assert.ok(headView.team);
joinByCode(user('member'), headView.joinCode);
const firm = createFirm('boss', 'Firm');
const branchTeam = createTeam(user('branch'), 'Branch');
const branchView = getMyTeamView(user('branch'));
assert.ok(branchView.team);
joinByCode(user('branchmate'), branchView.joinCode);
const firmView = getMyTeamView(user('boss'));
assert.ok(firmView.team && firmView.firm);
joinFirmByCode('branch', firmView.firm.joinCode);
const outsiderTeam = createTeam(user('outsider'), 'Other team');
const legacyTeam = createTeam(user('legacy'), 'Legacy team');
const T = `team:${head.id}`, F = `firm:${firm.id}`, O = `team:${outsiderTeam.id}`, B = `team:${branchTeam.id}`, L = `team:${legacyTeam.id}`;

// Legacy shared memory rows, written before any vault access (migration fixtures).
const legacy = getDb().prepare('INSERT INTO shared_memory_document (spaceId,path,content,revision,updatedAt,updatedBy,deleted) VALUES (?,?,?,?,?,?,?)');
legacy.run(L, 'remember.md', '# Other\nSee [bad](bad*name.md).\n\n<!-- memory-files:start -->\n- [style.md](style.md)\n<!-- memory-files:end -->\n', 3, '2026-11-01T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'style.md', '# Style\nPlain words.', 2, '2026-11-02T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'gone.md', '', 4, '2026-11-03T00:00:00.000Z', 'legacy', 1);
legacy.run(L, 'bad*name.md', 'x', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'con.md', 'device', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'aux/x.md', 'device dir', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, '.dot..md', 'dots', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'a^b|c.md', 'pipes', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, `${'长'.repeat(90)}.md`, 'long cjk', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'Case.md', 'upper', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(L, 'case.md', 'lower', 1, '2026-11-03T00:00:00.000Z', 'legacy', 0);
legacy.run(B, 'branch.md', '# Branch memory', 1, '2026-11-04T00:00:00.000Z', 'branch', 0);

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(who: string | null, operation: string, method = 'GET', opts: { query?: Record<string, string>; body?: unknown; raw?: BodyInit; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...(who ? { authorization: `Bearer ${keys[who]}` } : {}), ...(opts.headers ?? {}) };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (Buffer.isBuffer(opts.raw) && !('content-length' in headers)) headers['content-length'] = String(opts.raw.length);
    const req = new NextRequest(`http://localhost/api/account/vault/${operation}?${new URLSearchParams(opts.query ?? {})}`, {
        method, headers, ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
        ...(opts.raw !== undefined ? { body: opts.raw, duplex: 'half' } : {}),
    } as ConstructorParameters<typeof NextRequest>[1]);
    const response = await route[method as 'GET' | 'PUT' | 'POST'](req, { params: Promise.resolve({ operation }) });
    return response;
}
async function json(who: string | null, operation: string, method = 'GET', opts: Parameters<typeof call>[3] = {}): Promise<{ status: number; body: Json; headers: Headers }> {
    const response = await call(who, operation, method, opts);
    return { status: response.status, body: await response.json(), headers: response.headers };
}
const put = (who: string, vaultId: string, p: string, content: string, baseRevision: number | string, headers?: Record<string, string>) =>
    json(who, 'file', 'PUT', { body: { vaultId, path: p, content, baseRevision }, headers });
const post = (who: string, operation: string, body: Json, headers?: Record<string, string>) => json(who, operation, 'POST', { body, headers });

/* ---------------- auth, listing, isolation ---------------- */
assert.equal((await json(null, 'vaults')).status, 401);
assert.equal((await json('deleted', 'vaults')).status, 401);
let r = await json('boss', 'vaults');
assert.deepEqual(r.body.data.vaults.map((v: Json) => [v.id, v.role]), [[T, 'admin'], [F, 'admin']]);
assert.equal(r.body.data.protocol, 1);
r = await json('member', 'vaults');
assert.deepEqual(r.body.data.vaults.map((v: Json) => [v.id, v.role]), [[T, 'member'], [F, 'member']]);
r = await json('branch', 'vaults');
assert.deepEqual(r.body.data.vaults.map((v: Json) => [v.id, v.role]), [[B, 'admin'], [F, 'member']], 'Non-head team owner is a firm member');
r = await json('outsider', 'vaults');
assert.deepEqual(r.body.data.vaults.map((v: Json) => v.id), [O]);

/* ---------------- create / conflict / update ---------------- */
r = await put('member', T, 'Notes/a.md', '# A\nfirst', 0);
assert.equal(r.status, 200);
const a1 = r.body.data.revision;
assert.equal(a1.op, 'create'); assert.equal(a1.authorId, 'member'); assert.equal(a1.authorName, 'member-name'); assert.equal(a1.kind, 'text');
assert.equal(a1.hash, crypto.createHash('sha256').update('# A\nfirst').digest('hex'));
r = await put('boss', T, 'Notes/a.md', 'concurrent create', 0);
assert.equal(r.status, 409); assert.equal(r.body.message, 'revision_conflict');
assert.equal(r.body.current.id, a1.id); assert.equal(r.body.current.content, '# A\nfirst', 'Conflict returns server content for the 3-way merge');
r = await put('boss', T, 'notes/A.md', 'case twin', 0);
assert.equal(r.status, 409, 'Case-insensitive path identity');
r = await put('boss', T, 'Notes/a.md', '# A\nsecond', a1.id);
assert.equal(r.status, 200);
const a2 = r.body.data.revision;
assert.equal(a2.op, 'update'); assert.equal(a2.parentId, a1.id); assert.equal(a2.fileId, a1.fileId); assert.ok(a2.seq > a1.seq);
r = await put('member', T, 'Notes/a.md', '# A\nstale edit', a1.id);
assert.equal(r.status, 409); assert.equal(r.body.current.id, a2.id); assert.equal(r.body.current.content, '# A\nsecond');
r = await put('boss', T, 'Notes/a.md', '# A\nsecond', a2.id);
assert.equal(r.body.data.unchanged, true); assert.equal(r.body.data.revision.id, a2.id, 'Same content creates no revision');
r = await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Notes/a.md' } });
assert.equal(r.body.data.content, '# A\nsecond'); assert.equal(r.body.data.locked, false);

/* ---------------- isolation ---------------- */
for (const [who, vaultId] of [['outsider', T], ['outsider', F], ['branchmate', T], ['member', O], ['member', 'team:missing'], ['member', 'x']]) {
    assert.equal((await json(who, 'tree', 'GET', { query: { vaultId } })).status, 403, `${who} cannot read ${vaultId}`);
    assert.equal((await put(who, vaultId, 'x.md', 'x', 0)).status, 403, `${who} cannot write ${vaultId}`);
}
r = await json('outsider', 'revision', 'GET', { query: { vaultId: O, revision: String(a2.id) } });
assert.equal(r.status, 404, 'Revision ids are vault-scoped');
assert.equal((await json('outsider', 'raw', 'GET', { query: { vaultId: O, revision: String(a2.id) } })).status, 404);
assert.equal((await json('outsider', 'history', 'GET', { query: { vaultId: O, fileId: a1.fileId } })).status, 404);
assert.equal((await post('outsider', 'revert', { vaultId: O, fileId: a1.fileId, revision: a1.id, baseRevision: a2.id })).status, 404);
assert.equal((await post('outsider', 'lock', { vaultId: T, folder: 'Notes' })).status, 403);

/* ---------------- paths and limits ---------------- */
for (const bad of ['../x.md', '/abs.md', 'a//b.md', '.obsidian/app.md', 'a/.trash/x.md', 'a:b.md', 'a*b.md', 'q?.md', 'CON.md', 'dir/nul', 'trail. /x.md', 'x.md ', 'tag#1.md', '[x].md', 'a\\b.md', 'ctrl\u0001.md', 'x'.repeat(256) + '.md', '']) {
    r = await put('member', T, bad, 'x', 0);
    assert.equal(r.status, 400, `rejects ${JSON.stringify(bad)}`); assert.equal(r.body.message, 'invalid_vault_path');
}
assert.equal((await put('member', T, 'image.png', 'x', 0)).body.message, 'not_text_path');
r = await put('member', T, 'big.md', 'x'.repeat(2 * 1024 * 1024 + 1), 0);
assert.equal(r.status, 413); assert.equal(r.body.message, 'file_too_large');
assert.equal((await put('member', T, 'exact.md', 'x'.repeat(2 * 1024 * 1024), 0)).status, 200, '2 MiB is allowed');
assert.equal((await put('member', T, `${'长'.repeat(250)}.md`, 'cjk', 0)).status, 200, 'Segment limit counts characters, not bytes');
assert.equal((await put('member', T, `${'长'.repeat(253)}.md`, 'cjk', 0)).body.message, 'invalid_vault_path');
r = await put('member', T, 'Café.md', 'nfc', 0);
assert.equal(r.body.data.revision.path, 'Café.md'.normalize('NFC'));
assert.equal((await put('member', T, 'Café.md', 'nfd twin', 0)).status, 409, 'NFD and NFC spellings are one path');

/* ---------------- rename / delete / recreate / revert ---------------- */
r = await post('member', 'rename', { vaultId: T, path: 'Notes/a.md', newPath: 'Archive/a.md', baseRevision: a1.id });
assert.equal(r.status, 409, 'Rename needs the current base');
r = await post('member', 'rename', { vaultId: T, path: 'Notes/a.md', newPath: 'Archive/a.md', baseRevision: a2.id });
const a3 = r.body.data.revision;
assert.equal(a3.op, 'rename'); assert.equal(a3.prevPath, 'Notes/a.md'); assert.equal(a3.hash, a2.hash); assert.equal(a3.fileId, a1.fileId);
assert.equal((await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Notes/a.md' } })).status, 404);
assert.equal((await post('member', 'rename', { vaultId: T, path: 'Archive/a.md', newPath: 'Archive/a.png', baseRevision: a3.id })).status, 400);
await put('member', T, 'Archive/b.md', 'b', 0);
r = await post('member', 'rename', { vaultId: T, path: 'Archive/a.md', newPath: 'archive/B.md', baseRevision: a3.id });
assert.equal(r.status, 409); assert.equal(r.body.message, 'path_conflict');
r = await post('member', 'rename', { vaultId: T, path: 'Archive/a.md', newPath: 'Archive/A.md', baseRevision: a3.id });
assert.equal(r.status, 200, 'Case-only rename of the same file');
const a4 = r.body.data.revision;
r = await post('member', 'delete', { vaultId: T, path: 'Archive/A.md', baseRevision: a3.id });
assert.equal(r.status, 409);
r = await post('member', 'delete', { vaultId: T, path: 'Archive/A.md', baseRevision: a4.id });
const a5 = r.body.data.revision;
assert.equal(a5.op, 'delete'); assert.equal(a5.deleted, true);
assert.equal((await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Archive/A.md' } })).status, 404);
r = await put('member', T, 'Archive/A.md', 'stale', a4.id);
assert.equal(r.status, 409); assert.equal(r.body.current.id, a5.id); assert.equal(r.body.current.deleted, true); assert.equal(r.body.current.content, null);
r = await json('boss', 'history', 'GET', { query: { vaultId: T, path: 'Archive/A.md' } });
assert.deepEqual(r.body.data.revisions.map((x: Json) => x.op), ['delete', 'rename', 'rename', 'update', 'create'], 'History of a deleted file by path');
r = await json('boss', 'history', 'GET', { query: { vaultId: T, fileId: a1.fileId, limit: '2' } });
assert.equal(r.body.data.revisions.length, 2); assert.equal(r.body.data.hasMore, true);
r = await json('boss', 'history', 'GET', { query: { vaultId: T, fileId: a1.fileId, before: String(r.body.data.revisions[1].id) } });
assert.deepEqual(r.body.data.revisions.map((x: Json) => x.op), ['rename', 'update', 'create']);
// Revert a deleted file to its first content: restored at that revision's path, author = reverter.
r = await post('boss', 'revert', { vaultId: T, fileId: a1.fileId, revision: a1.id, baseRevision: a5.id });
assert.equal(r.status, 200);
const a6 = r.body.data.revision;
assert.equal(a6.op, 'create'); assert.equal(a6.path, 'Notes/a.md'); assert.equal(a6.hash, a1.hash); assert.equal(a6.revertOf, a1.id);
assert.equal(a6.authorId, 'boss'); assert.equal(a6.fileId, a1.fileId);
assert.equal((await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Notes/a.md' } })).body.data.content, '# A\nfirst');
r = await post('member', 'revert', { vaultId: T, fileId: a1.fileId, revision: a2.id, baseRevision: a6.id });
assert.equal(r.body.data.revision.op, 'update'); assert.equal(r.body.data.revision.revertOf, a2.id);
const a7 = r.body.data.revision;
r = await post('member', 'revert', { vaultId: T, fileId: a1.fileId, revision: a2.id, baseRevision: a6.id });
assert.equal(r.status, 409, 'Revert also needs the current base');
r = await post('member', 'revert', { vaultId: T, fileId: a1.fileId, revision: a5.id, baseRevision: a7.id });
assert.equal(r.body.data.revision.op, 'delete', 'Reverting to a tombstone deletes');
const a8 = r.body.data.revision;
// Writing with base = tombstone recreates the same file; base 0 creates a new file.
r = await put('member', T, 'Notes/a.md', 'reborn', a8.id);
assert.equal(r.body.data.revision.fileId, a1.fileId); assert.equal(r.body.data.revision.op, 'create');
await post('member', 'delete', { vaultId: T, path: 'Archive/b.md', baseRevision: (await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Archive/b.md' } })).body.data.id });
r = await put('member', T, 'Archive/b.md', 'new b', 0);
assert.equal(r.status, 200); assert.equal(r.body.data.revision.parentId, null, 'Base 0 after delete starts a new file');
r = await json('member', 'revision', 'GET', { query: { vaultId: T, revision: String(a2.id) } });
assert.equal(r.body.data.content, '# A\nsecond');

/* ---------------- changes and tree paging ---------------- */
const all: Json[] = [];
let cursor = 0;
for (let page = 0; page < 100; page++) {
    r = await json('member', 'changes', 'GET', { query: { vaultId: T, since: String(cursor), limit: '3' } });
    all.push(...r.body.data.changes);
    assert.ok(r.body.data.cursor >= cursor);
    cursor = r.body.data.cursor;
    if (!r.body.data.hasMore) break;
}
const total = (getDb().prepare('SELECT COUNT(*) n FROM vault_revision WHERE vaultId = ?').get(T) as { n: number }).n;
assert.equal(all.length, total);
assert.deepEqual(all.map(c => c.seq), all.map((_, i) => i + 1), 'Cursor is gap-free and strictly increasing');
r = await json('member', 'changes', 'GET', { query: { vaultId: T, since: String(cursor) } });
assert.deepEqual(r.body.data.changes, []); assert.equal(r.body.data.cursor, cursor);
assert.equal((await json('member', 'changes', 'GET', { query: { vaultId: T, since: '-1' } })).body.message, 'invalid_cursor');
assert.equal((await json('member', 'changes', 'GET', { query: { vaultId: T, limit: '1001' } })).body.message, 'invalid_limit');
const treeFiles: Json[] = [];
let after: string | undefined;
for (;;) {
    r = await json('member', 'tree', 'GET', { query: { vaultId: T, limit: '2', ...(after ? { after } : {}) } });
    treeFiles.push(...r.body.data.files);
    if (!r.body.data.hasMore) break;
    after = r.body.data.next;
}
const live = (getDb().prepare('SELECT path FROM vault_file WHERE vaultId = ? AND deleted = 0 ORDER BY path').all(T) as { path: string }[]).map(x => x.path);
assert.deepEqual(treeFiles.map(f => f.path), live);
assert.ok(live.includes('AI Memory/remember.md') === false, 'Team without legacy memory gets no memory files until the memory API is used');

/* ---------------- locks ---------------- */
await put('member', T, 'Clients/acme.md', 'acme v1', 0);
const acme = (await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Clients/acme.md' } })).body.data;
assert.equal((await post('member', 'lock', { vaultId: T, folder: 'Clients' })).status, 403, 'Members cannot lock');
r = await post('boss', 'lock', { vaultId: T, folder: 'Clients/' });
assert.equal(r.status, 200); assert.deepEqual(r.body.data.locks.map((l: Json) => [l.folder, l.lockedBy, l.lockedByName]), [['Clients', 'boss', 'boss-name']]);
assert.equal((await post('boss', 'lock', { vaultId: T, folder: 'clients' })).body.data.locks.length, 1, 'Lock is idempotent and case-insensitive');
assert.equal((await post('boss', 'lock', { vaultId: T, folder: '../x' })).body.message, 'invalid_folder');
r = await put('member', T, 'Clients/acme.md', 'member edit', acme.id);
assert.equal(r.status, 423); assert.equal(r.body.message, 'folder_locked'); assert.equal(r.body.folder, 'Clients');
assert.equal((await put('member', T, 'clients/sub/new.md', 'x', 0)).status, 423, 'Lock covers descendants, any case');
assert.equal((await put('member', T, 'Clientsx.md', 'x', 0)).status, 200, 'Sibling prefix is not locked');
assert.equal((await post('member', 'rename', { vaultId: T, path: 'Clients/acme.md', newPath: 'acme.md', baseRevision: acme.id })).status, 423, 'Cannot move out');
assert.equal((await post('member', 'rename', { vaultId: T, path: 'Clientsx.md', newPath: 'Clients/x.md',
    baseRevision: (await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Clientsx.md' } })).body.data.id })).status, 423, 'Cannot move in');
assert.equal((await post('member', 'delete', { vaultId: T, path: 'Clients/acme.md', baseRevision: acme.id })).status, 423);
assert.equal((await post('member', 'revert', { vaultId: T, fileId: acme.fileId, revision: acme.id, baseRevision: acme.id })).status, 423);
r = await json('member', 'file', 'GET', { query: { vaultId: T, path: 'Clients/acme.md' } });
assert.equal(r.status, 200, 'Reads are not blocked'); assert.equal(r.body.data.locked, true);
assert.equal((await json('member', 'changes', 'GET', { query: { vaultId: T, since: String(cursor) } })).body.data.locks[0].folder, 'Clients');
r = await put('boss', T, 'Clients/acme.md', 'admin edit', acme.id);
assert.equal(r.status, 200, 'Admins write locked folders');
assert.equal((await post('boss', 'unlock', { vaultId: T, folder: 'Clients' })).body.data.locks.length, 0);
assert.equal((await post('boss', 'unlock', { vaultId: T, folder: 'Clients' })).status, 404);
assert.equal((await put('member', T, 'Clients/acme.md', 'member edit', r.body.data.revision.id)).status, 200, 'Unlock restores member writes');

/* ---------------- firm vault ---------------- */
r = await put('branchmate', F, 'Precedents/one.md', 'firm note', 0);
assert.equal(r.status, 200, 'Member of a non-head team writes the firm vault');
assert.equal((await post('branch', 'lock', { vaultId: F, folder: 'Precedents' })).status, 403, 'Non-head team owner is not firm admin');
assert.equal((await post('member', 'lock', { vaultId: F, folder: 'Precedents' })).status, 403);
assert.equal((await post('boss', 'lock', { vaultId: F, folder: 'Precedents' })).status, 200);
assert.equal((await put('branch', F, 'Precedents/one.md', 'edit', r.body.data.revision.id)).status, 423);
assert.equal((await put('boss', F, 'Precedents/one.md', 'edit', r.body.data.revision.id)).status, 200);
assert.equal((await put('branch', T, 'x.md', 'x', 0)).status, 403, 'Firm membership does not open sibling team vaults');

/* ---------------- idempotency ---------------- */
const idem = { 'idempotency-key': 'op-1' };
r = await put('member', T, 'idem.md', 'once', 0, idem);
assert.equal(r.status, 200);
const seqBefore = (getDb().prepare('SELECT cursor FROM vault WHERE id = ?').get(T) as { cursor: number }).cursor;
const replay = await put('member', T, 'idem.md', 'once', 0, idem);
assert.equal(replay.status, 200, 'Retry after a lost response succeeds instead of conflicting');
assert.equal(replay.headers.get('idempotent-replayed'), 'true');
assert.deepEqual(replay.body.data, r.body.data);
assert.equal((getDb().prepare('SELECT cursor FROM vault WHERE id = ?').get(T) as { cursor: number }).cursor, seqBefore, 'Replay writes nothing');
assert.equal((await put('member', T, 'idem.md', 'different', 0, idem)).status, 422);
assert.equal((await put('boss', T, 'idem2.md', 'other user same key', 0, idem)).status, 200, 'Keys are per account');
assert.equal((await put('member', T, 'idem3.md', 'x', 0, { 'idempotency-key': 'bad key!' })).body.message, 'invalid_idempotency_key');
assert.equal((await post('member', 'rename', { vaultId: T, path: 'idem.md', newPath: 'idem-r.md', baseRevision: r.body.data.revision.id }, { 'idempotency-key': 'op-2' })).status, 200);
assert.equal((await post('member', 'rename', { vaultId: T, path: 'idem.md', newPath: 'idem-r.md', baseRevision: r.body.data.revision.id }, { 'idempotency-key': 'op-2' })).status, 200, 'Rename replay');

/* ---------------- attachments ---------------- */
const png = crypto.randomBytes(300_000);
const pngHash = crypto.createHash('sha256').update(png).digest('hex');
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/scan.png', baseRevision: '0' }, raw: png, headers: { 'x-content-sha256': pngHash } });
assert.equal(r.status, 200);
const scan = r.body.data.revision;
assert.equal(scan.kind, 'binary'); assert.equal(scan.size, png.length); assert.equal(scan.hash, pngHash);
let raw = await call('member', 'raw', 'GET', { query: { vaultId: T, revision: String(scan.id) } });
assert.equal(raw.headers.get('content-type'), 'application/octet-stream');
assert.ok(Buffer.from(await raw.arrayBuffer()).equals(png), 'Binary round-trip');
raw = await call('member', 'raw', 'GET', { query: { vaultId: T, revision: String(a2.id) } });
assert.equal(await raw.text(), '# A\nsecond');
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/scan2.png', baseRevision: '0' }, raw: png, headers: { 'x-content-sha256': '0'.repeat(64) } });
assert.equal(r.body.message, 'hash_mismatch');
assert.equal((await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'x.md', baseRevision: '0' }, raw: png })).body.message, 'not_binary_path');
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/scan.png', baseRevision: '0' }, raw: png });
assert.equal(r.status, 409, 'Binary conflict (client keeps a conflict copy)');
assert.equal((await json('outsider', 'attachment', 'PUT', { query: { vaultId: T, path: 'y.png', baseRevision: '0' }, raw: png })).status, 403);
const blobFiles = () => (fs.readdirSync('data/vault-blobs', { recursive: true }) as string[])
    .filter(f => !f.startsWith('tmp') && fs.statSync(path.join('data/vault-blobs', f)).isFile()).length;
const blobsBefore = blobFiles();
const usedBefore = (await json('member', 'vaults')).body.data.vaults[0].usedBytes;
for (let i = 0; i < 8; i++) {   // review repro: rejected uploads must leave nothing on disk
    const bytes = crypto.randomBytes(1024 * 1024);
    r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/scan.png', baseRevision: '0' }, raw: bytes });
    assert.equal(r.status, 409, 'Stale base is rejected before the body is read');
}
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/other.png', baseRevision: '0' }, raw: crypto.randomBytes(4096), headers: { 'x-content-sha256': '1'.repeat(64) } });
assert.equal(r.body.message, 'hash_mismatch', 'Rejected after staging');
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/other.png', baseRevision: '0' }, raw: crypto.randomBytes(20), headers: { 'content-length': '10' } });
assert.equal(r.body.message, 'length_mismatch');
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/k1.png', baseRevision: '0' }, raw: Buffer.from('first'), headers: { 'idempotency-key': 'att-1' } });
assert.equal(r.status, 200);
const blobsWithK1 = blobFiles();
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'Clients/k2.png', baseRevision: '0' }, raw: crypto.randomBytes(2048), headers: { 'idempotency-key': 'att-1' } });
assert.equal(r.status, 422, 'Passes the pre-check, fails inside the transaction');
assert.equal(blobFiles(), blobsWithK1, 'Blob is not committed when the transaction fails');
assert.equal(blobFiles(), blobsBefore + 1, 'No orphan blobs from rejected uploads');
assert.deepEqual(fs.readdirSync('data/vault-blobs/tmp'), [], 'Rejected uploads leave no temp files');
assert.equal((await json('member', 'vaults')).body.data.vaults[0].usedBytes, usedBefore + 'first'.length, 'Only the accepted upload counts');
const noLength = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(5)); c.close(); } });
assert.equal((await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'n.png', baseRevision: '0' }, raw: noLength })).status, 411);
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'huge.bin', baseRevision: '0' },
    raw: new ReadableStream<Uint8Array>({ start(c) { c.close(); } }), headers: { 'content-length': String(50 * 1024 * 1024 + 1) } });
assert.equal(r.status, 413); assert.equal(r.body.message, 'file_too_large', 'Declared oversize rejected before reading');
let left = 50 * 1024 * 1024 + 1;
const huge = new ReadableStream<Uint8Array>({
    pull(controller) {
        const n = Math.min(left, 1024 * 1024); left -= n;
        if (n === 0) controller.close(); else controller.enqueue(new Uint8Array(n));
    },
});
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'huge.bin', baseRevision: '0' }, raw: huge, headers: { 'content-length': '100' } });
assert.equal(r.status, 413, 'A body larger than declared stops at the hard cap'); assert.equal(r.body.message, 'file_too_large');
assert.deepEqual(fs.readdirSync('data/vault-blobs/tmp'), []);
// Dedup across kinds (review #3): same bytes first as binary, then as Markdown.
const same = Buffer.from('# Same bytes\nfirst stored as a binary');
r = await json('member', 'attachment', 'PUT', { query: { vaultId: T, path: 'AI Memory/same.png', baseRevision: '0' }, raw: same });
assert.equal(r.status, 200);
r = await put('member', T, 'AI Memory/same.md', same.toString(), 0);
assert.equal(r.status, 200);
assert.equal((await json('member', 'file', 'GET', { query: { vaultId: T, path: 'AI Memory/same.md' } })).body.data.content, same.toString(), 'Text filled in for content first stored as binary');
// Rate limit (in-process, per account).
const { allowAttachmentUpload, VAULT_UPLOADS_PER_MINUTE } = await import('@/lib/vault-http');
for (let i = 0; i < VAULT_UPLOADS_PER_MINUTE; i++) assert.equal(allowAttachmentUpload('rl', 1_000_000), true);
assert.equal(allowAttachmentUpload('rl', 1_000_000), false);
assert.equal(allowAttachmentUpload('rl', 1_060_000), true, 'Window resets');
for (let i = 0; i < VAULT_UPLOADS_PER_MINUTE; i++) await json('branchmate', 'attachment', 'PUT', { query: { vaultId: F, path: 'bad:name.png', baseRevision: '0' }, raw: Buffer.from('x') });
r = await json('branchmate', 'attachment', 'PUT', { query: { vaultId: F, path: 'ok.png', baseRevision: '0' }, raw: Buffer.from('x') });
assert.equal(r.status, 429); assert.equal(r.body.message, 'rate_limited');

/* ---------------- quota ---------------- */
const used = (await json('member', 'vaults')).body.data.vaults[0].usedBytes as number;
assert.ok(used > 2 * 1024 * 1024);
process.env.AWD_VAULT_QUOTA_BYTES = String(used + 10);
r = await put('member', T, 'quota.md', 'x'.repeat(11), 0);
assert.equal(r.status, 413); assert.equal(r.body.message, 'quota_exceeded'); assert.equal(r.body.usedBytes, used); assert.equal(r.body.quotaBytes, used + 10);
assert.equal((await put('member', T, 'quota.md', 'x'.repeat(10), 0)).status, 200, 'Fits exactly');
assert.equal((await put('member', T, 'copy.md', '# A\nsecond', 0)).status, 200, 'Already-stored content costs no quota');
assert.equal((await put('member', F, 'other-vault.md', 'y'.repeat(100), 0)).status, 200, 'Quota is per vault');
delete process.env.AWD_VAULT_QUOTA_BYTES;
assert.equal((await json('member', 'vaults')).body.data.vaults[0].quotaBytes, 5 * 1024 ** 3);

/* ---------------- memory API shares the vault ---------------- */
const memoryCall = async (who: string, operation: string, method = 'GET', body?: unknown, query: Record<string, string> = {}) => {
    const req = new NextRequest(`http://localhost/api/account/memory/${operation}?${new URLSearchParams(query)}`, {
        method, headers: { authorization: `Bearer ${keys[who]}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const response = await memoryRoute[method as 'GET' | 'PUT'](req, { params: Promise.resolve({ operation }) });
    return { status: response.status, body: await response.json() };
};
let m = await memoryCall('member', 'file', 'PUT', { spaceId: T, path: 'prefs.md', content: '# Prefs', expectedRevision: 0 });
assert.equal(m.status, 200);
r = await json('member', 'file', 'GET', { query: { vaultId: T, path: 'AI Memory/prefs.md' } });
assert.equal(r.body.data.content, '# Prefs'); assert.equal(r.body.data.id, m.body.data.revision, 'Memory revision = vault revision id');
await put('boss', T, 'AI Memory/from-vault.md', '# From vault', 0);
m = await memoryCall('member', 'files', 'GET', undefined, { spaceId: T });
assert.deepEqual(m.body.data.map((d: Json) => d.path).sort(), ['from-vault.md', 'prefs.md', 'remember.md', 'same.md']);
assert.equal(m.body.data.find((d: Json) => d.path === 'from-vault.md').title, 'From vault', 'Title without loading text');
m = await memoryCall('member', 'search', 'GET', undefined, { spaceId: T, query: 'same bytes' });
assert.equal(m.status, 200, 'Search is null-safe'); assert.deepEqual(m.body.data.map((d: Json) => d.path), ['same.md']);
for (const bad of ['con.md', 'x^y.md', 'dir./x.md', 'a|b.md']) {
    m = await memoryCall('member', 'file', 'PUT', { spaceId: T, path: bad, content: 'x', expectedRevision: 0 });
    assert.equal(m.status, 400, bad); assert.equal(m.body.message, 'invalid_memory_path');
}
// Reads do not take the write lock (review #5): another connection holds BEGIN IMMEDIATE.
const Database = (await import('better-sqlite3')).default;
const blocker = new Database('data/awd.db');
blocker.exec('BEGIN IMMEDIATE');
const t0 = Date.now();
assert.equal((await memoryCall('member', 'files', 'GET', undefined, { spaceId: T })).status, 200);
assert.equal((await memoryCall('member', 'file', 'GET', undefined, { spaceId: T, path: 'prefs.md' })).status, 200);
assert.equal((await json('member', 'tree', 'GET', { query: { vaultId: T } })).status, 200);
assert.equal((await json('member', 'changes', 'GET', { query: { vaultId: T } })).status, 200);
assert.ok(Date.now() - t0 < 2000, 'Reads did not wait for the write lock');
blocker.exec('ROLLBACK'); blocker.close();

/* ---------------- migration ---------------- */
const legacyLive = ['.dot..md', 'Case.md', 'a^b|c.md', 'bad*name.md', 'case.md', 'aux/x.md', 'con.md', 'remember.md', 'style.md', `${'长'.repeat(90)}.md`].sort();
const expectedRenames = [
    { from: '.dot..md', to: '_dot_.md' }, { from: 'a^b|c.md', to: 'a_b_c.md' }, { from: 'bad*name.md', to: 'bad_name.md' },
    { from: 'case.md', to: 'case (2).md' }, { from: 'con.md', to: '_con.md' }, { from: 'aux/x.md', to: '_aux/x.md' },
].sort((a, b) => a.from.localeCompare(b.from));
let reports = migrateLegacyMemory(true);
const dryL = reports.find(x => x.vaultId === L)!;
assert.deepEqual([...dryL.imported].sort(), legacyLive, 'No legacy document is dropped');
assert.deepEqual([...dryL.renamed].sort((a, b) => a.from.localeCompare(b.from)), expectedRenames, 'Dry run reports every renamed path');
assert.equal((getDb().prepare('SELECT COUNT(*) n FROM vault_revision WHERE vaultId = ?').get(L) as { n: number }).n, 0, 'Dry run writes nothing');
assert.equal((getDb().prepare('SELECT COUNT(*) n FROM vault_legacy_import WHERE vaultId = ?').get(L) as { n: number }).n, 0);
reports = migrateLegacyMemory(false);
assert.deepEqual([...reports.find(x => x.vaultId === L)!.imported].sort(), legacyLive);
assert.equal(reports.find(x => x.vaultId === B)!.alreadyImported, true, 'Branch vault was imported lazily when GET vaults opened it');
assert.equal((await json('branch', 'file', 'GET', { query: { vaultId: B, path: 'AI Memory/branch.md' } })).body.data.content, '# Branch memory');
reports = migrateLegacyMemory(false);
assert.ok(reports.every(x => x.alreadyImported), 'Second run is a no-op');
const legacyRevisions = (getDb().prepare('SELECT COUNT(*) n FROM vault_revision WHERE vaultId = ?').get(L) as { n: number }).n;
assert.equal(legacyRevisions, legacyLive.length + 1, 'One create per document + one index relink');
assert.deepEqual((getDb().prepare('SELECT legacyPath, vaultPath FROM vault_legacy_path WHERE vaultId = ? AND legacyPath = ?').get(L, 'con.md')),
    { legacyPath: 'con.md', vaultPath: 'AI Memory/_con.md' }, 'Mapping kept');
r = await json('legacy', 'file', 'GET', { query: { vaultId: L, path: 'AI Memory/style.md' } });
assert.equal(r.body.data.content, '# Style\nPlain words.'); assert.equal(r.body.data.authorId, 'legacy'); assert.equal(r.body.data.createdAt, '2026-11-02T00:00:00.000Z');
assert.equal((await json('legacy', 'file', 'GET', { query: { vaultId: L, path: 'AI Memory/case (2).md' } })).body.data.content, 'lower', 'Case twin kept');
assert.equal((await json('legacy', 'file', 'GET', { query: { vaultId: L, path: `AI Memory/${'长'.repeat(90)}.md` } })).body.data.content, 'long cjk');
assert.equal((await json('legacy', 'file', 'GET', { query: { vaultId: L, path: 'AI Memory/gone.md' } })).status, 404, 'Deleted legacy docs are not imported');
m = await memoryCall('legacy', 'file', 'GET', undefined, { spaceId: L, path: 'remember.md' });
assert.match(m.body.data.content, /\[bad\]\(bad_name\.md\)/, 'Index links follow renamed files');
assert.equal(m.body.data.writable, true);
// Lazy import: a space opened before the bulk script still sees its legacy memory exactly once.
getDb().prepare('DELETE FROM vault_legacy_import WHERE vaultId = ?').run(L);
r = await json('legacy', 'tree', 'GET', { query: { vaultId: L } });
assert.equal(r.body.data.files.filter((f: Json) => f.path.startsWith('AI Memory/')).length, legacyLive.length, 'Re-import never duplicates');
assert.equal((getDb().prepare('SELECT COUNT(*) n FROM vault_revision WHERE vaultId = ?').get(L) as { n: number }).n, legacyRevisions);

/* ---------------- revocation ---------------- */
removeMember('boss', 'member');
assert.equal((await json('member', 'tree', 'GET', { query: { vaultId: T } })).status, 403, 'Removal takes effect on the next request');
assert.equal((await put('member', T, 'after.md', 'x', 0)).status, 403);
assert.deepEqual((await json('member', 'vaults')).body.data.vaults, []);

console.log('Vault: auth, isolation, conflicts, rename/delete/revert, history, cursor paging, locks (team+firm), idempotency, attachments, limits, quota, memory bridge, migration and revocation PASS');
