// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHmac, timingSafeEqual } from 'crypto';
import { getDb } from '../db';
import { hashApiKey, isBridgeKeyExpired, recordClient, type ApiKeyRow } from '../api-keys';
import { findUserById, isDeletedUser } from '../users';
import { SITE_ID } from '../site-config';
import { runtimeTokenSecret } from './config';
function signature(payload: string) {
  const secret = runtimeTokenSecret();
  // A server with a row in runtime_token_signer signs with a secret of its own. If the setting is gone (an old .env.local put
  // back, for example), that is an error to report, not a reason to go back to the encryption secret.
  if (!secret || (process.env.AWD_RUNTIME_TOKEN_SECRET === undefined && getDb().prepare('SELECT 1 FROM runtime_token_signer').get()))
    throw new Error('not_configured');
  return createHmac('sha256', secret).update(`platform-ai-v1:${SITE_ID}:${payload}`).digest('base64url');
}
/**
 * Stable, AI-only runtime credential; revoking its parent account key revokes it immediately.
 * A bridge key (dev-board#430) can mint it for a few minutes only, but the token outlives that window.
 */
export function issueRuntimeToken(userId: string, request: Request): string {
  const bearer = /^Bearer\s+(awdk_\S+)$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (!bearer) throw new Error('account_key_required');
  const row = getDb().prepare('SELECT id, bridge, createdAt FROM api_keys WHERE userId=? AND keyHash=? AND revokedAt IS NULL')
    .get(userId, hashApiKey(bearer)) as { id: number; bridge: number; createdAt: string } | undefined;
  if (!row || isBridgeKeyExpired(row)) throw new Error('unauthorized');
  const payload = Buffer.from(JSON.stringify({ v: 1, userId, keyId: row.id })).toString('base64url');
  const token = `awdai_${payload}.${signature(payload)}`;
  // Recorded before it is handed out: no record, no token. 'bridge' = the cloud backend, for a phone, an add-in or the web page.
  getDb().prepare('INSERT INTO runtime_token_issue (at, userId, keyId, purpose) VALUES (?, ?, ?, ?)')
    .run(new Date().toISOString(), userId, row.id, row.bridge ? 'bridge' : 'account_key');
  return token;
}
/** Parent account key of a runtime token, unverified: callers have authenticated the request already. Null = no such token. */
export function runtimeTokenKeyId(authorization: string): number | null {
  const payload = /^Bearer\s+awdai_([A-Za-z0-9_-]+)\./i.exec(authorization.trim())?.[1];
  try { const id = payload && JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).keyId; return Number.isSafeInteger(id) ? id : null; } catch { return null; }
}
export function resolveRuntimeUser(request: Request) {
  const token = /^Bearer\s+awdai_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization') || '');
  if (!token || token[0].length > 1024) return null;
  // Outside the try: a server without a usable secret answers 503, not 401. After a 401 the cloud backend drops the token it stored.
  const sign = signature(token[1]);
  try {
    const expected = Buffer.from(sign), actual = Buffer.from(token[2]);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const claims = JSON.parse(Buffer.from(token[1], 'base64url').toString('utf8'));
    if (claims.v !== 1 || typeof claims.userId !== 'string' || !Number.isSafeInteger(claims.keyId)) return null;
    const key = getDb().prepare('SELECT * FROM api_keys WHERE id=? AND userId=? AND revokedAt IS NULL').get(claims.keyId, claims.userId) as ApiKeyRow | undefined;
    const user = key && findUserById(claims.userId);
    if (!user || isDeletedUser(user)) return null;
    recordClient(key, request.headers.get('user-agent'));
    return user;
  } catch { return null; }
}
