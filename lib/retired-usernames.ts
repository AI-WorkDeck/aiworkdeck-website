// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDb } from './db';
import { SITE_ID } from './site-config';

/**
 * 注销账户的旧用户名：账户行改用匿名代号，旧名只留一枚带服务器密钥的指纹，用来挡住别人再注册同名。
 * 指纹表不存账户编号、时间或顺序，不能从指纹找回是哪个账户。
 * 密钥由 AWD_KEY_ENCRYPTION_SECRET 按用途派生（与 lib/platform-ai/auth.ts 同一做法），没有新的环境变量。
 */
const PLACEHOLDER = /^deleted-[0-9a-f]{12}$/;

export const isPlaceholderUsername = (username: string) => PLACEHOLDER.test(username);
export const placeholderUsername = () => `deleted-${crypto.randomBytes(6).toString('hex')}`;
export const canRetireUsernames = () => !!process.env.AWD_KEY_ENCRYPTION_SECRET;

function fingerprint(username: string): string | null {
  const secret = process.env.AWD_KEY_ENCRYPTION_SECRET;
  if (!secret) return null;
  return crypto.createHmac('sha256', secret).update(`retired-username-v1:${SITE_ID}:${username.trim().toLowerCase()}`).digest('hex');
}

/** 与账户行的改写放在同一个事务里。没配密钥时不留指纹：注销照常完成，只是旧名不再受保护。 */
export function retireUsername(db: Database.Database, username: string): void {
  const value = fingerprint(username);
  if (!value) {
    console.warn('[account] AWD_KEY_ENCRYPTION_SECRET is not set: the username of a closed account is not reserved');
    return;
  }
  db.prepare('INSERT OR IGNORE INTO retired_username (fingerprint) VALUES (?)').run(value);
}

/** 新用户名是否不可用：注销账户用过的，或形似匿名代号的。 */
export function usernameRetired(username: string): boolean {
  if (username.startsWith('deleted-')) return true;
  const value = fingerprint(username);
  return !!value && !!getDb().prepare('SELECT 1 FROM retired_username WHERE fingerprint = ?').get(value);
}
