// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Sending one vault attachment twice with the same Idempotency-Key (docs/vault-sync.md §6): one after the
 * other, at the same time in two server processes, and again after the answer was lost. Synthetic data only.
 * Run in an empty directory. The main process forks two servers (this file again) that share one database.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { fork, type ChildProcess } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

if (process.env.VAULT_RETRY_SERVER) {
    const { NextRequest } = await import('next/server');
    const { PUT, GET } = await import('@/app/api/account/vault/[operation]/route');
    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url!, 'http://localhost');
        const headers = new Headers(Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string'));
        const init = req.method === 'PUT' ? { method: 'PUT', headers, body: Readable.toWeb(req), duplex: 'half' } : { headers };
        const response = await (req.method === 'PUT' ? PUT : GET)(new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]),
            { params: Promise.resolve({ operation: url.pathname.split('/').at(-1)! }) });
        const body = Buffer.from(await response.arrayBuffer());
        if (headers.has('x-test-die')) { process.kill(process.pid, 'SIGKILL'); return; } // committed, answer never sent
        res.writeHead(response.status, Object.fromEntries(response.headers)).end(body);
    });
    server.listen(0, '127.0.0.1', () => process.send!((server.address() as AddressInfo).port));
    process.on('disconnect', () => process.exit(0));
    await new Promise(() => {});
}

assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Run in an empty directory');
fs.mkdirSync('data');
const now = new Date().toISOString();
const users = ['boss', 'member', 'other'].map((id, i) => ({
    id, username: id, displayName: id, phone: `1390000002${i}`, passwordHash: '', email: `${id}@vault.test.local`, emailVerifiedAt: now, createdAt: now,
}));
fs.writeFileSync('data/users.json', JSON.stringify(users));
const { generateApiKey } = await import('@/lib/api-keys');
const { createTeam, getMyTeamView, joinByCode, removeMember } = await import('@/lib/team');
const { getDb } = await import('@/lib/db');
const keys = Object.fromEntries(users.map(u => [u.id, generateApiKey(u.id).key!.plaintextKey]));
const T = `team:${createTeam(users[0], 'Team').id}`;
const { joinCode } = getMyTeamView(users[0]) as { joinCode: string };
joinByCode(users[1], joinCode); joinByCode(users[2], joinCode);
const O = `team:${createTeam({ ...users[0], id: 'solo' }, 'Elsewhere').id}`;

class Server {
    child!: ChildProcess; port = 0;
    async start() {
        this.child = fork(fileURLToPath(import.meta.url), [], { execArgv: process.execArgv, env: { ...process.env, VAULT_RETRY_SERVER: '1' } });
        this.port = await new Promise<number>((resolve, reject) => {
            this.child.once('message', port => resolve(port as number));
            this.child.once('exit', code => reject(new Error(`server exited: ${code}`)));
        });
    }
}
const A = new Server(), B = new Server();
await Promise.all([A.start(), B.start()]);

