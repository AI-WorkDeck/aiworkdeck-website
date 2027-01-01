/**
 * 邮箱验证码登录自测（国际站）。
 *
 * 覆盖四块：地址规范化、验证码存储的策略边界、邮箱账号的建/命中/证实、站点闸门。
 * 与 `verify-sms.mts` 是同一套骨架——两边的策略只要漂了，一眼能看出来漂在哪一条。
 *
 * 必须在一个空目录里执行（data/awd.db 会建在 cwd，与真实数据隔离）：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-mail.mts
 */
import fs from 'fs';
import path from 'path';
import assert from 'assert';

process.env.AWD_KEY_ENCRYPTION_SECRET ||= 'synthetic-test-secret'; // 注销要用它登记旧用户名
const cwd = process.cwd();
console.log('isolated cwd =', cwd);
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), '必须在隔离目录运行');
fs.mkdirSync(path.join(cwd, 'data'), { recursive: true });
fs.writeFileSync(path.join(cwd, 'data', 'users.json'), '[]');

const {
  normalizeEmail, maskEmail, verifyCode, mailEnabled, MailError,
  MAIL_MAX_ATTEMPTS, SCENE_SIGNIN,
} = await import('@/lib/mail-auth');

let passed = 0;
function ok(label: string) { passed++; console.log('  ok -', label); }
function throws(fn: () => unknown, label: string) {
  assert.throws(fn, (e: unknown) => e instanceof MailError, label);
  ok(label);
}

// ---------- 1. 地址规范化 ----------
console.log('--- 地址规范化 ---');
assert.strictEqual(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
ok('去空格并转小写（否则同一地址会变成两个账号）');
// 校验必须与 lib/users.ts createUser 的那条同样宽松：收紧只会误伤合法地址
assert.strictEqual(normalizeEmail('user+tag@sub.example.co.uk'), 'user+tag@sub.example.co.uk');
assert.strictEqual(normalizeEmail('a-b_c@my-domain.io'), 'a-b_c@my-domain.io');
assert.strictEqual(normalizeEmail('a@b.c.'), 'a@b.c.');
assert.strictEqual(normalizeEmail('a@b..'), 'a@b..');
for (const domain of ['b.c', '.b', 'b.', 'b..', '..b', '.', '..', '...', 'a.b.c.', 'a b.c']) {
  const value = `a@${domain}`;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) assert.strictEqual(normalizeEmail(value), value);
  else assert.throws(() => normalizeEmail(value), MailError);
}
ok('放行带 +tag / 连字符 / 多级域名的合法地址');
throws(() => normalizeEmail('not-an-email'), '缺 @ 应拒绝');
throws(() => normalizeEmail('a@b'), '缺顶级域应拒绝');
throws(() => normalizeEmail('a b@c.com'), '含空格应拒绝');
throws(() => normalizeEmail(''), '空应拒绝');
throws(() => normalizeEmail(null), 'null 应拒绝');
throws(() => normalizeEmail('x'.repeat(250) + '@example.com'), '超过 254 字符应拒绝');

throws(() => normalizeEmail('a@' + '.'.repeat(100000) + '!'), '超长域名应快速拒绝');
assert.strictEqual(maskEmail('alice@example.com'), 'a****@example.com');
assert.strictEqual(maskEmail('a@example.com'), 'a*@example.com');
assert.strictEqual(maskEmail('nope'), '');
ok('打码只留本地部分首字符');

// ---------- 2. 验证码存储 ----------
console.log('--- 验证码存储 ---');
assert.strictEqual(mailEnabled(), false, '未配 AWD_MAIL_* 时必须报未启用');
ok('未配密钥即未启用（上线中间态不会静默变成谁都进不来）');

// 直接驱动存储层：把「已发出去的码」注入库里，绕开真实发信
const { getDb } = await import('@/lib/db');
const crypto = await import('crypto');
const EMAIL = 'alice@example.com';
function seedCode(code: string, expiresInMs = 15 * 60 * 1000, email = EMAIL) {
  const hash = crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');
  getDb().prepare(
    `INSERT INTO mail_code (scene, email, codeHash, expiresAt, attempts) VALUES (?,?,?,?,0)
     ON CONFLICT(scene, email) DO UPDATE SET codeHash=excluded.codeHash, expiresAt=excluded.expiresAt, attempts=0`
  ).run(SCENE_SIGNIN, email, hash, Date.now() + expiresInMs);
}

seedCode('123456');
assert.strictEqual(verifyCode(SCENE_SIGNIN, '  Alice@Example.COM ', '123456'), EMAIL);
ok('正确验证码通过，且大小写/空格不同的写法能对上同一枚码');

