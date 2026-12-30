// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 验证码当场发不出去时的告警信与发送记录。阿里云、发信服务与时钟全部打桩：不发短信，不发真邮件。
 *
 * 必须在一个空目录里执行（data/ 会建在 cwd）：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-sms-alert.mts
 */
import fs from 'fs';
import assert from 'assert/strict';
import { mock } from 'node:test';

assert.ok(!fs.existsSync('package.json'), '必须在隔离目录运行');
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/users.json', '[]');
for (const [prefix, who] of [['AWD_SMS', 'ziyi'], ['AWD_SMS_GF', 'gongfu']]) {
  for (const key of ['ACCESS_KEY_ID', 'SIGN_NAME', 'TEMPLATE_CODE']) process.env[`${prefix}_${key}`] = who;
  process.env[`${prefix}_ACCESS_KEY_SECRET`] = `synthetic-secret-${who}`;
}
process.env.AWD_COST_ALERT_EMAIL = 'ops@example.invalid';

const HOUR = 60 * 60_000;
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
AbortSignal.timeout = ms => {
  const c = new AbortController();
  setTimeout(() => c.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms);
  return c.signal;
};
const turns = async (n: number) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const advance = async (ms: number) => { for (let t = 0; t < ms; t += 500) { mock.timers.tick(500); await turns(5); } };

// ---------- 阿里云的桩 ----------
/** 字符串是阿里云的错误码；函数可以返回任意响应或抛错。 */
type Answer = 'ok' | 'hang' | { code: string } | ((echo: string) => Response);
const sent: { who: string; phone: string; code: string }[] = [];
let answers: Record<string, Answer> = {};
let receipt: () => unknown = () => null;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
globalThis.fetch = (async (_url: string | URL, init: RequestInit) => {
  const params = new URLSearchParams(String(init.body));
  const who = params.get('AccessKeyId')!;
  if (params.get('Action') === 'QuerySendDetails') return json({ Code: 'OK', SmsSendDetailDTOs: { SmsSendDetailDTO: [receipt()] } });
  const phone = params.get('PhoneNumbers')!, { code } = JSON.parse(params.get('TemplateParam')!);
  sent.push({ who, phone, code });
  // 真实的网关会把请求参数写进答复（签名不对时整串都在）：号码、验证码、密钥都放进去，证明它们不外传
  const echo = `${phone} ${code} synthetic-secret-${who}`;
  const answer = answers[who] ?? 'ok';
  if (answer === 'ok') return json({ Code: 'OK', BizId: `biz-${who}` });
  if (answer === 'hang') return new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)));
  return typeof answer === 'function' ? answer(echo) : json({ Code: answer.code, Message: echo });
}) as typeof fetch;
const { fakeMail } = await import('./fake-mail.mjs');
const mail = await fakeMail();

const logs: string[] = [];
for (const level of ['warn', 'error'] as const) console[level] = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };

const { sendCode, verifyCode, SmsError, SCENE_SIGNIN, SCENE_BIND } = await import('@/lib/sms-auth');
const { getDb } = await import('@/lib/db');

