// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Binary attachments of team vaults (docs/vault-sync.md §1). The site has no durable object storage
 * (the only OSS bucket is the transient ASR relay), so the default implementation stores bytes on
 * disk under the data directory. Object locations derive only from hashes, never from user paths.
 */
export interface VaultBlobStore {
    /** Streams `body` to a temporary object, hashing it; fails with `too_large` past `maxBytes`. */
    stage(body: AsyncIterable<Uint8Array> | null, maxBytes: number): Promise<{ hash: string; size: number; tempPath: string }>;
    /** Moves a staged object to its content address after the revision committed (drops the temp if the content exists). */
    commit(vaultId: string, hash: string, tempPath: string): void;
    discard(tempPath: string): void;
    read(vaultId: string, hash: string): Buffer;
}

const HASH = /^[0-9a-f]{64}$/;
const STALE_TEMP_MS = 60 * 60 * 1000;

export class BlobTooLargeError extends Error {
    constructor() { super('too_large'); }
}

export function diskBlobStore(root = process.env.AWD_VAULT_BLOB_DIR || path.join(process.cwd(), 'data', 'vault-blobs')): VaultBlobStore {
    const scope = (vaultId: string) => crypto.createHash('sha256').update(vaultId).digest('hex').slice(0, 16);
    const location = (vaultId: string, hash: string) => {
        if (!HASH.test(hash)) throw new Error('invalid blob hash');
        return path.join(root, scope(vaultId), hash.slice(0, 2), hash);
    };
    return {
        async stage(body, maxBytes) {
            const tmpDir = path.join(root, 'tmp');
            fs.mkdirSync(tmpDir, { recursive: true });
            // Temp files of uploads interrupted by a crash or restart: nothing references them.
            for (const name of fs.readdirSync(tmpDir)) {
                const file = path.join(tmpDir, name);
                try { if (Date.now() - fs.statSync(file).mtimeMs > STALE_TEMP_MS) fs.rmSync(file, { force: true }); } catch { /* raced */ }
            }
            const tempPath = path.join(tmpDir, crypto.randomUUID());
            const out = fs.openSync(tempPath, 'wx');
            const digest = crypto.createHash('sha256');
            let size = 0;
            try {
                if (body) for await (const chunk of body) {
                    size += chunk.byteLength;
                    if (size > maxBytes) throw new BlobTooLargeError();
                    digest.update(chunk);
                    fs.writeSync(out, chunk);
                }
            } catch (error) {
                fs.closeSync(out);
                fs.rmSync(tempPath, { force: true });
                throw error;
            }
            fs.closeSync(out);
            return { hash: digest.digest('hex'), size, tempPath };
        },
        commit(vaultId, hash, tempPath) {
            const target = location(vaultId, hash);
            if (fs.existsSync(target)) { fs.rmSync(tempPath, { force: true }); return; }
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.renameSync(tempPath, target);
        },
        discard(tempPath) { fs.rmSync(tempPath, { force: true }); },
        read(vaultId, hash) { return fs.readFileSync(location(vaultId, hash)); },
    };
}

let store: VaultBlobStore | null = null;
export function vaultBlobStore(): VaultBlobStore {
    return store ??= diskBlobStore();
}