throws(() => verifyCode(SCENE_SIGNIN, EMAIL, '123456'), '核销后重放必须失败（一次性）');

// 错码与过期必须一字不差，否则等于告诉攻击者哪一步猜对了
let wrongMsg = '', expiredMsg = '', neverMsg = '';
seedCode('111111');
try { verifyCode(SCENE_SIGNIN, EMAIL, '999999'); } catch (e) { wrongMsg = (e as Error).message; }
seedCode('222222', -1000);
try { verifyCode(SCENE_SIGNIN, EMAIL, '222222'); } catch (e) { expiredMsg = (e as Error).message; }
try { verifyCode(SCENE_SIGNIN, 'nobody@example.com', '222222'); } catch (e) { neverMsg = (e as Error).message; }
assert.strictEqual(wrongMsg, expiredMsg, '错码与过期的文案必须一致');
assert.strictEqual(wrongMsg, neverMsg, '「从没发过码的地址」也必须同一句话');
ok('错码 / 过期 / 从没发过码，三者同一句话');

seedCode('333333');
for (let i = 0; i < MAIL_MAX_ATTEMPTS; i++) {
  try { verifyCode(SCENE_SIGNIN, EMAIL, '000000'); } catch { /* 预期 */ }
}
throws(() => verifyCode(SCENE_SIGNIN, EMAIL, '333333'), `错 ${MAIL_MAX_ATTEMPTS} 次后正确码也应失效`);

// 输错一次后再输对，同一枚码仍然有效
seedCode('336699');
throws(() => verifyCode(SCENE_SIGNIN, EMAIL, '000000'), '先输错一次');
assert.strictEqual(verifyCode(SCENE_SIGNIN, EMAIL, '336699'), EMAIL, '输错一次后正确码应仍可通过');
ok('输错一次后再输对，正确码仍然通过');

// 场景隔离：signin 的码不能拿去核销别的场景（将来加 bind 场景时这条就是闸）
seedCode('444444');
throws(() => verifyCode('bind', EMAIL, '444444'), '跨场景核销必须失败');

// 红线：任何对外文案都不许把发信网关的内部信息带出去
seedCode('555555');
try { verifyCode(SCENE_SIGNIN, EMAIL, 'bad'); } catch (e) {
  const m = (e as Error).message;
  assert.ok(!/resend|api_key|bearer|re_[a-z0-9]/i.test(m), `对外文案不得含网关内部信息: ${m}`);
}
ok('对外文案不含网关内部信息');

// ---------- 3. 邮箱账号 ----------
console.log('--- 邮箱账号 ---');
const users = await import('@/lib/users');

const fresh = users.findOrCreateByEmail('new@example.com');
assert.strictEqual(fresh.created, true, '首次应建号');
assert.ok(/^u[a-z0-9]+$/.test(fresh.user.username), `合成用户名格式: ${fresh.user.username}`);
assert.strictEqual(fresh.user.passwordHash, '', '验证码建出来的账号无口令');
assert.ok(fresh.user.emailVerifiedAt, '新建账号的邮箱从第一天起就是证实过的');
ok('首次登录建号，用户名合成、无口令、已证实');

const again = users.findOrCreateByEmail('new@example.com');
assert.strictEqual(again.created, false, '再次应命中同一账号');
assert.strictEqual(again.user.id, fresh.user.id);
assert.strictEqual(again.user.emailVerifiedAt, fresh.user.emailVerifiedAt, '不得覆盖首次证实时点');
ok('同地址再次登录命中同一账号，首次证实时点不被覆盖');

// **本次改动的核心**：存量口令账号的邮箱此前从没被验证过，走一次验证码登录就该被证实。
const legacy = await users.createUser({
  username: 'legacy', email: 'legacy@example.com', password: 'pw12345678', displayName: 'L',
});
assert.ok(legacy.user, '存量账号应建出来');
assert.strictEqual(legacy.user!.emailVerifiedAt, undefined, '口令注册不证实邮箱——这正是要补的缺口');
const upgraded = users.findOrCreateByEmail('legacy@example.com');
assert.strictEqual(upgraded.created, false, '存量账号不该被重复建号');
assert.strictEqual(upgraded.user.id, legacy.user!.id);
assert.ok(upgraded.user.emailVerifiedAt, '存量账号走完验证码后必须被标记为已证实');
assert.strictEqual(users.findUserById(legacy.user!.id)?.emailVerifiedAt, upgraded.user.emailVerifiedAt, '证实时点必须落盘');
ok('存量账号首次验证码登录即证实邮箱，且落盘');

