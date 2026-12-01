// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { toBaseLocale, type Locale } from '@/i18n-config';
import { withTransaction } from './db';
import { siteConfig } from './site-config';
import { TeamError } from './team';
import {
    FolderDoc, MEMORY_FOLDER, VaultAccess, VaultError, accessibleVaults, canWrite, deleteFile, ensureVault, folderDoc, folderDocs,
    hasLiveFile, readTransaction, searchFolderDocs, vaultAccess, vaultPath, vaultReady, writeContent,
} from './vault';

/**
 * Team/firm shared memory (doc/shared-memory-contract.md), backed by the Team Vault since
 * dev-board#1895: memory path `x.md` = vault path `AI Memory/x.md`, memory revision = vault
 * revision id. Write permission follows the vault rule (every member, unless the folder is locked).
 * Reads run in deferred transactions; the write lock is taken only for first-time vault/index setup.
 */
export interface MemorySpace {
    id: string | null; scope: 'team' | 'firm'; label: string;
    readable: boolean; writable: boolean; available: boolean; reason?: string;
}
const INDEX = 'remember.md';
const START = '<!-- memory-files:start -->', END = '<!-- memory-files:end -->';
const full = (file: string) => `${MEMORY_FOLDER}/${file}`;

export function memorySpaces(accountId: string, lang: Locale = siteConfig.defaultLocale): MemorySpace[] {
    const vaults = accessibleVaults(accountId);
    const isEn = toBaseLocale(lang) === 'en';
    return (['team', 'firm'] as const).map(scope => {
        const vault = vaults.find(v => v.scope === scope);
        const fallback = scope === 'team' ? (isEn ? 'Team' : '团队') : (isEn ? 'Firm' : '律所');
        return vault
            ? { id: vault.id, scope, label: vault.label, readable: true, writable: canWrite(vault, full(INDEX)), available: true }
            : { id: null, scope, label: fallback, readable: false, writable: false, available: false, reason: `no_${scope}` };
    });
}

export function memoryPath(raw: unknown): string {
    if (typeof raw !== 'string' || raw.length > 240 || !raw.endsWith('.md') ||
        /[\\\x00-\x1f\x7f%?#()[\]<>:]/.test(raw) ||
        raw.split('/').some(part => !part || part === '.' || part === '..' || part.trim() !== part)) {
        throw new TeamError(400, 'invalid_memory_path');
    }
    // Same rules as the vault (no Windows device names, leading/trailing dots, ^ | …), same error code.
    try { vaultPath(full(raw)); } catch { throw new TeamError(400, 'invalid_memory_path'); }
    return raw;
}

/** Keeps the memory contract's error codes when the vault rejects a write. */
function memoryErrors<T>(fn: () => T): T {
    try { return fn(); } catch (error) {
        if (!(error instanceof VaultError)) throw error;
        if (error.status === 409) throw new TeamError(409, 'memory_revision_conflict');
        if (error.status === 423) throw new TeamError(403, 'forbidden');
        if (error.code === 'file_too_large') throw new TeamError(400, 'invalid_memory_content');
        if (error.code === 'invalid_vault_path') throw new TeamError(400, 'invalid_memory_path');
        throw error;
    }
}

/** For writes, inside the write transaction. */
function open(accountId: string, spaceId: unknown): VaultAccess {
    const access = vaultAccess(accountId, spaceId);
    ensureVault(access.id);
    ensureIndex(access, accountId);
    return access;
}
/** For reads: one-time setup under the write lock only when needed, then a deferred read. */
function read<T>(accountId: string, spaceId: unknown, fn: (access: VaultAccess) => T): T {
    const access = vaultAccess(accountId, spaceId);
    if (!vaultReady(access.id) || !hasLiveFile(access.id, full(INDEX))) withTransaction(() => open(accountId, spaceId));
    return readTransaction(() => fn(vaultAccess(accountId, spaceId)));
}
const documents = (access: VaultAccess) => folderDocs(access.id, MEMORY_FOLDER);
const find = (access: VaultAccess, file: string) => folderDoc(access.id, MEMORY_FOLDER, file);
/** The index is maintained by the system, so lock checks do not apply to it. */
const system = (access: VaultAccess): VaultAccess => ({ ...access, admin: true });

function ensureIndex(access: VaultAccess, actor: string) {
    if (!hasLiveFile(access.id, full(INDEX))) writeContent(system(access), actor, full(INDEX), 0, { kind: 'text', text: `# ${access.label}\n\n${START}\n${END}\n` });
}
function metadata(document: FolderDoc) {
    return { path: document.path, title: document.title ?? document.path, revision: document.revision, updatedAt: document.updatedAt };
}
function visible(document: FolderDoc & { content: string }, access: VaultAccess) {
    return { ...metadata(document), content: document.content, writable: canWrite(access, document.fullPath) };
}
function refreshIndex(access: VaultAccess, actor: string, removed?: string) {
    const index = find(access, INDEX)!;
    let prose = index.content;
    if (removed) prose = prose.replace(/\[([^\]]*)\]\(([^)]+)\)/g, (match, label, target) => {
        let decoded = target;
        try { decoded = decodeURIComponent(target); } catch { /* Leave unrelated malformed links intact. */ }
        return decoded.replace(/^\.\//, '') === removed ? label : match;
    });
    const links = documents(access).filter(d => d.fullPath !== index.fullPath)
        .map(d => `- [${d.path}](${d.path.split('/').map(encodeURIComponent).join('/')})`).join('\n');
    const block = `${START}\n${links}${links ? '\n' : ''}${END}`;
    const start = prose.indexOf(START), end = prose.indexOf(END, start);
    const content = start >= 0 && end >= start
        ? prose.slice(0, start) + block + prose.slice(end + END.length)
        : `${prose.trimEnd()}\n\n${block}\n`;
    if (content !== index.content) writeContent(system(access), actor, index.fullPath, index.revision, { kind: 'text', text: content });
}

