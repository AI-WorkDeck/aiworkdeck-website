// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Country lookup for the closed-weight model region rule (item 302), from a local IP-to-country database.
 *
 * Source: DB-IP "IP to Country Lite" (CC BY 4.0, https://db-ip.com/db/download/ip-to-country-lite), a monthly mmdb
 * file kept outside the repo and the build, under the app's data dir (`AI_REGION_GEOIP_DB`, default
 * `<cwd>/data/geoip/dbip-country-lite.mmdb`). `scripts/update-geoip-db.mjs` replaces it monthly (DEPLOY.md 9.4.1).
 * GeoLite2 Country has the same layout (`country.iso_code`) and also works.
 *
 * Fail closed: a missing or unreadable file, a database built more than {@link GEOIP_MAX_AGE_DAYS} days ago, an
 * address that is not an IP, or a lookup error all return null (country unknown → closed-weight models denied).
 *
 * Nothing is stored and no IP or country is logged. The only log lines are about the database file itself.
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Reader, type CountryResponse } from 'mmdb-lib';

type Env = Record<string, string | undefined>;

/** Older than this, the database is not used at all. */
export const GEOIP_MAX_AGE_DAYS = 45;
/** Older than this, the site raises the stale-database alarm (the monthly update has failed at least once). */
export const GEOIP_ALARM_AGE_DAYS = 35;

const DAY_MS = 86_400_000;

export function geoipDbPath(env: Env = process.env): string {
    return env.AI_REGION_GEOIP_DB?.trim() || path.join(process.cwd(), 'data', 'geoip', 'dbip-country-lite.mmdb');
}

interface Loaded { file: string; mtimeMs: number; size: number; reader: Reader<CountryResponse>; builtAt: Date }

let loaded: Loaded | null = null;
let lastOpenError = '';

/** Opens (or reuses) the database. Null when missing or unreadable. Reopens when the file is replaced. */
function open(file: string): Loaded | null {
    let st: fs.Stats;
    try {
        st = fs.statSync(file);
    } catch {
        loaded = null;
        noteOpenError(file, 'missing');
        return null;
    }
    if (loaded && loaded.file === file && loaded.mtimeMs === st.mtimeMs && loaded.size === st.size) return loaded;
    try {
        const reader = new Reader<CountryResponse>(fs.readFileSync(file));
        const builtAt = reader.metadata.buildEpoch;
        if (!(builtAt instanceof Date) || Number.isNaN(builtAt.getTime())) throw new Error('no build date');
        loaded = { file, mtimeMs: st.mtimeMs, size: st.size, reader, builtAt };
        lastOpenError = '';
        return loaded;
    } catch (e) {
        loaded = null;
        noteOpenError(file, e instanceof Error ? e.message : 'unreadable');
        return null;
    }
}

/** One log line per distinct problem with the file (never about an address). */
function noteOpenError(file: string, reason: string) {
    const key = `${file}|${reason}`;
    if (key === lastOpenError) return;
    lastOpenError = key;
    console.warn(`[ai-region] GeoIP database unavailable (${reason}): ${file}; closed-weight models are denied`);
}

const ageDays = (builtAt: Date, now: Date) => (now.getTime() - builtAt.getTime()) / DAY_MS;

let lastStaleWarnDay = '';
function warnIfStale(db: Loaded, now: Date) {
    const days = ageDays(db.builtAt, now);
    if (days <= GEOIP_ALARM_AGE_DAYS) return;
    const key = `${db.file}|${now.toISOString().slice(0, 10)}`;
    if (key === lastStaleWarnDay) return;
    lastStaleWarnDay = key;
    console.warn(`[ai-region] GeoIP database is ${Math.floor(days)} days old (built ${db.builtAt.toISOString().slice(0, 10)}): ${db.file}`
        + (days > GEOIP_MAX_AGE_DAYS ? '; not used, closed-weight models are denied' : '; run scripts/update-geoip-db.mjs'));
}

/** Strips an IPv4-mapped IPv6 prefix; null for anything that is not an IP address. */
function normaliseIp(ip: string): string | null {
    const v = ip.trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
    return net.isIP(v) ? v : null;
}

/** ISO 3166 alpha-2 country of `ip`, or null (unknown, or the database cannot be trusted). */
export function geoipCountry(ip: string, env: Env = process.env, now = new Date()): string | null {
    const addr = normaliseIp(ip || '');
    if (!addr) return null;
    const db = open(geoipDbPath(env));
    if (!db) return null;
    warnIfStale(db, now);
    if (ageDays(db.builtAt, now) > GEOIP_MAX_AGE_DAYS) return null;
    try {
        const code: unknown = db.reader.get(addr)?.country?.iso_code;
        if (typeof code !== 'string') return null;
        const c = code.trim().toUpperCase();
        return /^[A-Z]{2}$/.test(c) && c !== 'ZZ' && c !== 'XX' ? c : null;
    } catch {
        return null; // e.g. an IPv6 address in an IPv4-only database
    }
}

export interface GeoipStatus {
    path: string;
    state: 'ok' | 'stale' | 'expired' | 'missing';
    builtAt: string | null;
    ageDays: number | null;
}

/** For the stale-database alarm: `stale` > 35 days (still used), `expired` > 45 days (not used). */
export function geoipStatus(env: Env = process.env, now = new Date()): GeoipStatus {
    const file = geoipDbPath(env);
    const db = open(file);
    if (!db) return { path: file, state: 'missing', builtAt: null, ageDays: null };
    const days = ageDays(db.builtAt, now);
    const state = days > GEOIP_MAX_AGE_DAYS ? 'expired' : days > GEOIP_ALARM_AGE_DAYS ? 'stale' : 'ok';
    return { path: file, state, builtAt: db.builtAt.toISOString(), ageDays: Math.floor(days) };
}

/** Test hook: forget the cached reader and the log de-duplication. */
export function __resetGeoipForTests() {
    loaded = null;
    lastOpenError = '';
    lastStaleWarnDay = '';
}
