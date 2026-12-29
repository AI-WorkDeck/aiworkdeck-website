// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type { JWSTransactionDecodedPayload, JWSRenewalInfoDecodedPayload } from '@apple/app-store-server-library';
import { getDb, withTransaction } from './db';
import { appstoreEnv, appstoreAdapter } from './payments/appstore-adapter';
import { siteConfig } from './site-config';
import { brand } from './brand';
import { closeReview, openReview } from './closed-account-review';
import { currentTerms, soldHere, SOLD_BEFORE_TERMS, type OrderTerms } from './order-terms';

const LEGACY_PRODUCT = 'pro.monthly.cny.149';
/** The plan's product id in the App Store (pricing.json); empty = not sold there. */
export const APPSTORE_PRO_MONTHLY = brand.pricing.cn?.pro?.products?.appstore ?? '';
export const APPSTORE_PRO_FEATURE = 'pro.appstore';
export class SubscriptionRejected extends Error {
  constructor(public readonly code: string) { super(code); }
}
const reject = (code: string): never => { throw new SubscriptionRejected(code); };

/** What the account is being offered now, kept with it: a purchase or renewal that arrives later is judged by this. */
function noteOffer(d: Database.Database, userId: string) {
  if (!APPSTORE_PRO_MONTHLY) return;
  const row = d.prepare('SELECT offers FROM appstore_subscription_account WHERE userId=?').get(userId) as { offers: string | null };
  const terms = { ...currentTerms({ kind: 'subscription', skuId: 'pro_monthly', shopProductId: APPSTORE_PRO_MONTHLY }) };
  d.prepare('UPDATE appstore_subscription_account SET offers=? WHERE userId=?')
    .run(JSON.stringify({ ...(row.offers ? JSON.parse(row.offers) : {}), [APPSTORE_PRO_MONTHLY]: terms }), userId);
}

/** The terms a subscription was sold with, or null if this product was never offered to the account. */
function subscriptionTerms(d: Database.Database, productId: string | undefined, original: string | undefined, token: string | undefined): OrderTerms | null {
  if (!productId) return null;
  const sold = d.prepare('SELECT productId,terms FROM appstore_subscription WHERE originalTransactionId=?').get(original) as { productId: string; terms: string | null } | undefined;
  if (sold?.productId === productId && sold.terms) return JSON.parse(sold.terms);
  const account = d.prepare('SELECT offers FROM appstore_subscription_account WHERE appAccountToken=?').get(token?.toLowerCase()) as { offers: string | null } | undefined;
  const offer = account?.offers ? (JSON.parse(account.offers) as Record<string, OrderTerms>)[productId] : undefined;
  // Accounts and subscriptions from before this record: the default brand sold one product.
  return offer ?? (productId === LEGACY_PRODUCT ? { ...currentTerms({ kind: 'subscription', skuId: 'pro_monthly', shopProductId: LEGACY_PRODUCT }), ...SOLD_BEFORE_TERMS } : null);
}

/** true for a subscription product that was ever sold to this account, whatever is on sale today. */
export function isSoldSubscription(tx: JWSTransactionDecodedPayload): boolean {
  return tx.type === 'Auto-Renewable Subscription' && !!subscriptionTerms(getDb(), tx.productId, tx.originalTransactionId, tx.appAccountToken);
}

export function appstoreSubscriptionCapability() {
  return { available: !!APPSTORE_PRO_MONTHLY && process.env.APPSTORE_SUBSCRIPTIONS_ENABLED === 'true'
    && siteConfig.currency === 'CNY' && appstoreAdapter.isConfigured(), productId: APPSTORE_PRO_MONTHLY };
}

/** Called only after an explicit purchase action and authenticated account resolution. */
export function prepareAppstoreSubscription(userId: string) {
  if (!appstoreSubscriptionCapability().available) reject('not_available');
  return withTransaction(d => {
    const existing = d.prepare("SELECT 1 FROM entitlements WHERE userId=? AND feature='pro' AND (expiresAt IS NULL OR expiresAt>?)")
      .get(userId, new Date().toISOString());
    if (existing) reject('existing_subscription');
    d.prepare('INSERT OR IGNORE INTO appstore_subscription_account(userId,appAccountToken) VALUES (?,?)')
      .run(userId, crypto.randomUUID());
    noteOffer(d, userId);
    const account = d.prepare('SELECT appAccountToken FROM appstore_subscription_account WHERE userId=?').get(userId) as { appAccountToken: string };
    return { productId: APPSTORE_PRO_MONTHLY, appAccountToken: account.appAccountToken };
  });
}

