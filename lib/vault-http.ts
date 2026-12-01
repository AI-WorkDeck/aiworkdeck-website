// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from './account-auth';
import { withTransaction } from './db';
import { TeamError } from './team';
import { readJsonBody } from './team-http';
import { isDeletedUser } from './users';
import {
    VAULT_BINARY_MAX_BYTES, VAULT_PROTOCOL, VAULT_TEXT_MAX_BYTES, VaultAccess, VaultError,
    accessibleVaults, changes, checkIdempotencyKey, deleteFile, history, idempotent, listLocks, rawRevision,
    readFile, readRevision, renameFile, revertFile, setLock, tree, vaultAccess, vaultSummary, writeContent,
} from './vault';
import { BlobTooLargeError, vaultBlobStore } from './vault-blob-store';

export type VaultRouteContext = { params: Promise<{ operation: string }> };

const JSON_LIMIT = 2 * VAULT_TEXT_MAX_BYTES + 64 * 1024;
const ok = (data: unknown, replayed = false) => NextResponse.json({ code: 200, data }, {
    headers: { 'Cache-Control': 'no-store', ...(replayed ? { 'Idempotent-Replayed': 'true' } : {}) },
});

async function jsonBody(request: NextRequest): Promise<Record<string, unknown>> {
    const body = await readJsonBody(request, JSON_LIMIT);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new VaultError(400, 'bad_request');
    return body as Record<string, unknown>;
}

/** One write: membership check, idempotency and the mutation share one transaction. */
function write<T>(request: NextRequest, actor: string, vaultId: unknown, op: string, params: unknown, fn: (access: VaultAccess) => T) {
    const key = checkIdempotencyKey(request.headers.get('idempotency-key'));
    const { data, replayed } = withTransaction(() => {
        const access = vaultAccess(actor, vaultId);
        return idempotent(access, actor, key, { op, params }, () => fn(access));
    });
    return ok(data, replayed);
}

/** Team Vault sync API (docs/vault-sync.md). Bearer account key only. */
export async function handleVault(request: NextRequest, context: VaultRouteContext) {
    const user = resolveKeyUser(request);
    if (!user || isDeletedUser(user)) return NextResponse.json({ code: 401, message: 'unauthorized' }, { status: 401 });
    const actor = user.id;
    try {
        const { operation } = await context.params;
        const q = request.nextUrl.searchParams;
        const method = request.method;
        if (method === 'GET') {
            if (operation === 'vaults') {
                return ok({ protocol: VAULT_PROTOCOL, vaults: withTransaction(() => accessibleVaults(actor).map(vaultSummary)) });
            }
            const read = <T>(fn: (access: VaultAccess) => T) => withTransaction(() => fn(vaultAccess(actor, q.get('vaultId'))));
            if (operation === 'tree') return ok(read(a => tree(a, q.get('after'), q.get('limit'))));
            if (operation === 'changes') return ok(read(a => changes(a, q.get('since'), q.get('limit'))));
            if (operation === 'file') return ok(read(a => readFile(a, q.get('path'))));
            if (operation === 'revision') return ok(read(a => readRevision(a, q.get('revision'))));
            if (operation === 'history') return ok(read(a => history(a, q.get('fileId'), q.get('path'), q.get('before'), q.get('limit'))));
            if (operation === 'locks') return ok(read(a => ({ locks: listLocks(a.id) })));
            if (operation === 'raw') {
                const { vaultId, row, text } = read(a => ({ vaultId: a.id, ...rawRevision(a, q.get('revision')) }));
                const bytes = text !== null ? Buffer.from(text) : vaultBlobStore().read(vaultId, row.hash);
                return new NextResponse(new Uint8Array(bytes), { headers: {
                    'Content-Type': text !== null ? 'text/markdown; charset=utf-8' : 'application/octet-stream',
                    'Content-Disposition': `attachment; filename="file"; filename*=UTF-8''${encodeURIComponent(row.path.split('/').at(-1)!)}`,
                    'X-Content-SHA256': row.hash, 'Cache-Control': 'no-store',
                } });
            }
            throw new VaultError(404, 'not_found');
        }
        if (method === 'PUT' && operation === 'file') {
            const b = await jsonBody(request);
            if (typeof b.content !== 'string') throw new VaultError(400, 'invalid_content');
            const text = b.content;
            return write(request, actor, b.vaultId, 'file', [b.path, b.baseRevision, text],
                a => writeContent(a, actor, b.path, b.baseRevision, { kind: 'text', text }));
        }
        if (method === 'PUT' && operation === 'attachment') {
            vaultAccess(actor, q.get('vaultId')); // reject outsiders before reading the body
            const store = vaultBlobStore();
            let staged;
            try {
                staged = await store.stage(request.body ? Readable.fromWeb(request.body as never) : null, VAULT_BINARY_MAX_BYTES);
            } catch (error) {
                if (error instanceof BlobTooLargeError) throw new VaultError(413, 'file_too_large');
                throw error;
            }
            const claimed = request.headers.get('x-content-sha256');
            if (claimed !== null && claimed.toLowerCase() !== staged.hash) {
                store.discard(staged.tempPath);
                throw new VaultError(400, 'hash_mismatch');
            }
            const vaultId = q.get('vaultId')!;
            // Content-addressed, so committing before the transaction is safe; a failed write leaves an unreferenced blob.
            store.commit(vaultId, staged.hash, staged.tempPath);
            const { hash, size } = staged;
            return write(request, actor, vaultId, 'attachment', [q.get('path'), q.get('baseRevision'), hash],
                a => writeContent(a, actor, q.get('path'), q.get('baseRevision'), { kind: 'binary', hash, size }));
        }
        if (method === 'POST') {
            const b = await jsonBody(request);
            if (operation === 'rename') return write(request, actor, b.vaultId, operation, [b.path, b.newPath, b.baseRevision],
                a => renameFile(a, actor, b.path, b.newPath, b.baseRevision));
            if (operation === 'delete') return write(request, actor, b.vaultId, operation, [b.path, b.baseRevision],
                a => deleteFile(a, actor, b.path, b.baseRevision));
            if (operation === 'revert') return write(request, actor, b.vaultId, operation, [b.fileId, b.revision, b.baseRevision],
                a => revertFile(a, actor, b.fileId, b.revision, b.baseRevision));
            if (operation === 'lock' || operation === 'unlock') return write(request, actor, b.vaultId, operation, [b.folder],
                a => setLock(a, actor, b.folder, operation === 'lock'));
            throw new VaultError(404, 'not_found');
        }
        throw new VaultError(405, 'method_not_allowed');
    } catch (error) {
        if (error instanceof TeamError) {
            const extra = error instanceof VaultError ? error.extra : {};
            return NextResponse.json({ code: error.status, message: error.code, ...extra }, { status: error.status });
        }
        throw error;
    }
}
