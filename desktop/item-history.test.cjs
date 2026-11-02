"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openStore } = require("./store.cjs");
const { createBackup, parseBackup } = require("./backup.cjs");
const state = require("../preview/domain/evaluation-state");
const tracking = require("../preview/domain/tracking-workflow");
const at = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";
const final = "2026-01-04T10:00:00.000Z";

test("schema-9 bytes and complete histories remain recoverable while undated baselines survive SQLite, backup, restoration and real edits", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-item-history-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "evaluation.sqlite");
  let store = openStore(file); store.close();
  const legacy = { ...state.initialSnapshot(), schemaVersion: 9 };
  legacy.workspace = tracking.createProject(legacy.workspace, {
    title: "Existing dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", at);
  legacy.workspace = tracking.addItem(legacy.workspace, "project", { title: "Recorded", ref: "", type: "bug" }, "recorded", at);
  legacy.workspace = tracking.updateItem(legacy.workspace, "project", "recorded", { title: "Recorded", ref: "", state: "done" }, later);
  const payload = JSON.stringify(legacy, null, 2);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const bytes = fs.readFileSync(file);
    const loaded = store.load();
    assert.equal(loaded.snapshot.schemaVersion, 12);
    assert.deepEqual(fs.readFileSync(file), bytes);
    assert.deepEqual(loaded.snapshot.workspace, legacy.workspace);
    for (const known of ["open", "wip", "done"]) {
      loaded.snapshot.workspace.projects[0].items.push({
        id: `partial-${known}`, type: "feature", title: `Known ${known}`, ref: "  Exact\r\nreference  ",
        createdAt: at, state: known, historyBaseline: { state: known }, history: []
      });
    }
    const saved = store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    const bad = { ...saved.snapshot, schemaVersion: 9 };
    assert.throws(() => store.save(bad, saved.revision), error => error.code === "INVALID_STATE");
    assert.deepEqual(store.load(), saved);
    store.close(); store = openStore(file);
    assert.deepEqual(store.load(), saved);
    const backup = parseBackup(createBackup(saved.snapshot, "0.12.0", final));
    assert.deepEqual(backup.snapshot, saved.snapshot);
    const restored = store.restore();
    assert.deepEqual(restored.snapshot.workspace, legacy.workspace);
    assert.equal(restored.snapshot.schemaVersion, 12);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    const recovered = store.restoreBackup(backup.snapshot, restored.revision);
    assert.deepEqual(recovered.snapshot, saved.snapshot);
    const next = structuredClone(recovered.snapshot);
    next.workspace = tracking.updateItem(next.workspace, "project", "partial-done", {
      title: "Known done", ref: "  Exact\r\nreference  ", state: "open"
    }, final);
    const committed = store.save(next, recovered.revision);
    store.close(); store = openStore(file);
    assert.deepEqual(store.load(), committed);
    assert.deepEqual(parseBackup(createBackup(committed.snapshot, "0.12.0", final)).snapshot, committed.snapshot);
    const items = committed.snapshot.workspace.projects[0].items;
    assert.deepEqual(items[0], legacy.workspace.projects[0].items[0]);
    assert.deepEqual(items[1].history, []);
    assert.equal(Object.hasOwn(items[1], "updatedAt"), false);
    assert.deepEqual(items[3].historyBaseline, { state: "done" });
    assert.deepEqual(items[3].history, [{ state: "open", at: final }]);
    assert.equal(items[3].updatedAt, final);
    assert.equal(items[3].ref, "  Exact\r\nreference  ");
  } finally { connection.close(); store.close(); }
});
