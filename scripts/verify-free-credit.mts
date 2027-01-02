/**
 * Free credit of a new account pays for the AI, not for features (dev-board#2796): lib/credits.ts, lib/purchases.ts.
 * Runs for both sites. Made-up accounts, no network. Run in an empty directory:
 * NEXT_PUBLIC_AWD_SITE=cn npx tsx --tsconfig "$REPO/tsconfig.json" "$REPO/scripts/verify-free-credit.mts"
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const FEATURES = ['plugin:test-one', 'plugin:test-two']; // two plug-ins for sale
if (process.argv[2] === 'buy') { // a second process of the server, started below
  const { purchaseWithCredits } = await import('../lib/purchases');
  while (Date.now() < Number(process.argv[5])) { /* both start at the same moment */ }
  console.log(JSON.stringify(purchaseWithCredits(process.argv[3], process.argv[4])));
  process.exit(0);
}
assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Run in an empty temporary directory');
const at = new Date().toISOString();
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/plugins.json', JSON.stringify(['test-one', 'test-two'].map(id => ({ id, name: id, version: '1.0.0', description: 'x', permissions: [], status: 'approved', authorId: 'nobody', authorName: 'x', publishedAt: at, submittedAt: at, updatedAt: at, downloads: 0, priceCents: 1990, pricingModel: 'once' }))));
process.env.GW_SIGNUP_GRANT_CENTS = '2000';
for (const k of ['GW_SIGNUP_GRANT_START_AT', 'GW_SIGNUP_GRANT_END_AT']) delete process.env[k];
globalThis.fetch = async () => { throw new Error('no network'); };
const { NextRequest } = await import('next/server');
const { siteConfig } = await import('../lib/site-config');
const { getDb, withTransaction } = await import('../lib/db');
const { createUser } = await import('../lib/users');
const { generateApiKey } = await import('../lib/api-keys');
const { grantSignupBonus } = await import('../lib/signup-grant');
const { getBalance, getBalanceBreakdown, getRefundableCents, grantCredits, refundSpend, spendCredits } = await import('../lib/credits');
const { hasEntitlement, purchaseWithCredits } = await import('../lib/purchases');
const { giveConsent } = await import('../lib/web-ai/consent');
const { markSubmitted, releaseRequest, reserveRequest, settleRequest, webReserveCents } = await import('../lib/web-ai/store');
const { POST } = await import('../app/api/account/purchase/route');
const { GET: me } = await import('../app/api/account/me/route');

