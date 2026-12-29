import { test } from "node:test";
import assert from "node:assert/strict";
import { withProjectStoreLock, writeProjectStore, ProjectStorageConflictError, createProjectStore, addProject, exportProject, importProject, loadProjectStore, recoverProjectStore, serializeProjectStore, type Project } from "../src/network/projects.ts";
import { assignFolder, moveProject, purgeProject, removeProjectVersion, restoreProjectVersion, saveProjectVersion } from "../src/network/projectLibrary.ts";
import { buildTemplate, defaultsFor } from "../src/network/templates.ts";

const original = buildTemplate(defaultsFor("home"));
const blank: Project = { id: "blank", name: "Empty", topology: { nodes: [], edges: [] } };
const date = "2026-12-25T10:00:00.000Z";
const reload = (store: ReturnType<typeof createProjectStore>) => loadProjectStore(serializeProjectStore(store), null, original);

test("client folders, version snapshots, archives and trash survive storage and restoration", () => {
  let store = createProjectStore(original, "Office", "a");
  store = assignFolder(store, "a", " Client A ");
  store = saveProjectVersion(store, "a", "v1", "Before changes", date);
  const snapshot = store.projects[0].versions![0].snapshot;
  store.projects[0].topology.nodes[0].data.hostname = "CHANGED";
  assert.notEqual(snapshot.topology.nodes[0].data.hostname, "CHANGED");
  store = reload(moveProject(store, "a", "projects", "archived", blank));
  assert.equal(store.activeProjectId, "blank");
  assert.equal(store.archived![0].folder, "Client A");
  assert.equal(store.archived![0].versions![0].label, "Before changes");
  store = reload(moveProject(store, "a", "archived", "trash", blank));
  assert.equal(store.trash![0].id, "a");
  assert.equal(store.archived, undefined);
  store = reload(moveProject(store, "a", "trash", "projects", blank));
  assert.equal(store.activeProjectId, "a");
  assert.equal(store.trash, undefined);
  store = restoreProjectVersion(store, "a", "v1", "restored", "Restored Office");
  assert.equal(store.activeProjectId, "restored");
  assert.deepEqual(store.projects.find(project => project.id === "restored")!.topology, JSON.parse(JSON.stringify(snapshot.topology)));
  assert.equal(store.projects.find(project => project.id === "a")!.topology.nodes[0].data.hostname, "CHANGED");
});

test("archive and trash prevent ID collisions and permanent deletion removes only the target", () => {
  let store = createProjectStore(original, "Office", "a");
  store = moveProject(store, "a", "projects", "trash", blank);
  store = addProject(store, { ...blank, id: "a", name: "Imported" });
  assert.equal(store.activeProjectId, "a-2");
  store = purgeProject(store, "a");
  assert.equal(store.trash, undefined);
  assert.ok(store.projects.some(project => project.id === "a-2"));
});

test("versioned project export round trips including folder and snapshots", () => {
  let store = assignFolder(createProjectStore(original, "Office", "a"), "a", "Client A");
  store = saveProjectVersion(store, "a", "v1", "Baseline", date);
  const project = store.projects[0];
  assert.deepEqual(importProject(exportProject(project)), JSON.parse(JSON.stringify(project)));
  assert.equal(saveProjectVersion(store, "a", "v1", "Duplicate ID", date).projects[0].versions!.length, 1);
  store = removeProjectVersion(store, "a", "v1");
  assert.equal(reload(store).projects[0].versions, undefined);
});

test("version imports and archived exports retain only supported project fields", () => {
  let store = createProjectStore(original, "Office", "a");
  store = saveProjectVersion(store, "a", "v1", "Baseline", date);
  const raw = JSON.parse(exportProject(store.projects[0]));
  raw.project.versions[0].snapshot.topology.nodes[0].data.password = "not-a-project-field";
  raw.project.versions[0].snapshot.secret = "not-a-project-field";
  const imported = importProject(JSON.stringify(raw));
  assert.ok(!exportProject(imported).includes("not-a-project-field"));
  const archived = moveProject({ ...store, projects: [imported] }, "a", "projects", "archived", blank);
  assert.ok(!serializeProjectStore(archived).includes("not-a-project-field"));
});


