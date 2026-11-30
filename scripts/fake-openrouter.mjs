// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Fake OpenRouter for W21-post (intl per-request settlement): CI and staging only, never production.
 * Point the site at it with OPENROUTER_API_BASE=http://127.0.0.1:<port>/api/v1.
 *
 *   node scripts/fake-openrouter.mjs [port]      (default 18402)
 *
 * Implements what the site calls: POST/GET/PATCH /api/v1/keys[/:hash], GET /api/v1/generation?id=.
 * Behaves like the real service as measured in the 2026-11-30 spike: an id is 404 until it is ready (default 6 s),
 * any key may read any id (no ownership check), and key usage moves the moment a generation is added.
 * Test control (no auth):
 *   POST /__fake/generation { keyHash, costUsd, id?, createdAt?, readyAfterMs? }  -> { id }   adds usage to the key
 *   POST /__fake/usage      { keyHash, usd }                                       unreported usage (old desktops)
 *   POST /__fake/fail       { keyReads: n }                                       next n GET /keys/:hash return 503
 *   GET  /__fake/state
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function startFakeOpenRouter(port = 0) {
  const keys = new Map(); // hash -> { key, name, limit, usage, disabled, created_at }
  const gens = new Map(); // id -> { total_cost, created_at, readyAt, keyHash }
  const byKey = new Map(); // runtime key -> hash
  let failKeyReads = 0;
  const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const auth = (req) => (/^Bearer\s+(\S+)$/.exec(req.headers.authorization || '') || [])[1];
  const keyView = (hash, k) => ({ hash, name: k.name, label: k.name, limit: k.limit, usage: k.usage, limit_remaining: k.limit == null ? null : Math.max(0, k.limit - k.usage), disabled: k.disabled, created_at: k.created_at });

  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/__fake/generation' && req.method === 'POST') {
      const k = keys.get(body.keyHash); if (!k) return send(res, 404, { error: 'no key' });
      const id = body.id || `gen-${Math.floor(Date.now() / 1000)}-${crypto.randomBytes(10).toString('base64url')}`;
      gens.set(id, { total_cost: Number(body.costUsd), created_at: body.createdAt || new Date().toISOString(), readyAt: Date.now() + (body.readyAfterMs ?? 6000), keyHash: body.keyHash });
      k.usage += Number(body.costUsd);
      return send(res, 200, { id });
    }
    if (p === '/__fake/usage' && req.method === 'POST') { const k = keys.get(body.keyHash); if (!k) return send(res, 404, {}); k.usage += Number(body.usd); return send(res, 200, { usage: k.usage }); }
    if (p === '/__fake/fail' && req.method === 'POST') { failKeyReads = Number(body.keyReads || 0); return send(res, 200, {}); }
    if (p === '/__fake/state') return send(res, 200, { keys: [...keys].map(([h, k]) => keyView(h, k)), generations: gens.size });
    if (p === '/api/v1/keys' && req.method === 'POST') {
      const key = `sk-or-fake-${crypto.randomBytes(16).toString('hex')}`, hash = crypto.createHash('sha256').update(key).digest('hex');
      keys.set(hash, { key, name: body.name, limit: body.limit ?? null, usage: 0, disabled: false, created_at: new Date().toISOString() }); byKey.set(key, hash);
      return send(res, 200, { key, data: keyView(hash, keys.get(hash)) });
    }
    const km = /^\/api\/v1\/keys\/([^/]+)$/.exec(p);
    if (km) {
      if (req.method === 'GET' && failKeyReads > 0) { failKeyReads--; return send(res, 503, { error: { code: 503 } }); }
      const k = keys.get(decodeURIComponent(km[1])); if (!k) return send(res, 404, { error: { code: 404 } });
      if (req.method === 'PATCH') { if ('limit' in body) k.limit = body.limit; if ('disabled' in body) k.disabled = !!body.disabled; }
      if (req.method === 'DELETE') { keys.delete(km[1]); return send(res, 200, { deleted: true }); }
      return send(res, 200, { data: keyView(km[1], k) });
    }
    if (p === '/api/v1/generation' && req.method === 'GET') {
      if (!byKey.has(auth(req))) return send(res, 401, { error: { message: 'No auth credentials found', code: 401 } });
      const g = gens.get(url.searchParams.get('id') || '');
      if (!g || Date.now() < g.readyAt) return send(res, 404, { error: { message: `Generation ${url.searchParams.get('id')} not found`, code: 404 } });
      return send(res, 200, { data: { id: url.searchParams.get('id'), total_cost: g.total_cost, usage: g.total_cost, created_at: g.created_at, model: 'fake/model', streamed: true, cancelled: false } });
    }
    return send(res, 404, { error: { message: 'not implemented in fake', code: 404 } });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({
    server, base: `http://127.0.0.1:${server.address().port}/api/v1`, keys, gens,
    close: () => new Promise((r) => server.close(r)),
  })));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const f = await startFakeOpenRouter(Number(process.argv[2] || 18402));
  console.log(`fake OpenRouter on ${f.base} (set OPENROUTER_API_BASE to this)`);
}
