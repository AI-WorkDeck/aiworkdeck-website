// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDb, withTransaction } from './db';
import { isReviewIdentity } from './review-account';
import { i18n } from '@/i18n-config';
import { legalShownIn } from '@/content/legal/shown-language';
import { previousVersionOf } from '@/lib/operator-change.generated';
import { gongfuCanMove, INTL_CROSS_BORDER_VERSION, INTL_TERMS_VERSION, siteConfig, TERMS_CHANGED } from './site-config';
import { closedAccounts, findUserById, updateTermsAcceptance, type TermsAgreement, type User } from './users';

/**
 * 现行条款的版本（lib/site-config.ts 的 INTL_TERMS_VERSION），与上线日期分开，改条款时只改它。只有国际站要求同意（运营者换成了美国公司）；
 * 国内站为 null，不记录也不显示卡片。
 */
export const TERMS_VERSION: string | null = TERMS_CHANGED ? INTL_TERMS_VERSION : null;

export function needsTermsConsent(user: Pick<User, 'termsVersion'>): boolean {
  return TERMS_VERSION !== null && user.termsVersion !== TERMS_VERSION;
}

/**
 * 老账户没有点「同意」，官网不向它收新的款；用余额付款、付款确认、查询和其他功能都不经过这里。
 * 两个下单接口统一回 409 和 `terms_required`。桌面端把含「登录」「未授权」「请先」的提示当成掉线，这句不能用这些词。
 */
export const TERMS_REQUIRED = {
  code: 'terms_required',
  zh: '充值或购买前，需要在官网账户页点「同意换约」。其他功能不受影响。',
  en: 'Before you top up or buy, open your account page on the website and select "Agree to move". Everything else keeps working.',
} as const;

/** 已经和美国公司签约、只是同意过旧版本的账户：不是换约，说法不同，code 一样，客户端照旧打开同意卡片。 */
export const TERMS_UPDATE_REQUIRED = {
  code: TERMS_REQUIRED.code,
  zh: '充值或购买前，需要在官网账户页同意更新后的服务条款和隐私政策。其他功能不受影响。',
  en: 'Before you top up or buy, open your account page on the website and agree to the updated Terms and Privacy Policy. Everything else keeps working.',
} as const;

/** 不能换约的账户在网页上下单时的提示，同样不能含上面说的几个词。 */
export const WEBSITE_PAYMENT_CLOSED = {
  code: 'website_payment_closed',
  zh: '你的账户暂不能在网页上付款。你可以继续使用账户里已有的余额。',
  en: 'Your account cannot make payments on the website for now. You can keep using your existing balance.',
} as const;

/** 官网现在不向这个账户收新款的原因；可以收就是 null。 */
export function newPaymentRefusal(user: User): typeof CONSENT_WITHDRAWN | typeof WEBSITE_PAYMENT_CLOSED | typeof TERMS_REQUIRED | typeof TERMS_UPDATE_REQUIRED | null {
  if (consentWithdrawn(user.id)) return CONSENT_WITHDRAWN;
  if (!mustAgreeToPay(user)) return null;
  if (user.termsVersion) return TERMS_UPDATE_REQUIRED;
  return needsCrossBorderConsent(user) && !gongfuCanMove() ? WEBSITE_PAYMENT_CLOSED : TERMS_REQUIRED;
}

/** 账户页要不要收起付款按钮：点了「同意」也付不了款的账户，返回要直接显示的那句；其他账户是 null。 */
export function websitePaymentClosed(user: User): { zh: string; en: string } | null {
  const refusal = newPaymentRefusal(user);
  return refusal?.code === TERMS_REQUIRED.code ? null : refusal;
}

/**
 * 要不要给这个账户显示同意卡片；`crossBorder` 是要另外单独同意的出境告知版本。付款因 TERMS_REQUIRED 被拦的账户一定有卡片，
 * 包括同意过旧版本的：他们早已和美国公司签约，`update` 表示卡片写的是这次更新（词典 accountPage.termsUpdate），不是换约。
 */
export function consentCard(user: User): { crossBorder?: string; update?: true } | null {
  if (!needsTermsConsent(user)) return null;
  if (user.termsVersion) return consentWithdrawn(user.id) ? null : { update: true };
  if (!needsCrossBorderConsent(user)) return {};
  return gongfuCanMove() ? { crossBorder: CROSS_BORDER_VERSION } : null;
}

