// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import JSZip from "jszip";
import { openWorkspace, TEMPORARY_PROJECT_ID, KEEP_DELETED_DAYS } from "../src/storage.js";
import { countScopeFiles, countGuestDocuments, exportScopeZip } from "../src/account-scope.js";
import { ConversationStore } from "../src/conversations.js";
import { storageLow } from "../src/storage-space.js";
import { projectLocales } from "../src/project-locales.js";

globalThis.IDBKeyRange ??= IDBKeyRange;
const DAY = 86400000;

async function setup(scope = "guest") {
  const indexedDB = new IDBFactory(), db = await openWorkspace({ indexedDB, scope });
  await db.ensureTemporaryProject();
  const project = await db.createProject("Drafts");
  const file = await db.createFile({ projectId: project.id, name: "a.docx", bytes: new Uint8Array([1, 2]) });
  return { indexedDB, db, project, file };
}

test("a deleted document leaves its project and comes back unchanged", async () => {
  const { db, project, file } = await setup();
  await db.saveFile(file.id, new Uint8Array([3, 4]), 1);
  assert.equal(await db.deleteFile(file.id), true);
  assert.equal(await db.deleteFile(file.id), false, "deleting twice changes nothing");
  assert.deepEqual(await db.listFiles(project.id), []);
  assert.equal(await db.getFile(file.id), undefined);
  await assert.rejects(db.renameFile(file.id, "b.docx"), /File not found/);
  await assert.rejects(db.saveFile(file.id, new Uint8Array([9]), 2), /File not found/);
  const target = await db.createProject("Target");
  await assert.rejects(db.copyToProject({ sourceId: project.id, targetId: target.id, fileIds: [file.id] }), /Source file not found/);
  const [entry] = await db.listDeletedFiles();
  assert.deepEqual([entry.id, entry.name, entry.daysLeft], [file.id, "a.docx", KEEP_DELETED_DAYS]);
  const restored = await db.restoreFile(file.id);
  assert.deepEqual([restored.id, restored.projectId, restored.name, restored.version, [...restored.bytes]], [file.id, project.id, "a.docx", 2, [3, 4]]);
  assert.equal("deletedAt" in restored || "deletedFrom" in restored, false);
  assert.equal(await db.restoreFile(file.id), null, "restoring twice changes nothing");
  assert.equal((await db.listFiles(project.id)).length, 1);
  assert.deepEqual(await db.listDeletedFiles(), []);
  assert.equal((await db.saveFile(file.id, new Uint8Array([5]), 2)).version, 3);
  db.close();
});

test("a document whose project is gone comes back in the temporary project", async () => {
  const { db, project, file } = await setup();
  await db.deleteFile(file.id);
  await db.deleteProject(project.id);
  assert.equal((await db.restoreFile(file.id)).projectId, TEMPORARY_PROJECT_ID);
  db.close();
});

test("a document deleted 30 days ago is marked, and nothing removes it unasked", async () => {
  const { indexedDB, db, project, file } = await setup();
  const second = await db.createFile({ projectId: project.id, name: "b.docx", bytes: new Uint8Array([7]) });
  const now = Date.now();
  await db.deleteFile(file.id, now - 30 * DAY);
  await db.deleteFile(second.id, now - 30 * DAY + 60000);
  db.close();
  const again = await openWorkspace({ indexedDB });
  await again.ensureTemporaryProject();
  assert.deepEqual((await again.listDeletedFiles(now)).map((f) => [f.name, f.daysLeft, f.expired]), [["b.docx", 1, false], ["a.docx", 0, true]]);
  assert.deepEqual((await again.listDeletedFiles(now + 3650 * DAY)).map((f) => f.expired), [true, true], "a clock far ahead marks them all, no more");
  assert.deepEqual([...(await again.restoreFile(file.id)).bytes], [1, 2]);
  again.close();
});

test("deleting for good removes only the deletions the user was asked about", async () => {
  const { db, project, file } = await setup();
  const add = (name) => db.createFile({ projectId: project.id, name, bytes: new Uint8Array([7]) });
  const restored = await add("restored.docx"), again = await add("again.docx");
  // Deleted again in the very same millisecond: the time alone would not tell the two deletions apart
  const now = Date.now();
  for (const f of [file, restored, again]) await db.deleteFile(f.id, now);
  const listed = await db.listDeletedFiles();
  await db.restoreFile(restored.id);
  await db.restoreFile(again.id);
  await db.deleteFile(again.id, now);
  assert.deepEqual(await db.eraseDeleted(listed), [file.id]);
  assert.equal((await db.getFile(restored.id)).name, "restored.docx");
  assert.deepEqual((await db.listDeletedFiles()).map((f) => f.id), [again.id]);
  assert.equal(await db.restoreFile(file.id), null);
  assert.deepEqual(await db.eraseDeleted(listed), [], "asking twice removes nothing more");
  db.close();
});

