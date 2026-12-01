// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { toBaseLocale, type Locale } from '@/i18n-config';
import { withTransaction } from './db';
import { siteConfig } from './site-config';
import { TeamError } from './team';
import {
    MEMORY_FOLDER, VaultAccess, VaultError, accessibleVaults, canWrite, deleteFile, ensureVault, liveTextFiles,
    vaultAccess, writeContent,
} from './vault';

/**
 * Team/firm shared memory (doc/shared-memory-contract.md), backed by the Team Vault since
 * dev-board#1895: memory path `x.md` = vault path `AI Memory/x.md`, memory revision = vault
 * revision id. Write permission follows the vault rule (every member, unless the folder is locked).
 */
export interface MemorySpace {
    id: string | null; scope: 'team' | 'firm'; label: string;
    readable: boolean; writable: boolean; available: boolean; reason?: string;
}
type Document = ReturnType<typeof liveTextFiles>[number];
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

function open(accountId: string, spaceId: unknown): VaultAccess {
    const access = vaultAccess(accountId, spaceId);
    ensureVault(access.id);
    return access;
}
const documents = (access: VaultAccess) => liveTextFiles(access.id, MEMORY_FOLDER);
const find = (access: VaultAccess, file: string) => documents(access).find(d => d.path.toLowerCase() === file.toLowerCase());
/** The index is maintained by the system, so lock checks do not apply to it. */
const system = (access: VaultAccess): VaultAccess => ({ ...access, admin: true });

function ensureIndex(access: VaultAccess, actor: string) {
    if (!find(access, INDEX)) writeContent(system(access), actor, full(INDEX), 0, { kind: 'text', text: `# ${access.label}\n\n${START}\n${END}\n` });
}
function visible(document: Document, access: VaultAccess) {
    return { path: document.path, title: /^#\s+(.+)$/m.exec(document.content)?.[1] ?? document.path,
        content: document.content, revision: document.revision, updatedAt: document.updatedAt,
        writable: canWrite(access, document.fullPath) };
}
function refreshIndex(access: VaultAccess, actor: string, removed?: string) {
    const index = find(access, INDEX)!;
    let prose = index.content;
    if (removed) prose = prose.replace(/\[([^\]]*)\]\(([^)]+)\)/g, (match, label, target) => {
        let decoded = target;
        try { decoded = decodeURIComponent(target); } catch { /* Leave unrelated malformed links intact. */ }
        return decoded.replace(/^\.\//, '') === removed ? label : match;
    });
    const links = documents(access).filter(d => d.path !== index.path)
        .map(d => `- [${d.path}](${d.path.split('/').map(encodeURIComponent).join('/')})`).join('\n');
    const block = `${START}\n${links}${links ? '\n' : ''}${END}`;
    const start = prose.indexOf(START), end = prose.indexOf(END, start);
    const content = start >= 0 && end >= start
        ? prose.slice(0, start) + block + prose.slice(end + END.length)
        : `${prose.trimEnd()}\n\n${block}\n`;
    if (content !== index.content) writeContent(system(access), actor, index.fullPath, index.revision, { kind: 'text', text: content });
}

export function listMemoryFiles(accountId: string, spaceId: unknown) {
    return withTransaction(() => {
        const access = open(accountId, spaceId);
        ensureIndex(access, accountId);
        return documents(access).map(d => { const { content, writable, ...metadata } = visible(d, access); void content; void writable; return metadata; });
    });
}
export function searchMemoryFiles(accountId: string, spaceId: unknown, query: unknown, limit: unknown = '10') {
    return withTransaction(() => {
        const access = open(accountId, spaceId);
        if (typeof query !== 'string' || !query.trim()) throw new TeamError(400, 'invalid_memory_query');
        if (typeof limit !== 'string' || !/^\d+$/.test(limit) || !Number.isSafeInteger(Number(limit)) || Number(limit) < 1)
            throw new TeamError(400, 'invalid_memory_limit');
        ensureIndex(access, accountId);
        const needle = query.toLowerCase();
        return documents(access).filter(d => d.path.toLowerCase().includes(needle) || d.content.toLowerCase().includes(needle))
            .slice(0, Math.min(Number(limit), 20)).map(d => {
                const { content, ...metadata } = visible(d, access); void content; return metadata;
            });
    });
}
export function readMemoryFile(accountId: string, spaceId: unknown, path: unknown) {
    return withTransaction(() => {
        const access = open(accountId, spaceId);
        const file = memoryPath(path);
        ensureIndex(access, accountId);
        const document = find(access, file);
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
        ensureIndex(access, accountId);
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