let passed = 0;
const failures: string[] = [];
let n = 0;
const newPhone = () => `1380000${String(++n).padStart(4, '0')}`;
const send = (phone = newPhone()) => sendCode(SCENE_SIGNIN, phone, `10.0.${n >> 8}.${n & 255}`);
const who = () => sent.map(s => s.who);
const rows = () => getDb().prepare('SELECT channel, bizId, errCode, resent, resendResult FROM sms_dispatch ORDER BY id').all() as Record<string, unknown>[];
/** 信走真的本机连接，时钟是假的：按真实时间等到够数，再多转一会儿，看有没有多出来的。 */
const mails = async (count: number) => {
  for (const end = performance.now() + 5_000; mail.mails.length < count && performance.now() < end;) { mock.timers.tick(100); await turns(20); }
  await advance(1_000); await turns(300);
  assert.equal(mail.mails.length, count, `应有 ${count} 封告警信，实际 ${mail.mails.length} 封`);
  return mail.mails;
};
/** 每一项从新的一小时开始，桩和记录都清空；一项失败不挡后面的。结束时统一查有没有外传。 */
async function test(label: string, run: () => Promise<void>) {
  await advance(1_000); await turns(300);
  mock.timers.tick(2 * HOUR); await turns(300);
  sent.length = 0; logs.length = 0; mail.mails.length = 0; mail.replies.length = 0; answers = {}; receipt = () => ({ SendStatus: 3, ErrCode: 'DELIVERED' });
  getDb().exec('DELETE FROM sms_dispatch; DELETE FROM sms_send_log');
  fs.writeFileSync('data/sms-route.json', JSON.stringify({ gongfuPercent: 100, receiptTimeoutSec: 15 }));
  try {
    await run();
    const out = JSON.stringify([logs, mail.mails.map(m => [m.subject, m.text, m.html])]);
    for (const s of sent) for (const secret of [s.phone, s.code, 'synthetic-secret']) assert.ok(!out.includes(secret), `告警信或日志里出现了 ${secret === s.phone ? '手机号' : secret === s.code ? '验证码' : '密钥'}`);
    assert.deepEqual(mail.leaks, []);
    passed++; console.log('  ok -', label);
  } catch (e) {
    failures.push(label); console.log('  失败 -', label, '\n      ', (e as Error).message.split('\n').slice(0, 12).join('\n       '));
  }
}
const noMoney = { code: 'isv.AMOUNT_NOT_ENOUGH' }, stopped = { code: 'isv.OUT_OF_SERVICE' };

console.log('--- 公富当场没受理，改走资易 ---');
await test('公富拒绝一次：用户照常收到，发一封信，写明原因代码和次数', async () => {
  answers = { gongfu: noMoney };
  const phone = newPhone();
  await send(phone);
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
  assert.equal(verifyCode(SCENE_SIGNIN, phone, sent[1].code), phone);
  const [m] = await mails(1);
  assert.deepEqual(m.to, ['ops@example.invalid']);
  assert.match(m.subject, /第二账号/);
  assert.match(m.text, /原因代码：isv\.AMOUNT_NOT_ENOUGH\n/);
  assert.match(m.text, /最近一小时：1 次/);
});
await test('同一原因连续拒绝 5 次只发一封；过一小时再拒绝才发第二封，次数只算最近一小时', async () => {
  answers = { gongfu: noMoney };
  for (let i = 0; i < 5; i++) { await send(); await advance(10_000); }
  await mails(1);
  await advance(30 * 60_000);
  await send(); await send();
  await mails(1);
  await advance(31 * 60_000);
  await send();
  assert.match((await mails(2))[1].text, /最近一小时：3 次/);
});
await test('不同原因各发各的：拒绝、乱码、3 秒没反应、HTTP 错误、连不上', async () => {
  const cases: [Answer, string][] = [
    [noMoney, 'isv.AMOUNT_NOT_ENOUGH'], [echo => new Response(`<html>${echo}`), 'BAD_RESPONSE'], ['hang', 'TIMEOUT'],
    [echo => json({ Code: 'SignatureDoesNotMatch', Message: echo }, 400), 'HTTP_400 SignatureDoesNotMatch'],
    [echo => new Response(echo, { status: 502 }), 'HTTP_502'], [echo => { throw new TypeError(`fetch failed ${echo}`); }, 'UNREACHABLE'],
  ];
  for (const [answer] of cases) {
    answers = { gongfu: answer };
    const pending = send();
    if (answer === 'hang') await advance(3_000);
    await pending;
  }
  assert.deepEqual((await mails(cases.length)).map(m => m.text.match(/原因代码：(.*)/)?.[1]), cases.map(c => c[1]));
  assert.ok(rows().every(r => r.channel === 'gongfu' && r.resendResult === 'ok'));
});
await test('错误码那一栏里混进号码：信和日志里都不照抄', async () => {
  answers = { gongfu: echo => json({ Code: `isv.${echo.slice(0, 11)}`, Message: '' }) };
  await send();
  assert.match((await mails(1))[0].text, /原因代码：UNKNOWN_CODE/);
});