interface Send { who?: string; vault?: string; path: string; base?: number; bytes: Buffer; key?: string; headers?: Record<string, string>; hold?: Promise<unknown> }
/** With `hold`, everything but the last byte is sent first; the last byte follows once it resolves. */
function send(server: Server, s: Send): Promise<{ status: number; replayed: boolean; body: Json }> {
    const query = new URLSearchParams({ vaultId: s.vault ?? T, path: s.path, baseRevision: String(s.base ?? 0) });
    return new Promise((resolve, reject) => {
        const req = http.request({ agent: false, host: '127.0.0.1', port: server.port, method: 'PUT', path: `/api/account/vault/attachment?${query}`, headers: {
            authorization: `Bearer ${keys[s.who ?? 'member']}`, 'content-length': s.bytes.length, ...(s.key ? { 'idempotency-key': s.key } : {}), ...s.headers,
        } }, async res => {
            const chunks: Buffer[] = [];
            for await (const chunk of res) chunks.push(chunk as Buffer);
            resolve({ status: res.statusCode!, replayed: res.headers['idempotent-replayed'] === 'true', body: JSON.parse(Buffer.concat(chunks).toString()) });
        });
        req.on('error', reject);
        if (!s.hold) { req.end(s.bytes); return; }
        req.write(s.bytes.subarray(0, -1));
        void s.hold.then(() => req.end(s.bytes.subarray(-1)));
    });
}
const BLOBS = 'data/vault-blobs', TMP = path.join(BLOBS, 'tmp');
const temps = () => fs.existsSync(TMP) ? fs.readdirSync(TMP) : [];
const blobs = () => (fs.readdirSync(BLOBS, { recursive: true }) as string[]).filter(f => !f.startsWith('tmp') && fs.statSync(path.join(BLOBS, f)).isFile());
const n = (table: string) => (getDb().prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;
/** Everything a second copy could have added. */
const state = () => ({ files: n('vault_file'), revisions: n('vault_revision'), contents: n('vault_content'), keys: n('vault_idempotency'), blobs: blobs().length, temps: temps() });
const plusOne = (s: ReturnType<typeof state>) => ({ files: s.files + 1, revisions: s.revisions + 1, contents: s.contents + 1, keys: s.keys + 1, blobs: s.blobs + 1, temps: [] });
const until = async (what: string, ok: () => boolean) => {
    for (const end = Date.now() + 10_000; !ok(); await new Promise(r => setTimeout(r, 5))) assert.ok(Date.now() < end, `timed out: ${what}`);
};
const bytes = () => crypto.randomBytes(200_000);

/* One after the other */
const scan = { path: 'scan.png', bytes: bytes(), key: 'one' };
const first = await send(A, scan);
assert.equal(first.status, 200); assert.equal(first.replayed, false);
let before = state();
for (const server of [A, B]) {
    const again = await send(server, scan);
    assert.equal(again.status, 200, 'the same upload sent again gets the first answer');
    assert.equal(again.replayed, true); assert.deepEqual(again.body, first.body);
}
assert.deepEqual(state(), before);

/* The file has moved on since: still the first answer, and the newer revision stays the head */
const rev = first.body.data.revision.id as number;
const update = await send(A, { path: 'scan.png', base: rev, bytes: bytes(), key: 'two' });
assert.equal(update.status, 200);
before = state();
assert.deepEqual((await send(B, scan)).body, first.body);
assert.deepEqual(state(), before);
const head = () => (getDb().prepare("SELECT headRevisionId h FROM vault_file WHERE path = 'scan.png'").get() as { h: number }).h;
assert.equal(head(), update.body.data.revision.id);

/* Same key, another request */
for (const other of [{ bytes: bytes() }, { path: 'else.png' }, { base: rev }]) {
    const r = await send(A, { ...scan, ...other });
    assert.equal(r.status, 422); assert.equal(r.body.message, 'idempotency_key_reused');
}
/* Real conflicts, with no key or a new one, are refused before the body is read */
for (const key of [undefined, 'three']) {
    let release!: () => void;
    const r = await send(A, { ...scan, key, hold: new Promise<void>(resolve => { release = resolve; }) });
    release();
    assert.equal(r.status, 409);
}
/* The body is still checked, and a key opens nothing for anyone else */
assert.equal((await send(A, { ...scan, headers: { 'x-content-sha256': '0'.repeat(64) } })).body.message, 'hash_mismatch');
assert.equal((await send(A, { ...scan, key: 'bad key!' })).body.message, 'invalid_idempotency_key');
assert.equal((await send(A, { ...scan, who: 'other' })).status, 409, 'keys are per account');
assert.equal((await send(A, { ...scan, vault: O })).status, 403, 'keys are per vault');
assert.deepEqual(state(), before);
/* An expired key is an ordinary upload again */
getDb().prepare("UPDATE vault_idempotency SET createdAt = '2026-01-01T00:00:00.000Z' WHERE idemKey = 'one'").run();
assert.equal((await send(A, scan)).status, 409);
getDb().prepare("DELETE FROM vault_idempotency WHERE idemKey = 'one'").run(); // the next write would clear it and upset the counts

/* At the same time, one copy in each process: both past the pre-check before either has its whole body */
before = state();
const both = { path: 'both.png', bytes: bytes(), key: 'both' };
let release!: () => void;
const hold = new Promise<void>(resolve => { release = resolve; });
let pair = [send(A, { ...both, hold }), send(B, { ...both, hold })];
await until('both uploads in progress', () => temps().length === 2);
release();
const sameAnswer = async () => {
    const [a, b] = await Promise.all(pair);
    assert.deepEqual([a.status, b.status], [200, 200], JSON.stringify([a.body, b.body]));
    assert.deepEqual(a.body, b.body);
    assert.deepEqual([a.replayed, b.replayed].sort(), [false, true]);
};
await sameAnswer();
assert.deepEqual(state(), plusOne(before));
/* The same without holding them back, so they meet wherever they meet */
for (let i = 0; i < 10; i++) {
    before = state();
    const s = { path: `race-${i}.png`, bytes: bytes(), key: `race-${i}` };
    pair = [send(A, s), send(B, s)];
    await sameAnswer();
    assert.deepEqual(state(), plusOne(before));
}

/* The answer was lost: the server died after the commit */
before = state();
const lost = { path: 'lost.png', bytes: bytes(), key: 'lost' };
const died = new Promise(resolve => A.child.once('exit', (_, signal) => resolve(signal)));
await assert.rejects(send(A, { ...lost, headers: { 'x-test-die': '1' } }));
assert.equal(await died, 'SIGKILL');
assert.deepEqual(state(), plusOne(before), 'the first copy was saved');
await A.start();
for (const server of [A, B]) {
    const r = await send(server, lost);
    assert.equal(r.status, 200); assert.equal(r.replayed, true); assert.equal(r.body.data.revision.path, 'lost.png');
}
assert.deepEqual(state(), plusOne(before));
/* ... or before the bytes reached their final place: sending again puts them there */
const hash = crypto.createHash('sha256').update(lost.bytes).digest('hex');
const blob = path.join(BLOBS, blobs().find(f => f.endsWith(hash))!);
fs.rmSync(blob);
assert.equal((await send(B, lost)).status, 200);
assert.ok(fs.readFileSync(blob).equals(lost.bytes));

/* Someone who left the team gets nothing back */
removeMember('boss', 'member');
before = state();
const gone = await send(A, lost);
assert.equal(gone.status, 403); assert.equal(gone.body.data, undefined);
assert.deepEqual(state(), before);

A.child.disconnect(); B.child.disconnect();
console.log('PASS vault attachment retry: one after the other, two processes at once, answer lost');
