// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 验证码「公富先发、资易补发」自测。阿里云与时钟全部打桩：不发短信、不真等 15 秒。
 *
 * 必须在一个空目录里执行（data/ 会建在 cwd）：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-sms-fallback.mts
 */
import fs from 'fs';
import assert from 'assert/strict';
import { mock } from 'node:test';

assert.ok(!fs.existsSync('package.json'), '必须在隔离目录运行');
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');
for (const [prefix, who] of [['AWD_SMS', 'ziyi'], ['AWD_SMS_GF', 'gongfu']]) {
  for (const key of ['ACCESS_KEY_ID', 'ACCESS_KEY_SECRET', 'SIGN_NAME', 'TEMPLATE_CODE']) process.env[`${prefix}_${key}`] = who;
}
process.env.AWD_COST_ALERT_EMAIL = 'ops@example.invalid';

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
AbortSignal.timeout = ms => {
  const c = new AbortController();
  setTimeout(() => c.abort(new Error('timeout')), ms);
  return c.signal;
};
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
const advance = async (ms: number) => { for (let t = 0; t < ms; t += 500) { mock.timers.tick(500); await settle(); } };

// ---------- 阿里云的桩 ----------
type Answer = 'ok' | 'refuse' | 'hang' | 'garbage';
const sent: { who: string; phone: string; code: string }[] = [];
const queries: { at: number; params: URLSearchParams }[] = [];
let answers: Record<string, Answer> = {};
let receipt: () => unknown = () => null;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
globalThis.fetch = (async (url: string | URL, init: RequestInit) => {
  assert.equal(String(url), 'https://dysmsapi.aliyuncs.com/');
  const params = new URLSearchParams(String(init.body));
  const who = params.get('AccessKeyId')!;
  if (params.get('Action') === 'QuerySendDetails') {
    assert.equal(who, 'gongfu');
    queries.push({ at: Date.now(), params });
    const r = receipt();
    if (r instanceof Response) return r;
    return json({ Code: 'OK', SmsSendDetailDTOs: { SmsSendDetailDTO: r ? [r] : [] } });
  }
  assert.equal(params.get('SignName'), who);
  assert.equal(params.get('TemplateCode'), who);
  sent.push({ who, phone: params.get('PhoneNumbers')!, code: JSON.parse(params.get('TemplateParam')!).code });
  const answer = answers[who] ?? 'ok';
  if (answer === 'hang') return new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)));
  if (answer === 'garbage') return new Response('<html>', { status: 200 });
  return json(answer === 'ok' ? { Code: 'OK', BizId: `biz-${who}-${sent.length}` } : { Code: 'isv.AMOUNT_NOT_ENOUGH', Message: 'no' });
}) as typeof fetch;
// 告警信：国内站走本机假 SMTP，国际站拦下 Resend 请求（scripts/fake-mail.mts）。
const { fakeMail } = await import('./fake-mail.mjs');
const mail = await fakeMail();

const logs: string[] = [];
for (const level of ['warn', 'error'] as const) console[level] = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };

const { sendCode, verifyCode, SmsError, SCENE_SIGNIN, SCENE_BIND } = await import('@/lib/sms-auth');
const { carrierOf, readSmsRoute } = await import('@/lib/sms-route');
const { getDb } = await import('@/lib/db');

let passed = 0;
const ok = (label: string) => { passed++; console.log('  ok -', label); };
let n = 0;
/** 每一项用一个新号码、干净的桩。 */
function fresh(): string {
  sent.length = 0; queries.length = 0; logs.length = 0; mail.mails.length = 0; answers = {}; receipt = () => null;
  getDb().exec('DELETE FROM sms_dispatch');
  return `1380000${String(++n).padStart(4, '0')}`;
}
const route = (value: unknown) => fs.writeFileSync('data/sms-route.json', typeof value === 'string' ? value : JSON.stringify(value));
const who = () => sent.map(s => s.who);
const logged = (phone: string) => (getDb().prepare('SELECT COUNT(*) AS n FROM sms_send_log WHERE phone = ?').get(phone) as { n: number }).n;
const rows = () => getDb().prepare('SELECT * FROM sms_dispatch ORDER BY id').all() as Record<string, unknown>[];
const attempts = (phone: string) => (getDb().prepare('SELECT attempts FROM sms_code WHERE phone = ?').get(phone) as { attempts: number }).attempts;

