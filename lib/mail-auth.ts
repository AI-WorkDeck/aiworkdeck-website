/**
 * 国际站邮箱验证码登录——发信通道与验证码存储。
 *
 * ## 为什么要有这条
 * intl 站此前**只有账号口令一条登录路**，而注册时收的 `email` 从来没被验证过
 * （`createUser` 只做格式校验）。两个后果：登录方式的安全性完全押在用户的口令强度上；
 * 我们握着的联系方式没有任何证据，出事时联系不上人。验证码登录同时解决这两件事。
 *
 * ## 形状照抄 `lib/sms-auth.ts`，刻意不发明新范式
 * 规范化 → 站点/配置闸 → 冷却与当日配额 → 先发再落库 → 核销即删。逐条对应。
 * 差异只有通道本身（lib/mail-transport.ts，按站点选）与 TTL（见 mail-constants）。
 *
 * ## 失败文案
 * 发信服务返回的原始文字**不外露，也不进日志**（可能带收件人），日志只记错误类型与错误码。
 * 给用户的只区分两类：「这个地址不对」与「我们这边发不出去」。
 */
import crypto from 'crypto';
import { getDb, withTransaction } from './db';
import { assertCodeSendAllowed } from './code-send-guard';
import { ipBucket, type CodeSource } from './relay-source';
import { isReviewIdentity, reviewCodeAccepts } from './review-account';
import { deliver, mailConfigured } from './mail-transport';
import { pickLangText } from './api-locale';
import { siteConfig } from './site-config';
import type { Locale } from '@/i18n-config';

// 策略常量在 lib/mail-constants.ts（客户端组件也要读，不能走这条含 better-sqlite3 的链）
export {
  MAIL_CODE_TTL_MS, MAIL_RESEND_COOLDOWN_MS, MAIL_MAX_ATTEMPTS, MAIL_MAX_PER_ADDRESS_PER_DAY,
} from './mail-constants';
import {
  MAIL_CODE_TTL_MS, MAIL_RESEND_COOLDOWN_MS, MAIL_MAX_ATTEMPTS,
  MAIL_MAX_PER_ADDRESS_PER_DAY, MAIL_DAY_WINDOW_MS,
} from './mail-constants';
import { SUPPORT_EMAIL, brandName, brand } from '@/lib/brand';
import { brandMail } from '@/lib/mail-template';

export const SCENE_SIGNIN = 'signin';
export const SCENE_PASSWORD_RESET = 'password_reset';

export class MailError extends Error {}
/** 同一地址一分钟内重发。单独成类，调用方好用页面语言提示。 */
export class MailCooldownError extends MailError {}

/**
 * 规范化邮箱：去空格、转小写。
 *
 * 校验用与 `lib/users.ts` `createUser` **同一条**正则，故意保持宽松：邮箱地址的
 * 真实语法（RFC 5322）比任何人写得出的正则都复杂，收紧只会误伤合法地址
 * （`user+tag@`、带连字符的域名、新 gTLD）。真正的校验是「这封信收得到吗」，
 * 而那正是验证码本身在做的事——所以这里只挡明显不是地址的输入。
 */
export function normalizeEmail(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (trimmed.length > 254) throw new MailError('Please enter a valid email address');
  const parts = trimmed.split('@');
  const domain = parts[1] ?? '';
  if (/\s/.test(trimmed) || parts.length !== 2 ||
      !parts[0] || !domain.slice(1, -1).includes('.')) {
    throw new MailError('Please enter a valid email address');
  }
  return trimmed;
}

/** 打码：本地部分留首字符。用作邮箱注册用户的默认 displayName。 */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '';
  const local = email.slice(0, at);
  const head = local.slice(0, 1);
  return `${head}${'*'.repeat(Math.max(local.length - 1, 1))}@${email.slice(at + 1)}`;
}

/**
 * 本站是否具备发信能力。
 *
 * 与 `smsEnabled()` 对称：端点在两站都存在（同一份代码），没配密钥时调用会拿到
 * 明确的「本站未启用邮箱验证码」而不是 404——404 会让人以为路由写错了。
 *
 * **这条同时是上线顺序的安全阀**：CI 合并即部署，而密钥要人上服务器写，
 * 「代码已部署、密钥还没注入」是必然出现的中间态。所有「关掉旧路径」的判断
 * 都必须与它同时成立，否则那个中间态下就是两条路都堵死。
 */
export function mailEnabled(): boolean {
  return mailConfigured();
}

/**
 * 验证码邮件的标题与正文：写清用途、有效期、不是本人操作可以不理。纯文本 + 极简 HTML，不引模板系统。
 * 国内站一律中文；国际站按用户的语言，没有对应译文的用英文。
 */