export function listMemoryFiles(accountId: string, spaceId: unknown) {
    return read(accountId, spaceId, access => documents(access).map(metadata));
}
export function searchMemoryFiles(accountId: string, spaceId: unknown, query: unknown, limit: unknown = '10') {
    if (typeof query !== 'string' || !query.trim()) { vaultAccess(accountId, spaceId); throw new TeamError(400, 'invalid_memory_query'); }
    if (typeof limit !== 'string' || !/^\d+$/.test(limit) || !Number.isSafeInteger(Number(limit)) || Number(limit) < 1) {
        vaultAccess(accountId, spaceId); throw new TeamError(400, 'invalid_memory_limit');
    }
    return read(accountId, spaceId, access => searchFolderDocs(access.id, MEMORY_FOLDER, query, Math.min(Number(limit), 20))
        .map(d => ({ ...metadata(d), writable: canWrite(access, d.fullPath) })));
}
export function readMemoryFile(accountId: string, spaceId: unknown, path: unknown) {
    return read(accountId, spaceId, access => {
        const document = find(access, memoryPath(path));
        if (!document) throw new TeamError(404, 'memory_not_found');
        return visible(document, access);
    });
}
export function writeMemoryFile(accountId: string, input: Record<string, unknown>) {
    return withTransaction(() => memoryErrors(() => {
        const access = open(accountId, input.spaceId);
        const file = memoryPath(input.path);
        if (typeof input.content !== 'string') throw new TeamError(400, 'invalid_memory_content');
        if (!Number.isSafeInteger(input.expectedRevision) || Number(input.expectedRevision) < 0)
            throw new TeamError(400, 'invalid_revision');
        if (file === INDEX) {
            for (const match of input.content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
                const target = match[1];
                if (/^[a-z][a-z0-9+.-]*:|^#|^\/\//i.test(target)) continue;
                let decoded;
                try { decoded = decodeURIComponent(target.split('#')[0]).replace(/^\.\//, ''); }
                catch { throw new TeamError(400, 'invalid_memory_link'); }
                if (!decoded.endsWith('.md')) continue;
                if (!find(access, memoryPath(decoded))) throw new TeamError(400, 'memory_link_not_found');
            }
        }
        writeContent(access, accountId, full(file), input.expectedRevision, { kind: 'text', text: input.content });
        refreshIndex(access, accountId);
        return visible(find(access, file)!, access);
    }));
}
export function deleteMemoryFile(accountId: string, spaceId: unknown, path: unknown, revision: unknown) {
    return withTransaction(() => memoryErrors(() => {
        const access = open(accountId, spaceId);
        const file = memoryPath(path);
        if (file === INDEX) throw new TeamError(400, 'cannot_delete_memory_index');
        if (typeof revision !== 'string' || !/^\d+$/.test(revision) || !Number.isSafeInteger(Number(revision)))
            throw new TeamError(400, 'invalid_revision');
        const current = find(access, file);
        if (!current) throw new TeamError(404, 'memory_not_found');
        deleteFile(access, accountId, current.fullPath, Number(revision));
        refreshIndex(access, accountId, file);
        return { deleted: true };
    }));
}
