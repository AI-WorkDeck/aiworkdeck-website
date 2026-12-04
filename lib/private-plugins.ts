// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { User } from './users';

/**
 * Private plugins (dev-board #1934): reviewed and signed like any other, but listed and downloadable
 * only for allowlisted accounts, and never shown on the public web store.
 *
 * The ids live here so a missing or broken env value can never make one public (fail closed).
 * Access is granted by env: PRIVATE_PLUGIN_ACCESS='{"aifirm-partner-bsh":["username-or-email", ...]}'.
 */
const PRIVATE_PLUGINS: ReadonlySet<string> = new Set(['aifirm-partner-bsh']);

export function isPrivatePlugin(id: string): boolean {
  return PRIVATE_PLUGINS.has(id);
}

function allowlist(id: string): string[] {
  try {
    const parsed = JSON.parse(process.env.PRIVATE_PLUGIN_ACCESS || '{}');
    const list = parsed && typeof parsed === 'object' && Object.hasOwn(parsed, id) ? parsed[id] : [];
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string').map(v => v.trim().toLowerCase()) : [];
  } catch {
    return [];
  }
}

/** Public plugins: everyone. Private plugins: only accounts named (username or email) in the allowlist. */
export function mayAccessPlugin(id: string, user: User | null): boolean {
  if (!isPrivatePlugin(id)) return true;
  if (!user) return false;
  const names = allowlist(id);
  return names.includes(user.username.toLowerCase()) || (!!user.email && names.includes(user.email.toLowerCase()));
}