// ---------- 1. 开关 ----------
console.log('--- 开关 ---');
for (const [label, value] of [['文件不存在', null], ['文件写坏', '{"gongfuPercent":100'], ['内容是 null', 'null'], ['百分比是字符串', { gongfuPercent: '100' }], ['百分比超界', { gongfuPercent: 101 }], ['百分比是 0', { gongfuPercent: 0 }]] as const) {
  const phone = fresh();
  if (value !== null) route(value);
  await sendCode(SCENE_SIGNIN, phone);
  await advance(20_000);
  assert.deepEqual(who(), ['ziyi']);
  assert.deepEqual([queries.length, rows().length], [0, 0]);
  ok(`${label}：只走资易，不查回执，不写记录`);
}
{
  const phone = fresh();
  route({ gongfuPercent: 100 });
  assert.deepEqual(readSmsRoute(), { gongfuPercent: 100, receiptTimeoutMs: 15_000 });
  for (const bad of [0, -1, 60, '15', null]) { route({ gongfuPercent: 100, receiptTimeoutSec: bad }); assert.equal(readSmsRoute().receiptTimeoutMs, 15_000); }
  route({ gongfuPercent: 100, receiptTimeoutSec: 15 });
  await sendCode(SCENE_SIGNIN, phone);
  assert.deepEqual(who(), ['gongfu']);
  await advance(20_000);
  ok('改成 100 不用重启就生效；等回执的秒数缺失或不合理按 15');
}
{
  route({ gongfuPercent: 30 });
  const random = Math.random;
  try {
    for (const [value, expected] of [[0.299, 'gongfu'], [0.3, 'ziyi']] as const) {
      const phone = fresh();
      Math.random = () => value;
      receipt = () => ({ SendStatus: 3, ErrCode: 'DELIVERED' });
      await sendCode(SCENE_SIGNIN, phone);
      await advance(5_000);
      assert.deepEqual(who(), [expected]);
      assert.equal(rows()[0].channel, expected);
    }
  } finally { Math.random = random; }
  route({ gongfuPercent: 100, receiptTimeoutSec: 15 });
  ok('按百分比分流');
}
{
  const phone = fresh(), key = process.env.AWD_SMS_GF_SIGN_NAME;
  delete process.env.AWD_SMS_GF_SIGN_NAME;
  await sendCode(SCENE_SIGNIN, phone);
  process.env.AWD_SMS_GF_SIGN_NAME = key;
  assert.deepEqual(who(), ['ziyi']);
  ok('公富账号没配齐：走资易');
}

