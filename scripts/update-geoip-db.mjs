#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keeps the local IP-to-country database for the AI region rule (item 302) current. Intl site only.
 * Database: DB-IP "IP to Country Lite" (CC BY 4.0, https://db-ip.com/db/download/ip-to-country-lite), monthly mmdb.
 *
 *   node scripts/update-geoip-db.mjs            download this month's file (or last month's if not out yet),
 *                                               verify it, swap it in atomically, keep the previous file as .prev
 *   node scripts/update-geoip-db.mjs --check    report the database age; exit 2 if missing or older than 35 days
 *   --force                                     download even if the installed file is already this month's
 *   --from-file <path[.gz]>                     install a local file instead of downloading (tests, manual recovery)
 *
 * Path: AI_REGION_GEOIP_DB, default <cwd>/data/geoip/dbip-country-lite.mmdb (run from the site directory).
 * Exit codes: 0 ok / nothing to do, 1 update failed (old file untouched), 2 stale or missing (--check).
 * Logs one line per run to stdout/stderr; never logs any IP address.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const { Reader } = require('mmdb-lib');

const DAY = 86_400_000;
const ALARM_DAYS = 35;   // matches GEOIP_ALARM_AGE_DAYS in lib/platform-ai/geoip.ts
const MAX_BYTES = 256 * 1024 * 1024;

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const argAfter = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
const dbPath = process.env.AI_REGION_GEOIP_DB?.trim() || path.join(process.cwd(), 'data', 'geoip', 'dbip-country-lite.mmdb');
const now = new Date(process.env.GEOIP_UPDATE_NOW || Date.now());
const stamp = () => now.toISOString();
const log = (msg) => console.log(`${stamp()} [geoip] ${msg}`);
const fail = (msg, code = 1) => { console.error(`${stamp()} [geoip] ERROR ${msg}`); process.exit(code); };

/** Opens an mmdb buffer and checks it is a recent country database. Throws on anything wrong. */
function verify(buf) {
    const reader = new Reader(buf);
    const { buildEpoch, databaseType } = reader.metadata;
    if (!(buildEpoch instanceof Date) || Number.isNaN(buildEpoch.getTime())) throw new Error('no build date in metadata');
    if (!/country/i.test(String(databaseType))) throw new Error(`not a country database (${databaseType})`);
    const ageDays = (now.getTime() - buildEpoch.getTime()) / DAY;
    if (ageDays > ALARM_DAYS) throw new Error(`database is ${Math.floor(ageDays)} days old (built ${buildEpoch.toISOString().slice(0, 10)})`);
    if (ageDays < -1) throw new Error(`build date is in the future (${buildEpoch.toISOString()})`);
    // lookups must not throw; a real database knows at least one of these public resolvers
    let known = 0;
    for (const probe of ['1.1.1.1', '8.8.8.8', '9.9.9.9', '198.51.100.7']) {
        const code = reader.get(probe)?.country?.iso_code;
        if (typeof code === 'string' && /^[A-Z]{2}$/.test(code)) known++;
    }
    if (known === 0) throw new Error('lookups return no country');
    return { buildEpoch, databaseType, ageDays };
}

function installed() {
    try { return verifyAge(fs.readFileSync(dbPath)); } catch { return null; }
}
function verifyAge(buf) {
    const { buildEpoch } = new Reader(buf).metadata;
    return { buildEpoch, ageDays: (now.getTime() - buildEpoch.getTime()) / DAY };
}

function maybeGunzip(buf) {
    return buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf, { maxOutputLength: MAX_BYTES }) : buf;
}

async function download() {
    const month = (d) => d.toISOString().slice(0, 7);
    const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15));
    for (const m of [month(now), month(prev)]) {
        const url = `https://download.db-ip.com/free/dbip-country-lite-${m}.mmdb.gz`;
        const res = await fetch(url, { signal: AbortSignal.timeout(180_000), redirect: 'follow' });
        if (res.status === 404) { log(`${m} not published yet, trying the previous month`); continue; }
        if (!res.ok) throw new Error(`download ${url} → HTTP ${res.status}`);
        const len = Number(res.headers.get('content-length') || 0);
        if (len > MAX_BYTES) throw new Error(`download too large (${len} bytes)`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_BYTES) throw new Error('download too large');
        return { buf: maybeGunzip(buf), source: url };
    }
    throw new Error('no DB-IP country lite file for this or last month');
}

/** Writes next to the target, keeps the current file as .prev, then renames into place (atomic on one filesystem). */
function swapIn(buf) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const tmp = `${dbPath}.new`;
    const fd = fs.openSync(tmp, 'w', 0o644);
    try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(dbPath)) {
        fs.copyFileSync(dbPath, `${dbPath}.prev.tmp`);
        fs.renameSync(`${dbPath}.prev.tmp`, `${dbPath}.prev`);
    }
    fs.renameSync(tmp, dbPath);
}

if (has('--check')) {
    const cur = installed();
    if (!cur) fail(`database missing or unreadable: ${dbPath}`, 2);
    const days = Math.floor(cur.ageDays);
    if (cur.ageDays > ALARM_DAYS) fail(`database is ${days} days old (built ${cur.buildEpoch.toISOString().slice(0, 10)}), over ${ALARM_DAYS}: ${dbPath}`, 2);
    log(`ok: database is ${days} days old (built ${cur.buildEpoch.toISOString().slice(0, 10)}): ${dbPath}`);
    process.exit(0);
}

try {
    const cur = installed();
    const fromFile = argAfter('--from-file');
    if (!fromFile && !has('--force') && cur && cur.buildEpoch.toISOString().slice(0, 7) === now.toISOString().slice(0, 7)) {
        log(`up to date (built ${cur.buildEpoch.toISOString().slice(0, 10)}): ${dbPath}`);
        process.exit(0);
    }
    const { buf, source } = fromFile
        ? { buf: maybeGunzip(fs.readFileSync(fromFile)), source: fromFile }
        : await download();
    const v = verify(buf);
    if (cur && v.buildEpoch < cur.buildEpoch) throw new Error(`refusing an older database (${v.buildEpoch.toISOString().slice(0, 10)})`);
    swapIn(buf);
    log(`installed ${v.databaseType} built ${v.buildEpoch.toISOString().slice(0, 10)} from ${source} → ${dbPath} (previous kept as .prev)`);
} catch (e) {
    try { fs.rmSync(`${dbPath}.new`, { force: true }); } catch { /* ignore */ }
    fail(`update failed, current database left in place: ${e instanceof Error ? e.message : String(e)}`);
}
