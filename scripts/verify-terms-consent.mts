/**
 * Agree step for existing accounts on the international site; the mainland site must be unchanged.
 * Run in an empty directory, once with NEXT_PUBLIC_AWD_SITE=cn and once with intl.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { NextRequest } from 'next/server';
assert.ok(!fs.existsSync('package.json'), 'Run in an empty temporary directory');
const { SITE_ID } = await import('../lib/site-config');
const users = await import('../lib/users');
const { purgeTermsAgreements, needsTermsConsent, termsCardHidden: hidden, TERMS_VERSION } = await import('../lib/terms-consent');
const { createSession, SESSION_COOKIE } = await import('../lib/sessions');
const { getDb } = await import('../lib/db');
const { POST } = await import('../app/api/account/terms/route');
const intl = SITE_ID === 'intl';
const exchange = (await import('../app/api/auth/exchange-key/route')).POST;
const internal = (await import('../app/api/internal/account/route')).POST;
const verify = (await import(intl ? '../app/api/auth/mail-login/verify/route' : '../app/api/auth/sms-login/verify/route')).POST;
const ok = (label: string) => console.log(`  ✓ ${label}`);

const post = async (handler: (r: NextRequest) => Promise<Response>, body: unknown, token?: string) => (await handler(new NextRequest('http://localhost/api/test', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-real-ip': '192.0.2.82', ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}) },
  body: JSON.stringify(body),
}))).status;
const stored = (id: string) => { const u = users.findUserById(id)!; return [u.termsVersion, u.termsAcceptedAt]; };
const COMPANY = 'Zhen Shan Mei Grace Legacy US Limited';
/** The kept records of one account, oldest first. */
const records = (id: string) => (getDb().prepare('SELECT termsVersion, agreedAt, company, source FROM terms_agreement WHERE userId = ? ORDER BY id').all(id) as Record<string, string>[]).map(r => Object.values(r));
const recordCount = () => (getDb().prepare('SELECT COUNT(*) n FROM terms_agreement').get() as { n: number }).n;
/** Registers through the real verification endpoint, as the website form does. */
async function register(account: string, extra: object, handler = verify) {
  const [table, field] = intl ? ['mail_code', 'email'] : ['sms_code', 'phone'];
  getDb().prepare(`INSERT OR REPLACE INTO ${table}(scene,${field},codeHash,expiresAt,attempts) VALUES(?,?,?,?,0)`)
    .run('signin', account, crypto.createHash('sha256').update(`${account}:123456`).digest('hex'), Date.now() + 60_000);
  assert.equal(await post(handler, { [field]: account, code: '123456', ...extra }), 200);
  return (intl ? users.findUserByEmail(account) : users.findUserByPhone(account))!;
}

/** A verified address without an account, from a client that did not have the current terms accepted. */
async function refused(email: string, extra: object, handler = verify) {
  getDb().prepare('INSERT OR REPLACE INTO mail_code(scene,email,codeHash,expiresAt,attempts) VALUES(?,?,?,?,0)')
    .run('signin', email, crypto.createHash('sha256').update(`${email}:123456`).digest('hex'), Date.now() + 60_000);
  assert.equal(await post(handler, { email, code: '000000', ...extra }), 401, 'a wrong code does not tell whether there is an account');
  assert.equal(await post(handler, { email, code: '123456', ...extra }), 409, email);
  assert.equal(users.findUserByEmail(email), undefined, email);
}