const price = 1990, sign = siteConfig.currencySymbol;
let n = 0;
const account = async (paid = 0, free: 'new' | 'old' | 'none' = 'new') => {
  const { user } = await createUser({ username: `free${++n}`, displayName: 'x', email: `free${n}@firm.example`, password: 'made-up-password' });
  const id = user!.id;
  if (free === 'new') assert.equal(grantSignupBonus(id).outcome, 'granted');
  if (free === 'old') withTransaction(d => grantCredits(d, { userId: id, pool: 'reward', amountCents: 2000, ledgerKind: 'gift', refOrderId: `signup_grant:${id}`, meta: { reason: 'signup_grant' } }));
  if (paid) topUp(id, paid);
  return id;
};
const topUp = (id: string, cents: number) => withTransaction(d => grantCredits(d, { userId: id, pool: 'topup', amountCents: cents, ledgerKind: 'recharge' }));
const parts = (id: string) => { const b = getBalanceBreakdown(id); assert.equal(b.totalCents, getBalance(id)); return { free: b.freeCents, rest: b.totalCents - b.freeCents }; };
const rows = (id: string) => getDb().prepare('SELECT (SELECT COUNT(*) FROM orders WHERE userId=@id) orders, (SELECT COUNT(*) FROM purchases WHERE userId=@id) purchases, (SELECT COUNT(*) FROM entitlements WHERE userId=@id) features, (SELECT COUNT(*) FROM wallet_ledger WHERE userId=@id) ledger').get({ id });
const call = async (id: string, body: object) => {
  const res = await POST(new NextRequest(`${siteConfig.origin}/api/account/purchase`, { method: 'POST', headers: { authorization: `Bearer ${generateApiKey(id).key!.plaintextKey}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, ...(await res.json()) };
};

{ // only free credit: refused before anything is written, with the amount to top up
  const id = await account(), before = rows(id);
  const zh = await call(id, { skuId: FEATURES[0], lang: 'zh' }), en = await call(id, { skuId: FEATURES[0], lang: 'en' });
  assert.deepEqual([zh.status, zh.error, zh.freeCreditForAiOnly, zh.topUpCents], [409, 'insufficient_credits', true, 2000], 'the code the released apps know');
  assert.equal(zh.message, `送你的额度只能试 AI。买这一项，请充值 ${sign}20.00。`);
  assert.equal(en.message, `Your free credit is only for trying the AI. To buy this item, top up ${sign}20.00.`);
  assert.doesNotMatch(zh.message, /登录|未授权|请先/, 'the app takes these words for "signed out"');
  assert.deepEqual(rows(id), before); assert.deepEqual(parts(id), { free: 2000, rest: 0 });
}
{ // the account page: how much was given, how much is left, and the gift goes before paid money
  const id = await account(1000), shown = () => { const b = getBalanceBreakdown(id); return [b.freeGrantedCents, b.freeCents, b.topupCents]; };
  const use = (cents: number) => withTransaction(d => spendCredits(d, { userId: id, amountCents: cents, ledgerKind: 'service_spend' }));
  assert.deepEqual(shown(), [2000, 2000, 1000]);
  use(500); assert.deepEqual(shown(), [2000, 1500, 1000]);
  use(1600); assert.deepEqual(shown(), [2000, 0, 900], 'used up: the line goes away');
}
{ // no free credit left: the answer as before
  const id = await account(100, 'none'), r = await call(id, { skuId: FEATURES[0], lang: 'en' });
  assert.deepEqual([r.error, r.topUpCents, r.freeCreditForAiOnly], ['insufficient_credits', undefined, undefined]);
}
{ // mixed: too little without the free part; after the top-up named, it is enough, and the free part is untouched
  const id = await account(500);
  const r = purchaseWithCredits(id, FEATURES[0]); assert.deepEqual(r, { error: 'insufficient_credits', topUpCents: Math.ceil((price - 500) / 100) * 100 });
  topUp(id, (r as { topUpCents: number }).topUpCents);
  assert.ok('ok' in purchaseWithCredits(id, FEATURES[0])); assert.ok(hasEntitlement(id, 'plugin:test-one'));
  assert.deepEqual(parts(id), { free: 2000, rest: 500 + Math.ceil((price - 500) / 100) * 100 - price });
}
{ // a gift code, earnings and a bonus pay for features as before
  const id = await account();
  withTransaction(d => grantCredits(d, { userId: id, pool: 'reward', amountCents: price, ledgerKind: 'gift' }));
  assert.ok('ok' in purchaseWithCredits(id, FEATURES[0])); assert.deepEqual(parts(id), { free: 2000, rest: 0 });
}
{ // an account from before the rule
  const id = await account(0, 'old');
  assert.equal(getBalanceBreakdown(id).freeCents, 0, 'not shown as for AI only');
  assert.ok('ok' in purchaseWithCredits(id, FEATURES[0])); assert.equal(getBalance(id), 2000 - price);
}
{ // use by the AI: free first, then paid; a refund goes back to where it came from and stays free
  const id = await account(1000);
  const spend = withTransaction(d => spendCredits(d, { userId: id, amountCents: 2300, ledgerKind: 'service_spend' }));
  assert.deepEqual(parts(id), { free: 0, rest: 700 });
  withTransaction(d => refundSpend(d, spend.id)); withTransaction(d => refundSpend(d, spend.id));
  assert.deepEqual(parts(id), { free: 2000, rest: 1000 }); assert.equal(getRefundableCents(id), 1000);
  assert.ok('error' in purchaseWithCredits(id, FEATURES[0]), 'a refund does not turn free credit into paid credit');
}
{ // a reservation across both parts, settled at cost x 1.2, and one released
  const id = await account(500); giveConsent(id);
  const input = () => ({ requestId: randomUUID(), language: 'en' as const, mode: 'chat' as const, message: 'Summarize.', history: [], document: { id: randomUUID(), version: 1, name: 'x.docx', text: 'made up' } });
  const first = input(), reserve = webReserveCents(first, 1, 1.2);
  assert.ok(reserve > 1, `reserve ${reserve}`);
  withTransaction(d => spendCredits(d, { userId: id, amountCents: 2000 - 1, ledgerKind: 'service_spend' }));
  assert.deepEqual(parts(id), { free: 1, rest: 500 });
  reserveRequest(id, first, 1, 1.2); assert.deepEqual(parts(id), { free: 0, rest: 501 - reserve });
  releaseRequest(id, first.requestId, 'test'); assert.deepEqual(parts(id), { free: 1, rest: 500 });
  const second = input(); reserveRequest(id, second, 1, 1.2); markSubmitted(id, second.requestId);
  const settled = settleRequest(id, second.requestId, 0.01); settleRequest(id, second.requestId, 0.01);
  assert.equal(Number(settled.chargeExact), 1.2, 'cost x 1.2, exact'); assert.equal(settled.chargedCents, 1);
  assert.deepEqual(parts(id), { free: 0, rest: 500 }, 'the free part first, charged once');
}
{ // a top-up pays open debt first, so the amount named contains it
  const id = await account(), spend = withTransaction(d => spendCredits(d, { userId: id, amountCents: 1, ledgerKind: 'service_spend' }));
  getDb().prepare('INSERT INTO postpaid_debt(ledgerId,userId,originalCents,outstandingCents,reserved) VALUES(?,?,730,730,0)').run(spend.id, id);
  const r = purchaseWithCredits(id, FEATURES[0]) as { topUpCents: number };
  assert.equal(r.topUpCents, Math.ceil((price + 730) / 100) * 100);
  topUp(id, r.topUpCents); assert.ok('ok' in purchaseWithCredits(id, FEATURES[0]));
}
{ // expired free credit is neither shown nor named
  const id = await account(); getDb().prepare("UPDATE credit_lots SET expiresAt='2020-01-01T00:00:00.000Z' WHERE userId=?").run(id);
  assert.deepEqual(purchaseWithCredits(id, FEATURES[0]), { error: 'insufficient_credits' });
}
{ // the app: how much of the balance is for AI only
  const get = async (id: string) => (await me(new NextRequest(`${siteConfig.origin}/api/account/me`, { headers: { authorization: `Bearer ${generateApiKey(id).key!.plaintextKey}` } }))).json();
  const a = await get(await account(300)); assert.deepEqual([a.balanceCents, a.freeCreditCents], [2300, 2000]);
  assert.ok(!('freeCreditCents' in await get(await account(300, 'none'))));
}
{ // the terms of both sites say so, in every language, with the date of the rule
  const { i18n } = await import('../i18n-config'); const { FREE_CREDIT_RULE_DATE } = await import('../lib/site-config'); const { loadLegalDoc } = await import('../content/legal'); const { laterUpdateOn } = await import('../lib/changes-cn.generated');
  assert.match(FREE_CREDIT_RULE_DATE, /^20\d\d-\d\d-\d\d$/);
  const later = laterUpdateOn('terms');
  for (const lang of i18n.locales) {
    const { doc } = await loadLegalDoc('terms', lang);
    const effective = doc.effectiveLabel.match(/20\d\d-\d\d-\d\d/)?.[0];
    assert.ok(later ? !!effective && effective > FREE_CREDIT_RULE_DATE : doc.effectiveLabel.includes(FREE_CREDIT_RULE_DATE), `${lang}: in force from the date of the rule`);
    const said = doc.sections.flatMap(x => x.blocks).filter(b => 'text' in b && b.text.includes(FREE_CREDIT_RULE_DATE));
    assert.deepEqual(said.map(b => b.type), ['callout'], `${lang}: said once, where the order of spending stands`); assert.match('text' in said[0] ? said[0].text : '', /只用于 AI 等按用量计费的服务，不能买功能、Skill 或插件|do not buy features, Skills or plugins/);
  }
}
{ // the gift on the pricing page comes from the settings of the server, so the page is not made at build time
  const page = fs.readFileSync(fileURLToPath(new URL('../app/[lang]/pricing/page.tsx', import.meta.url)), 'utf8');
  assert.match(page, /export const dynamic = 'force-dynamic'/);
}
{ // two purchases at the same moment, in two processes, with paid credit for one
  const id = await account(price), at = Date.now() + 4000;
  const run = (sku: string) => new Promise<{ ok?: boolean; error?: string }>((done, fail) => {
    const self = fileURLToPath(import.meta.url), repo = path.dirname(path.dirname(self));
    const p = spawn(path.join(repo, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), self, 'buy', id, sku, String(at)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', x => { out += x; }); p.on('close', () => { try { done(JSON.parse(out.trim().split('\n').pop()!)); } catch (e) { fail(e); } });
  });
  const got = await Promise.all(FEATURES.map(run));
  assert.deepEqual(got.map(r => !!r.ok).sort(), [false, true], JSON.stringify(got)); assert.equal(got.find(r => !r.ok)!.error, 'insufficient_credits');
  assert.deepEqual(parts(id), { free: 2000, rest: 0 }); assert.equal((rows(id) as { purchases: number }).purchases, 1);
}
console.log(`PASS free credit pays for the AI only (${siteConfig.currency})`);