/** 要先点「同意」才能付款。应用商店等的审核专用账号除外：审核员要能走完购买，账号里没有真实用户。 */
export function mustAgreeToPay(user: User): boolean {
  return needsTermsConsent(user) && !isReviewIdentity(user.email);
}

/** 在哪里同意的：账户页卡片、官网注册页、桌面版登录窗口、Office / WPS 窗格。 */
export type TermsSource = 'account_card' | 'signup_page' | 'desktop_app' | 'office_pane';

/** 这次同意要记下的内容；版本不是现行的就是 null。`lang` 是页面语言，换成实际显示条款的语言。 */
export function agreementFor(version: unknown, source: TermsSource, lang: unknown): TermsAgreement | null {
  if (TERMS_VERSION === null || version !== TERMS_VERSION) return null;
  const page = i18n.locales.find(l => l === lang);
  return { version: TERMS_VERSION, company: siteConfig.legalEntity.nameEn, source, textLang: page ? legalShownIn(page) ?? (page === 'zh' ? 'zh' : 'en') : null };
}

/**
 * 老账户点「同意换约」；版本不符不记录。原签约方是境内公司的，还要带上单独勾选的出境告知版本，
 * 没有就不换约；两条记录分开存，一起写成。
 */
export function acceptTerms(userId: string, version: unknown, source: TermsSource, lang?: unknown, crossBorder?: unknown): 'ok' | 'refused' | 'cannot_move' | 'cross_border_required' {
  const agreement = agreementFor(version, source, lang);
  const user = findUserById(userId);
  if (!agreement || !user) return 'refused';
  const separate = needsCrossBorderConsent(user);
  if (separate && !gongfuCanMove()) return 'cannot_move';
  if (separate && crossBorder !== CROSS_BORDER_VERSION) return 'cross_border_required';
  const record = separate ? (db: Db, at: string) => writeCrossBorder(db, userId, 'given', agreement.textLang, source, at) : undefined;
  return updateTermsAcceptance(userId, agreement, record) ? 'ok' : 'refused';
}

type Db = ReturnType<typeof getDb>;
export const CROSS_BORDER_VERSION: string = INTL_CROSS_BORDER_VERSION;

/** 从没同意过条款、原签约方是境内公司的老账户，换约时个人信息由境内公司提供给境外，要单独同意。 */
export function needsCrossBorderConsent(user: User): boolean {
  return needsTermsConsent(user) && !user.termsVersion && previousVersionOf(user.createdAt) === 'gongfu';
}