// ---------- 2. 回执 ----------
console.log('--- 回执 ---');
{
  const phone = fresh(), start = Date.now();
  receipt = () => (Date.now() - start >= 9_000 ? { SendStatus: 3, ErrCode: 'DELIVERED' } : { SendStatus: 1 });
  await sendCode(SCENE_SIGNIN, phone);
  assert.equal(Date.now(), start);
  await advance(30_000);
  assert.deepEqual(who(), ['gongfu']);
  assert.deepEqual(queries.map(q => q.at - start), [3_000, 5_000, 7_000, 9_000]);
  const q = queries[0].params;
  assert.deepEqual([q.get('BizId'), q.get('PhoneNumber'), q.get('SendDate')], ['biz-gongfu-1', phone, new Date(start + 8 * 3_600_000).toISOString().slice(0, 10).replaceAll('-', '')]);
  const { id, sentAt, ...row } = rows()[0];
  assert.deepEqual(row, { scene: 'signin', carrier: 'mobile', channel: 'gongfu', bizId: 'biz-gongfu-1', receiptStatus: 'delivered', errCode: 'DELIVERED', receiptMs: 9_000, resent: 0, resendResult: null });
  assert.equal(verifyCode(SCENE_SIGNIN, phone, sent[0].code), phone);
  ok('送达：用户不用等，第 3 秒起每 2 秒查一次，不补发');
}
{
  const phone = fresh(), start = Date.now();
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  await sendCode(SCENE_SIGNIN, phone);
  await advance(3_000);
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
  assert.equal(sent[0].code, sent[1].code);
  assert.equal(sent[1].phone, phone);
  await advance(30_000);
  assert.equal(sent.length, 2);
  const row = rows()[0];
  assert.deepEqual([row.receiptStatus, row.errCode, row.resent, row.resendResult, rows().length], ['failed', 'NO_ROUTE', 1, 'ok', 1]);
  assert.equal(logged(phone), 1);
  assert.equal((getDb().prepare('SELECT expiresAt FROM sms_code WHERE phone = ?').get(phone) as { expiresAt: number }).expiresAt, start + 5 * 60_000);
  assert.equal(verifyCode(SCENE_SIGNIN, phone, sent[1].code), phone);
  ok('回执失败：马上用同一个码补发一次，有效期不延长，次数只计一次');
}
for (const [label, answer] of [
  ['一直没有回执', () => null], ['一直是发送中', () => ({ SendStatus: 1 })],
  ['查询被拒', () => json({ Code: 'isv.BUSINESS_LIMIT_CONTROL' })], ['查询返回 500', () => new Response('x', { status: 500 })],
  ['查询返回乱码', () => new Response('{"PhoneNum":"13800009999', { status: 200 })],
] as const) {
  const phone = fresh();
  receipt = answer;
  await sendCode(SCENE_SIGNIN, phone);
  await advance(14_500);
  assert.deepEqual(who(), ['gongfu']);
  await advance(500);
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
  assert.equal(sent[0].code, sent[1].code);
  assert.deepEqual([queries.length, rows()[0].receiptStatus, logged(phone)], [7, 'timeout', 1]);
  assert.ok(!logs.join().includes('1380000'), '日志里不能有手机号');
  ok(`${label}：到第 15 秒补发`);
}
{
  const phone = fresh();
  const stubbed = globalThis.fetch;
  globalThis.fetch = ((url: string, init: RequestInit) => String(init.body).includes('QuerySendDetails')
    ? new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))) : stubbed(url, init)) as typeof fetch;
  await sendCode(SCENE_SIGNIN, phone);
  await advance(17_000);
  globalThis.fetch = stubbed;
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
  ok('查询一直挂起：也不会拖过第 16 秒左右');
}

// ---------- 3. 公富接口没受理 ----------
console.log('--- 当场改走资易 ---');
for (const answer of ['refuse', 'garbage', 'hang'] as const) {
  const phone = fresh(), start = Date.now();
  answers = { gongfu: answer };
  const pending = sendCode(SCENE_SIGNIN, phone);
  if (answer === 'hang') await advance(3_000);
  await pending;
  assert.equal(Date.now() - start, answer === 'hang' ? 3_000 : 0);
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
  assert.equal(sent[0].code, sent[1].code);
  await advance(20_000);
  assert.deepEqual([sent.length, queries.length, logged(phone), rows().length, rows()[0].resendResult], [2, 0, 1, 1, 'ok']);
  assert.equal(verifyCode(SCENE_SIGNIN, phone, sent[1].code), phone);
  ok(`公富${{ refuse: '拒绝', garbage: '返回乱码', hang: ' 3 秒没反应' }[answer]}：同一个请求里改走资易，不再补发`);
}
{
  const phone = fresh();
  answers = { gongfu: 'refuse', ziyi: 'refuse' };
  await assert.rejects(sendCode(SCENE_SIGNIN, phone), SmsError);
  assert.equal(logged(phone), 0);
  assert.equal(getDb().prepare('SELECT 1 FROM sms_code WHERE phone = ?').get(phone), undefined);
  assert.equal(rows()[0].resendResult, 'failed');
  ok('两个账号都拒绝：报错，不占次数，不留验证码');
}