test("a stale session cannot overwrite a newer local save", () => {
  let value: string | null = null;
  const storage = { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
  const store = createProjectStore(original, "Office", "a");
  const first = writeProjectStore(storage, "test", null, store);
  const newer = addProject(store, blank);
  const latest = writeProjectStore(storage, "test", first, newer);
  assert.throws(() => writeProjectStore(storage, "test", first, store), ProjectStorageConflictError);
  assert.equal(value, latest);
  assert.equal(writeProjectStore(storage, "test", first, newer), latest);
});


test("recover the previous save when storage is unavailable or malformed", () => {
  const store = createProjectStore(original, "Office", "a");
  const saved = serializeProjectStore(store);
  const recovery = recoverProjectStore(saved, null, blank.topology);
  assert.equal(recovery.unreadable, null);
  assert.equal(recovery.store.activeProjectId, "a");
  const corrupt = '{"version":3,"projects":[';
  const fallback = recoverProjectStore(corrupt, JSON.stringify(original), blank.topology);
  assert.equal(fallback.unreadable, corrupt);
  assert.equal(fallback.store.projects[0].topology.nodes.length, original.nodes.length);
  assert.equal(recoverProjectStore("", null, original).unreadable, "");
  const storage = { getItem: () => saved, setItem: () => { throw new DOMException("Quota exceeded", "QuotaExceededError"); } };
  assert.throws(() => writeProjectStore(storage, "test", saved, addProject(store, blank)), /Quota exceeded/);
  assert.equal(storage.getItem(), saved);
});

test("a concurrent replacement during a save is detected before marking it saved", () => {
  const store = createProjectStore(original, "Office", "a");
  const saved = serializeProjectStore(store);
  const concurrent = serializeProjectStore(addProject(store, { ...blank, id: "other" }));
  let value = saved;
  const storage = { getItem: () => value, setItem: () => { value = concurrent; } };
  assert.throws(() => writeProjectStore(storage, "test", saved, addProject(store, blank)), ProjectStorageConflictError);
  assert.equal(value, concurrent);
});

test("saving after a temporary quota failure preserves the latest recoverable project version", () => {
  const initial = createProjectStore(original, "Office", "a");
  const withVersion = saveProjectVersion(initial, "a", "before", "Baseline", date);
  const saved = serializeProjectStore(withVersion);
  let value = saved, available = false;
  const storage = { getItem:()=>value,setItem:(_key:string,next:string)=>{if(!available)throw new DOMException("Quota exceeded","QuotaExceededError");value=next;} };
  const edited = addProject(withVersion, blank);
  assert.throws(()=>writeProjectStore(storage,"test",saved,edited),/Quota exceeded/);
  assert.equal(value,saved);
  available = true;
  const latest = writeProjectStore(storage,"test",saved,edited);
  assert.notEqual(latest,saved);
  const recovered=loadProjectStore(latest,null,original);
  assert.equal(recovered.activeProjectId,"blank");
  assert.equal(recovered.projects.find(project=>project.id==="a")?.versions?.[0].id,"before");
  assert.throws(()=>writeProjectStore(storage,"test",saved,withVersion),ProjectStorageConflictError);
  assert.equal(value,latest);
});

test("exclusive library and autosave transactions preserve the first committed revision", async () => {
  let value: string | null = null;
  let tail = Promise.resolve();
  const locks = {
    request(name: string, options: {mode: string}, operation: () => unknown) {
      assert.equal(name, "network-studio-project-store:test");
      assert.equal(options.mode, "exclusive");
      const next = tail.then(operation);
      tail = next.then(() => {}, () => {});
      return next;
    },
  } as unknown as LockManager;
  const storage = { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
  const initial = createProjectStore(original, "Office", "a");
  const baseline = writeProjectStore(storage, "test", null, initial);
  const first = withProjectStoreLock("test", () => writeProjectStore(storage, "test", baseline, addProject(initial, blank)), locks);
  const second = withProjectStoreLock("test", () => writeProjectStore(storage, "test", baseline, addProject(initial, {...blank, id:"other"})), locks);
  const saved = await first;
  await assert.rejects(second, ProjectStorageConflictError);
  assert.equal(value, saved);
  assert.equal(await withProjectStoreLock("test", () => storage.getItem(), undefined), saved);
});

test("without Web Locks, a stale or interrupted save retains the committed project", async () => {
  const originalStore = createProjectStore(original, "Office", "a");
  let value: string | null = serializeProjectStore(originalStore);
  const old = value;
  const storage = { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
  const saved = await withProjectStoreLock("test", () => writeProjectStore(storage, "test", old, addProject(originalStore, blank)), null);
  await assert.rejects(withProjectStoreLock("test", () => writeProjectStore(storage, "test", old, originalStore), null), ProjectStorageConflictError);
  await assert.rejects(withProjectStoreLock("test", () => { throw new Error("interrupted"); }, null), /interrupted/);
  assert.equal(value, saved);
});
