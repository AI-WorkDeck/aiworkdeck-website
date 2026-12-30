// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import JSZip from 'jszip';
import {GUEST_SCOPE, openWorkspace, listScopes} from './storage.js';

/**
 * Local data is partitioned by signed-in account. The partition name is a salted SHA-256
 * of the website user id (never the email or username), truncated to 16 hex characters.
 * It only separates users of one browser profile; it is not a secret.
 */
export async function scopeForUser(user, cryptoApi = globalThis.crypto) {
  if (!user) return GUEST_SCOPE;
  if (user.id === undefined || user.id === null || user.id === '') throw new Error('SESSION_UNVERIFIED');
  const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode('aiworkdeck-web-workbench:' + String(user.id)));
  return 'u-' + [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Asks the website who is signed in. Fails closed: when the session cannot be verified
 * we throw rather than guess, so another person's documents are never shown by mistake.
 */
export async function resolveScope(fetcher = globalThis.fetch.bind(globalThis), cryptoApi = globalThis.crypto) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetcher('/api/auth/me', {credentials: 'same-origin', cache: 'no-store'});
      if (!response.ok) throw new Error('SESSION_UNVERIFIED');
      const body = await response.json();
      if (!body || typeof body !== 'object' || !('user' in body)) throw new Error('SESSION_UNVERIFIED');
      return scopeForUser(body.user, cryptoApi);
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

/** Bundles every DOCX of one scope (grouped by project, recently deleted ones apart) into a ZIP for backup before deletion. */
export async function exportScopeZip(scope, {indexedDB} = {}) {
  const workspace = await openWorkspace({indexedDB, scope});
  try {
    const zip = new JSZip(), used = new Set();
    let count = 0;
    const add = (folder, file) => {
      let path = `${folder}/${file.name}`;
      for (let n = 2; used.has(path); n++) path = `${folder}/${n}-${file.name}`;
      used.add(path);
      zip.file(path, file.bytes);
      count++;
    };
    for (const project of await workspace.listProjects()) for (const file of await workspace.listFiles(project.id)) add(project.name, file);
    for (const file of await workspace.listDeletedFiles()) add('Recently deleted', file);
    return {count, bytes: count ? await zip.generateAsync({type: 'uint8array'}) : null};
  } finally { workspace.close(); }
}

/** Number of documents stored in a scope, recently deleted ones included (0 means nothing would be lost by deleting it). */
export async function countScopeFiles(scope, {indexedDB} = {}) {
  const workspace = await openWorkspace({indexedDB, scope});
  try {
    let count = (await workspace.listDeletedFiles()).length;
    for (const project of await workspace.listProjects()) count += (await workspace.listFiles(project.id)).length;
    return count;
  } finally { workspace.close(); }
}

/**
 * Documents a guest left in this browser (dev-board#2607), not counting the example the workbench
 * creates on a first visit while it is still untouched. Read-only; never creates the guest store.
 * Guest documents are not merged into an account: the signed-in page only says they exist.
 */
export async function countGuestDocuments({indexedDB, sampleNames = []} = {}) {
  if (!(await listScopes({indexedDB})).includes(GUEST_SCOPE)) return 0;
  const workspace = await openWorkspace({indexedDB, scope: GUEST_SCOPE});
  try {
    let count = 0;
    for (const project of await workspace.listProjects()) {
      for (const file of await workspace.listFiles(project.id)) if (!(file.version === 1 && sampleNames.includes(file.name))) count++;
    }
    return count;
  } finally { workspace.close(); }
}

/** Whether a signed-in page should say that guest documents exist: yes, unless dismissed at this count or more. */
export function guestNoticeDue({scope, count, dismissed}) {
  return scope !== GUEST_SCOPE && count > 0 && !(count <= dismissed);
}

/**
 * Decides whether the page may close the current account's workspace. Edits are saved
 * first; if any remain unsaved, proceeding requires explicit confirmation.
 */
export async function mayLeaveScope({save, isDirty, confirmDiscard}) {
  let saved = true;
  try { await save(); saved = !isDirty(); } catch { saved = false; }
  return saved || (await confirmDiscard()) === true;
}