// ---------- 4. 不需要补发 ----------
console.log('--- 不补发 ---');
{
  const phone = fresh();
  await sendCode(SCENE_SIGNIN, phone);
  await advance(6_000);
  verifyCode(SCENE_SIGNIN, phone, sent[0].code);
  await advance(30_000);
  assert.deepEqual([who(), rows()[0].resent], [['gongfu'], 0]);
  ok('已经验过：不补发');
}
{
  const phone = fresh();
  await sendCode(SCENE_SIGNIN, phone);
  getDb().prepare("UPDATE sms_code SET codeHash = 'newer' WHERE phone = ?").run(phone);
  await advance(30_000);
  assert.deepEqual(who(), ['gongfu']);
  ok('已换成新码：不补发旧码');
}

// ---------- 5. 限次与验错次数 ----------
console.log('--- 次数 ---');
{
  const phone = fresh();
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  await sendCode(SCENE_SIGNIN, phone);
  const wrong = () => assert.throws(() => verifyCode(SCENE_SIGNIN, phone, sent[0].code === '000000' ? '111111' : '000000'), SmsError);
  wrong(); wrong();
  assert.equal(attempts(phone), 2);
  await advance(3_000);
  assert.deepEqual([who(), attempts(phone)], [['gongfu', 'ziyi'], 2]);
  wrong(); wrong(); wrong();
  assert.throws(() => verifyCode(SCENE_SIGNIN, phone, sent[0].code), SmsError);
  ok('补发不清零验错次数：合计错 5 次就作废');
}
{
  const phone = fresh();
  await sendCode(SCENE_SIGNIN, phone);
  for (let i = 0; i < 5; i++) assert.throws(() => verifyCode(SCENE_SIGNIN, phone, 'x'), SmsError);
  await advance(30_000);
  assert.deepEqual(who(), ['gongfu']);
  ok('已经错满 5 次：码已作废，不补发');
}
{
  const phone = fresh();
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  await sendCode(SCENE_SIGNIN, phone);
  await advance(59_000);
  await assert.rejects(sendCode(SCENE_SIGNIN, phone), SmsError);
  await advance(1_500);
  await sendCode(SCENE_SIGNIN, phone);
  assert.deepEqual(who(), ['gongfu', 'ziyi', 'ziyi']);
  assert.notEqual(sent[2].code, sent[0].code);
  assert.deepEqual(rows().map(r => r.channel), ['gongfu', 'ziyi']);
  ok('冷却仍从第一次算 60 秒；10 分钟内再次要码直接走资易');
  await sendCode(SCENE_BIND, phone);
  assert.equal(who().at(-1), 'gongfu');
  ok('别的场景不受影响');
  await advance(10 * 60_000 + 500);
  await sendCode(SCENE_SIGNIN, phone);
  assert.equal(who().at(-1), 'gongfu');
  ok('过了 10 分钟又从公富开始');
  await advance(20_000);
}
{
  const phone = fresh();
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  let accepted = 0;
  for (let i = 0; i < 12; i++) {
    await sendCode(SCENE_SIGNIN, phone, `10.0.0.${i}`).then(() => { accepted++; }, () => {});
    await advance(11 * 60_000);
  }
  assert.equal(accepted, 10);
  assert.equal(sent.length, 20);
  assert.equal(logged(phone), 10);
  ok('每次都补发，单号一天仍是 10 次');
  const ip = '10.9.9.9';
  let byIp = 0;
  for (let i = 0; i < 7; i++) await sendCode(SCENE_SIGNIN, `1390000000${i}`, ip).then(() => { byIp++; }, () => {});
  assert.equal(byIp, 5);
  ok('单个来源的上限不变');
  await advance(20_000);
  getDb().exec('DELETE FROM sms_send_log');
  process.env.AWD_CODE_SEND_DAILY_CAP = '3';
  let total = 0;
  for (let i = 0; i < 5; i++) {
    await sendCode(SCENE_SIGNIN, `1390000001${i}`, `10.8.0.${i}`).then(() => { total++; }, () => {});
    await advance(5_000);
  }
  delete process.env.AWD_CODE_SEND_DAILY_CAP;
  assert.equal(total, 3);
  ok('全站上限不变：补发不占名额');
}

