// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto';
import { getDb, withTransaction } from './db';
import { getMembership, getTeam, getFirm, TeamError } from './team';
import { mapDisplayNamesByIds } from './users';

/** Team Vault store (dev-board#1895). Protocol and semantics: docs/vault-sync.md. */
export const VAULT_PROTOCOL = 1;
export const VAULT_TEXT_MAX_BYTES = 2 * 1024 * 1024;
export const VAULT_BINARY_MAX_BYTES = 50 * 1024 * 1024;
export const VAULT_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
export const VAULT_MAX_FILES = 50_000;
export const MEMORY_FOLDER = 'AI Memory';
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function vaultQuotaBytes(): number {
    const raw = Number(process.env.AWD_VAULT_QUOTA_BYTES);
    return Number.isSafeInteger(raw) && raw > 0 ? raw : VAULT_QUOTA_BYTES;
}
export function vaultLimits() {
    return { textMaxBytes: VAULT_TEXT_MAX_BYTES, binaryMaxBytes: VAULT_BINARY_MAX_BYTES, maxFiles: VAULT_MAX_FILES };
}

/** Subclass of TeamError so existing team/memory HTTP handlers map it; `extra` is merged into the error body. */
export class VaultError extends TeamError {
    constructor(status: number, code: string, readonly extra: Record<string, unknown> = {}) { super(status, code); }
}

/* ---------------------------------------------------------------- access */

export interface VaultAccess { id: string; scope: 'team' | 'firm'; label: string; admin: boolean }

/** Re-read on every request: membership and role changes apply immediately. */
export function accessibleVaults(accountId: string): VaultAccess[] {
    const member = getMembership(accountId);
    const team = member && getTeam(member.teamId);
    if (!member || !team) return [];
    const manager = member.role === 'OWNER' || member.role === 'ADMIN';
    const vaults: VaultAccess[] = [{ id: `team:${team.id}`, scope: 'team', label: team.name, admin: manager }];
    const firm = team.firmId ? getFirm(team.firmId) : null;
    if (firm) vaults.push({ id: `firm:${firm.id}`, scope: 'firm', label: firm.name, admin: manager && firm.headTeamId === team.id });
    return vaults;
}
export function vaultAccess(accountId: string, raw: unknown): VaultAccess {
    const access = typeof raw === 'string' ? accessibleVaults(accountId).find(v => v.id === raw) : undefined;
    if (!access) throw new VaultError(403, 'forbidden');
    return access;
}

/* ----------------------------------------------------------------- paths */