function writeCrossBorder(db: Db, userId: string, action: 'given' | 'withdrawn', textLang: string | null, source: TermsSource, at: string): void {
  db.prepare('INSERT INTO cross_border_consent (userId, action, noticeVersion, textLang, at, recipient, source) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(userId, action, CROSS_BORDER_VERSION, textLang, at, siteConfig.legalEntity.nameEn, source);
}

/** 出境同意现在的状态：最近一条记录；没有这一项的账户是 null。 */
export function crossBorderState(userId: string): { action: 'given' | 'withdrawn'; at: string } | null {
  if (TERMS_VERSION === null) return null;
  return getDb().prepare('SELECT action, at FROM cross_border_consent WHERE userId = ? ORDER BY id DESC LIMIT 1').get(userId) as { action: 'given' | 'withdrawn'; at: string } | undefined ?? null;
}

/** 撤回出境同意，另记一条；没有同意过的返回 false。 */
export function withdrawCrossBorder(userId: string, lang: unknown): boolean {
  return withTransaction(db => {
    const state = crossBorderState(userId);
    if (state?.action === 'given') writeCrossBorder(db, userId, 'withdrawn', agreementFor(TERMS_VERSION, 'account_card', lang)?.textLang ?? null, 'account_card', new Date().toISOString());
    return state !== null;
  });
}

/** 撤回以后不再向这个账户收款或出售；查询、导出、退款和注销照常。 */
export const CONSENT_WITHDRAWN = {
  code: 'consent_withdrawn',
  zh: '你已撤回出境同意，不能再充值或购买。退款、导出和注销不受影响。',
  en: 'You have withdrawn your cross-border consent, so this account can no longer top up or buy. Refunds, data export and account closure are not affected.',
} as const;
export const consentWithdrawn = (userId: string): boolean => crossBorderState(userId)?.action === 'withdrawn';

/**
 * 验证码换 Key（/api/auth/exchange-key）建号时，用户在哪个客户端看到并接受了现行条款；没有就是 null。
 * 桌面端：不勾选《服务条款》就不能提交，链接打开的是本站现行条款；它只带主机名。
 * Office / WPS 窗格经云后端来（bridge）：自建服务器上不显示条款句，所以只认窗格明说的 `termsShown: true`。
 * 没带 bridge 的旧云后端靠设备名认出来。认不出的一律不记，登录官网后看卡片。
 */
export function acceptedInClient(body: Record<string, unknown>): TermsSource | null {
  if (body.termsShown === true) return 'office_pane';
  const device = typeof body.deviceName === 'string' ? body.deviceName.trim() : '';
  return body.bridge !== true && device !== '' && !/^Office (Add-in|插件)$/.test(device) ? 'desktop_app' : null;
}

/** 不短于登录会话的有效期（lib/sessions.ts，30 天）；到期的行在下一次写入时删除。 */
const HIDDEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const sessionHash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** 「以后再说」：只收起本次登录的卡片，不是同意。下次登录是新令牌，卡片会再出现。 */
export function hideTermsCard(sessionToken: string): void {
  const now = Date.now();
  withTransaction(d => {
    d.prepare('DELETE FROM terms_card_hidden WHERE expiresAt <= ?').run(new Date(now).toISOString());
    d.prepare('INSERT OR REPLACE INTO terms_card_hidden (sessionHash, expiresAt) VALUES (?, ?)')
      .run(sessionHash(sessionToken), new Date(now + HIDDEN_TTL_MS).toISOString());
  });
}

export function termsCardHidden(sessionToken: string | undefined): boolean {
  if (!sessionToken) return false;
  return !!getDb().prepare('SELECT 1 FROM terms_card_hidden WHERE sessionHash = ? AND expiresAt > ?')
    .get(sessionHash(sessionToken), new Date().toISOString());
}

/** 注销后同意记录再留几年。默认 6 年，可用 AWD_TERMS_CONSENT_KEEP_YEARS 改；填错就抛错，不删。 */
function keepYears(): number {
  const value = process.env.AWD_TERMS_CONSENT_KEEP_YEARS || '6';
  if (!/^[1-9]\d?$/.test(value)) throw new Error('AWD_TERMS_CONSENT_KEEP_YEARS must be a whole number of years, 1 to 99');
  return Number(value);
}

/** 有争议、先不删的账户编号：data/consent-hold.txt，一行一个，`#` 开头是说明，`*` 是全部先不删。文件在但读不到就抛错，不删。 */
function heldBack(): Set<string> {
  let text = '';
  try {
    text = fs.readFileSync(path.join(process.cwd(), 'data', 'consent-hold.txt'), 'utf-8');
  } catch (e) {
    if ((e as { code?: string }).code !== 'ENOENT') throw e;
  }
  return new Set(text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')));
}

/**
 * 定期清理：账户注销满保留期后，删掉它的换约记录和出境同意记录，返回删掉的条数。没注销的、注销时间看不懂的都不动。
 * 从注销时间往后加年数，不从今天往前减：2 月 29 日往前减会变成 3 月 1 日，让 3 月 1 日注销的账户早删一天。
 */
export function purgeTermsAgreements(now = new Date()): number {
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM terms_agreement UNION ALL SELECT 1 FROM cross_border_consent LIMIT 1').get()) return 0;
  const years = keepYears();
  const held = heldBack();
  if (held.has('*')) return 0;
  const due = closedAccounts().filter(({ id, deletedAt }) => {
    const until = new Date(deletedAt);
    until.setUTCFullYear(until.getUTCFullYear() + years);
    return until.getTime() <= now.getTime() && !held.has(id);
  });
  if (!due.length) return 0;
  const remove = ['terms_agreement', 'cross_border_consent'].map(table => db.prepare(`DELETE FROM ${table} WHERE userId = ?`));
  return withTransaction(() => due.reduce((n, { id }) => n + remove.reduce((m, r) => m + r.run(id).changes, 0), 0));
}