// ---------- 发之前占名额、失败退回（#294），在公富先发时照旧 ----------
console.log('--- 占名额与退回 ---');
/** 同时发出多个请求，返回成功的个数。 */
const together = async (jobs: Promise<void>[]) => (await Promise.allSettled(jobs)).filter(r => r.status === 'fulfilled').length;
{
  getDb().exec('DELETE FROM sms_send_log');
  const phone = fresh();
  assert.equal(await together(Array.from({ length: 40 }, (_, i) => sendCode(SCENE_SIGNIN, phone, `10.1.1.${i}`))), 1);
  assert.deepEqual([who(), logged(phone)], [['gongfu'], 1]);

  const ip = '10.2.2.2', failing = fresh();
  answers = { gongfu: 'refuse', ziyi: 'refuse' };
  for (let i = 0; i < 7; i++) await assert.rejects(sendCode(SCENE_SIGNIN, failing, ip), /短信发送失败/);
  assert.equal(logged(failing), 0);
  answers = {};
  await sendCode(SCENE_SIGNIN, failing, ip);
  assert.deepEqual([who().at(-1), logged(failing)], ['gongfu', 1]);
  await advance(20_000);
  ok('公富先发时：同时要 40 次只发一条；两个账号都失败 7 次全部退回，马上可以重试');
}
{
  getDb().exec('DELETE FROM sms_send_log');
  fresh();
  answers = { gongfu: 'refuse' };
  const ip = '10.3.3.3', phones = Array.from({ length: 7 }, (_, i) => `1370000000${i}`);
  assert.equal(await together(phones.map(p => sendCode(SCENE_SIGNIN, p, ip))), 5);
  assert.deepEqual([who().filter(w => w === 'gongfu').length, who().filter(w => w === 'ziyi').length], [5, 5]);
  assert.deepEqual(phones.map(logged), [1, 1, 1, 1, 1, 0, 0]);
  await advance(20_000);
  assert.equal(sent.length, 10);
  ok('公富失败改走资易：每次只计一次，同一来源仍能要满 5 次');
}

// ---------- 6. 补发也失败 ----------
console.log('--- 告警与记录 ---');
{
  const phone = fresh();
  answers = { ziyi: 'refuse' };
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  await sendCode(SCENE_SIGNIN, phone);
  await advance(5_000);
  await sendCode(SCENE_BIND, phone);
  await advance(5_000);
  assert.deepEqual(rows().map(r => r.resendResult), ['failed', 'failed']);
  assert.equal(logs.filter(l => l.includes('资易补发失败')).length, 2);
  // 国内站的信走真的本机连接，时钟是假的：按真实时间最多等 5 秒让它到。
  for (const end = performance.now() + 5000; mail.mails.length < 1 && performance.now() < end;) await new Promise(r => setImmediate(r));
  assert.equal(mail.mails.length, 1);
  assert.deepEqual(mail.leaks, []);
  assert.ok(!logs.join().includes(phone));
  ok('资易补发也失败：每次写错误日志，一小时只发一封信');
}
{
  const phone = fresh();
  getDb().exec('ALTER TABLE sms_dispatch RENAME TO hidden');
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  await sendCode(SCENE_SIGNIN, phone);
  await advance(5_000);
  getDb().exec('ALTER TABLE hidden RENAME TO sms_dispatch');
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
  ok('记录写不进去：发码和补发照常');
}
{
  const columns = (getDb().prepare('PRAGMA table_info(sms_dispatch)').all() as { name: string }[]).map(c => c.name);
  assert.ok(!columns.some(c => /phone|code$/i.test(c) && c !== 'errCode'), columns.join());
  for (const [prefix, carrier] of [['134', 'mobile'], ['159', 'mobile'], ['1705', 'mobile'], ['198', 'mobile'], ['130', 'unicom'], ['166', 'unicom'], ['1709', 'unicom'], ['1349', 'telecom'], ['133', 'telecom'], ['189', 'telecom'], ['1700', 'telecom'], ['192', 'other']] as const) {
    assert.equal(carrierOf(prefix.padEnd(11, '0')), carrier, prefix);
  }
  ok('记录表没有手机号和验证码；运营商按号段判断');
}
console.log(`\n全部通过：${passed} 项`);
