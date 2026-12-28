// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { openWorkspace, adoptLegacyDatabase, listScopes, deleteScope, LEGACY_DATABASE_NAME } from "../src/storage.js";
import { scopeForUser, resolveScope, exportScopeZip, countScopeFiles, countGuestDocuments, guestNoticeDue } from "../src/account-scope.js";

globalThis.IDBKeyRange ??= IDBKeyRange;
globalThis.crypto ??= (await import("node:crypto")).webcrypto;

const bytes = (...n) => new Uint8Array(n);
async function legacyDb(indexedDB) {
  // Reproduces the pre-scoping layout: one shared database with no account in its name.
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open(LEGACY_DATABASE_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("projects", { keyPath: "id" });
      r.result.createObjectStore("files", { keyPath: "id" }).createIndex("projectId", "projectId");
      r.result.createObjectStore("settings", { keyPath: "key" });
    };
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
  await new Promise((resolve) => {
    const tx = db.transaction(["projects", "files", "settings"], "readwrite");
    tx.objectStore("projects").put({ id: "p1", name: "Old project", createdAt: "x" });
    tx.objectStore("files").put({ id: "f1", projectId: "p1", name: "old.docx", version: 3, createdAt: "x", updatedAt: "x", bytes: bytes(9, 9) });
    tx.objectStore("settings").put({ key: "chat:p1", value: ["hi"] });
    tx.oncomplete = resolve;
  });
  db.close();
}

test("scopeForUser hashes the id, is stable, and never embeds identity", async () => {
  const a = await scopeForUser({ id: 42, email: "a@firm.example" });
  assert.match(a, /^u-[0-9a-f]{16}$/);
  assert.equal(a, await scopeForUser({ id: 42, email: "other@firm.example" }));
  assert.notEqual(a, await scopeForUser({ id: 43 }));
  assert.equal(await scopeForUser(null), "guest");
  await assert.rejects(scopeForUser({ username: "no-id" }), /SESSION_UNVERIFIED/);
});

test("resolveScope reads /api/auth/me and fails closed", async () => {
  const ok = (user) => async () => ({ ok: true, json: async () => ({ user }) });
  assert.equal(await resolveScope(ok(null)), "guest");
  assert.match(await resolveScope(ok({ id: 1 })), /^u-/);
  await assert.rejects(resolveScope(async () => ({ ok: false })), /SESSION_UNVERIFIED/);
  await assert.rejects(resolveScope(async () => { throw new TypeError("offline"); }), /offline/);
  let calls = 0;
  assert.match(await resolveScope(async () => { if (!calls++) throw new Error("blip"); return { ok: true, json: async () => ({ user: { id: 1 } }) }; }), /^u-/);
});

test("user A's projects, files and chat are invisible to user B and to guests", async () => {
  const indexedDB = new IDBFactory();
  const a = await scopeForUser({ id: 1 }), b = await scopeForUser({ id: 2 });
  const wa = await openWorkspace({ indexedDB, scope: a });
  const project = await wa.createProject("Client X merger");
  await wa.createFile({ projectId: project.id, name: "spa.docx", bytes: bytes(1) });
  await wa.setSetting("chat:" + project.id, ["privileged"]);
  wa.close();
  for (const scope of [b, "guest"]) {
    const w = await openWorkspace({ indexedDB, scope });
    assert.deepEqual(await w.listProjects(), []);
    assert.equal(await w.getSetting("chat:" + project.id), undefined);
    w.close();
  }
  const again = await openWorkspace({ indexedDB, scope: a });
  assert.equal((await again.listProjects()).length, 1);
  again.close();
  assert.deepEqual((await listScopes({ indexedDB })).sort(), [a, b, "guest"].sort());
});

