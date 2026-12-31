/**
 * Two things to buy: top-up and Pro (owner's decision, 2026-12-26). Clipboard and staging are free for everybody, there is
 * no new trial (verify-trial-api), and only accounts from before the change have levels. Both sites, made-up accounts.
 * Run in an empty directory: NEXT_PUBLIC_AWD_SITE=cn npx tsx --tsconfig "$REPO/tsconfig.json" "$REPO/scripts/verify-simple-prices.mts"
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Run in an empty temporary directory');
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = (await import('node:async_hooks')).AsyncLocalStorage;
globalThis.fetch = async () => { throw new Error('no network'); };
const { NextRequest } = await import('next/server');
const { workAsyncStorage } = await import('next/dist/server/app-render/work-async-storage.external.js');
const { siteConfig, FREE_CREDIT_RULE_DATE } = await import('../lib/site-config');
const { getDb } = await import('../lib/db');
const { createUser } = await import('../lib/users');
const { generateApiKey } = await import('../lib/api-keys');
const { getBalance } = await import('../lib/credits');
const { createOrder } = await import('../lib/orders');
const { settleOrderPaid } = await import('../lib/wallet');
const { getPaymentAdapter } = await import('../lib/payments');
const { GET: entitlements } = await import('../app/api/account/entitlements/route');
const { GET: membership } = await import('../app/api/account/membership/route');
const { POST: buyFromBalance } = await import('../app/api/account/purchase/route');
const { POST: pay } = await import('../app/api/payment/create/route');

const channel = getPaymentAdapter(); let charges = 0;
channel.isConfigured = () => true; channel.createCharge = async () => { charges++; throw new Error('nobody may be charged'); };
let n = 0;
const start = Date.parse(`${FREE_CREDIT_RULE_DATE}T00:00:00+08:00`);
const account = async (createdAt: number) => {
  const { user } = await createUser({ username: `price${++n}`, displayName: 'x', email: `p${n}@firm.example`, password: 'made-up-password' }), id = user!.id;
  fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: { id: string }) => u.id === id ? { ...u, createdAt: new Date(createdAt).toISOString(), ...(siteConfig.id === 'intl' ? { termsVersion: FREE_CREDIT_RULE_DATE } : {}) } : u)));
  return { id, headers: { authorization: `Bearer ${generateApiKey(id).key!.plaintextKey}`, 'content-type': 'application/json' } };
};
type Account = Awaited<ReturnType<typeof account>>;
const topUp = (a: Account, cents: number) => { const no = `R${++n}`; createOrder({ id: no, outTradeNo: no, description: 'x', amount: cents, status: 'pending', userId: a.id, kind: 'recharge', channel: channel.id, currency: channel.currency }); settleOrderPaid(no, { transactionId: `t${no}` }); };
const old = await account(start - 86_400_000), fresh = await account(start + 1000), last = await account(start - 1);

for (const a of [old, fresh]) for (const feature of ['clipboard.unlimited', 'stage.unlimited']) { // what the released apps ask, and what an old window tries
  const list = (await (await entitlements(new NextRequest(siteConfig.origin, { headers: a.headers }))).json()).entitlements as { feature: string; expiresAt: string | null }[];
  assert.equal(list.find(e => e.feature === feature)?.expiresAt, null, `${feature} is unlocked for good`);
  if (!getBalance(a.id)) topUp(a, 5000);
  const before = getBalance(a.id), rows = getDb().prepare('SELECT COUNT(*) n FROM orders').get();
  const app = await buyFromBalance(new NextRequest(`${siteConfig.origin}/api/account/purchase`, { method: 'POST', headers: a.headers, body: JSON.stringify({ skuId: `feature:${feature}` }) }));
  assert.deepEqual([app.status, (await app.json()).error], [409, 'already_owned'], 'the app then unlocks by itself');
  const page = await workAsyncStorage.run({ forceStatic: true } as never, () => pay(new NextRequest(`${siteConfig.origin}/api/payment/create`, { method: 'POST', headers: a.headers, body: JSON.stringify({ kind: 'purchase', skuId: `feature:${feature}`, amount: 1990, idempotencyKey: `old:${feature}` }) })));
  assert.deepEqual([page.status, (await page.json()).code], [409, 'already_owned'], 'an old page');
  assert.deepEqual([getBalance(a.id), getDb().prepare('SELECT COUNT(*) n FROM orders').get(), charges], [before, rows, 0], 'nothing charged, no order');
}
{ // levels
  const ask = async (a: Account) => { const r = await membership(new NextRequest(siteConfig.origin, { headers: a.headers })); return [r.status, (await r.json()).tier?.level]; };
  const bonus = (a: Account) => (getDb().prepare("SELECT COALESCE(SUM(originalCents), 0) c FROM credit_lots WHERE userId = ? AND sourceKind = 'membership_bonus'").get(a.id) as { c: number }).c;
  assert.equal((await workAsyncStorage.run({ forceStatic: true } as never, () => membership(new NextRequest(siteConfig.origin)))).status, 401);
  assert.deepEqual(await ask(fresh), [404, undefined], 'not 401 or 403: the app would sign out');
  assert.deepEqual([(await ask(old))[0], (await ask(last))[0]], [200, 200]);
  topUp(old, 10_000); topUp(fresh, 10_000);
  assert.ok(bonus(old) > 0, 'an account from before keeps its bonus'); assert.equal(bonus(fresh), 0);
}
{ // "about 2 questions": the form each language needs for the number, on the pricing page and for every amount in the window
  const { plural } = await import('../lib/plural'); const { LOCALE_META } = await import('../i18n-config');
  const { fileURLToPath } = await import('node:url');
  for (const lang of Object.keys(LOCALE_META) as (keyof typeof LOCALE_META)[]) {
    const p = JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../dictionaries/${lang}.json`, import.meta.url)), 'utf8')).pricingPage;
    for (const forms of [p.panes.questions, p.panes.law, p.panes.contracts, p.openSource.perk1]) for (const count of [1, 2, 3, 5, 11, 21, 22, 100, 160, 1600]) {
      const text = plural(lang, count, forms);
      assert.ok(!text.includes('{count}') && (text.includes(String(count)) || (lang === 'ar' && count < 3)), `${lang} ${count}: ${text}`);
    }
  }
  const say = (lang: 'ru' | 'en', n: number) => plural(lang, n, JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../dictionaries/${lang}.json`, import.meta.url)), 'utf8')).pricingPage.panes.questions);
  assert.deepEqual([1, 2, 5, 21, 22].map(n => say('ru', n)), ['Примерно 1 вопрос', 'Примерно 2 вопроса', 'Примерно 5 вопросов', 'Примерно 21 вопрос', 'Примерно 22 вопроса']);
  assert.deepEqual([1, 2].map(n => say('en', n)), ['About 1 question', 'About 2 questions']);
}
console.log(`PASS top-up and Pro are the only things to buy (${siteConfig.currency})`);