// 注销必须释放地址，否则本人再也无法用同一个邮箱重新注册
users.markUserDeleted(legacy.user!.id, 'Deleted user');
assert.strictEqual(users.findUserByAccount('legacy@example.com'), undefined, '墓碑行不得被查到');
assert.strictEqual(users.findUserById(legacy.user!.id)?.emailVerifiedAt, undefined, '墓碑行不得留着「已证实」');
const reclaimed = users.findOrCreateByEmail('legacy@example.com');
assert.strictEqual(reclaimed.created, true, '注销后同地址应能重新注册');
assert.notStrictEqual(reclaimed.user.id, legacy.user!.id);
ok('注销释放邮箱并清掉证实时点，同地址可重新注册');

// ---------- 4. 站点闸门 ----------
// CI 会用 NEXT_PUBLIC_AWD_SITE=cn 与 =intl 各跑一遍，写死一边的期望会让另一遍必红。
console.log('--- 站点闸门 ---');
const { emailIsAccount } = await import('@/lib/mail-policy');
const { phoneIsAccount } = await import('@/lib/phone-policy');
const { SITE_ID } = await import('@/lib/site-config');
console.log('  site =', SITE_ID);

// 两条闸恒互斥：都真或都假都说明站点分叉写坏了，那会让某个站没有任何登录入口
assert.notStrictEqual(emailIsAccount(), phoneIsAccount(), '账号本体必须恰好是手机号或邮箱之一');
ok('账号本体二选一（不会出现某个站两条路都没有）');

if (SITE_ID === 'intl') {
  assert.strictEqual(emailIsAccount(), true, 'intl 的账号本体是邮箱');
  ok('intl：邮箱是账号本体');
} else {
  assert.strictEqual(emailIsAccount(), false, 'cn 的账号本体是手机号，不是邮箱');
  ok('cn：邮箱不是账号本体');
}

// ---------- 5. exchange-key 必须接受 {email, code} ----------
// 这条是 2026-08-18 补的一个**已经上线的洞**：邮箱验证码注册出来的账号 passwordHash
// 是空串，而口令注册已随之关闭。exchange-key 少了这条凭据形状，新 intl 用户在官网
// 注册完就再也连不上桌面端——口令那条路对他无效。
console.log('--- exchange-key 的凭据形状 ---');
{
  const src = fs.readFileSync(new URL('../app/api/auth/exchange-key/route.ts', import.meta.url), 'utf8');
  assert.ok(/body\.email/.test(src), 'exchange-key 必须读 email');
  assert.ok(/verifyFirstContact/.test(src), 'exchange-key 必须转入邮箱首次验证/建密流程');
  ok('exchange-key 接受 {email, code}（否则 intl 验证码账号连不上桌面端）');
}