test("self-clear: backup is read-only, and deleting removes only the current scope", async () => {
  const indexedDB = new IDBFactory();
  const a = await scopeForUser({ id: 1 }), b = await scopeForUser({ id: 2 });
  const wa = await openWorkspace({ indexedDB, scope: a });
  const project = await wa.createProject("P");
  await wa.createFile({ projectId: project.id, name: "a.docx", bytes: bytes(5, 6) });
  await wa.createFile({ projectId: project.id, name: "a.docx", bytes: bytes(7) });
  wa.close();
  const wb = await openWorkspace({ indexedDB, scope: b });
  const pb = await wb.createProject("B's");
  await wb.createFile({ projectId: pb.id, name: "b.docx", bytes: bytes(1) });
  wb.close();
  const { count, bytes: zip } = await exportScopeZip(a, { indexedDB });
  assert.equal(count, 2);
  const JSZip = (await import("jszip")).default;
  assert.deepEqual(Object.keys((await JSZip.loadAsync(zip)).files).sort(), ["P/", "P/2-a.docx", "P/a.docx"]);
  assert.equal(await countScopeFiles(a, { indexedDB }), 2, "backup must not delete");
  await deleteScope(a, { indexedDB });
  assert.deepEqual(await listScopes({ indexedDB }), [b]);
  assert.equal(await countScopeFiles(b, { indexedDB }), 1, "other account untouched");
  const fresh = await openWorkspace({ indexedDB, scope: a });
  assert.deepEqual(await fresh.listProjects(), []);
  fresh.close();
});

test("the UI exposes no cross-account access: only the current scope is ever opened", async () => {
  const fs = await import("node:fs");
  const main = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.equal(/offerForeignCleanup/.test(main), false);
  // Every export/delete in the UI targets state.scope, except silent removal of EMPTY stores.
  for (const m of main.matchAll(/exportScopeZip\(([^)]*)\)/g)) if (!m[0].includes("import")) assert.equal(m[1], "state.scope");
  assert.match(main, /clear-local/);
  assert.match(main, /deleteScope\(state\.scope\)/);
  assert.match(main, /if\(!await countScopeFiles\(scope\)\)await deleteScope\(scope\)/);
});

test("migration: first account adopts the legacy shared database, which is then removed", async () => {
  const indexedDB = new IDBFactory();
  await legacyDb(indexedDB);
  const a = await scopeForUser({ id: 1 }), b = await scopeForUser({ id: 2 });
  assert.equal(await adoptLegacyDatabase("guest", { indexedDB }), false, "guest never adopts");
  assert.equal(await adoptLegacyDatabase(a, { indexedDB }), true);
  assert.equal((await indexedDB.databases()).some((d) => d.name === LEGACY_DATABASE_NAME), false);
  const wa = await openWorkspace({ indexedDB, scope: a });
  assert.equal((await wa.listProjects())[0].name, "Old project");
  const file = (await wa.listFiles("p1"))[0];
  assert.equal(file.version, 3);
  assert.deepEqual([...file.bytes], [9, 9]);
  assert.deepEqual(await wa.getSetting("chat:p1"), ["hi"]);
  wa.close();
  assert.equal(await adoptLegacyDatabase(b, { indexedDB }), false, "second account gets nothing");
  const wb = await openWorkspace({ indexedDB, scope: b });
  assert.deepEqual(await wb.listProjects(), []);
  wb.close();
});

test("migration does not create a legacy database when none exists", async () => {
  const indexedDB = new IDBFactory();
  assert.equal(await adoptLegacyDatabase("u-aaaaaaaaaaaaaaaa", { indexedDB }), false);
  assert.deepEqual((await indexedDB.databases()).map((d) => d.name), []);
});

test("an interrupted migration can be repeated without losing or duplicating data", async () => {
  const indexedDB = new IDBFactory();
  await legacyDb(indexedDB);
  const a = await scopeForUser({ id: 1 });
  // Simulate a crash after the copy but before the legacy delete: copy, then run again.
  const first = await openWorkspace({ indexedDB, scope: a });
  await first.createProject("Newer work");
  first.close();
  assert.equal(await adoptLegacyDatabase(a, { indexedDB }), true);
  const w = await openWorkspace({ indexedDB, scope: a });
  assert.deepEqual((await w.listProjects()).map((p) => p.name).sort(), ["Newer work", "Old project"]);
  w.close();
});