const BAD_CHARS = /[\x00-\x1f\x7f\\:*?"<>|#^[\]]/;
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function vaultPath(raw: unknown, code = 'invalid_vault_path'): string {
    if (typeof raw !== 'string') throw new VaultError(400, code);
    const value = raw.normalize('NFC');
    const parts = value.split('/');
    if (!value || [...value].length > 1024 || BAD_CHARS.test(value) || parts.length > 32 ||
        parts.some(part => !part || part.startsWith('.') || part.trim() !== part || part.endsWith('.') ||
            [...part].length > 255 || DEVICE.test(part))) throw new VaultError(400, code);
    return value;
}

/** Maps one legacy path segment onto the vault rules without losing it (docs/vault-sync.md §9). */
function safeSegment(raw: string, last: boolean): string {
    const ext = last && /\.md$/i.test(raw) ? raw.slice(-3) : '';
    let stem = (ext ? raw.slice(0, -3) : raw).normalize('NFC').replace(new RegExp(BAD_CHARS.source, 'g'), '_');
    stem = stem.replace(/^\.+/, m => '_'.repeat(m.length)).replace(/^\s+|[\s.]+$/g, m => '_'.repeat(m.length));
    if (!stem) stem = '_';
    if (DEVICE.test(stem + ext) || DEVICE.test(stem)) stem = `_${stem}`;
    const chars = [...stem];
    if (chars.length + ext.length > 255) stem = `${chars.slice(0, 240).join('')}~${sha256(raw).slice(0, 8)}`;
    return stem + ext;
}
export function legacyVaultPath(legacy: string): string {
    const parts = legacy.split('/');
    return [MEMORY_FOLDER, ...parts.map((part, i) => safeSegment(part, i === parts.length - 1))].join('/');
}
const keyOf = (value: string) => value.toLowerCase();
export const isTextPath = (value: string) => /\.md$/i.test(value);

/* ------------------------------------------------------------------ rows */

interface FileRow { vaultId: string; fileId: string; path: string; pathKey: string; headRevisionId: number; deleted: number }
interface RevisionRow {
    id: number; vaultId: string; fileId: string; seq: number; parentId: number | null; op: string; path: string;
    prevPath: string | null; kind: 'text' | 'binary'; hash: string; size: number; authorId: string; createdAt: string; revertOf: number | null;
}
interface LockRow { vaultId: string; folder: string; folderKey: string; lockedBy: string; lockedAt: string }

export interface VaultRevision {
    id: number; fileId: string; seq: number; parentId: number | null; op: string; path: string; prevPath: string | null;
    kind: 'text' | 'binary'; hash: string; size: number; authorId: string; authorName: string | null;
    createdAt: string; revertOf: number | null; deleted: boolean;
}

function views(rows: RevisionRow[]): VaultRevision[] {
    const names = mapDisplayNamesByIds(rows.map(r => r.authorId));
    return rows.map(r => ({
        id: r.id, fileId: r.fileId, seq: r.seq, parentId: r.parentId, op: r.op, path: r.path, prevPath: r.prevPath,
        kind: r.kind, hash: r.hash, size: r.size, authorId: r.authorId, authorName: names.get(r.authorId) ?? null,
        createdAt: r.createdAt, revertOf: r.revertOf, deleted: r.op === 'delete',
    }));
}
const view = (row: RevisionRow) => views([row])[0];

const revision = (vaultId: string, id: number) =>
    getDb().prepare('SELECT * FROM vault_revision WHERE vaultId = ? AND id = ?').get(vaultId, id) as RevisionRow | undefined;
const liveFile = (vaultId: string, key: string) =>
    getDb().prepare('SELECT * FROM vault_file WHERE vaultId = ? AND pathKey = ? AND deleted = 0').get(vaultId, key) as FileRow | undefined;
const latestDeleted = (vaultId: string, key: string) =>
    getDb().prepare('SELECT * FROM vault_file WHERE vaultId = ? AND pathKey = ? AND deleted = 1 ORDER BY headRevisionId DESC LIMIT 1')
        .get(vaultId, key) as FileRow | undefined;
const fileById = (vaultId: string, fileId: string) =>
    getDb().prepare('SELECT * FROM vault_file WHERE vaultId = ? AND fileId = ?').get(vaultId, fileId) as FileRow | undefined;
export const markdownTitle = (text: string) => /^#\s+(.+)$/m.exec(text)?.[1] ?? null;
export function contentText(vaultId: string, hash: string): string | null {
    const row = getDb().prepare('SELECT text FROM vault_content WHERE vaultId = ? AND hash = ?').get(vaultId, hash) as { text: string | null } | undefined;
    return row?.text ?? null;
}
export function usedBytes(vaultId: string): number {
    return (getDb().prepare('SELECT COALESCE(SUM(size), 0) n FROM vault_content WHERE vaultId = ?').get(vaultId) as { n: number }).n;
}
export const sha256 = (data: string | Buffer) => crypto.createHash('sha256').update(data).digest('hex');

function withContent(vaultId: string, row: RevisionRow) {
    return { ...view(row), content: row.kind === 'text' && row.op !== 'delete' ? contentText(vaultId, row.hash) : null };
}
function conflict(vaultId: string, row: RevisionRow | undefined, code = 'revision_conflict'): never {
    throw new VaultError(409, code, { current: row ? withContent(vaultId, row) : null });
}

/* ------------------------------------------------------- vault lifecycle */

/** Creates the vault row and imports legacy shared memory once (docs/vault-sync.md §9). Call inside a write transaction. */
export function ensureVault(vaultId: string): void {
    const d = getDb();
    d.prepare('INSERT OR IGNORE INTO vault (id, cursor, createdAt) VALUES (?, 0, ?)').run(vaultId, new Date().toISOString());
    if (!d.prepare('SELECT 1 FROM vault_legacy_import WHERE vaultId = ?').get(vaultId)) importLegacyMemory(vaultId);
}
/** True when the vault exists and its legacy import ran, i.e. reads need no write. */
export function vaultReady(vaultId: string): boolean {
    return !!getDb().prepare('SELECT 1 FROM vault v JOIN vault_legacy_import i ON i.vaultId = v.id WHERE v.id = ?').get(vaultId);
}
/** Readers call this outside any transaction: the write lock is taken only the first time a vault is opened. */
export function prepareVault(vaultId: string): void {
    if (!vaultReady(vaultId)) withTransaction(() => ensureVault(vaultId));
}
/** Deferred (read-only) transaction: a consistent snapshot without the write lock. */
export function readTransaction<T>(fn: () => T): T {
    return getDb().transaction(fn).deferred();
}

export interface LegacyImportReport {
    vaultId: string; imported: string[]; renamed: Array<{ from: string; to: string }>; skippedExisting: string[];
}

/** Imports every live legacy document; names the vault rejects get an escaped name, recorded in vault_legacy_path. */
function importLegacyMemory(vaultId: string): LegacyImportReport {
    const d = getDb();
    const report: LegacyImportReport = { vaultId, imported: [], renamed: [], skippedExisting: [] };
    const legacy = d.prepare('SELECT path, content, updatedAt, updatedBy FROM shared_memory_document WHERE spaceId = ? AND deleted = 0 ORDER BY path')
        .all(vaultId) as { path: string; content: string; updatedAt: string; updatedBy: string }[];
    for (const doc of legacy) {
        if (d.prepare('SELECT 1 FROM vault_legacy_path WHERE vaultId = ? AND legacyPath = ?').get(vaultId, doc.path)) {
            report.skippedExisting.push(doc.path); continue;
        }
        let target = legacyVaultPath(doc.path);
        for (let n = 2; liveFile(vaultId, keyOf(target)); n++) target = legacyVaultPath(doc.path).replace(/(\.md)?$/i, m => ` (${n})${m}`);
        const hash = sha256(doc.content);
        putContent(vaultId, hash, Buffer.byteLength(doc.content), doc.content);
        append(vaultId, { fileId: crypto.randomUUID(), parentId: null }, 'create', target, null, 'text', hash,
            Buffer.byteLength(doc.content), doc.updatedBy, null, doc.updatedAt);
        d.prepare('INSERT INTO vault_legacy_path (vaultId, legacyPath, vaultPath) VALUES (?, ?, ?)').run(vaultId, doc.path, target);
        report.imported.push(doc.path);
        if (target !== `${MEMORY_FOLDER}/${doc.path}`) report.renamed.push({ from: doc.path, to: target.slice(MEMORY_FOLDER.length + 1) });
    }
    if (report.renamed.length) relinkLegacyIndex(vaultId, report.renamed);
    d.prepare('INSERT OR IGNORE INTO vault_legacy_import (vaultId, importedAt, files) VALUES (?, ?, ?)')
        .run(vaultId, new Date().toISOString(), report.imported.length);
    return report;
}

/** Points links in the imported remember.md at renamed files (same encoding the memory index uses). */
function relinkLegacyIndex(vaultId: string, renamed: Array<{ from: string; to: string }>) {
    const index = liveFile(vaultId, keyOf(`${MEMORY_FOLDER}/remember.md`));
    if (!index) return;
    const head = revision(vaultId, index.headRevisionId)!;
    const encode = (p: string) => p.split('/').map(encodeURIComponent).join('/');
    let text = contentText(vaultId, head.hash) ?? '';
    for (const { from, to } of renamed) {
        for (const old of new Set([from, encode(from)])) text = text.split(`](${old})`).join(`](${encode(to)})`);
    }
    if (sha256(text) === head.hash) return;
    putContent(vaultId, sha256(text), Buffer.byteLength(text), text);
    append(vaultId, { fileId: index.fileId, parentId: head.id }, 'update', index.path, null, 'text', sha256(text),
        Buffer.byteLength(text), head.authorId, null, head.createdAt);
}

class DryRun extends Error {}
/** Bulk import for scripts/migrate-memory-to-vault.mts. Dry run executes the same code and rolls back. */
export function migrateLegacyMemory(dryRun: boolean): Array<LegacyImportReport & { alreadyImported: boolean }> {
    const spaces = (getDb().prepare('SELECT DISTINCT spaceId FROM shared_memory_document ORDER BY spaceId').all() as { spaceId: string }[])
        .map(r => r.spaceId);
    return spaces.map(vaultId => {
        let result!: LegacyImportReport & { alreadyImported: boolean };
        try {
            withTransaction(d => {
                d.prepare('INSERT OR IGNORE INTO vault (id, cursor, createdAt) VALUES (?, 0, ?)').run(vaultId, new Date().toISOString());
                result = d.prepare('SELECT 1 FROM vault_legacy_import WHERE vaultId = ?').get(vaultId)
                    ? { vaultId, imported: [], renamed: [], skippedExisting: [], alreadyImported: true }
                    : { ...importLegacyMemory(vaultId), alreadyImported: false };
                if (dryRun) throw new DryRun();
            });
        } catch (error) {
            if (!(error instanceof DryRun)) throw error;
        }
        return result;
    });
}

/* ------------------------------------------------------------ mutations */

/** Same bytes may arrive first as a binary (text NULL) and later as Markdown: fill the text in then. */
function putContent(vaultId: string, hash: string, size: number, text: string | null) {
    getDb().prepare(`INSERT INTO vault_content (vaultId, hash, size, text, title) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(vaultId, hash) DO UPDATE SET text = COALESCE(vault_content.text, excluded.text),
        title = COALESCE(vault_content.title, excluded.title)`)
        .run(vaultId, hash, size, text, text === null ? null : markdownTitle(text));
}
function checkQuota(vaultId: string, hash: string | null, size: number) {
    if (hash && getDb().prepare('SELECT 1 FROM vault_content WHERE vaultId = ? AND hash = ?').get(vaultId, hash)) return;
    const used = usedBytes(vaultId), quota = vaultQuotaBytes();
    if (used + size > quota) throw new VaultError(413, 'quota_exceeded', { usedBytes: used, quotaBytes: quota });
}
function checkFileCount(vaultId: string) {
    const n = (getDb().prepare('SELECT COUNT(*) n FROM vault_file WHERE vaultId = ? AND deleted = 0').get(vaultId) as { n: number }).n;
    if (n >= VAULT_MAX_FILES) throw new VaultError(413, 'file_limit_reached');
}

function append(vaultId: string, file: { fileId: string; parentId: number | null }, op: string, path: string, prevPath: string | null,
    kind: 'text' | 'binary', hash: string, size: number, authorId: string, revertOf: number | null, createdAt = new Date().toISOString()): RevisionRow {
    const d = getDb();
    const { cursor } = d.prepare('UPDATE vault SET cursor = cursor + 1 WHERE id = ? RETURNING cursor').get(vaultId) as { cursor: number };
    const id = Number(d.prepare(`INSERT INTO vault_revision (vaultId, fileId, seq, parentId, op, path, prevPath, kind, hash, size, authorId, createdAt, revertOf)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(vaultId, file.fileId, cursor, file.parentId, op, path, prevPath, kind, hash, size, authorId, createdAt, revertOf).lastInsertRowid);
    d.prepare(`INSERT INTO vault_file (vaultId, fileId, path, pathKey, headRevisionId, deleted) VALUES (?,?,?,?,?,?)
        ON CONFLICT(vaultId, fileId) DO UPDATE SET path = excluded.path, pathKey = excluded.pathKey,
        headRevisionId = excluded.headRevisionId, deleted = excluded.deleted`)
        .run(vaultId, file.fileId, path, keyOf(path), id, op === 'delete' ? 1 : 0);
    return revision(vaultId, id)!;
}

function lockedFolder(vaultId: string, path: string): string | null {
    const key = keyOf(path);
    const locks = getDb().prepare('SELECT folder, folderKey FROM vault_lock WHERE vaultId = ?').all(vaultId) as LockRow[];
    return locks.find(l => key === l.folderKey || key.startsWith(`${l.folderKey}/`))?.folder ?? null;
}
/** Reads are never blocked; writes into a locked folder need the admin role. */
export function canWrite(access: VaultAccess, path: string): boolean {
    return access.admin || !lockedFolder(access.id, path);
}
function assertWritable(access: VaultAccess, path: string) {
    if (access.admin) return;
    const folder = lockedFolder(access.id, path);
    if (folder) throw new VaultError(423, 'folder_locked', { folder });
}

export function parseRevisionId(raw: unknown, code = 'invalid_revision'): number {
    const value = typeof raw === 'string' && /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new VaultError(400, code);
    return value;
}

export interface WriteResult { revision: VaultRevision; unchanged: boolean }

type Content = { kind: 'text'; text: string } | { kind: 'binary'; hash: string; size: number };
interface WritePlan { unchanged?: RevisionRow; file: { fileId: string; parentId: number | null }; op: string; target: string }

/**
 * All checks of a content write, without mutating anything. `hash` null = not known yet (attachment
 * pre-check before the body is read): quota then assumes new bytes.
 */
function planWrite(access: VaultAccess, rawPath: unknown, rawBase: unknown, kind: 'text' | 'binary', hash: string | null, size: number): WritePlan {
    const path = vaultPath(rawPath);
    const base = parseRevisionId(rawBase);
    if (kind === 'text' && !isTextPath(path)) throw new VaultError(400, 'not_text_path');
    if (kind === 'binary' && isTextPath(path)) throw new VaultError(400, 'not_binary_path');
    if (size > (kind === 'text' ? VAULT_TEXT_MAX_BYTES : VAULT_BINARY_MAX_BYTES)) throw new VaultError(413, 'file_too_large');
    const vaultId = access.id;
    const live = liveFile(vaultId, keyOf(path));
    let plan: WritePlan;
    if (live) {
        const head = revision(vaultId, live.headRevisionId)!;
        if (head.id !== base) conflict(vaultId, head);
        assertWritable(access, live.path);
        if (hash !== null && head.hash === hash) return { unchanged: head, file: { fileId: live.fileId, parentId: head.id }, op: 'update', target: live.path };
        plan = { file: { fileId: live.fileId, parentId: head.id }, op: 'update', target: live.path };
    } else {
        const dead = latestDeleted(vaultId, keyOf(path));
        if (base !== 0 && dead?.headRevisionId !== base) conflict(vaultId, dead && revision(vaultId, dead.headRevisionId));
        assertWritable(access, path);
        checkFileCount(vaultId);
        plan = { file: base === 0 ? { fileId: crypto.randomUUID(), parentId: null } : { fileId: dead!.fileId, parentId: base }, op: 'create', target: path };
    }
    checkQuota(vaultId, hash, size);
    return plan;
}

/** Attachment pre-check before the body is read (vault must be prepared). Same rules as the write. */
export function precheckAttachment(access: VaultAccess, rawPath: unknown, rawBase: unknown, declaredSize: number): void {
    planWrite(access, rawPath, rawBase, 'binary', null, declaredSize);
}

/** Create/update of one file's content. `access` must come from vaultAccess(); call inside a write transaction. */
export function writeContent(access: VaultAccess, actor: string, rawPath: unknown, rawBase: unknown, content: Content): WriteResult {
    ensureVault(access.id);
    const size = content.kind === 'text' ? Buffer.byteLength(content.text) : content.size;
    const hash = content.kind === 'text' ? sha256(content.text) : content.hash;
    const plan = planWrite(access, rawPath, rawBase, content.kind, hash, size);
    if (plan.unchanged) return { revision: view(plan.unchanged), unchanged: true };
    putContent(access.id, hash, size, content.kind === 'text' ? content.text : null);
    return { revision: view(append(access.id, plan.file, plan.op, plan.target, null, content.kind, hash, size, actor, null)), unchanged: false };
}

function liveHeadOrConflict(vaultId: string, path: string, base: number): { file: FileRow; head: RevisionRow } {
    const file = liveFile(vaultId, keyOf(path));
    if (!file) {
        const dead = latestDeleted(vaultId, keyOf(path));
        conflict(vaultId, dead && revision(vaultId, dead.headRevisionId));
    }
    const head = revision(vaultId, file.headRevisionId)!;
    if (head.id !== base) conflict(vaultId, head);
    return { file, head };
}

export function renameFile(access: VaultAccess, actor: string, rawFrom: unknown, rawTo: unknown, rawBase: unknown): WriteResult {
    const from = vaultPath(rawFrom), to = vaultPath(rawTo), base = parseRevisionId(rawBase);
    if (isTextPath(from) !== isTextPath(to)) throw new VaultError(400, isTextPath(from) ? 'not_text_path' : 'not_binary_path');
    ensureVault(access.id);
    const { file, head } = liveHeadOrConflict(access.id, from, base);
    assertWritable(access, file.path);
    assertWritable(access, to);
    if (file.path === to) return { revision: view(head), unchanged: true };
    if (keyOf(to) !== file.pathKey) {
        const other = liveFile(access.id, keyOf(to));
        if (other) conflict(access.id, revision(access.id, other.headRevisionId), 'path_conflict');
    }
    return { revision: view(append(access.id, { fileId: file.fileId, parentId: head.id }, 'rename', to, file.path,
        head.kind, head.hash, head.size, actor, null)), unchanged: false };
}

export function deleteFile(access: VaultAccess, actor: string, rawPath: unknown, rawBase: unknown): WriteResult {
    const path = vaultPath(rawPath), base = parseRevisionId(rawBase);
    ensureVault(access.id);
    const { file, head } = liveHeadOrConflict(access.id, path, base);
    assertWritable(access, file.path);
    return { revision: view(append(access.id, { fileId: file.fileId, parentId: head.id }, 'delete', file.path, null,
        head.kind, head.hash, head.size, actor, null)), unchanged: false };
}

/** Revert = a new revision carrying the target revision's content (author = caller). */
export function revertFile(access: VaultAccess, actor: string, rawFileId: unknown, rawTarget: unknown, rawBase: unknown): WriteResult {
    const target = parseRevisionId(rawTarget), base = parseRevisionId(rawBase);
    const vaultId = access.id;
    ensureVault(vaultId);
    const file = typeof rawFileId === 'string' ? fileById(vaultId, rawFileId) : undefined;
    if (!file) throw new VaultError(404, 'file_not_found');
    const old = revision(vaultId, target);
    if (!old || old.fileId !== file.fileId) throw new VaultError(404, 'revision_not_found');
    const head = revision(vaultId, file.headRevisionId)!;
    if (head.id !== base) conflict(vaultId, head);
    const parent = { fileId: file.fileId, parentId: head.id };
    if (old.op === 'delete') {
        if (file.deleted) return { revision: view(head), unchanged: true };
        assertWritable(access, file.path);
        return { revision: view(append(vaultId, parent, 'delete', file.path, null, head.kind, head.hash, head.size, actor, old.id)), unchanged: false };
    }
    if (file.deleted) {
        const other = liveFile(vaultId, keyOf(old.path));
        if (other) conflict(vaultId, revision(vaultId, other.headRevisionId), 'path_conflict');
        assertWritable(access, old.path);
        checkFileCount(vaultId);
        return { revision: view(append(vaultId, parent, 'create', old.path, null, old.kind, old.hash, old.size, actor, old.id)), unchanged: false };
    }
    assertWritable(access, file.path);
    if (head.hash === old.hash) return { revision: view(head), unchanged: true };
    return { revision: view(append(vaultId, parent, 'update', file.path, null, old.kind, old.hash, old.size, actor, old.id)), unchanged: false };
}

/* -------------------------------------------------------------- locks */

function folderPath(raw: unknown): string {
    return vaultPath(typeof raw === 'string' ? raw.replace(/\/+$/, '') : raw, 'invalid_folder');
}
export function listLocks(vaultId: string) {
    const rows = getDb().prepare('SELECT * FROM vault_lock WHERE vaultId = ? ORDER BY folderKey').all(vaultId) as LockRow[];
    const names = mapDisplayNamesByIds(rows.map(r => r.lockedBy));
    return rows.map(r => ({ folder: r.folder, lockedBy: r.lockedBy, lockedByName: names.get(r.lockedBy) ?? null, lockedAt: r.lockedAt }));
}
export function setLock(access: VaultAccess, actor: string, rawFolder: unknown, locked: boolean) {
    if (!access.admin) throw new VaultError(403, 'forbidden');
    const folder = folderPath(rawFolder);
    ensureVault(access.id);
    if (locked) {
        getDb().prepare('INSERT OR IGNORE INTO vault_lock (vaultId, folder, folderKey, lockedBy, lockedAt) VALUES (?,?,?,?,?)')
            .run(access.id, folder, keyOf(folder), actor, new Date().toISOString());
    } else if (getDb().prepare('DELETE FROM vault_lock WHERE vaultId = ? AND folderKey = ?').run(access.id, keyOf(folder)).changes === 0) {
        throw new VaultError(404, 'lock_not_found');
    }
    return { locks: listLocks(access.id) };
}

/* -------------------------------------------------------------- reads */

function limitOf(raw: unknown, max: number, fallback: number): number {
    if (raw === null || raw === undefined) return fallback;
    if (typeof raw !== 'string' || !/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) > max) throw new VaultError(400, 'invalid_limit');
    return Number(raw);
}
const cursorOf = (vaultId: string) => (getDb().prepare('SELECT cursor FROM vault WHERE id = ?').get(vaultId) as { cursor: number }).cursor;

export function vaultSummary(access: VaultAccess) {
    return { id: access.id, scope: access.scope, label: access.label, role: access.admin ? 'admin' : 'member',
        cursor: cursorOf(access.id), usedBytes: usedBytes(access.id), quotaBytes: vaultQuotaBytes(), limits: vaultLimits() };
}

export function tree(access: VaultAccess, rawAfter: unknown, rawLimit: unknown) {
    const limit = limitOf(rawLimit, 1000, 1000);
    const after = rawAfter === null || rawAfter === undefined ? '' : vaultPath(rawAfter);
    const cursor = cursorOf(access.id);
    const rows = getDb().prepare(`SELECT r.* FROM vault_file f JOIN vault_revision r ON r.id = f.headRevisionId
        WHERE f.vaultId = ? AND f.deleted = 0 AND f.path > ? ORDER BY f.path LIMIT ?`).all(access.id, after, limit + 1) as RevisionRow[];
    const page = rows.slice(0, limit);
    return { cursor, files: views(page), hasMore: rows.length > limit, next: rows.length > limit ? page.at(-1)!.path : null };
}

export function changes(access: VaultAccess, rawSince: unknown, rawLimit: unknown) {
    const since = parseRevisionId(rawSince ?? '0', 'invalid_cursor');
    const limit = limitOf(rawLimit, 1000, 500);
    const rows = getDb().prepare('SELECT * FROM vault_revision WHERE vaultId = ? AND seq > ? ORDER BY seq LIMIT ?')
        .all(access.id, since, limit + 1) as RevisionRow[];
    const page = rows.slice(0, limit);
    return { changes: views(page), cursor: page.at(-1)?.seq ?? since, hasMore: rows.length > limit, locks: listLocks(access.id) };
}

export function readFile(access: VaultAccess, rawPath: unknown) {
    const path = vaultPath(rawPath);
    const file = liveFile(access.id, keyOf(path));
    if (!file) throw new VaultError(404, 'file_not_found');
    return { ...withContent(access.id, revision(access.id, file.headRevisionId)!), locked: !!lockedFolder(access.id, file.path) };
}

export function readRevision(access: VaultAccess, rawId: unknown) {
    const row = revision(access.id, parseRevisionId(rawId));
    if (!row) throw new VaultError(404, 'revision_not_found');
    return withContent(access.id, row);
}

export function history(access: VaultAccess, rawFileId: unknown, rawPath: unknown, rawBefore: unknown, rawLimit: unknown) {
    const limit = limitOf(rawLimit, 200, 50);
    const before = rawBefore === null || rawBefore === undefined ? Number.MAX_SAFE_INTEGER : parseRevisionId(rawBefore);
    let file: FileRow | undefined;
    if (typeof rawFileId === 'string' && rawFileId) file = fileById(access.id, rawFileId);
    else { const key = keyOf(vaultPath(rawPath)); file = liveFile(access.id, key) ?? latestDeleted(access.id, key); }
    if (!file) throw new VaultError(404, 'file_not_found');
    const rows = getDb().prepare('SELECT * FROM vault_revision WHERE vaultId = ? AND fileId = ? AND id < ? ORDER BY id DESC LIMIT ?')
        .all(access.id, file.fileId, before, limit + 1) as RevisionRow[];
    return { fileId: file.fileId, revisions: views(rows.slice(0, limit)), hasMore: rows.length > limit };
}

export interface FolderDoc { path: string; fullPath: string; revision: number; updatedAt: string; updatedBy: string; title: string | null }
const DOC_COLUMNS = `f.path AS fullPath, r.id AS revision, r.createdAt AS updatedAt, r.authorId AS updatedBy, c.title AS title`;
const DOC_JOIN = `FROM vault_file f JOIN vault_revision r ON r.id = f.headRevisionId
    JOIN vault_content c ON c.vaultId = r.vaultId AND c.hash = r.hash
    WHERE f.vaultId = ? AND f.deleted = 0 AND r.kind = 'text' AND substr(f.pathKey, 1, ?) = ?`;
const relative = (folder: string) => (row: Omit<FolderDoc, 'path'>): FolderDoc => ({ ...row, path: row.fullPath.slice(folder.length + 1) });

/** Live Markdown files below `folder`, metadata only (shared-memory adapter). Paths are relative to `folder`. */
export function folderDocs(vaultId: string, folder: string): FolderDoc[] {
    const prefix = `${keyOf(folder)}/`;
    return (getDb().prepare(`SELECT ${DOC_COLUMNS} ${DOC_JOIN} ORDER BY f.path`).all(vaultId, prefix.length, prefix) as Omit<FolderDoc, 'path'>[])
        .map(relative(folder));
}
/** One live Markdown file by path key, with text. */
export function folderDoc(vaultId: string, folder: string, file: string): (FolderDoc & { content: string }) | undefined {
    const live = liveFile(vaultId, keyOf(`${folder}/${file}`));
    if (!live) return undefined;
    const row = getDb().prepare(`SELECT ${DOC_COLUMNS}, c.text AS content FROM vault_file f JOIN vault_revision r ON r.id = f.headRevisionId
        JOIN vault_content c ON c.vaultId = r.vaultId AND c.hash = r.hash WHERE f.vaultId = ? AND f.fileId = ? AND r.kind = 'text'`)
        .get(vaultId, live.fileId) as (Omit<FolderDoc, 'path'> & { content: string | null }) | undefined;
    return row ? { ...relative(folder)(row), content: row.content ?? '' } : undefined;
}
export function hasLiveFile(vaultId: string, path: string): boolean {
    return !!liveFile(vaultId, keyOf(path));
}
/** Case-insensitive (ASCII folding) substring search over path and text, done by SQLite. */
export function searchFolderDocs(vaultId: string, folder: string, query: string, limit: number): FolderDoc[] {
    const prefix = `${keyOf(folder)}/`;
    const needle = query.toLowerCase();
    return (getDb().prepare(`SELECT ${DOC_COLUMNS} ${DOC_JOIN}
        AND (instr(lower(substr(f.path, ?)), ?) > 0 OR instr(lower(COALESCE(c.text, '')), ?) > 0) ORDER BY f.path LIMIT ?`)
        .all(vaultId, prefix.length, prefix, folder.length + 2, needle, needle, limit) as Omit<FolderDoc, 'path'>[]).map(relative(folder));
}

/** Raw revision bytes: text from the database, binaries via the blob store. */
export function rawRevision(access: VaultAccess, rawId: unknown): { row: VaultRevision; text: string | null } {
    const row = readRevision(access, rawId);
    return { row, text: row.kind === 'text' ? contentText(access.id, row.hash) ?? '' : null };
}

/* -------------------------------------------------------- idempotency */

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{1,128}$/;
export function checkIdempotencyKey(raw: string | null): string | null {
    if (raw === null) return null;
    if (!IDEMPOTENCY_KEY.test(raw)) throw new VaultError(400, 'invalid_idempotency_key');
    return raw;
}
/** This account already got a 2xx for `key` in this vault. idempotent() then decides: replay, or 422 for another request. */
export function hasIdempotentResult(access: VaultAccess, actor: string, key: string | null): boolean {
    return key !== null && !!getDb().prepare('SELECT 1 FROM vault_idempotency WHERE vaultId = ? AND accountId = ? AND idemKey = ? AND createdAt >= ?')
        .get(access.id, actor, key, new Date(Date.now() - IDEMPOTENCY_TTL_MS).toISOString());
}

/**
 * Runs `fn` once per (vault, account, key); a retry with the same request replays the stored 2xx
 * result. Must be called inside the write transaction, after the access check.
 */
export function idempotent<T>(access: VaultAccess, actor: string, key: string | null, request: unknown, fn: () => T): { data: T; replayed: boolean } {
    if (!key) return { data: fn(), replayed: false };
    const d = getDb();
    const requestHash = sha256(JSON.stringify(request));
    d.prepare('DELETE FROM vault_idempotency WHERE vaultId = ? AND createdAt < ?')
        .run(access.id, new Date(Date.now() - IDEMPOTENCY_TTL_MS).toISOString());
    const prior = d.prepare('SELECT requestHash, response FROM vault_idempotency WHERE vaultId = ? AND accountId = ? AND idemKey = ?')
        .get(access.id, actor, key) as { requestHash: string; response: string } | undefined;
    if (prior) {
        if (prior.requestHash !== requestHash) throw new VaultError(422, 'idempotency_key_reused');
        return { data: JSON.parse(prior.response) as T, replayed: true };
    }
    const data = fn();
    d.prepare('INSERT INTO vault_idempotency (vaultId, accountId, idemKey, requestHash, response, createdAt) VALUES (?,?,?,?,?,?)')
        .run(access.id, actor, key, requestHash, JSON.stringify(data), new Date().toISOString());
    return { data, replayed: false };
}