// ---------- 6. 发信通道：国内站只走阿里云，国际站只走 Resend ----------
console.log('--- 发信通道 ---');
{
  const { fakeMail, MAIL_ENV, MAIL_SECRET, ECHO, cn } = await import('./fake-mail.mjs');
  const { deliver, mailConfigured, setSmtpTargetForTests } = await import('@/lib/mail-transport');
  const { sendCode, SCENE_PASSWORD_RESET } = await import('@/lib/mail-auth');
  const { sendNotifyMail, notifyMailEnabled } = await import('@/lib/mail-notify');
  const { mailMaintainer } = await import('@/lib/cost-ledger');
  const { notifySubmissionReviewed } = await import('@/lib/review-notify');
  const service = await fakeMail();
  const lines: string[] = [], real = { warn: console.warn, error: console.error, log: console.log };
  const quiet = async <T,>(run: () => Promise<T>): Promise<T> => { lines.length = 0; console.warn = console.error = console.log = (...x: unknown[]) => { lines.push(x.map(String).join(' ')); }; try { return await run(); } finally { Object.assign(console, real); } };
  const message = { kind: 'notice', to: 'reader-marker@example.test', subject: '主题：审核结果 subject-marker', text: '第一行 body-marker\n.以点开头的一行\n最后一行', html: '<p>正文 body-marker</p>' };

  // 每一项设置缺了都是「未配置」；另一条通道的设置再齐也不算数
  const own = cn ? ['AWD_MAIL_SMTP_USERNAME', 'AWD_MAIL_SMTP_PASSWORD', 'AWD_MAIL_SMTP_FROM'] : ['AWD_MAIL_RESEND_KEY', 'AWD_MAIL_FROM'];
  assert.ok(mailConfigured() && mailEnabled() && notifyMailEnabled());
  for (const key of own) {
    const kept = process.env[key]; delete process.env[key];
    assert.deepStrictEqual([mailConfigured(), mailEnabled(), notifyMailEnabled()], [false, false, false], key);
    assert.deepStrictEqual(await deliver(message), { ok: false, reason: 'not_configured' });
    assert.strictEqual(await sendNotifyMail(message), false);
    assert.strictEqual((await mailMaintainer('s', 't', 'x', {}, Date.now())).reason, 'not_configured');
    process.env[key] = kept;
  }
  const other = cn ? { AWD_MAIL_RESEND_KEY: 'x', AWD_MAIL_FROM: 'a@b.c' } : { AWD_MAIL_SMTP_USERNAME: 'a@b.c', AWD_MAIL_SMTP_PASSWORD: 'x', AWD_MAIL_SMTP_FROM: 'a@b.c' };
  assert.strictEqual(mailConfigured(other), false);
  assert.deepStrictEqual(await deliver(message, other), { ok: false, reason: 'not_configured' });
  assert.deepStrictEqual([service.mails.length, service.attempts.length, service.leaks], [0, 0, []]);
  ok(cn ? '国内站：阿里云没配齐就是未配置，Resend 的设置齐全也不会用' : '国际站：Resend 没配齐就是未配置，阿里云的设置齐全也不会用');

  // 真发到假服务器，中文、HTML、点开头的行都原样到达
  assert.deepStrictEqual(await deliver(message), cn ? { ok: true } : { ok: true, id: 'x' });
  const got = service.mails.at(-1)!;
  assert.deepStrictEqual([got.to, got.subject, got.text, got.html], [[message.to], message.subject, message.text, message.html]);
  assert.ok(got.from.includes(cn ? 'noreply@smtp.test.local' : 'no-reply@resend.test.local'), got.from);
  await deliver({ ...message, subject: 'one\r\nBcc: other@example.test', html: undefined });
  assert.deepStrictEqual(service.mails.at(-1)!.to, [message.to], '主题里的换行不能多加收件人');
  ok('主题、正文、HTML、发件地址都正确到达');

  // 各类信都走这一个入口
  const since = service.mails.length;
  process.env.AWD_COST_ALERT_EMAIL = 'ops@example.test';
  await sendCode(SCENE_PASSWORD_RESET, 'code-marker@example.test', '', 'zh');
  assert.ok(await sendNotifyMail({ to: 'notice@example.test', subject: 's', text: 't' }));
  assert.strictEqual((await mailMaintainer('告警', '内容', 'test_alert', {}, Date.now())).sent, true);
  const author = users.findOrCreateByEmail('author@example.test').user;
  assert.ok(await notifySubmissionReviewed({ kind: 'plugin', id: 'p', version: '1.0.0', action: 'approve', authorId: author.id }));
  assert.deepStrictEqual(service.mails.slice(since).map(m => m.to[0]), ['code-marker@example.test', 'notice@example.test', 'ops@example.test', 'author@example.test']);
  assert.match(service.mails[since].text, /\b\d{6}\b/);
  ok('验证码、通知、告警、审核结果都从这一个入口发出');

  // 验证码邮件的文字：国内站一律中文；国际站中文用户中文，其他语言英文
  const { legacyEmailScene } = await import('@/lib/legacy-email-migration');
  for (const [scene, zh, en] of [[SCENE_PASSWORD_RESET, '重置密码', 'to reset your password'], [legacyEmailScene('someone'), '验证邮箱', 'to verify your email address'], [SCENE_SIGNIN, '登录或注册', 'to sign in or create your account']] as const) {
    for (const lang of ['zh', 'en', 'ja'] as const) {
      await sendCode(scene, `text-${lang}-${scene.replace(/\W/g, '')}@example.test`, '', lang);
      const m = service.mails.at(-1)!, code = m.text.match(/\b\d{6}\b/)![0], all = `${m.subject}\n${m.text}\n${m.html}`, chinese = cn || lang === 'zh';
      assert.ok(m.subject.includes(code) && m.subject.includes(chinese ? zh : en), m.subject);
      for (const part of [m.text, m.html]) {
        assert.ok(part.includes(code) && part.includes(chinese ? zh : en), part);
        assert.match(part, chinese ? /15 分钟内有效/ : /expires in 15 minutes/);
        assert.match(part, chinese ? /如果不是你本人操作，不用理会这封邮件/ : /If you did not request this, you can safely ignore this email/);
      }
      if (!chinese) assert.doesNotMatch(all, /[一-鿿]/); else assert.doesNotMatch(m.text, /expires|request/);
    }
  }
  ok('验证码邮件：标题和正文写清用途、15 分钟内有效、不是本人操作可以不理；国内站中文，国际站按用户语言');

  // 一分钟内重发：错误单独成类（「用户请求」页据此显示自己的提示），文字按用户语言
  const { MailCooldownError } = await import('@/lib/mail-auth');
  for (const [lang, wanted] of [['zh', /^请求太频繁，\d+ 秒后可以重新获取$/], ['en', /^Too many requests, you can ask for a new code in \d+s$/]] as const)
    await assert.rejects(sendCode(SCENE_SIGNIN, `text-${lang}-signin@example.test`, '', lang), (e: unknown) => e instanceof MailCooldownError && wanted.test(e.message));
  ok('一分钟内不能重发，提示按用户语言');

  // 失败：给得出原因，日志里没有收件人、内容和对方的原话
  const markers = [ECHO, 'reader-marker', 'subject-marker', 'body-marker', 'code-marker', 'refused-', '@example.test'];
  const clean = (label: string) => { const all = lines.join('\n'); assert.match(all, new RegExp(`\\[mail\\] not sent: kind=\\w+ via=${cn ? 'directmail' : 'resend'} reason=`), label); for (const m of markers) assert.ok(!all.includes(m), `${label}: ${m} in ${all}`); };
  for (const [reply, reason, zh, en] of [
    ['to', 'bad_address', '这个邮箱地址收不了信，请检查后再试', 'That email address was rejected, please check it and try again'],
    ['busy', 'busy', '发送太频繁，请稍后再试', 'Too many requests, please try again shortly'],
    ['no', 'rejected', '验证码没有发出去，请稍后再试', 'Could not send the code, please try again shortly'],
    ['down', 'unreachable', '验证码没有发出去，请稍后再试', 'Could not send the code, please try again shortly'],
  ] as const) {
    service.replies.push(reply);
    const result = await quiet(() => deliver(message));
    assert.ok(!result.ok && result.reason === reason, `${reply}: ${JSON.stringify(result)}`);
    clean(reply);
    for (const [lang, wanted] of [['zh', zh], ['en', en]] as const) {
      service.replies.push(reply);
      const email = `refused-${reply}-${lang}@example.test`;
      await quiet(() => assert.rejects(sendCode(SCENE_PASSWORD_RESET, email, '', lang), (e: unknown) => e instanceof MailError && e.message === wanted));
      clean(`${reply} ${lang}`);
      assert.strictEqual(getDb().prepare('SELECT 1 FROM mail_code WHERE email = ?').get(email), undefined, '没发出去就不留验证码');
      assert.strictEqual(getDb().prepare('SELECT 1 FROM mail_send_log WHERE email = ?').get(email), undefined, '没发出去就不占次数，可以马上重试');
    }
  }
  ok('发不出去时：用户看到中英文的明确提示，日志只有原因和错误码');

  if (cn) {
    const kept = process.env[MAIL_SECRET]; process.env[MAIL_SECRET] = 'wrong';
    const denied = await quiet(() => deliver(message));
    assert.deepStrictEqual(denied, { ok: false, reason: 'rejected', status: 535 });
    clean('wrong password'); process.env[MAIL_SECRET] = kept;
    setSmtpTargetForTests({ host: '127.0.0.1', port: 1, ca: '' });
    assert.strictEqual((await quiet(() => deliver(message)) as { reason: string }).reason, 'unreachable');
    ok('口令错误、连不上：报失败，不改走别的通道');
  }

  // 源码里别处不许直接连发信服务，也不许自己判断配没配
  const repo = new URL('..', import.meta.url).pathname, bad: string[] = [];
  const walk = (dir: string) => { for (const e of fs.readdirSync(path.join(repo, dir), { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.(ts|tsx|mts|js)$/.test(e.name) && f !== 'lib/mail-transport.ts' && !/^scripts\/(verify-|fake-mail)/.test(f) && /resend\.com|nodemailer|smtpdm|AWD_MAIL_(RESEND|SMTP|FROM)/.test(fs.readFileSync(path.join(repo, f), 'utf8'))) bad.push(f);
  } };
  for (const d of ['lib', 'app', 'components', 'scripts']) walk(d);
  assert.deepStrictEqual(bad, []);
  assert.match(fs.readFileSync(path.join(repo, 'lib/mail-transport.ts'), 'utf8'), /host: 'smtpdm\.aliyun\.com', port: 465/);
  ok('只有 lib/mail-transport.ts 知道怎么连发信服务');

  assert.deepStrictEqual(service.leaks, [], '国内站一封都不能发往 Resend');
  for (const key of Object.keys(MAIL_ENV)) delete process.env[key];
  service.stop();
}

console.log(`\n全部通过：${passed} 项`);