console.log('--- 两家都失败 ---');
await test('两家都拒绝：用户看到报错，只发一封，两个原因都写；再来几次不多发', async () => {
  answers = { gongfu: noMoney, ziyi: stopped };
  for (let i = 0; i < 4; i++) await assert.rejects(send(), SmsError);
  const [m] = await mails(1);
  assert.match(m.subject, /两家/);
  assert.match(m.text, /原因代码：第二账号 isv\.AMOUNT_NOT_ENOUGH，原账号 isv\.OUT_OF_SERVICE\n/);
  assert.deepEqual(rows().map(r => r.resendResult), Array(4).fill('failed'));
});
await test('公富拒绝的信刚发过，也不挡两家都失败的信', async () => {
  answers = { gongfu: noMoney };
  await send();
  await mails(1);
  answers = { gongfu: noMoney, ziyi: noMoney };
  await assert.rejects(send(), SmsError);
  assert.match((await mails(2))[1].subject, /两家/);
});
await test('公富受理后没送达、资易补发又被拒：信里也有原因代码和次数，一小时一封', async () => {
  answers = { ziyi: stopped };
  receipt = () => ({ SendStatus: 2, ErrCode: 'NO_ROUTE' });
  for (let i = 0; i < 2; i++) { await send(); await advance(4_000); }
  const [m] = await mails(1);
  assert.match(m.text, /原因代码：第二账号 NO_ROUTE，原账号 isv\.OUT_OF_SERVICE\n/);
  assert.match(m.text, /最近一小时：1 次/);
});

console.log('--- 发信本身失败 ---');
for (const reply of ['no', 'down', 'busy'] as const) {
  await test(`发信服务${{ no: '拒收', down: '断开', busy: '一直说太快' }[reply]}：验证码照常收到、能验过`, async () => {
    mail.replies.push(...Array(3).fill(reply));
    answers = { gongfu: noMoney };
    const phone = newPhone(), start = Date.now();
    await send(phone);
    assert.equal(Date.now(), start, '用户不用等发信');
    assert.equal(verifyCode(SCENE_SIGNIN, phone, sent[1].code), phone);
    const tries = reply === 'busy' ? 3 : 1;
    for (const end = performance.now() + 5_000; mail.replies.length > 3 - tries && performance.now() < end;) { mock.timers.tick(500); await turns(50); }
    assert.equal(mail.replies.length, 3 - tries, '确实试过发信');
    mail.replies.length = 0;
    await mails(0);
    assert.ok(logs.some(l => l.includes('[mail] not sent')));
  });
}
await test('没填告警收件人：不发信，验证码照常收到', async () => {
  const to = process.env.AWD_COST_ALERT_EMAIL;
  delete process.env.AWD_COST_ALERT_EMAIL;
  answers = { gongfu: noMoney };
  try { await send(); await mails(0); } finally { process.env.AWD_COST_ALERT_EMAIL = to; }
  assert.deepEqual(who(), ['gongfu', 'ziyi']);
});

console.log('--- 直接走资易的记录 ---');
await test('10 分钟内再次要码直接走资易：成功、失败都有记录，失败写原因代码', async () => {
  const phone = newPhone();
  await send(phone);
  await advance(61_000);
  await send(phone);
  await advance(61_000);
  answers = { ziyi: stopped };
  await assert.rejects(send(phone), SmsError);
  assert.deepEqual(who(), ['gongfu', 'ziyi', 'ziyi']);
  assert.deepEqual(rows().slice(1), [
    { channel: 'ziyi', bizId: 'biz-ziyi', errCode: null, resent: 0, resendResult: null },
    { channel: 'ziyi', bizId: null, errCode: 'isv.OUT_OF_SERVICE', resent: 0, resendResult: null },
  ]);
});
await test('统计时分得开：直接走资易是 channel=ziyi，公富改走资易是 channel=gongfu 且 resent=1', async () => {
  answers = { gongfu: noMoney };
  const phone = newPhone();
  await send(phone);
  await advance(61_000);
  await send(phone);
  await sendCode(SCENE_BIND, phone);
  assert.deepEqual(rows().map(r => [r.channel, r.resent, r.resendResult]), [['gongfu', 1, 'ok'], ['ziyi', 0, null], ['gongfu', 1, 'ok']]);
});

console.log(`\n${failures.length ? `失败 ${failures.length} 项，` : '全部'}通过：${passed} 项`);
process.exit(failures.length ? 1 : 0);
