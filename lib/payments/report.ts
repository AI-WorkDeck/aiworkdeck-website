// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from '../db';

/** Money that came in and was not given out: one entry in the admin log for a person to refund or settle, however often the channel calls. */
export function reportPayment(action: string, detail: Record<string, unknown>): void {
  const db = getDb();
  const text = JSON.stringify(detail);
  console.error(`[payment] ${action} ${text}`);
  if (db.prepare('SELECT 1 FROM admin_audit WHERE action = ? AND detail = ?').get(action, text)) return;
  db.prepare('INSERT INTO admin_audit (ts, action, detail) VALUES (?, ?, ?)').run(new Date().toISOString(), action, text);
}
