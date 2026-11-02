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
const annual = require("../preview/domain/annual-workflow");
const at = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";

for (const version of [6, 7, 8]) test(`version-${version} original bytes survive read, checkpoint and restore while current preservation fields round-trip`, t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-preservation-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "evaluation.sqlite");
  let store = openStore(file); store.close();
  const legacy = { ...state.initialSnapshot(), schemaVersion: version };
  legacy.workspace = tracking.createProject(legacy.workspace, {
    title: "Existing dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", at);
  legacy.workspace = tracking.addStep(legacy.workspace, "project", "Check", "step", at);
  legacy.workspace = tracking.updateStep(legacy.workspace, "project", "step", "Check", "ok", at);
  legacy.workspace = tracking.correctStepCompletion(legacy.workspace, "project", "step", "2024-02-29", "UTC", at);
  legacy.workspace = tracking.createMeeting(legacy.workspace, "Existing meeting", "meeting", at);
  const payload = JSON.stringify(legacy, null, 2);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const rawBytes = fs.readFileSync(file);
    const loaded = store.load();
    assert.equal(loaded.snapshot.schemaVersion, 12);
    assert.deepEqual(loaded.snapshot.workspace, legacy.workspace);
    assert.equal(connection.prepare("SELECT payload FROM current_state").get().payload, payload);
    assert.deepEqual(fs.readFileSync(file), rawBytes);
    const notes = "  Notes\r\nwith a preserved line ending and <script>inert text</script>  ";
    const by = "  Synthetic author <img src=x>  ";
    loaded.snapshot.workspace = tracking.updateProjectNotes(loaded.snapshot.workspace, "project", notes, later);
    loaded.snapshot.workspace = tracking.addPoint(loaded.snapshot.workspace, "project", { kind: "note", text: "Recorded", by }, "point", later);
    loaded.snapshot.workspace = annual.saveEntity(loaded.snapshot.workspace, "goal", { name: "Goal", year: 2026, target: 12 }, "goal");
    const context = { start: "2026-03-29T02:30", end: "", location: "  Synthetic location  ",
      attendees: ["Declared participant"], projectIds: ["project"], agendaExtra: "Agenda\r\nunchanged",
      notes: "Minutes\r\nunchanged", icsUid: "inert-calendar-identifier" };
    loaded.snapshot.workspace = tracking.updateMeetingDetails(loaded.snapshot.workspace, "meeting", "Existing meeting", context, later);
    loaded.snapshot.workspace.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Recorded", projectId: "", by }];
    const saved = store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    assert.equal(saved.snapshot.workspace.projects[0].status, "done");
    store.close(); store = openStore(file);
    assert.deepEqual(store.load(), saved);
    const encoded = createBackup(saved.snapshot, "0.10.0", later);
    const backup = parseBackup(encoded);
    assert.deepEqual(backup.snapshot, saved.snapshot);
    assert.equal(backup.snapshot.workspace.projects[0].notes, notes);
    assert.equal(backup.snapshot.workspace.projects[0].points[0].by, by);
    assert.equal(backup.snapshot.workspace.goals[0].target, 12);
    assert.deepEqual(backup.snapshot.workspace.meetings[0].context, context);
    assert.equal(backup.snapshot.workspace.meetings[0].outcomes[0].by, by);
    const restored = store.restore();
    assert.deepEqual(restored.snapshot.workspace, legacy.workspace);
    assert.equal(restored.snapshot.schemaVersion, 12);
    const recovered = store.restoreBackup(backup.snapshot, restored.revision);
    assert.deepEqual(recovered.snapshot, saved.snapshot);
    assert.equal(recovered.snapshot.workspace.projects[0].steps[0].completedOn, "2024-02-29");
  } finally { connection.close(); store.close(); }
});