test("without room to move it, only the version the user was asked about is deleted", async () => {
  const { db, file } = await setup();
  const { version } = await db.getFile(file.id);
  await db.saveFile(file.id, new Uint8Array([3]), version);
  assert.equal(await db.eraseInPlace(file.id, version), false, "saved again since");
  await db.deleteFile(file.id);
  assert.equal(await db.eraseInPlace(file.id, version + 1), false, "moved to recently deleted since");
  await db.restoreFile(file.id);
  assert.equal(await db.eraseInPlace(file.id, version + 1), true);
  assert.equal(await db.getFile(file.id), undefined);
  db.close();
});

test("clearing everything stops when a document changed after the question", async () => {
  const { db, project, file } = await setup();
  const changes = [
    () => db.saveFile(file.id, new Uint8Array([3]), 1),
    () => db.deleteFile(file.id),
    () => db.restoreFile(file.id),
    () => db.createFile({ projectId: project.id, name: "new.docx", bytes: new Uint8Array([4]) }),
  ];
  for (const change of changes) {
    const seen = await db.fileStates();
    await change();
    assert.equal(await db.clearAll(seen), false);
  }
  assert.equal((await db.listFiles(project.id)).length, 2);
  assert.equal(await db.clearAll(await db.fileStates()), true);
  assert.deepEqual([await db.listProjects(), await db.listDeletedFiles()], [[], []]);
  db.close();
});

test("another account's store with only recently deleted documents is not empty, and the backup has them", async () => {
  const { indexedDB, db, file } = await setup("u-aaaaaaaaaaaaaaaa");
  await db.deleteFile(file.id);
  db.close();
  assert.equal(await countScopeFiles("u-aaaaaaaaaaaaaaaa", { indexedDB }), 1, "it would otherwise be tidied away silently");
  const { count, bytes } = await exportScopeZip("u-aaaaaaaaaaaaaaaa", { indexedDB });
  assert.equal(count, 1);
  assert.deepEqual(Object.keys((await JSZip.loadAsync(bytes)).files), ["Recently deleted/", "Recently deleted/a.docx"]);
});

test("the guest notice does not count documents the guest deleted", async () => {
  const { indexedDB, db, file } = await setup();
  await db.deleteFile(file.id);
  db.close();
  assert.equal(await countGuestDocuments({ indexedDB }), 0);
});

test("storage is low when the browser says so, or refuses the space when asked", async () => {
  const MB = 1024 * 1024, calls = [];
  const storage = (left, { limit = Infinity, error = "QuotaExceededError" } = {}) => ({
    estimate: async () => ({ usage: 5 * MB, quota: (5 + left) * MB }),
    getDirectory: async () => ({
      getFileHandle: async () => ({ createWritable: async () => ({
        truncate: async (size) => { if (size > limit * MB) throw Object.assign(new Error(), { name: error }); },
        abort: async () => { calls.push("abort"); },
      }) }),
      removeEntry: async () => { calls.push("remove"); },
    }),
  });
  assert.equal(await storageLow(storage(99)), true);
  assert.equal(await storageLow(storage(10240)), false);
  assert.equal(await storageLow(storage(10240, { limit: 90 })), true, "Chrome reports 10 GB free but has less");
  assert.deepEqual(calls, ["abort", "remove", "abort", "remove"], "nothing is left behind");
  assert.equal(await storageLow(storage(10240, { limit: 90, error: "SecurityError" })), false, "any other refusal is not a full storage");
  const full = storage(10240), dir = await full.getDirectory();
  full.getDirectory = async () => ({ ...dir, getFileHandle: async () => ({ createWritable: async () => { throw Object.assign(new Error(), { name: "QuotaExceededError" }); } }) });
  calls.length = 0;
  assert.equal(await storageLow(full), true, "refused before writing starts");
  assert.deepEqual(calls, ["remove"], "the empty file goes too");
  assert.equal(await storageLow({ estimate: async () => ({ usage: 0, quota: 10240 * MB }) }), false, "no private files: trust the estimate");
  assert.equal(await storageLow(undefined), false);
});

