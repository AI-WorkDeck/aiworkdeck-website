/**
 * Quota sync coalescing (intl desktop timeouts, 2026-12-08).
 * Every syncAiQuota call reads the user's OpenRouter key (~1 s from Singapore, more with a limit PATCH)
 * under a per-user lock. Overlapping callers (desktop polls ai-usage / ai-key, the gateway fires a
 * resync on each spend event) used to queue one full sync each, so a read could wait N x 1-2 s and
 * the desktop gave up at 5 s. Callers that arrive while a sync is still waiting to start now share it.
 * Must run in an empty directory (data/awd.db is created in cwd):
 *   cd <empty dir> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-quota-sync-coalesce.mts
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import assert from 'assert';

const cwd = process.cwd();
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), 'run in an isolated directory');
process.env.NEXT_PUBLIC_AWD_SITE = 'intl';
delete process.env.OPENROUTER_PROVISIONING_KEY_RETIRED;
delete process.env.OPENROUTER_API_KEY;
process.env.AWD_KEY_ENCRYPTION_SECRET = 'coalesce-secret';
fs.mkdirSync(path.join(cwd, 'data'), { recursive: true });
const userId = crypto.randomUUID();
fs.writeFileSync(path.join(cwd, 'data', 'users.json'), JSON.stringify([
  { id: userId, username: 'coalesce', email: 'coalesce@test.local', passwordHash: 'x:y', displayName: 'C', createdAt: new Date().toISOString() },
]));

const mgmt = await import('@/lib/openrouter-mgmt');
(await import('@/lib/fx-rate')).__setFxFetchForTests(async () => { throw new Error('fx offline'); });
const { syncAiQuota } = await import('@/lib/ai-quota');
const { getBalance, grantCredits } = await import('@/lib/wallet');
const { withTransaction } = await import('@/lib/db');
const RATE = (await import('@/lib/ai-config')).getExchangeRateInfo().rate;
const MARGIN = (await import('@/lib/circle-firms')).getUserMarginMultiplier(userId);

const DELAY_MS = 300; // stand-in for the ~1 s OpenRouter management round trip
const remote = { limit: 0, usage: 0, disabled: false };
let gets = 0;
mgmt.__setFetchForTests((async (input: any, init?: any) => {
  const seen = { ...remote }; // the read reflects the state when the request was sent
  await new Promise(r => setTimeout(r, DELAY_MS));
  const method = (init?.method || 'GET').toUpperCase();
  const p = String(input).replace('https://openrouter.ai/api/v1', '');
  const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (p === '/keys' && method === 'POST') {
    remote.limit = JSON.parse(init.body).limit;
    return json({ data: { hash: 'h1', limit: remote.limit }, key: 'sk-or-v1-h1' });
  }
  if (p === '/keys/h1' && method === 'GET') {
    gets++;
    return json({ data: { hash: 'h1', limit: seen.limit, usage: seen.usage, limit_remaining: seen.limit - seen.usage, disabled: seen.disabled } });
  }
  if (p === '/keys/h1' && method === 'PATCH') {
    const b = JSON.parse(init.body);
    if (b.limit !== undefined) remote.limit = b.limit;
    return json({ data: { hash: 'h1' } });
  }
  return json({ error: 'unexpected ' + method + ' ' + p }, 500);
}) as typeof fetch);

process.env.OPENROUTER_PROVISIONING_KEY = 'mgmt-test-key';
withTransaction(db => grantCredits(db, { userId, pool: 'topup', amountCents: 10_000, ledgerKind: 'recharge' }));
const first = await syncAiQuota(userId); // creates the key
assert.ok(first.hasKey, 'key provisioned');
const bal0 = getBalance(userId);

// 1) Burst: 6 overlapping callers. Old behaviour: 6 serialized syncs (6 GETs, >= 6 x DELAY).
gets = 0;
remote.usage = 1;
const t0 = Date.now();
const burst = await Promise.all(Array.from({ length: 6 }, () => syncAiQuota(userId)));
const burstMs = Date.now() - t0;
console.log(`burst: ${gets} key reads, ${burstMs} ms`);
assert.ok(gets <= 2, `overlapping syncs must coalesce (got ${gets} key reads)`);
assert.ok(burstMs < 4 * DELAY_MS * 2, `burst must not queue every caller (took ${burstMs} ms)`);
for (const s of burst) assert.strictEqual(s.usageUsd, 1, 'every caller sees the usage read after its call');

// 2) Freshness: a caller arriving while a sync is already running still gets a read that starts after its call.
gets = 0;
const running = syncAiQuota(userId);           // starts now, reads usage 1
await new Promise(r => setTimeout(r, DELAY_MS / 3));
remote.usage = 2;                               // the event the late callers care about
const late = [syncAiQuota(userId), syncAiQuota(userId), syncAiQuota(userId)];
assert.strictEqual((await running).usageUsd, 1);
for (const s of await Promise.all(late)) assert.strictEqual(s.usageUsd, 2, 'late callers must see the newer usage');
assert.strictEqual(gets, 2, 'one running + one shared trailing sync');

// 3) Money: usage 0 -> 2 USD charged exactly once despite 10 overlapping calls.
// whole cents of an exact charge; the rest is carried (lib/ai-carry.ts)
const wholeCents = (usd: number, rate: number, margin: number) => Math.floor(usd * rate * margin * 100 + 1e-6);
const owed = wholeCents(2, RATE, MARGIN);
assert.strictEqual(bal0 - getBalance(userId), owed, `charged once: expected ${owed} cents`);
console.log('verify-quota-sync-coalesce: OK');