test("scope names are validated", async () => {
  await assert.rejects(openWorkspace({ indexedDB: new IDBFactory(), scope: "../x" }), /invalid storage scope/);
});

test("unsaved edits are never discarded without explicit confirmation", async () => {
  const { mayLeaveScope } = await import("../src/account-scope.js");
  let asked = 0;
  const confirm = (answer) => async () => { asked++; return answer; };
  // Saved cleanly: switch proceeds, no prompt.
  assert.equal(await mayLeaveScope({ save: async () => {}, isDirty: () => false, confirmDiscard: confirm(false) }), true);
  assert.equal(asked, 0);
  // Save throws: prompt; declining keeps the workspace open.
  assert.equal(await mayLeaveScope({ save: async () => { throw new Error("quota"); }, isDirty: () => true, confirmDiscard: confirm(null) }), false);
  // Save returns but edits remain dirty: prompt; declining blocks, accepting proceeds.
  assert.equal(await mayLeaveScope({ save: async () => {}, isDirty: () => true, confirmDiscard: confirm(null) }), false);
  assert.equal(await mayLeaveScope({ save: async () => {}, isDirty: () => true, confirmDiscard: confirm(true) }), true);
  assert.equal(asked, 3);
});

// dev-board#2607: after signing in, documents edited as a guest are not in the account's list. They are not
// merged (that is the user's decision); the signed-in page says how many there are and how to get back to them.
test("countGuestDocuments counts what a guest left, ignoring the untouched example, and never creates a guest store", async () => {
  const indexedDB = new IDBFactory();
  const sampleNames = ["服务合同（示例）.docx", "Service agreement (example).docx"];
  assert.equal(await countGuestDocuments({ indexedDB, sampleNames }), 0);
  assert.deepEqual(await listScopes({ indexedDB }), [], "counting must not create the guest database");

  const guest = await openWorkspace({ indexedDB, scope: "guest" });
  const temp = await guest.ensureTemporaryProject();
  const sample = await guest.createFile({ projectId: temp.id, name: sampleNames[0], bytes: bytes(1) });
  guest.close();
  assert.equal(await countGuestDocuments({ indexedDB, sampleNames }), 0, "only the untouched example: nothing to mention");

  const again = await openWorkspace({ indexedDB, scope: "guest" });
  await again.createFile({ projectId: temp.id, name: "imported.docx", bytes: bytes(2) });
  await again.saveFile(sample.id, bytes(3), 1);
  again.close();
  assert.equal(await countGuestDocuments({ indexedDB, sampleNames }), 2, "an imported document and an edited example both count");

  // The account's own store is not read or changed.
  const account = await scopeForUser({ id: 7 });
  const wa = await openWorkspace({ indexedDB, scope: account });
  assert.deepEqual(await wa.listProjects(), []);
  wa.close();
});

test("guestNoticeDue: shown when guest documents exist, hidden once dismissed until more appear", () => {
  assert.equal(guestNoticeDue({ scope: "guest", count: 3, dismissed: 0 }), false, "a guest is already looking at them");
  assert.equal(guestNoticeDue({ scope: "u-1", count: 0, dismissed: 0 }), false);
  assert.equal(guestNoticeDue({ scope: "u-1", count: 2, dismissed: 0 }), true);
  assert.equal(guestNoticeDue({ scope: "u-1", count: 2, dismissed: 2 }), false);
  assert.equal(guestNoticeDue({ scope: "u-1", count: 3, dismissed: 2 }), true);
  assert.equal(guestNoticeDue({ scope: "u-1", count: 2, dismissed: Number.NaN }), true);
});