function codeMessage(code: string, ttlMinutes: number, scene: string, userLang: Locale): { subject: string; text: string; html: string } {
  const lang: Locale = siteConfig.id === 'cn' ? 'zh' : userLang;
  const t = (zh: string, en: string) => pickLangText(lang, zh, en);
  const purpose = scene === SCENE_SIGNIN ? t('登录或注册', 'to sign in or create your account')
    : scene === SCENE_PASSWORD_RESET ? t('重置密码', 'to reset your password')
    : t('验证邮箱', 'to verify your email address');
  const subject = t(`${brandName('zh')} 验证码 ${code}，用于${purpose}`, `${code} is your ${brandName('en')} code ${purpose}`);
  const lead = t(`你正在 ${brandName('zh')} ${purpose}，验证码是：`, `Use this code ${purpose} on ${brandName('en')}:`);
  const life = t(`${ttlMinutes} 分钟内有效，只能用一次。请不要把验证码告诉别人。`, `It expires in ${ttlMinutes} minutes and can only be used once. Do not share it with anyone.`);
  const ignore = t('如果不是你本人操作，不用理会这封邮件。', 'If you did not request this, you can safely ignore this email.');
  return {
    subject,
    text: `${lead}\n\n${code}\n\n${life}\n${ignore}\n`,
    html:
      // 邮件客户端剥 CSS 变量与深色模式自动反色两条硬约束：颜色内联写死十六进制，
      // 保持白底深字（浅茶金/竹月青这类浅底浅字组合在被反色的客户端里会失去对比度）。
      `<p>${lead}</p>` +
      `<p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:16px 0;color:${brand.mailColour}">${code}</p>` +
      `<p>${life}</p>` +
      `<p style="color:#6B675C;font-size:13px">${ignore}</p>`,
    ...brandMail({ name: scene === SCENE_PASSWORD_RESET ? 'password-reset-code' : 'sign-in-code', vars: { code, minutes: String(ttlMinutes) } }),
  };
}

/** 发一封验证码邮件。失败抛 {@link MailError}，文案已脱敏；具体原因只在日志里（lib/mail-transport.ts）。 */
async function sendMail(email: string, code: string, scene: string, lang: Locale): Promise<void> {
  const result = await deliver({ kind: 'code', to: email, ...codeMessage(code, Math.round(MAIL_CODE_TTL_MS / 60_000), scene, lang) });
  if (result.ok) return;
  // 「地址不对」与「太快了」用户自己能处理，其余一律通用文案
  throw new MailError(
    result.reason === 'not_configured' ? pickLangText(lang, '本站暂未启用邮箱验证码', 'Email codes are not enabled on this site')
      : result.reason === 'bad_address' ? pickLangText(lang, '这个邮箱地址收不了信，请检查后再试', 'That email address was rejected, please check it and try again')
      : result.reason === 'busy' ? pickLangText(lang, '发送太频繁，请稍后再试', 'Too many requests, please try again shortly')
      : pickLangText(lang, '验证码没有发出去，请稍后再试', 'Could not send the code, please try again shortly')
  );
}

// ---------- 验证码存储 ----------

/**
 * 与短信那份同一口径：落 SQLite 不落内存（pm2 多实例下内存 Map 会让
 * 「A 实例发码、B 实例验码」直接失败），码存哈希不存明文。
 *
 * 哈希挡的是「有人读到库文件就拿到当下所有在途验证码」，不是密码学强度——
 * 6 位数字当然可暴力还原，所以别把它当成可以放宽 TTL 的理由。
 */
function hashCode(email: string, code: string): string {
  return crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');
}

