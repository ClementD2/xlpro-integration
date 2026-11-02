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
const workflow = require("../preview/domain/meeting-workflow");
const at = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";
const final = "2026-01-04T10:00:00.000Z";

test("schema-8 original bytes remain recoverable while undated independent status survives SQLite, restart, backup and replay", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-status-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "evaluation.sqlite");
  let store = openStore(file); store.close();
  const legacy = { ...state.initialSnapshot(), schemaVersion: 8 };
  legacy.workspace = tracking.createProject(legacy.workspace, {
    title: "Existing dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", at);
  legacy.workspace = tracking.addStep(legacy.workspace, "project", "Check conditions", "step", at);
  legacy.workspace = tracking.createMeeting(legacy.workspace, "Existing meeting", "meeting", at);
  legacy.workspace = tracking.updateMeetingDetails(legacy.workspace, "meeting", "Existing meeting", {
    start: "2026-03-29T02:30", end: "", location: "", attendees: [], projectIds: ["project"], agendaExtra: "", notes: ""
  }, later);
  legacy.workspace.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Minutes", projectId: "", by: "Declared author" }];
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
    loaded.snapshot.workspace = tracking.updateProjectStatus(loaded.snapshot.workspace, "project", { mode: "manual", status: "done" }, later);
    delete loaded.snapshot.workspace.projects[0].closedAt;
    const saved = store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    const bad = structuredClone(saved.snapshot); bad.schemaVersion = 8;
    assert.throws(() => store.save(bad, saved.revision), error => error.code === "INVALID_STATE");
    assert.deepEqual(store.load(), saved);
    store.close(); store = openStore(file);
    assert.deepEqual(store.load(), saved);
    const backup = parseBackup(createBackup(saved.snapshot, "0.11.0", final));
    assert.deepEqual(backup.snapshot, saved.snapshot);
    const fixture = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
    const displayed = state.materialize(backup.snapshot, fixture, workflow);
    assert.equal(displayed.projects.at(-1).status, "Terminé");
    assert.equal(displayed.projects.at(-1).next, "Dossier déclaré terminé");
    assert.equal(displayed.projects.at(-1).closedAt, undefined);
    assert.deepEqual(backup.snapshot.workspace.projects[0].steps, legacy.workspace.projects[0].steps);
    const restored = store.restore();
    assert.deepEqual(restored.snapshot.workspace, legacy.workspace);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    assert.equal(JSON.parse(connection.prepare("SELECT payload FROM current_state").get().payload).schemaVersion, 12);
    const recovered = store.restoreBackup(backup.snapshot, restored.revision);
    assert.deepEqual(recovered.snapshot, saved.snapshot);
    assert.equal(Object.hasOwn(recovered.snapshot.workspace.projects[0], "closedAt"), false);
  } finally { connection.close(); store.close(); }
});
