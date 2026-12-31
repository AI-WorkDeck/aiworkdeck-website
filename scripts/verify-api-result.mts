/**
 * 部署窗口降级验证：`lib/api-result.ts` 把「上游此刻不在」翻译成 `service_unavailable`，
 * 词典两语都有对应文案，登录/注册/补绑三个表单都走这条路而不是裸 `res.json()`。
 *
 *   npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-api-result.mts
 *
 * 起因：合并 master 即自动部署，`npm run build` 就地覆盖 .next + `pm2 restart` 的那段
 * 时间里 nginx 回 502、body 是 HTML。裸 `res.json()` 当场抛，表单显示「操作失败，
 * 请稍后再试」——与「密码不对」无法区分，用户只会原地重试。
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { readApiJson, SERVICE_UNAVAILABLE } = await import('@/lib/api-result');

// --- 1. 网关级状态码：不解析 body，直接判上游不在 --------------------------
// pm2 restart 期间端口没人听，nginx 给的是自己的 HTML 错误页
for (const status of [502, 503, 504]) {
  const res = new Response('<html><body><h1>502 Bad Gateway</h1></body></html>', {
    status,
    headers: { 'Content-Type': 'text/html' },
  });
  const data = await readApiJson(res);
  assert.strictEqual(data.error, SERVICE_UNAVAILABLE, `${status} 应判为 service_unavailable`);
}
console.log('[1] 502/503/504 -> service_unavailable  OK');

// --- 2. body 不是 JSON：同样判上游不在 --------------------------------------
// `npm run build` 就地改写 .next 期间，老进程加载不到被换掉的 chunk，Next 回 HTML
assert.strictEqual(
  (await readApiJson(new Response('<html>Internal Server Error</html>', { status: 500 }))).error,
  SERVICE_UNAVAILABLE,
  '500 + HTML body 应判为 service_unavailable'
);
assert.strictEqual(
  (await readApiJson(new Response('', { status: 500 }))).error,
  SERVICE_UNAVAILABLE,
  '空 body 应判为 service_unavailable'
);
console.log('[2] 非 JSON body -> service_unavailable  OK');

// --- 3. 正常 JSON 一律原样透传，不许被降级吃掉 -------------------------------
// 这条守的是反向风险：把「密码不对」也说成「服务正在更新」，用户会一直等下去
const creds = await readApiJson(
  new Response(JSON.stringify({ error: 'invalid_credentials' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  })
);
assert.strictEqual(creds.error, 'invalid_credentials', '业务错误码必须原样透传');

const okBody = await readApiJson(
  new Response(JSON.stringify({ ok: true, mustBindPhone: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
);
assert.strictEqual(okBody.ok, true);
assert.strictEqual(okBody.mustBindPhone, true, '成功响应的字段不能丢');
console.log('[3] 正常 JSON 原样透传  OK');

// --- 4. 两语词典都要有文案 ---------------------------------------------------
// 少一条不会报错，只会静默回落到 generic——那正是这次要修掉的那句话
for (const lang of ['zh', 'en']) {
  const dict = JSON.parse(fs.readFileSync(path.join(repo, 'dictionaries', `${lang}.json`), 'utf8'));
  const text = dict?.authPage?.errors?.[SERVICE_UNAVAILABLE];
  assert.ok(text, `dictionaries/${lang}.json 缺 authPage.errors.${SERVICE_UNAVAILABLE}`);
  console.log(`[4] ${lang}: ${text}`);
}

// --- 5. 三个表单不许再出现裸 res.json() -------------------------------------
// 本次 bug 就长在这里：新加一处 fetch 时顺手写回 `await res.json()`，
// 降级就又失效了，而且失效得毫无动静。
for (const rel of ['app/[lang]/account/AuthForms.tsx', 'app/[lang]/account/BindPhoneGate.tsx']) {
  const src = fs.readFileSync(path.join(repo, rel), 'utf8');
  assert.ok(
    !/await\s+res\.json\(\)/.test(src),
    `${rel} 里有裸 await res.json()：部署窗口会退回「操作失败」。改用 lib/api-result 的 readApiJson(res)`
  );
  assert.ok(src.includes('readApiJson'), `${rel} 应当用 readApiJson 读响应体`);
}
console.log('[5] 登录/注册/补绑表单都走 readApiJson  OK');

// --- 6. 付款、投稿、注销：官网自己不在时说「稍后再试」 --------------------------
// nginx 的兜底正文是 {"error":"service_unavailable","message":"The service is updating, …"}。错误码不能直接
// 显示给用户，英文 message 也不能（中文界面会冒英文；注销会把它当成「不能自助注销」的原因）。
// 这几处按错误码认，不按状态码：接口自己的 503（支付通道不可用、AI Key 停用失败）有自己的说法，要照原样显示。
const read = (rel: string) => fs.readFileSync(path.join(repo, rel), 'utf8');
const places: [file: string, shown: RegExp, times: number][] = [
  ['app/[lang]/account/DangerZoneSection.tsx', /error === SERVICE_UNAVAILABLE\) \{\s*setError\(dict\.authPage\.errors\.service_unavailable\)/g, 1],
  ['app/[lang]/account/RechargeDialog.tsx', /error === SERVICE_UNAVAILABLE \? dict\.authPage\.errors\.service_unavailable/g, 1],
  ['components/pricing/ProCheckout.tsx', /error === SERVICE_UNAVAILABLE \? labels\.serviceUnavailable/g, 1],
  ['components/purchase/BuyButton.tsx', /error === SERVICE_UNAVAILABLE \? labels\.serviceUnavailable/g, 1],
  ['components/SupportDialog.tsx', /error === SERVICE_UNAVAILABLE \? t\.serviceUnavailable/g, 1],
  ['app/[lang]/plugins/submit/SubmitPluginForm.tsx', /error === SERVICE_UNAVAILABLE \? t\.serviceUnavailable/g, 1],
  ['app/[lang]/plugins/submit/SubmitPackForm.tsx', /setError\(failureText\((draft|result|finalized), /g, 3],
];
for (const [rel, shown, times] of places) {
  assert.strictEqual((read(rel).match(shown) ?? []).length, times, `${rel} 要把 ${SERVICE_UNAVAILABLE} 换成当前语言的「稍后再试」`);
}
const danger = read(places[0][0]);
assert.ok(danger.indexOf('=== SERVICE_UNAVAILABLE') < danger.indexOf('setBlocked(data.message)'), '注销：先认出官网不在，再谈「不能自助注销」');
// 付款建单读不出 JSON（旧的 HTML 错误页）也算官网不在，不能把解析错误的英文原文显示出来
for (const rel of places.slice(1, 5).map(([file]) => file)) {
  assert.match(read(rel), /\.json\(\)\.catch\(\(\) => \(\{ error: SERVICE_UNAVAILABLE \}\)\)/, `${rel} 建单时读不出 JSON 要当成官网不在`);
}
for (const file of fs.readdirSync(path.join(repo, 'dictionaries')).filter(name => name.endsWith('.json'))) {
  const dict = JSON.parse(read(`dictionaries/${file}`));
  const texts = { 'pricingPage.pro.checkout': dict.pricingPage?.pro?.checkout, purchase: dict.purchase, supportDialog: dict.supportDialog, pluginSubmitPage: dict.pluginSubmitPage, packSubmitPage: dict.packSubmitPage };
  for (const [section, labels] of Object.entries(texts)) assert.ok(labels?.serviceUnavailable, `dictionaries/${file} 缺 ${section}.serviceUnavailable`);
}
console.log('[6] 付款、投稿、注销都说「稍后再试」  OK');

// --- 7. 开发者中心：读资料、提交申请、令牌都不显示错误码 ------------------------
// 三处共用 load / request，错误在显示时统一翻译；读资料那条以前跳过了翻译。
const dashboard = read('app/[lang]/plugins/developer/DeveloperDashboard.tsx');
assert.ok(!/\.json\(\)/.test(dashboard), '开发者中心不许裸读 res.json()，要用 readApiJson');
assert.strictEqual((dashboard.match(/await readApiJson\(res\)/g) ?? []).length, 2, '开发者中心的 load 和 request 都要用 readApiJson');
assert.match(dashboard, /\{busy \? phase : errors\[message\] \|\| message\}/, '开发者中心显示错误时要换成当前语言');
assert.match(read('app/[lang]/plugins/developer/page.tsx'), /service_unavailable: dict\.authPage\.errors\.service_unavailable/, '开发者中心要拿到「稍后再试」的译文');
for (const file of fs.readdirSync(path.join(repo, 'dictionaries')).filter(name => name.endsWith('.json'))) {
  assert.ok(JSON.parse(read(`dictionaries/${file}`)).authPage?.errors?.[SERVICE_UNAVAILABLE], `dictionaries/${file} 缺 authPage.errors.${SERVICE_UNAVAILABLE}`);
}
console.log('[7] 开发者中心三处都说「稍后再试」  OK');

// --- 8. 后台：官网正在更新，不说成「没设口令」「尚未连接」 ----------------------
const { loadFailure, transportMessage } = await import('@/app/[lang]/admin/adminApi');
const copy = JSON.parse(read('dictionaries/zh.json')).adminSites;
const answer = (body: string, status: number) => new Response(body, { status });
const away = JSON.stringify({ error: SERVICE_UNAVAILABLE, message: 'The service is updating, please try again in a moment.' });
assert.strictEqual(await loadFailure(answer(away, 503), copy), copy.unavailable, '后台读数：官网正在更新');
assert.strictEqual(await loadFailure(answer('<html>503</html>', 503), copy), copy.unavailable, '后台读数：读不出 JSON 的 503');
assert.strictEqual(await loadFailure(answer('{}', 500), copy), copy.unavailable, '后台读数：500 照旧');
for (const error of ['relay_not_configured', 'ai_not_configured', 'not_configured']) {
  assert.strictEqual(await loadFailure(answer(JSON.stringify({ error }), 503), copy), copy.notConnected, `后台读数：${error} 仍说尚未连接`);
  assert.strictEqual(transportMessage({ status: 503, error }, copy), copy.notConnected, `后台面板：${error} 仍说尚未连接`);
}
assert.strictEqual(transportMessage({ status: 503, error: SERVICE_UNAVAILABLE }, copy), copy.unavailable, '后台面板：官网正在更新');
assert.strictEqual(transportMessage({ status: 503, error: 'http_503' }, copy), copy.unavailable, '后台面板：读不出 JSON 的 503');
assert.strictEqual(transportMessage({ status: 400, error: 'bad_request' }, copy), null, '后台面板：业务错误照旧交给面板');
for (const rel of ['useAdminData.ts', 'sections/GiftSection.tsx', 'sections/PricingSection.tsx', 'sections/AiSection.tsx', 'telemetry/TelemetryDashboard.tsx']) {
  const src = read(`app/[lang]/admin/${rel}`);
  assert.match(src, /await loadFailure\(res, copy\)/, `${rel} 读数失败要用 loadFailure`);
  assert.ok(!src.includes('copy.notConnected'), `${rel} 不许自己按状态码说「尚未连接」`);
}
const login = read('app/[lang]/admin/Login.tsx');
assert.match(login, /\.json\(\)\.catch\(\(\) => \(\{ error: SERVICE_UNAVAILABLE \}\)\)/, '后台登录：读不出 JSON 要当成官网不在');
assert.match(login, /error === SERVICE_UNAVAILABLE \? T\.login\.offline : res\.status === 503 \? T\.login\.off : res\.status === 429 \? tooMany : T\.login\.wrong/, '后台登录：先认官网不在，再说没设口令，试太多次单独说');
console.log('[8] 后台登录和读数分得清「正在更新」与「没配置」  OK');

console.log('verify-api-result: 全部通过');