/**
 * The account's production appAccountToken, created on first use. For sandbox-allowlisted accounts, whose
 * purchase may land in either environment; ordinary accounts go through prepareAppstoreSubscription.
 */
export function appstoreAccountToken(userId: string): string {
  return withTransaction(d => {
    d.prepare('INSERT OR IGNORE INTO appstore_subscription_account(userId,appAccountToken) VALUES (?,?)')
      .run(userId, crypto.randomUUID());
    noteOffer(d, userId);
    return (d.prepare('SELECT appAccountToken FROM appstore_subscription_account WHERE userId=?').get(userId) as { appAccountToken: string }).appAccountToken;
  });
}

function iso(value: number | undefined): string {
  if (!Number.isSafeInteger(value) || value! <= 0) return reject('invalid_transaction');
  return new Date(value!).toISOString();
}

/** Input MUST have passed Apple's signature, bundle and environment verification. */
export function applyAppstoreSubscription(tx: JWSTransactionDecodedPayload, expectedUserId?: string,
  renewal?: JWSRenewalInfoDecodedPayload, refundReversed = false) {
  if (siteConfig.currency !== 'CNY' || tx.environment !== appstoreEnv()) reject('environment_mismatch');
  if (tx.type !== 'Auto-Renewable Subscription' || tx.inAppOwnershipType !== 'PURCHASED') reject('invalid_product');
  const transactionId = tx.transactionId;
  const original = tx.originalTransactionId;
  if (!transactionId || !original || !tx.appAccountToken || !Number.isSafeInteger(tx.signedDate)) reject('invalid_transaction');
  const startsAt = iso(tx.purchaseDate), endsAt = iso(tx.expiresDate);
  const revokedAt = tx.revocationDate ? iso(tx.revocationDate) : null;
  if (endsAt <= startsAt || tx.purchaseDate! > Date.now() + 300000) reject('invalid_period');
  if (renewal && (renewal.originalTransactionId !== original || renewal.productId !== tx.productId
    || renewal.environment !== appstoreEnv())) reject('renewal_mismatch');
  return withTransaction(d => {
    const account = d.prepare('SELECT userId FROM appstore_subscription_account WHERE appAccountToken=?')
      .get(tx.appAccountToken!.toLowerCase()) as { userId: string } | undefined;
    if (!account || (expectedUserId && account.userId !== expectedUserId)) reject('account_mismatch');
    const userId = account!.userId;
    // 注销之后的续订、退款照常记账，但不再发额度、权益只减不增；新的扣款转人工
    const isClosed = userId.startsWith('deleted:');
    const found = subscriptionTerms(d, tx.productId, original, tx.appAccountToken);
    if (!found) reject('invalid_product');
    if (!soldHere(found!)) reject('sold_elsewhere');
    const credits = found!.credits!;
    const bound = d.prepare('SELECT userId FROM appstore_subscription WHERE originalTransactionId=?').get(original) as { userId: string } | undefined;
    if (bound && bound.userId !== userId) reject('account_mismatch');
    const seen = d.prepare('SELECT * FROM appstore_subscription_transaction WHERE transactionId=?').get(transactionId) as {
      userId: string; originalTransactionId: string; signedAt: number; revokedAt: string | null;
    } | undefined;
    if (seen && (seen.userId !== userId || seen.originalTransactionId !== original)) reject('transaction_mismatch');
    d.prepare('INSERT INTO appstore_subscription(originalTransactionId,userId,productId,terms) VALUES (?,?,?,?) ON CONFLICT(originalTransactionId) DO UPDATE SET productId=excluded.productId,terms=excluded.terms')
      .run(original, userId, tx.productId, JSON.stringify(found));
    // Never let an old purchase replay undo a refund. A later renewal has its own transaction ID.
    if (!seen || tx.signedDate! > seen.signedAt || (revokedAt && !seen.revokedAt && tx.signedDate === seen.signedAt)) {
      const revoked = refundReversed && seen && tx.signedDate! > seen.signedAt && !revokedAt
        ? null : seen?.revokedAt ?? revokedAt;
      const effectiveEnd = revoked && revoked < endsAt ? revoked : endsAt;
      d.prepare(`INSERT INTO appstore_subscription_transaction(transactionId,originalTransactionId,userId,startsAt,endsAt,revokedAt,signedAt)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(transactionId) DO UPDATE SET endsAt=excluded.endsAt,
        revokedAt=excluded.revokedAt,signedAt=MAX(signedAt,excluded.signedAt)`)
        .run(transactionId, original, userId, startsAt, endsAt, revoked, tx.signedDate);
      if (isClosed) {
        // 看这笔钱现在算不算数，不看通知是第几次来：退款又被撤销，钱还是收了
        const ref = `apple:${transactionId}`;
        if (revoked) closeReview(d, ref, '苹果已退款');
        else if (!seen || seen.revokedAt) openReview(d, ref, 'payment', { channel: 'appstore-subscription', transactionId: transactionId!, originalTransactionId: original!, startsAt, endsAt });
        d.prepare('UPDATE subscription_period SET endsAt=MIN(endsAt,?) WHERE outTradeNo=?').run(effectiveEnd, `appstore:${transactionId}`);
      } else
      // Same shared allowance ledger; Apple supplies the calendar-month boundaries. No wallet grant.
      d.prepare(`INSERT INTO subscription_period(userId,outTradeNo,cycle,startsAt,endsAt,monthlyCents,weeklyCents)
        VALUES (?,?,0,?,?,?,?) ON CONFLICT(outTradeNo,cycle) DO UPDATE SET endsAt=excluded.endsAt`)
        .run(userId, `appstore:${transactionId}`, startsAt, effectiveEnd, credits.monthlyCents, credits.weeklyCents);
    }
    if (renewal && renewal.signedDate && (renewal.autoRenewStatus === 0 || renewal.autoRenewStatus === 1)) {
      d.prepare(`UPDATE appstore_subscription SET autoRenewEnabled=?,renewalSignedAt=?
        WHERE originalTransactionId=? AND renewalSignedAt < ?`)
        .run(renewal.autoRenewStatus, renewal.signedDate, original, renewal.signedDate);
    }
    if (isClosed) {
      if (revokedAt) d.prepare('UPDATE entitlements SET expiresAt=MIN(expiresAt,?) WHERE userId=? AND feature=?').run(revokedAt, userId, APPSTORE_PRO_FEATURE);
      return { userId, duplicate: !!seen };
    }
    const expiry = d.prepare(`SELECT MAX(CASE WHEN revokedAt IS NOT NULL AND revokedAt < endsAt THEN revokedAt ELSE endsAt END) AS end
      FROM appstore_subscription_transaction WHERE userId=?`).get(userId) as { end: string };
    // Separate provenance preserves independently purchased or gifted Pro on refund/expiry.
    d.prepare(`INSERT INTO entitlements(userId,feature,orderId,createdAt,expiresAt) VALUES (?,?,?,?,?)
      ON CONFLICT(userId,feature) DO UPDATE SET expiresAt=excluded.expiresAt`)
      .run(userId, APPSTORE_PRO_FEATURE, `appstore:${original}`, startsAt, expiry.end);
    return { userId, duplicate: !!seen };
  });
}

export function appstoreRenewalSnapshot(userId: string, d: Database.Database = getDb()) {
  const row = d.prepare(`SELECT s.productId,s.autoRenewEnabled,MAX(CASE WHEN t.revokedAt IS NOT NULL AND t.revokedAt < t.endsAt THEN t.revokedAt ELSE t.endsAt END) AS expiresAt
    FROM appstore_subscription s JOIN appstore_subscription_transaction t USING(originalTransactionId)
    WHERE s.userId=? GROUP BY s.originalTransactionId ORDER BY expiresAt DESC LIMIT 1`)
    .get(userId) as { productId: string; autoRenewEnabled: number | null; expiresAt: string } | undefined;
  return row ? { provider: 'appstore' as const, productId: row.productId,
    enabled: row.autoRenewEnabled === null ? null : !!row.autoRenewEnabled, expiresAt: row.expiresAt } : null;
}
