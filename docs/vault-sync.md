<!-- SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Team Vault sync — server store and protocol (dev-board #1895, phase A2)

Status: implemented on the website (this repo). The desktop sync client (later phase) implements
against this document. Any change here is a protocol change: bump `protocol` in `GET vaults`.

Product rule (user decision 2026-12-01): every member of a team writes the team vault; every
change is a versioned, revertible revision; team OWNER/ADMIN can lock folders (locked = read-only
for members). The firm vault follows the same rules with firm admins (OWNER/ADMIN of the firm's
head team) in the admin role and every member of every team in the firm in the member role.

## 1. Data model

| Table (migration 57) | Meaning |
| --- | --- |
| `vault` | One per team (`team:<teamId>`) and per firm (`firm:<firmId>`); `cursor` = last change sequence; created lazily on first access. Vault ids equal the old shared-memory space ids. |
| `vault_file` | Stable `fileId` (UUID) per logical file; current `path`, `pathKey` (see §3), `headRevisionId`, `deleted` (soft delete). A live `pathKey` is unique per vault. |
| `vault_revision` | Immutable. `id` (global, strictly increasing integer), `vaultId`, `fileId`, `seq` (per-vault change cursor), `parentId` (previous head, `null` for the first), `op` = `create`/`update`/`rename`/`delete`, `path`, `prevPath` (rename only), `kind` = `text`/`binary`, `hash` (SHA-256 hex of the bytes), `size`, `authorId`, `createdAt`, `revertOf` (revision id whose content was restored, else `null`). |
| `vault_content` | Content-addressed per vault: `(vaultId, hash)` → `size`, `text` and `title` (first `# ` heading) for Markdown. Identical content (reverts, renames, re-uploads) is stored once; bytes first stored as a binary get their `text` filled in when the same bytes are later written as Markdown. |
| `vault_lock` | Locked folder per vault: `folder` (normalised path, no trailing slash), `lockedBy`, `lockedAt`. Applies to the folder and everything below it. |
| `vault_idempotency` | Stored 2xx responses of write requests for 24 h (§6). |
| `vault_legacy_import` | Marks shared-memory spaces already imported into the vault (§9). |
| `vault_legacy_path` | Legacy memory path → vault path for every imported document (§9). |

- **Text** = any path ending in `.md` (case-insensitive). Stored as UTF-8 in `vault_content.text`.
- **Binary** = every other path (images, PDFs, `.canvas`, …). Bytes live in the blob store, the
  database holds hash and size.
- **Blob store**: the site has no general-purpose object storage. The only bucket it uses
  (`GW_OSS_BUCKET`) is the transient ASR audio relay for the gateway's RAM sub-user, so it is
  not reused for durable team data. Binaries are stored on disk behind the `VaultBlobStore`
  interface (`lib/vault-blob-store.ts`) at `$AWD_VAULT_BLOB_DIR`, default `data/vault-blobs/`,
  as `<sha256(vaultId)[0:16]>/<hash[0:2]>/<hash>`. Object keys/paths are built only from hashes,
  never from user paths. An object-storage implementation can replace the disk one without a
  protocol change. Blobs are immutable, so they are backed up by an incremental copy to another disk after the
database snapshot, not by the daily `data/` tar (`scripts/backup-data.mjs` excludes them; DEPLOY.md).
- **Soft delete**: delete writes a tombstone revision and sets `vault_file.deleted`. Content is kept
  and can be restored by `revert`. There is no hard purge endpoint in this phase.

## 2. Transport and authentication

Base path `/api/account/vault/<operation>`. `Authorization: Bearer awdk_…` (the account API key
the desktop app already uses for `/api/account/memory`). Account ids in requests are never used
for authorisation. Every request re-reads the caller's team membership and role, so removal from
a team or a role change takes effect on the next request. There is no internal (`/api/internal/`)
transport for the vault in this phase.

Success: `{ "code": 200, "data": … }`, `Cache-Control: no-store`. Errors: see §8.

## 3. Paths

Vault paths are relative, `/`-separated and Unicode NFC-normalised by the server.

- 1–1024 characters, each segment 1–255 characters (Unicode code points, the limit of APFS and
  NTFS; Linux ext4 counts 255 bytes, so very long CJK names may not fit there), at most 32 segments.
- Rejected: empty segments, `.`/`..`, a leading `.` in any segment (hidden files such as
  `.obsidian/` and `.trash/` are device-local and never synced), control characters,
  `\ : * ? " < > |` (not portable to Windows), `# ^ [ ]` (break Obsidian links), segments
  ending in a space or a dot, and Windows device names (`CON`, `PRN`, `AUX`, `NUL`,
  `COM1`–`COM9`, `LPT1`–`LPT9`, with or without extension).
- `pathKey` = NFC + lower case. Two live files cannot share a `pathKey`, so `Notes/A.md` and
  `notes/a.md` cannot co-exist (case-insensitive file systems on macOS/Windows). A write that
  would create such a pair fails with `409 path_conflict`.
- Folders are implicit (derived from file paths). Empty folders are not synced.

## 4. Revision object

```json
{ "id": 812, "fileId": "6f0c…", "seq": 344, "parentId": 790, "op": "update",
  "path": "Clients/Acme/notes.md", "prevPath": null, "kind": "text",
  "hash": "9f86…", "size": 1532, "authorId": "u_123", "authorName": "Li",
  "createdAt": "2026-12-01T08:00:00.000Z", "revertOf": null, "deleted": false }
```

`deleted` is `true` only for `op:"delete"`. `authorName` is the author's current display name, resolved at read time
(`null` if the account no longer exists).

## 5. Endpoints

All query/body field names are exact. `vaultId` is required everywhere except `GET vaults`.

| Method & operation | Input | Result |
| --- | --- | --- |
| `GET vaults` | — | `{ protocol: 1, vaults: [{ id, scope:"team"/"firm", label, role:"admin"/"member", cursor, usedBytes, quotaBytes, limits }] }`. Vaults the caller cannot access are absent. |
| `GET tree` | `vaultId`, optional `after` (path, exclusive), `limit` (1–1000, default 1000) | `{ cursor, files: [head revision…], hasMore, next }`. Live files sorted by path. `cursor` is read before the page; after the last page, call `changes?since=cursor` (replaying a change already seen in the tree is harmless: compare `id`). |
| `GET changes` | `vaultId`, `since` (cursor, `0` = beginning), `limit` (1–1000, default 500) | `{ changes: [revision…] ordered by seq, cursor, hasMore, locks: [lock…] }`. `cursor` = last returned `seq` (or `since` when empty). Includes every revision of every file (including deletes and renames). |
| `GET file` | `vaultId`, `path` | Head revision of the live file at `path` + `content` (text only) + `locked`. `404 file_not_found` if absent or deleted. |
| `GET revision` | `vaultId`, `revision` (id) | Revision + `content` (text only). |
| `GET raw` | `vaultId`, `revision` | Raw bytes (`application/octet-stream`, or `text/markdown` for text). Use for binaries. |
| `GET history` | `vaultId`, `fileId` or `path`, optional `before` (revision id, exclusive), `limit` (1–200, default 50) | `{ revisions: [newest first], hasMore }`. `path` resolves the live file, else the most recently deleted file with that path. |
| `PUT file` | JSON `{ vaultId, path, content, baseRevision }` | Writes Markdown. Returns the new head revision; `unchanged: true` (no new revision) if the content equals the head. |
| `PUT attachment` | query `vaultId, path, baseRevision`; raw body (`application/octet-stream`); `Content-Length` required | Writes a binary. Optional header `X-Content-SHA256` is verified (`400 hash_mismatch`). Order: membership → rate limit (30 uploads per account per minute) → `Content-Length` → path, lock, `baseRevision`, file count and quota pre-check (quota assumes the bytes are new; skipped when this account already has a stored result for the `Idempotency-Key`, §6) → body streamed to a temp file → write transaction (all checks again) → blob moved to its content address only after the commit. Any rejection discards the temp file, so rejected uploads use no disk. |
| `POST rename` | JSON `{ vaultId, path, newPath, baseRevision }` | `op:"rename"`; same `fileId` and content. Case-only renames are allowed. A rename cannot turn Markdown into a binary path or back (`400 not_text_path`/`not_binary_path`). Folder rename = one rename per file (client side). |
| `POST delete` | JSON `{ vaultId, path, baseRevision }` | `op:"delete"` tombstone. |
| `POST revert` | JSON `{ vaultId, fileId, revision, baseRevision }` | New revision whose content equals `revision`'s content, author = caller, `revertOf = revision`. On a live file `op:"update"` at the current path; on a deleted file `op:"create"` at the target revision's path (restore). Reverting to a delete tombstone is `op:"delete"`. |
| `GET locks` | `vaultId` | `{ locks: [{ folder, lockedBy, lockedByName, lockedAt }] }` |
| `POST lock` / `POST unlock` | JSON `{ vaultId, folder }` | Admins only. Returns the lock list. Lock is idempotent; unlocking a folder that is not locked is `404 lock_not_found`. |

`baseRevision` is the id of the head revision the client last synced for that file, or `0` when
the client believes the path is new. Writes with a `baseRevision` equal to a delete tombstone
re-create the file under the same `fileId` (history continues).

## 6. Conflicts and idempotency

- **Optimistic concurrency.** A write succeeds only if `baseRevision` equals the file's current
  head (or `0` when no live file has that `pathKey`). Otherwise the server answers
  `409 revision_conflict` with `current` = the current head revision (with `content` for text,
  or `null` if the path holds nothing). The client performs a 3-way merge (base = its
  `baseRevision`, theirs = `current`) for Markdown, or keeps a conflict copy for binaries, then
  retries with `baseRevision = current.id`. The server never merges.
- `PUT` with content equal to the head returns the head with `unchanged:true` and no new revision.
- **Idempotency.** Every write accepts `Idempotency-Key` (1–128 chars `[A-Za-z0-9._:-]`). The
  server stores the 2xx response per (vault, account, key) for 24 h and replays it (header
  `Idempotent-Replayed: true`) for a retry with the same request. The same key with a different
  request is `422 idempotency_key_reused`. Errors are not stored, so a retry after an error is
  re-evaluated. Clients should send a fresh UUID per logical operation and reuse it on retry.
- All writes of one request (revision, file head, cursor, content, idempotency record) are one
  SQLite transaction; the change cursor is strictly increasing with no gaps visible to readers.

## 7. Permissions, locks, limits

| | team vault | firm vault |
| --- | --- | --- |
| read + write | every member of the team | every member of every team in the firm |
| admin (lock/unlock, write locked folders) | team OWNER/ADMIN | OWNER/ADMIN of the firm's head team |

- A write is blocked by a lock when its target path (for rename: source **and** destination; for
  revert: the path being written) is inside a locked folder and the caller is not admin:
  `423 folder_locked` with `folder`. Reads are never blocked by locks.
- Vaults of other teams/firms, unknown vault ids and malformed ids all return `403 forbidden`
  (existence is not disclosed).

| Limit | Value | Error |
| --- | --- | --- |
| Markdown file | 2 MiB UTF-8 | `413 file_too_large` |
| Binary file | 50 MiB | `413 file_too_large` |
| JSON request body | 4 MiB + 64 KiB | `413 payload_too_large` |
| Stored bytes per vault (all revisions, deduplicated by hash) | `VAULT_QUOTA_BYTES` = 5 GiB (env `AWD_VAULT_QUOTA_BYTES` overrides) | `413 quota_exceeded` with `usedBytes`, `quotaBytes` |
| Live files per vault | 50 000 | `413 file_limit_reached` |

The quota counts history because history is kept; deleting a file does not free quota in this
phase. `GET vaults` reports `usedBytes`/`quotaBytes` so the client can warn early.
Proxy note: `middleware.ts` does not run for `/api/account/vault/attachment` (Next.js buffers
bodies through middleware and truncates them at 10 MB). The intl nginx allows 100 MiB bodies; the cn (Baota) vhost must allow at least
51 MiB on `/api/account/vault/attachment` before desktop clients upload large files.

## 8. Errors

Body `{ "code": <http status>, "message": "<error code>", …extra }`. `message` is a stable machine
code; the desktop client localises it.

| HTTP | message | Extra |
| --- | --- | --- |
| 400 | `bad_request`, `invalid_vault_path`, `invalid_folder`, `invalid_revision`, `invalid_content`, `invalid_cursor`, `invalid_limit`, `invalid_idempotency_key`, `hash_mismatch`, `length_mismatch`, `not_text_path`, `not_binary_path` | |
| 411 | `length_required` (attachment without `Content-Length`) | |
| 401 | `unauthorized` | |
| 403 | `forbidden` | |
| 404 | `file_not_found`, `revision_not_found`, `lock_not_found`, `not_found` | |
| 405 | `method_not_allowed` | |
| 409 | `revision_conflict` | `current` |
| 409 | `path_conflict` (another live file has the same `pathKey`) | `current` |
| 413 | `file_too_large`, `payload_too_large`, `quota_exceeded`, `file_limit_reached` | `usedBytes`, `quotaBytes` for quota |
| 422 | `idempotency_key_reused` | |
| 423 | `folder_locked` | `folder` |
| 429 | `rate_limited` (attachment uploads) | |

## 9. Shared memory compatibility

The existing memory API (`/api/account/memory/*`, `/api/internal/memory/*`,
`doc/shared-memory-contract.md`) keeps its request/response format and now reads and writes the
vault of the same space under the folder **`AI Memory/`**: memory path `preferences.md` = vault
path `AI Memory/preferences.md`. Consequences:

- Memory `revision` = vault revision id (strictly increasing, so "a recreated path has a higher
  revision" still holds). `expectedRevision:0` = create.
- Write permission follows the vault rule: every member can write team memory and every firm
  member can write firm memory, unless `AI Memory/` (or a parent) is locked, which restores the
  old admin-only behaviour. `writable` in `spaces`/`file` reflects this for the caller.
- The memory API still accepts only `.md` paths, its stricter path syntax, and the
  `remember.md` index rules. Its per-document cap rises from 128 KiB to the vault's 2 MiB.
  Memory-API errors keep their old codes (a lock appears as `403 forbidden`, conflicts as
  `409 memory_revision_conflict`). The memory path check applies the vault rules too, so a name the
  vault rejects (e.g. `con.md`, `a|b.md`, `dir./x.md`) fails with `400 invalid_memory_path`.
- Memory reads (`spaces`, `files`, `file`, `search`, `download`) run in read-only (deferred)
  transactions and load only metadata for lists; search runs in SQLite (ASCII case folding). The
  write lock is taken only the first time a space is opened (vault row, legacy import, index).
- The `remember.md` topic list is refreshed by memory-API writes. Files added to `AI Memory/`
  through the vault API appear in `files`/`search` immediately and in the topic list after the
  next memory-API write. Creating and refreshing the index is system maintenance and is not
  blocked by locks.
- Memory edits made through the vault API (or the synced folder) are visible to the memory API
  and vice versa; there is one copy.
- **Migration.** Legacy rows in `shared_memory_document` (migration 29) are imported into the
  vault: live documents become `create` revisions at `AI Memory/<path>` authored by the legacy
  `updatedBy`, deleted documents are not imported (legacy history was one row per document, so
  there is no older content to keep). **No live document is dropped:** a legacy name the vault rules
  reject is imported under an escaped name (forbidden characters → `_`, leading/trailing dots or
  spaces → `_`, Windows device names prefixed with `_`, over-long segments shortened with a hash
  suffix, case-only duplicates get ` (2)`); every mapping is stored in `vault_legacy_path`, printed
  by the script, and links in the imported `remember.md` are rewritten to the new names. Import happens (a) lazily, inside the same transaction, the
  first time a space is opened through either API, and (b) in bulk with
  `npx tsx scripts/migrate-memory-to-vault.mts [--dry-run]` (prints a per-space report with every
  renamed and skipped path; idempotent: spaces marked in `vault_legacy_import` and documents already
  in `vault_legacy_path` are skipped). The legacy
  table is kept unchanged as a rollback source and is no longer written.

## 10. Privacy

Team and firm vault contents (Markdown text, attachments, file names, author account ids and
timestamps of every revision) are stored on the AI WorkDeck website servers, alongside the
existing account and team data, while the team or firm exists (contact us to delete a whole vault).
Vault content is sent to AI models only when a member uses an AI feature that reads it — e.g. the
desktop/case backends put team memory (`AI Memory/`) into AI chat context — and is never used by us
to train models. The website privacy policy (all locales, both sites)
describes this. The desktop repository's `legal/PRIVACY.md` needs the matching entry (desktop
worktree).