test("recently deleted has every text in every site locale", async () => {
  const { deletedLocales } = await import("../src/deleted-locales.js");
  assert.deepEqual(Object.keys(deletedLocales).sort(), Object.keys(projectLocales).sort());
  const slots = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  for (const [locale, texts] of Object.entries(deletedLocales)) {
    assert.deepEqual(Object.keys(texts), Object.keys(deletedLocales.en));
    for (const [key, value] of Object.entries(texts)) {
      assert.ok(typeof value === "string" && value.length, `${locale}.${key}`);
      assert.deepEqual(slots(value), slots(deletedLocales.en[key]), `${locale}.${key}`);
    }
    for (const key of ["deleteHint", "description"]) assert.match(texts[key], new RegExp(`\\b${KEEP_DELETED_DAYS}|${KEEP_DELETED_DAYS}`), `${locale}.${key}`);
  }
});

test("after everything is cleared, a tab that was already open can store nothing it still holds", async () => {
  const { indexedDB, db, project, file } = await setup(); let told = 0;
  const other = await openWorkspace({ indexedDB, onCleared: () => { told += 1; } });
  const gone = await db.createFile({ projectId: project.id, name: "gone.docx", bytes: new Uint8Array([5]) }); await db.deleteFile(gone.id);
  const chat = new ConversationStore(other); await chat.load(TEMPORARY_PROJECT_ID); await chat.save(TEMPORARY_PROJECT_ID, [{ role: "user", content: "OLD" }]);
  const deleted = await other.listDeletedFiles(), states = await db.fileStates();
  const late = [];
  const clearing = db.clearAll(states);
  late.push(db.setSetting("late", "OLD")); // asked for in the clearing tab itself while it was being cleared
  const refused = assert.rejects(late[0], { code: "CLEARED_ELSEWHERE" });
  assert.equal(await clearing, true); await refused;
  assert.equal(told, 0);
  const { bytes } = file, projectId = TEMPORARY_PROJECT_ID;
  const attempts = {
    chat: () => chat.save(projectId, [{ role: "user", content: "OLD" }]), newChat: () => chat.change(projectId, "new"),
    loadChat: () => chat.load(projectId), receipt: () => chat.updateReceipt(projectId, chat.data(projectId).activeId, "r", {}),
    setting: () => other.setSetting("tabs:" + projectId, { tabs: [file.id] }), project: () => other.createProject("OLD"),
    temporary: () => other.ensureTemporaryProject(), rename: () => other.renameProject(project.id, "OLD"), save: () => other.saveFile(file.id, bytes, 1),
    renameFile: () => other.renameFile(file.id, "OLD.docx"), restore: () => other.restoreFile(gone.id), erase: () => other.eraseDeleted(deleted),
    list: () => other.listProjects(), clear: () => other.clearAll(states),
  };
  for (const [name, attempt] of Object.entries(attempts)) await assert.rejects(attempt(), { code: "CLEARED_ELSEWHERE" }, name);
  // Also once the tab that cleared has started over and there is a project to put things in again
  await db.ensureTemporaryProject();
  await assert.rejects(other.createFile({ projectId, name: "OLD.docx", bytes }), { code: "CLEARED_ELSEWHERE" });
  assert.equal(told, Object.keys(attempts).length + 1);
  assert.deepEqual([await db.listFiles(projectId), await db.listDeletedFiles(), await db.getSetting("conversations:" + projectId), await db.getSetting("late")], [[], [], undefined, undefined]);
  // Opened again it works, and clearing a second time shuts out that generation too
  const reopened = await openWorkspace({ indexedDB }); await reopened.createFile({ projectId, name: "new.docx", bytes });
  assert.equal(await db.clearAll(await db.fileStates()), true); await assert.rejects(reopened.ensureTemporaryProject(), { code: "CLEARED_ELSEWHERE" });
});

test("a tab that still holds a document deleted for good elsewhere cannot store it again", async () => {
  for (const erase of [(db, files) => db.eraseDeleted(files), (db, files) => db.eraseDeleted(files.filter((f) => f.expired))]) {
    const { indexedDB, db, file } = await setup(), other = await openWorkspace({ indexedDB });
    await db.deleteFile(file.id, Date.now() - 31 * DAY);
    assert.deepEqual(await erase(db, await db.listDeletedFiles()), [file.id]);
    await assert.rejects(other.saveFile(file.id, file.bytes, 1), /File not found/);
    await assert.rejects(other.renameFile(file.id, "b.docx"), /File not found/);
    assert.equal(await other.restoreFile(file.id), null);
    assert.deepEqual(await db.listDeletedFiles(), []); assert.equal(await db.getFile(file.id), undefined);
  }
});
