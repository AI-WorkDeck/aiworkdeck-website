// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
export const LOW_STORAGE_BYTES = 100 * 1024 * 1024; // five documents of the largest size

/**
 * Whether less than LOW_STORAGE_BYTES is left. Chrome's estimate() always reports about 10 GB free, whatever the real
 * limit is, so the space is also asked for: growing a private file checks the limit without writing data, and it is dropped again.
 */
export async function storageLow(storage = globalThis.navigator?.storage) {
  const {usage, quota} = await storage?.estimate?.().catch(() => ({})) ?? {};
  if (quota > 0 && quota - usage < LOW_STORAGE_BYTES) return true;
  try {
    const name = 'space-check-' + crypto.randomUUID(), dir = await storage.getDirectory();
    let writable;
    try {
      writable = await (await dir.getFileHandle(name, {create: true})).createWritable();
      await writable.truncate(LOW_STORAGE_BYTES); return false;
    } finally { await writable?.abort().catch(() => {}); await dir.removeEntry(name).catch(() => {}); }
  } catch (error) { return error?.name === 'QuotaExceededError'; }
}