// Everything that takes a new payment, as the website, the desktop app and the phones call it.
process.env.AWD_MOBILE_BILLING_SECRET = 'test-secret';
// Closing an account needs it (the old user name is kept as a keyed fingerprint).
process.env.AWD_KEY_ENCRYPTION_SECRET = 'test-secret-test-secret';
const orderCount = () => (getDb().prepare('SELECT COUNT(*) n FROM orders').get() as { n: number }).n;
const reply = async (handler: (r: NextRequest) => Promise<Response>, body: unknown, headers: Record<string, string>) => {
  const r = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() as Record<string, unknown> };
};
const { issueLoginKey } = await import('../lib/api-keys');
/** Signed in with an account key, as the desktop app is; the website uses the same routes with its cookie. */
const keyOf = (id: string) => ({ authorization: `Bearer ${loginKey(id)}` });
const loginKey = (id: string) => issueLoginKey(id, 'test').plaintextKey;
const { POST: pay } = await import('../app/api/payment/create/route');
const { POST: spend } = await import('../app/api/account/purchase/route');
const { POST: postpaid } = await import('../app/api/account/postpaid/route');
// A plugin for sale, as the market has it.
const pluginAt = new Date().toISOString();
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/plugins.json', JSON.stringify([{ id: 'test-paid', name: 'Paid', version: '1.0.0', description: 'x', permissions: [], status: 'approved', authorId: 'nobody', authorName: 'x', publishedAt: pluginAt, submittedAt: pluginAt, updatedAt: pluginAt, downloads: 0, priceCents: 500, pricingModel: 'once' }]));
const { SITE_PRO_PRICE_MINOR } = await import('../lib/saas-pricing');
/** Which of them ask for the agreement first. */
async function asked(user: { id: string }, code = 'terms_required') {
  const app = keyOf(user.id), inside = { 'x-internal-secret': 'test-secret' };
  const all = {
    recharge: await reply(pay, { kind: 'recharge', amount: 1000, idempotencyKey: `r-${user.id}` }, app),
    plan: await reply(pay, { kind: 'subscription', skuId: 'pro_monthly_intro', amount: SITE_PRO_PRICE_MINOR.proIntroMonthly }, app),
    item: await reply(pay, { kind: 'purchase', skuId: 'plugin:test-paid', amount: 500 }, app),
    donation: await reply(pay, { kind: 'support', amount: 1000 }, app),
    credits: await reply(spend, { skuId: 'plugin:test-paid' }, app),
    postpaid: await reply(postpaid, { policyVersion: 'x', confirmed: true }, app),
    resume: await reply(postpaid, { policyVersion: 'x', confirmed: true, action: 'resume' }, app),
    phoneByCard: await reply(internal, { action: 'create-recharge', accountId: user.id, amountCents: 1000, idempotencyKey: `p-${user.id}` }, inside),
    phoneApple: await reply(internal, { action: 'create-recharge', channel: 'appstore', accountId: user.id, amountCents: 1000, idempotencyKey: `pa-${user.id}` }, inside),
    phoneGoogle: await reply(internal, { action: 'create-recharge', channel: 'googleplay', accountId: user.id, amountCents: 1000, idempotencyKey: `pg-${user.id}` }, inside),
    phonePro: await reply(internal, { action: 'create-pro', accountId: user.id, idempotencyKey: `q-${user.id}` }, inside),
    phonePostpaid: await reply(internal, { action: 'postpaid-accept', accountId: user.id, policyVersion: 'x' }, inside),
    balance: await reply(internal, { action: 'balance', accountId: user.id }, inside),
    query: await reply(internal, { action: 'query', accountId: user.id, outTradeNo: 'none' }, inside),
    confirmPlay: await reply(internal, { action: 'confirm-googleplay', accountId: user.id }, inside),
    confirmApple: await reply(internal, { action: 'confirm-appstore', accountId: user.id }, inside),
  };
  return Object.entries(all).filter(([, r]) => r.body.code === code || r.body.error === code).map(([k, r]) => { assert.equal(r.status, 409); return k; });
}
/** Asked only where the website would take a new payment, also when the desktop app opens it. Paying from the balance is not asked. Phones pay the store, so only a phone order through the website's own payment channel is asked. */
const NEW_PAYMENTS = ['recharge', 'plan', 'item', 'phoneByCard'];

const { user: old } = await users.createUser({ username: 'old-account', email: 'old@example.test', password: 'test-password-only', displayName: 'Old' });
assert.ok(old);
// Registered with the Hong Kong company; the accounts of Beijing Gongfu are tested on their own below.
fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: { id: string }) => u.id === old.id ? { ...u, createdAt: '2026-10-01T00:00:00.000Z' } : u)));

