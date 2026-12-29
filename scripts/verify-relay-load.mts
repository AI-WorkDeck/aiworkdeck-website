// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Diagnostic comparison: same 180-worker workload, no production data or external services. */
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
assert.ok(!fs.existsSync('package.json'));
fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/users.json', '[]');
const secret = 'synthetic '.repeat(4);
Object.assign(process.env, { AWD_RELAY_SECRET: secret, AWD_RELAY_SOURCE_IPS: '198.51.100.7' });
const { NextRequest } = await import('next/server');
const { hashPassword } = await import('@/lib/users');
const { getDb } = await import('@/lib/db');
const login = (await import('@/app/api/auth/login/route')).POST;
const exchange = (await import('@/app/api/auth/exchange-key/route')).POST;
const password = 'Synthetic right password', hash = await hashPassword(password);
const crew = Array.from({ length: 22 }, (_, i) => ({ id: crypto.randomUUID(), username: `crew-${i}`, email: `crew-${i}@example.invalid`, phone: `137000001${String(i).padStart(2, '0')}`, passwordHash: hash, displayName: 'c', createdAt: '2026-01-01T00:00:00.000Z' }));
fs.writeFileSync('data/users.json', JSON.stringify(crew));
const db = getDb(); let serial = 0, ignored = 0, duplicates = 0;
const seen = new Set<string>(), clocks = new Map<string, number>();
const mode = process.argv[2];
console.warn = () => { ignored++; };
async function call(i: number, ip: string, other = false) {
 const account = `crew-${i}`, key = `${ip}|${account}`;
 const next = mode === 'broken' ? Date.now() - (++serial % 50000) : Math.max(Date.now(), (clocks.get(key) ?? 0) + 1);
 clocks.set(key, next);
 const stamp = String(next);
 const sig = crypto.createHmac('sha256', secret).update(['awd-relay-v1', stamp, ip, '/api/test', account].join('\n')).digest('hex');
 if (seen.has(sig)) duplicates++; seen.add(sig);
 const res = await (other ? exchange : login)(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.7', 'X-AWD-Relay-Client-IP': ip, 'X-AWD-Relay-Sig': `v1:${stamp}:${sig}` }, body: JSON.stringify({ account, password }) }));
 return res.status;
}
let on = true; const counts: Record<number, number> = {}, perAccount = Array(18).fill(0);
const start = Date.now();
const busy = Array.from({ length: 180 }, async (_, i) => { while (on) { const status = await call(i % 18, `10.9.0.${i % 6}`); counts[status] = (counts[status] ?? 0) + 1; if (status === 200) perAccount[i % 18]++; await new Promise(r => setTimeout(r, 5)); } });
await new Promise(r => setTimeout(r, 100));
const others = [];
for (let i = 0; i < 10; i++) others.push(await call(18 + i % 4, `10.9.1.${i}`, i % 2 === 1));
on = false; await Promise.all(busy);
const result = { version: process.argv[3], mode, site: process.env.NEXT_PUBLIC_AWD_SITE, elapsedMs: Date.now() - start, counts, perAccount, others, duplicates, ignored, recorded: (db.prepare("SELECT COUNT(*) n FROM login_attempt WHERE scope='signin'").get() as { n: number }).n, limit: 396 };
console.log(JSON.stringify(result));
if (process.argv[3] !== '294' && mode === 'unique') { assert.equal(ignored, 0); assert.equal(duplicates, 0); assert.ok((counts[200] ?? 0) <= 396); assert.deepEqual(others, Array(10).fill(200)); }