function newCode(): string {
  // 6 位，允许前导零；crypto.randomInt 是均匀的，别用 Math.random
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/** 冷却与当日配额检查。发之前调用，发不出去就不该占用配额。 */
function checkSendAllowed(scene: string, email: string, now: number, lang: Locale): void {
  const db = getDb();
  const last = db
    .prepare('SELECT sentAt FROM mail_send_log WHERE scene = ? AND email = ? ORDER BY sentAt DESC LIMIT 1')
    .get(scene, email) as { sentAt: number } | undefined;
  if (last && now - last.sentAt < MAIL_RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((MAIL_RESEND_COOLDOWN_MS - (now - last.sentAt)) / 1000);
    throw new MailCooldownError(pickLangText(lang, `请求太频繁，${wait} 秒后可以重新获取`, `Too many requests, you can ask for a new code in ${wait}s`));
  }
  const dayCount = db
    .prepare('SELECT COUNT(*) AS n FROM mail_send_log WHERE scene = ? AND email = ? AND sentAt > ?')
    .get(scene, email, now - MAIL_DAY_WINDOW_MS) as { n: number };
  if (dayCount.n >= MAIL_MAX_PER_ADDRESS_PER_DAY) {
    throw new MailError(pickLangText(lang, `这个邮箱今天获取验证码的次数已到上限，请明天再试，或邮件联系 ${SUPPORT_EMAIL}`, `Daily code limit reached for this address, please try tomorrow or email ${SUPPORT_EMAIL}`));
  }
}

/**
 * 发送验证码。
 *
 * **对未注册的邮箱也发**——注册与登录合一，验证通过后没有账号就建一个，所以不存在
 * 「该邮箱是否注册过」的枚举面。代价是任何地址都能触发一封信，靠上面的冷却与当日
 * 配额兜住。是否新用户只在 `verify` 成功后才透露。
 */
export async function sendCode(scene: string, rawEmail: string, from: string | CodeSource = '', lang: Locale = siteConfig.defaultLocale): Promise<void> {
  const email = normalizeEmail(rawEmail);
  // 审核账号（lib/review-account.ts）：它的码是固定的，没有「发一枚新码」这回事。
  // 早退在限流之前——落一条 mail_send_log 就会让审核员被冷却/日配额挡住，
  // 而「不需要开发者介入」正是这条旁路存在的理由。对外仍是成功，客户端照常进入输码那一步。
  if (scene === SCENE_SIGNIN && isReviewIdentity(email)) return;
  const now = Date.now();
  // 同短信：先按 IP 与全局判，再按地址判。换地址绕不过前者。
  const source = typeof from === 'string' ? { ip: from, relayed: false } : from;
  // 查和记在同一个事务里、发之前就记：否则同一瞬间的多个请求都查到「还没发过」，全部放行
  const reserved = withTransaction(db => {
    assertCodeSendAllowed(from, now, lang);
    checkSendAllowed(scene, email, now, lang);
    return db.prepare('INSERT INTO mail_send_log (scene, email, sentAt, ip, relayed) VALUES (?, ?, ?, ?, ?)').run(scene, email, now, ipBucket(source.ip) || null, source.relayed ? 1 : 0).lastInsertRowid;
  });

  const code = newCode();
  // 发失败就不该产生一条可用的码，也不该占冷却：把刚记的那一条退回
  try {
    await sendMail(email, code, scene, lang);
  } catch (e) {
    getDb().prepare('DELETE FROM mail_send_log WHERE rowid = ? AND email = ? AND sentAt = ?').run(reserved, email, now);
    throw e;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO mail_code (scene, email, codeHash, expiresAt, attempts)
     VALUES (?, ?, ?, ?, 0)
     ON CONFLICT(scene, email) DO UPDATE SET
       codeHash = excluded.codeHash, expiresAt = excluded.expiresAt, attempts = 0`
  ).run(scene, email, hashCode(email, code), now + MAIL_CODE_TTL_MS);
  // 顺手清理过期记录，避免日志表无限增长
  db.prepare('DELETE FROM mail_send_log WHERE sentAt < ?').run(now - MAIL_DAY_WINDOW_MS);
}

/**
 * 核销验证码，成功返回规范化邮箱。
 *
 * **错码与过期一律同一句话**，不区分——区分了就是在告诉攻击者哪一步猜对了。
 */
export function verifyCode(scene: string, rawEmail: string, code: string): string {
  const result = withTransaction(() => {
  const email = normalizeEmail(rawEmail);
  // 审核账号 + 固定码：直接放行。**刻意在读 mail_code 之前**——不核销该地址可能
  // 存在的在途验证码（审核员用旁路登录不该把真人刚收到的码作废），也不计失败次数。
  if (scene === SCENE_SIGNIN && reviewCodeAccepts(email, code)) return email;
  const db = getDb();
  const row = db
    .prepare('SELECT codeHash, expiresAt, attempts FROM mail_code WHERE scene = ? AND email = ?')
    .get(scene, email) as { codeHash: string; expiresAt: number; attempts: number } | undefined;

  const reject = () => new MailError('That code is incorrect or has expired');
  if (!row) return reject();
  if (Date.now() > row.expiresAt || row.attempts >= MAIL_MAX_ATTEMPTS) {
    db.prepare('DELETE FROM mail_code WHERE scene = ? AND email = ?').run(scene, email);
    return reject();
  }
  const supplied = typeof code === 'string' ? code.trim() : '';
  // 定长比较：timingSafeEqual 对不等长入参会抛，先比长度
  const expected = Buffer.from(row.codeHash, 'utf8');
  const actual = Buffer.from(hashCode(email, supplied), 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    db.prepare('UPDATE mail_code SET attempts = attempts + 1 WHERE scene = ? AND email = ?').run(scene, email);
    return reject();
  }
  // 一次性：核销即删，防重放
  db.prepare('DELETE FROM mail_code WHERE scene = ? AND email = ?').run(scene, email);
  return email;
  });
  if (result instanceof Error) throw result;
  return result;
}