if (!intl) {
  const fresh = await register('13800007301', { termsVersion: '2026-08-08' });
  assert.equal(TERMS_VERSION, null);
  assert.equal(needsTermsConsent(old), false);
  assert.equal(needsTermsConsent(fresh), false);
  assert.deepEqual(stored(fresh.id), [undefined, undefined]);
  assert.equal(await post(POST, { action: 'agree', version: '2026-08-08' }, createSession(old.id).token), 404);
  assert.deepEqual(stored(old.id), [undefined, undefined]);
  const desktop = await register('13800007302', { deviceName: 'MacBook' }, exchange);
  assert.deepEqual(stored(desktop.id), [undefined, undefined]);
  assert.equal(recordCount(), 0);
  assert.deepEqual(await asked(old), []);
  const resolved = await reply(internal, { action: 'resolve', phone: '13800007303', create: true }, { 'x-internal-secret': 'test-secret' });
  assert.ok(resolved.status === 200 && users.findUserByPhone('13800007303'), 'a phone top-up still creates the account');
  ok('mainland: every way to create an account and to pay is as before');
  assert.equal(recordCount(), 0);
  ok('mainland: no card, no endpoint, nothing stored');
} else {
  const fresh = await register('new@example.test', { termsVersion: TERMS_VERSION });
  assert.equal(stored(fresh.id)[0], TERMS_VERSION);
  assert.ok(!Number.isNaN(Date.parse(stored(fresh.id)[1]!)));
  assert.equal(needsTermsConsent(users.findUserById(fresh.id)!), false);
  assert.deepEqual(records(fresh.id), [[TERMS_VERSION, stored(fresh.id)[1], COMPANY, 'signup_page']]);
  ok('new website account records the version, time, company and source');

  await refused('unticked@example.test', {});
  await refused('older@example.test', { termsVersion: '2026-08-08' });
  ok('website: no account without agreeing to the current terms');

  // The record cannot be written: no account either, and the person can simply try again.
  getDb().exec("CREATE TRIGGER refuse BEFORE INSERT ON terms_agreement BEGIN SELECT RAISE(ABORT, 'refused'); END");
  const code = (email: string) => getDb().prepare('INSERT OR REPLACE INTO mail_code(scene,email,codeHash,expiresAt,attempts) VALUES(?,?,?,?,0)')
    .run('signin', email, crypto.createHash('sha256').update(`${email}:123456`).digest('hex'), Date.now() + 60_000);
  code('refused@example.test');
  assert.equal(await post(verify, { email: 'refused@example.test', code: '123456', termsVersion: TERMS_VERSION }), 500);
  getDb().exec('DROP TRIGGER refuse');
  assert.equal(users.findUserByEmail('refused@example.test'), undefined, 'no account without its record');
  await refused('refused@example.test', {});
  const retried = await register('refused@example.test', { termsVersion: TERMS_VERSION });
  assert.equal(records(retried.id).length, 1);
  // The account says it agreed but its record is missing: signing up again before the password is set puts it back.
  getDb().prepare('DELETE FROM terms_agreement WHERE userId = ?').run(retried.id);
  await register('refused@example.test', { termsVersion: TERMS_VERSION });
  assert.deepEqual(records(retried.id).map(r => r.slice(0, 4)), [[TERMS_VERSION, stored(retried.id)[1], COMPANY, 'signup_page']]);
  ok('no new account without its record; a missing record is put back');

  // An older Office pane shows only what the website tells it.
  code('told@example.test');
  const told409 = await reply(exchange, { email: 'told@example.test', code: '123456', deviceName: 'Office Add-in', bridge: true }, {});
  assert.equal(told409.status, 409);
  assert.match(String(told409.body.message), /www\.workdeck\.ai[^]*注册/); assert.match(String(told409.body.message), /create your account at www\.workdeck\.ai/i);
  ok('an Office pane is told to create the account on the website first');

  // Desktop: the sign-in window cannot be submitted until the Terms box is ticked.
  const desktop = await register('desktop@example.test', { deviceName: 'MacBook' }, exchange);
  assert.equal(stored(desktop.id)[0], TERMS_VERSION);
  assert.ok(Math.abs(Date.now() - Date.parse(stored(desktop.id)[1]!)) < 10_000);
  assert.equal(needsTermsConsent(desktop), false);
  assert.deepEqual(records(desktop.id), [[TERMS_VERSION, stored(desktop.id)[1], COMPANY, 'desktop_app']]);
  ok('account created in the desktop app records the version, time, company and source');

  // Office pane: self-hosted servers do not show the Terms line, so the pane has to say that it did.
  const shown = await register('pane@example.test', { deviceName: 'Office Add-in', bridge: true, termsShown: true }, exchange);
  assert.equal(stored(shown.id)[0], TERMS_VERSION);
  assert.deepEqual(records(shown.id), [[TERMS_VERSION, stored(shown.id)[1], COMPANY, 'office_pane']]);
  const unknown = {
    'pane-silent@example.test': { deviceName: 'Office Add-in', bridge: true },
    'pane-older@example.test': { deviceName: 'Office Add-in' },
    'pane-text@example.test': { deviceName: 'Office Add-in', bridge: true, termsShown: 'true' },
    'no-device@example.test': {},
    'claims@example.test': { termsVersion: TERMS_VERSION },
  };
  for (const [email, extra] of Object.entries(unknown)) await refused(email, extra, exchange);
  ok('Office pane creates an account only when it says the Terms were shown');

  // Phone top-up: no Terms on that screen.
  process.env.AWD_MOBILE_BILLING_SECRET = 'test-secret';
  const res = await internal(new NextRequest('http://localhost/api/internal/account', {
    method: 'POST', headers: { 'x-internal-secret': 'test-secret' }, body: JSON.stringify({ action: 'resolve', email: 'phone@example.test', create: true }),
  }));
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'account_not_found');
  assert.equal(users.findUserByEmail('phone@example.test'), undefined);
  ok('a phone top-up does not create an account');

  // An existing account is not recorded by signing in on the desktop with a code.
  const elsewhere = users.findOrCreateByEmail('app@example.test').user;
  await register('app@example.test', { deviceName: 'MacBook' }, exchange);
  assert.deepEqual(stored(elsewhere.id), [undefined, undefined]);
  ok('existing account signing in on the desktop is not recorded');

  assert.equal(needsTermsConsent(old), true);
  const again = await register('old@example.test', { termsVersion: TERMS_VERSION }).catch(() => null);
  assert.deepEqual(stored(old.id), [undefined, undefined], 'an existing account is never recorded through registration');
  assert.equal(again, null);
  ok('existing account sees the card');

  const first = createSession(old.id).token;
  const sessionsBefore = fs.readFileSync('data/sessions.json', 'utf8');
  getDb().prepare('INSERT INTO terms_card_hidden VALUES (?, ?)').run('expired', '2026-01-01T00:00:00.000Z');
  assert.equal(await post(POST, { action: 'later' }, first), 200);
  assert.equal(fs.readFileSync('data/sessions.json', 'utf8'), sessionsBefore, 'the sign-in sessions file is not rewritten');
  const marks = getDb().prepare('SELECT sessionHash, expiresAt FROM terms_card_hidden').all() as { sessionHash: string; expiresAt: string }[];
  assert.equal(marks.length, 1, 'expired marks are cleared');
  assert.ok(!marks[0].sessionHash.includes(first), 'the session token itself is not stored');
  const session = JSON.parse(sessionsBefore).find((s: { token: string }) => s.token === first);
  assert.ok(marks[0].expiresAt >= session.expiresAt, 'the mark lasts as long as the sign-in');
  assert.deepEqual(stored(old.id), [undefined, undefined]);
  assert.equal(needsTermsConsent(users.findUserById(old.id)!), true);
  assert.equal(hidden(first), true);
  const second = createSession(old.id).token;
  assert.equal(hidden(second), false);
  getDb().prepare('UPDATE terms_card_hidden SET expiresAt = ?').run('2026-01-01T00:00:00.000Z');
  assert.equal(hidden(first), false, 'an expired mark no longer hides the card');
  ok('"Not now" stores no agreement, closes the card for this sign-in only');

  const ordersBefore = orderCount();
  assert.deepEqual(await asked(old), NEW_PAYMENTS);
  assert.equal(orderCount(), ordersBefore, 'no order is created');
  const told = await reply(pay, { kind: 'recharge', amount: 1000, lang: 'zh' }, keyOf(old.id));
  assert.ok(!/登录|未授权|请先/.test(String(told.body.error)), 'the desktop app would take these words for a lost sign-in');
  // An order that was already paid is still answered as paid.
  const { createOrder } = await import('../lib/orders');
  createOrder({ id: 'PAID1', outTradeNo: 'PAID1', description: 'x', amount: 1000, status: 'paid', userId: old.id, kind: 'recharge', channel: 'stripe', currency: 'USD', idempotencyKey: 'paid-key' } as Parameters<typeof createOrder>[0]);
  assert.equal((await reply(pay, { kind: 'recharge', amount: 1000, idempotencyKey: 'paid-key' }, keyOf(old.id))).body.status, 'paid');
  assert.equal((await reply(internal, { action: 'create-recharge', accountId: old.id, amountCents: 1000, idempotencyKey: 'paid-key' }, { 'x-internal-secret': 'test-secret' })).body.error, 'order_already_paid');
  ok('before agreeing: no new payment through the website; the balance, store payments on phones and the rest are not affected');

  process.env.AUTH_REVIEW_ACCOUNT_IDENTITY = 'review@example.test'; process.env.AUTH_REVIEW_ACCOUNT_CODE = '246810';
  const reviewer = await reply(internal, { action: 'resolve', email: 'review@example.test', create: true }, { 'x-internal-secret': 'test-secret' });
  assert.equal(reviewer.status, 200);
  assert.deepEqual(await asked({ id: String(reviewer.body.accountId) }), []);
  delete process.env.AUTH_REVIEW_ACCOUNT_IDENTITY; delete process.env.AUTH_REVIEW_ACCOUNT_CODE;
  ok('store review accounts can still be created and complete a purchase');

  assert.equal(await post(POST, { action: 'agree' }, second), 400);
  assert.equal(await post(POST, { action: 'agree', version: '2026-08-08' }, second), 400);
  assert.equal(await post(POST, null, second), 400);
  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION }), 401);
  assert.deepEqual(stored(old.id), [undefined, undefined]);
  assert.deepEqual(records(old.id), []);
  ok('missing or old version, bad body and signed-out requests store nothing');

  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION }, second), 200);
  const [version, at] = stored(old.id);
  assert.equal(version, TERMS_VERSION);
  assert.ok(Math.abs(Date.now() - Date.parse(at!)) < 10_000);
  assert.equal(needsTermsConsent(users.findUserById(old.id)!), false);
  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION }, second), 200);
  assert.equal(stored(old.id)[1], at, 'agreeing twice keeps the first time');
  assert.deepEqual(records(old.id), [[TERMS_VERSION, at, COMPANY, 'account_card']], 'agreeing twice is one record');
  assert.deepEqual(await asked(old), [], 'payments work again after agreeing');
  // Agreed to a version before this one, already with the US company: asked once more, with the reason for this update instead of the move (dev-board#2673).
  for (const EARLIER of ['2026-12-26', '2026-12-30']) {
    assert.notEqual(TERMS_VERSION, EARLIER, 'the text changed, so the version did');
    const { consentCard: cardOf, websitePaymentClosed: closedFor } = await import('../lib/terms-consent');
    const { user: created } = await users.createUser({ username: `earlier-${EARLIER}`, email: `earlier-${EARLIER}@example.test`, password: 'test-password-only', displayName: 'Earlier' });
    const id = created!.id, now = () => users.findUserById(id)!;
    assert.ok(users.updateTermsAcceptance(id, { version: EARLIER, company: COMPANY, source: 'signup_page', textLang: 'en' }));
    const first = records(id);
    assert.equal(needsTermsConsent(now()), true);
    assert.deepEqual(cardOf(now()), { update: true }, 'the card is there, without the move and without the transfer abroad');
    assert.equal(closedFor(now()), null, 'the payment buttons stay; they lead to the card');
    assert.deepEqual(await asked(now()), NEW_PAYMENTS);
    for (const [lang, words] of [['zh', '更新后的服务条款和隐私政策'], ['en', 'updated Terms and Privacy Policy']]) {
      const error = String((await reply(pay, { kind: 'recharge', amount: 1000, lang }, keyOf(id))).body.error);
      assert.ok(error.includes(words) && !/换约|Agree to move|登录|未授权|请先/.test(error), error);
    }
    const { token } = createSession(id);
    assert.equal(await post(POST, { action: 'later' }, token), 200);
    assert.equal(await post(POST, { action: 'agree', version: EARLIER }, token), 400);
    assert.deepEqual([now().termsVersion, records(id)], [EARLIER, first], '"Not now" and the earlier version record nothing');
    assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION, lang: 'en' }, token), 200);
    assert.deepEqual(records(id), [first[0], [TERMS_VERSION, stored(id)[1], COMPANY, 'account_card']]);
    assert.equal(cardOf(now()), null);
    assert.deepEqual(await asked(now()), [], 'payments work again');
    await refused('late@example.test', { termsVersion: EARLIER });
    // Someone who has withdrawn the consent to the transfer cannot pay either way, so there is nothing to ask.
    getDb().prepare("INSERT INTO cross_border_consent (userId, action, noticeVersion, textLang, at, recipient, source) VALUES (?, 'withdrawn', 'v', 'en', '2026-12-29T00:00:00.000Z', 'x', 'account_card')").run(id);
    assert.equal(cardOf({ ...now(), termsVersion: EARLIER }), null);
  }
  // The card says what changed, in every language of the site.
  {
    const { i18n } = await import('../i18n-config');
    const texts = i18n.locales.map(l => JSON.parse(fs.readFileSync(new URL(`../content/legal/operator-change-texts/${l}.json`, import.meta.url), 'utf8')).accountPage.termsUpdate as Record<string, string>);
    assert.equal(texts.length, 20);
    for (const key of ['title', 'change', 'agreeBody']) assert.equal(new Set(texts.map(t => t[key])).size, 20, `${key}: its own words in each language`);
    for (const t of texts) assert.ok(t.agreeBody.includes(t.agree) && t.required.includes(t.agree), `the text names the button: ${t.agree}`);
    for (const t of texts) assert.ok(t.change.includes('Credits') && t.change.includes('Skill'), 'it also names what the sign-up credit does not buy');
  }
  ok('an account that agreed to the version before is asked once more and told what changed');
  // Which text was on the page: Japanese pages show the English one for now; the desktop app cannot tell.
  const textOf = (id: string) => (getDb().prepare('SELECT textLang FROM terms_agreement WHERE userId = ? ORDER BY id DESC').get(id) as { textLang: string | null }).textLang;
  assert.equal(textOf((await register('ja@example.test', { termsVersion: TERMS_VERSION, lang: 'ja' })).id), 'en');
  assert.equal(textOf((await register('zh@example.test', { termsVersion: TERMS_VERSION, lang: 'zh' })).id), 'zh');
  assert.equal(textOf(desktop.id), null);
  ok('"Agree" stores one record with the language of the text, the card is gone and payments work');

  // An account whose contract is with Beijing Gongfu also agrees, separately, to the transfer abroad.
  const { consentCard, crossBorderState, CROSS_BORDER_VERSION, WEBSITE_PAYMENT_CLOSED, websitePaymentClosed } = await import('../lib/terms-consent');
  const setCreated = (id: string, at: string) => fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: { id: string }) => u.id === id ? { ...u, createdAt: at } : u)));
  const account = async (name: string, createdAt: string) => {
    const { user } = await users.createUser({ username: name, email: `${name}@example.test`, password: 'test-password-only', displayName: name });
    setCreated(user!.id, createdAt);
    return { id: user!.id, token: createSession(user!.id).token };
  };
  const transfers = (id: string) => (getDb().prepare('SELECT action, noticeVersion, textLang, recipient, source FROM cross_border_consent WHERE userId = ? ORDER BY id').all(id) as Record<string, string>[]).map(r => Object.values(r));
  const gf = await account('gongfu-account', '2026-11-16T16:00:00.000Z'), hk = await account('hk-account', '2026-11-16T15:59:59.000Z');
  // Off unless the setting says "on": no move, whatever is sent, and the website takes no new payment.
  const { INTL_GONGFU_MOVE } = await import('../lib/site-config');
  assert.equal(INTL_GONGFU_MOVE.allowed, false);
  // No environment variable opens it.
  process.env.NEXT_PUBLIC_AWD_INTL_GONGFU_MOVE = process.env.AWD_INTL_GONGFU_MOVE = 'on';
  {
    const refusal = await POST(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${gf.token}` }, body: JSON.stringify({ action: 'agree', version: TERMS_VERSION, crossBorder: CROSS_BORDER_VERSION }) }));
    assert.deepEqual([refusal.status, (await refusal.json()).error], [409, 'cannot_move']);
  }
  assert.deepEqual([stored(gf.id), records(gf.id), transfers(gf.id)], [[undefined, undefined], [], []]);
  assert.deepEqual(await asked(gf, 'website_payment_closed'), NEW_PAYMENTS);
  assert.deepEqual([await asked(gf), await asked(hk), await asked(hk, 'website_payment_closed')], [[], NEW_PAYMENTS, []], 'the other company\'s accounts are asked as before');
  const closed = await pay(new NextRequest('http://localhost/api/test', { method: 'POST', headers: { ...keyOf(gf.id), 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'recharge', amount: 1000, lang: 'zh', idempotencyKey: 'text' }) }));
  assert.equal((await closed.json()).error, '你的账户暂不能在网页上付款。你可以继续使用账户里已有的余额。');
  ok('Beijing Gongfu accounts cannot move by default: refused on the server, and only the website stops taking new payments');

  assert.deepEqual([consentCard(users.findUserById(gf.id)!), consentCard(users.findUserById(hk.id)!)], [null, {}]);
  const agreed = { ...users.findUserById(gf.id)!, termsVersion: TERMS_VERSION! };
  assert.equal(websitePaymentClosed(users.findUserById(gf.id)!)?.zh, '你的账户暂不能在网页上付款。你可以继续使用账户里已有的余额。', 'the account page shows this instead of the payment buttons');
  assert.deepEqual([websitePaymentClosed(users.findUserById(hk.id)!), websitePaymentClosed(agreed)], [null, null], 'accounts that can agree, and new accounts, keep their buttons');
  const { paymentClosedNote } = await import('../components/pricing/PaymentClosedNote');
  const { i18n } = await import('../i18n-config');
  const sentence = (lang: string): string => JSON.parse(fs.readFileSync(new URL(`../dictionaries/${lang}.json`, import.meta.url), 'utf8')).accountPage.paymentClosed;
  for (const lang of i18n.locales) {
    const text: unknown = sentence(lang);
    assert.ok(typeof text === 'string' && text.trim(), `dictionaries/${lang}.json has its own accountPage.paymentClosed`);
  }
  const notes = i18n.locales.map(lang => (paymentClosedNote(users.findUserById(gf.id)!, lang, sentence(lang)) as { props: { children: string; lang?: string } }).props);
  assert.deepEqual(notes.map(p => [p.children, p.lang]), i18n.locales.map(lang => [sentence(lang), undefined]), 'every language shows its own sentence');
  assert.equal(new Set(notes.map(p => p.children)).size, i18n.locales.length, 'no language falls back to another one');
  assert.deepEqual([sentence('zh'), sentence('en')], [WEBSITE_PAYMENT_CLOSED.zh, WEBSITE_PAYMENT_CLOSED.en], 'the pages and the payment interface say the same');
  assert.deepEqual([paymentClosedNote(undefined, 'en', 'x'), paymentClosedNote(users.findUserById(hk.id)!, 'en', 'x'), paymentClosedNote(agreed, 'en', 'x')], [null, null, null], 'signed out and everybody else: no sentence');

  INTL_GONGFU_MOVE.allowed = true;
  assert.deepEqual(consentCard(users.findUserById(gf.id)!), { crossBorder: CROSS_BORDER_VERSION });
  for (const crossBorder of [undefined, null, true, '', '2026-01-01']) {
    assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION, crossBorder }, gf.token), 409, `refused with ${crossBorder}`);
    assert.deepEqual([stored(gf.id), records(gf.id), transfers(gf.id)], [[undefined, undefined], [], []]);
  }
  assert.equal(await post(POST, { action: 'agree', version: '2026-01-01', crossBorder: CROSS_BORDER_VERSION }, gf.token), 400);
  assert.deepEqual(transfers(gf.id), [], 'no transfer record when the move itself is refused');
  assert.equal(await post(POST, { action: 'withdraw' }, gf.token), 409, 'nothing to withdraw yet');
  assert.deepEqual(await asked(gf), NEW_PAYMENTS);
  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION, crossBorder: CROSS_BORDER_VERSION, lang: 'zh' }, gf.token), 200);
  assert.equal(records(gf.id).length, 1);
  assert.deepEqual(transfers(gf.id), [['given', CROSS_BORDER_VERSION, 'zh', COMPANY, 'account_card']]);
  assert.deepEqual(await asked(gf), []);
  assert.equal(consentCard(users.findUserById(gf.id)!), null);
  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION }, hk.token), 200);
  assert.deepEqual(transfers(hk.id), [], 'the Hong Kong company\'s accounts have no such step');
  assert.equal(await post(POST, { action: 'withdraw' }, hk.token), 409);
  assert.equal(crossBorderState(gf.id)?.action, 'given');
  ok('a Beijing Gongfu account cannot move without its separate consent, which has its own record');

  assert.equal(await post(POST, { action: 'withdraw', lang: 'ja' }, gf.token), 200);
  assert.equal(await post(POST, { action: 'withdraw' }, gf.token), 200, 'twice is one record');
  assert.deepEqual(transfers(gf.id).map(r => [r[0], r[2]]), [['given', 'zh'], ['withdrawn', 'en']]);
  assert.equal(records(gf.id).length, 1, 'the agreement stays on record');
  assert.throws(() => getDb().prepare("UPDATE cross_border_consent SET action = 'given'").run(), /never changed/);
  {
    const app = keyOf(gf.id), inside = { 'x-internal-secret': 'test-secret' };
    for (const [name, r] of Object.entries({
      recharge: await reply(pay, { kind: 'recharge', amount: 1000, idempotencyKey: 'w-1' }, app),
      item: await reply(pay, { kind: 'purchase', skuId: 'plugin:test-paid', amount: 500 }, app),
      credits: await reply(spend, { skuId: 'plugin:test-paid' }, app),
      phoneApple: await reply(internal, { action: 'create-recharge', channel: 'appstore', accountId: gf.id, amountCents: 1000, idempotencyKey: 'w-2' }, inside),
      phonePro: await reply(internal, { action: 'create-pro', accountId: gf.id, idempotencyKey: 'w-3' }, inside),
    })) assert.deepEqual([r.status, r.body.code ?? r.body.error], [409, 'consent_withdrawn'], name);
    assert.equal((await reply(internal, { action: 'balance', accountId: gf.id }, inside)).status, 200, 'the balance can still be read');
  }
  ok('withdrawing adds a record and nothing more is sold to the account');

  getDb().exec("CREATE TRIGGER refuse BEFORE INSERT ON cross_border_consent BEGIN SELECT RAISE(ABORT, 'refused'); END");
  const gf2 = await account('gongfu-unlucky', '2026-12-01T00:00:00.000Z');
  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION, crossBorder: CROSS_BORDER_VERSION }, gf2.token).catch(() => 500), 500);
  getDb().exec('DROP TRIGGER refuse');
  assert.deepEqual([stored(gf2.id), records(gf2.id)], [[undefined, undefined], []]);
  ok('neither record is kept without the other');

  // A later version: the account has agreed to an earlier one, then agrees to the current one.
  const { user: moved } = await users.createUser({ username: 'moved', email: 'moved@example.test', password: 'test-password-only', displayName: 'Moved' });
  assert.ok(users.updateTermsAcceptance(moved!.id, { version: '2026-01-01', company: 'Earlier Company', source: 'signup_page', textLang: 'en' }));
  const before = records(moved!.id);
  assert.equal(needsTermsConsent(users.findUserById(moved!.id)!), true);
  assert.deepEqual(await asked(moved!), NEW_PAYMENTS);
  assert.deepEqual(consentCard(users.findUserById(moved!.id)!), { update: true }, 'stopped at payment, so the card is there');
  assert.equal(await post(POST, { action: 'agree', version: TERMS_VERSION }, createSession(moved!.id).token), 200);
  assert.deepEqual(records(moved!.id), [before[0], [TERMS_VERSION, stored(moved!.id)[1], COMPANY, 'account_card']]);
  assert.throws(() => getDb().prepare("UPDATE terms_agreement SET termsVersion = 'x'").run(), /never changed/);
  ok('a new version adds a record; the earlier one stays, and no record can be changed');

  // A record that cannot be written leaves the account without agreement.
  getDb().exec("CREATE TRIGGER refuse BEFORE INSERT ON terms_agreement BEGIN SELECT RAISE(ABORT, 'refused'); END");
  const { user: unlucky } = await users.createUser({ username: 'unlucky', email: 'unlucky@example.test', password: 'test-password-only', displayName: 'Unlucky' });
  assert.throws(() => users.updateTermsAcceptance(unlucky!.id, { version: TERMS_VERSION!, company: COMPANY, source: 'account_card', textLang: null }), /refused/);
  getDb().exec('DROP TRIGGER refuse');
  assert.deepEqual(stored(unlucky!.id), [undefined, undefined]);
  ok('no agreement without its record');

  // Closing keeps the records; the clean-up removes them six years after closing.
  const { deleteAccount } = await import('../lib/account-deletion');
  const kept = records(moved!.id);
  const addTransfer = () => getDb().prepare("INSERT INTO cross_border_consent (userId, action, noticeVersion, textLang, at, recipient, source) VALUES (?, 'given', 'v', 'en', '2026-12-29T00:00:00.000Z', 'x', 'account_card')").run(moved!.id);
  addTransfer();
  assert.ok('deletedAt' in await deleteAccount(moved!.id, 'en'));
  assert.deepEqual(stored(moved!.id), [undefined, undefined]);
  assert.deepEqual(records(moved!.id), kept);
  assert.equal(purgeTermsAgreements(), 0);
  ok('closing the account keeps every record');

  const closedAt = (at: string) => fs.writeFileSync('data/users.json', JSON.stringify(JSON.parse(fs.readFileSync('data/users.json', 'utf8')).map((u: { id: string }) => u.id === moved!.id ? { ...u, deletedAt: at } : u)));
  const purge = (at: string) => purgeTermsAgreements(new Date(at));
  const restore = () => { for (const [v, t, c, s] of kept) getDb().prepare('INSERT INTO terms_agreement (userId, termsVersion, agreedAt, company, source) VALUES (?, ?, ?, ?, ?)').run(moved!.id, v, t, c, s); };
  const others = recordCount() - kept.length;
  for (const [closed, last, due] of [
    ['2027-05-10T08:00:00.000Z', '2033-05-10T07:59:59.999Z', '2033-05-10T08:00:00.000Z'],
    // The clean-up runs on 29 February: an account closed on 1 March is not due until 1 March.
    ['2026-03-01T00:00:00.000Z', '2032-02-29T23:59:59.999Z', '2032-03-01T00:00:00.000Z'],
    // Closed on 29 February; six years later there is no such day.
    ['2028-02-29T12:00:00.000Z', '2034-02-28T23:59:59.999Z', '2034-03-01T12:00:00.000Z'],
  ]) {
    closedAt(closed);
    assert.equal(purge(last), 0, `${closed}: not yet at ${last}`);
    assert.equal(transfers(moved!.id).length, 1);
    assert.equal(purge(due), kept.length + 1, `${closed}: due at ${due}`);
    assert.equal(transfers(moved!.id).length, 0);
    assert.equal(recordCount(), others, 'open accounts keep theirs');
    assert.equal(transfers(gf.id).length, 2);
    restore(); addTransfer();
  }
  ok('records go six years after closing, never a day early around 29 February');

  closedAt('not a time');
  assert.equal(purge('2090-01-01'), 0);
  closedAt('2027-05-10T08:00:00.000Z');
  for (const line of ['*', `# dispute\n${moved!.id}`]) {
    fs.writeFileSync('data/consent-hold.txt', `${line}\n`);
    assert.equal(purge('2090-01-01'), 0, line);
  }
  fs.rmSync('data/consent-hold.txt'); fs.mkdirSync('data/consent-hold.txt');
  assert.throws(() => purge('2090-01-01'));
  fs.rmdirSync('data/consent-hold.txt');
  process.env.AWD_TERMS_CONSENT_KEEP_YEARS = 'six';
  assert.throws(() => purge('2090-01-01'), /AWD_TERMS_CONSENT_KEEP_YEARS/);
  assert.equal(recordCount(), others + kept.length, 'nothing is removed when in doubt');
  process.env.AWD_TERMS_CONSENT_KEEP_YEARS = '3';
  assert.equal(purge('2030-05-10T07:59:59.999Z'), 0);
  assert.equal(purge('2030-05-10T08:00:00.000Z'), kept.length + 1);
  ok('unclear closing time, disputes and a wrong setting remove nothing; the period can be set');
  assert.match(fs.readFileSync(new URL('../instrumentation.ts', import.meta.url), 'utf8'), /setInterval\([\s\S]*purgeTermsAgreements\(\)[\s\S]*60_000/);
}
// After Agree the page goes back only to the pages where something can be bought.
{
  const { samePagePath } = await import('../lib/terms-required');
  (globalThis as { window?: unknown }).window = { location: { origin: 'https://www.workdeck.ai' } };
  for (const back of ['/en/account?recharge=1&amount=37', '/zh/pricing?checkout=pro', '/zh-hant/plugins/a-b?buy=plugin%3Aa-b', '/en/marketplace/plugins?buy=plugin%3Aa', '/en/skills/x?buy=skill%3Ax']) assert.equal(samePagePath(back), back);
  for (const back of ['/.//evil.example/login', '//evil.example', '/en/..//evil.example', '/\\evil.example', 'https://evil.example', '/%2e//evil.example', '/en/account//evil.example', '/en/admin', '/api/auth/logout', '/en/account/../../x', '', undefined]) assert.equal(samePagePath(back), null, String(back));
  delete (globalThis as { window?: unknown }).window;
  ok('after agreeing, only known pages of this site are opened');
}
console.log(`PASS terms consent (${SITE_ID})`);
