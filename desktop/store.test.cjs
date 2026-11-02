"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");
const { openStore } = require("./store.cjs");
const { initialSnapshot, validateSnapshot, materialize } = require("../preview/domain/evaluation-state");
const workflow = require("../preview/domain/meeting-workflow");
const tracking = require("../preview/domain/tracking-workflow");
const temporary = t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-store-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, "evaluation.sqlite");
};
const expectCode = (callback, code) => assert.throws(callback, error => error.code === code);
const closedAt = "2026-10-30T08:00:00.000Z";

test("first open persists only fixtures and restart reloads the committed snapshot", t => {
  const file = temporary(t);
  let store = openStore(file);
  const first = store.load();
  assert.equal(first.revision, 1);
  assert.deepEqual(first.snapshot, initialSnapshot());
  const changed = first.snapshot;
  changed.drafts = [["demo-envelope", "Écart à examiner <script>inert</script>"]];
  const saved = store.save(changed, first.revision);
  assert.equal(saved.revision, 2);
  store.close();
  store = openStore(file);
  assert.deepEqual(store.load(), saved);
  store.close();
});

test("opening a version-1 payload upgrades in memory and preserves original bytes until an edit", t => {
  const file = temporary(t);
  let store = openStore(file);
  store.close();
  const legacy = initialSnapshot();
  legacy.schemaVersion = 1;
  delete legacy.workspace;
  delete legacy.navigation.meetingId;
  delete legacy.navigation.annualYear;
  legacy.drafts = [["demo-script", "Old draft"]];
  const payload = JSON.stringify(legacy);
  const digest = createHash("sha256").update(payload).digest("hex");
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, digest);
  store = openStore(file);
  const loaded = store.load();
  assert.equal(loaded.snapshot.schemaVersion, 12);
  assert.equal(loaded.snapshot.drafts[0][1], "Old draft");
  assert.equal(connection.prepare("SELECT payload FROM current_state").get().payload, payload);
  store.save(loaded.snapshot, loaded.revision);
  assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
  assert.equal(JSON.parse(connection.prepare("SELECT payload FROM current_state").get().payload).schemaVersion, 12);
  connection.close();
  store.close();
});

test("version-2 dossier bytes remain intact until the first current-schema edit and can be restored", t => {
  const file = temporary(t);
  let store = openStore(file);
  store.close();
  const legacy = initialSnapshot();
  legacy.schemaVersion = 2;
  delete legacy.navigation.annualYear;
  legacy.workspace = tracking.createProject(tracking.initialWorkspace(), {
    title: "Existing dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "old-project", closedAt);
  delete legacy.workspace.families;
  delete legacy.workspace.goals;
  delete legacy.workspace.projects[0].points;
  delete legacy.workspace.projects[0].items;
  delete legacy.workspace.projects[0].priority;
  delete legacy.workspace.projects[0].start;
  delete legacy.workspace.projects[0].due;
  legacy.navigation.activeId = "old-project";
  legacy.reports = [["old-project", "Original return"]];
  const payload = JSON.stringify(legacy);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const loaded = store.load();
    assert.equal(loaded.snapshot.schemaVersion, 12);
    assert.equal(connection.prepare("SELECT payload FROM current_state").get().payload, payload);
    loaded.snapshot.workspace = tracking.addPoint(loaded.snapshot.workspace, "old-project",
      { kind: "fait", text: "New entry" }, "point", closedAt);
    store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    const restored = store.restore();
    assert.equal(restored.snapshot.workspace.projects[0].points.length, 0);
    assert.deepEqual(restored.snapshot.reports, legacy.reports);
    assert.equal(restored.snapshot.workspace.projects[0].num, 4);
  } finally { connection.close(); store.close(); }
});

test("version-3 upgrade checkpoints original bytes and retains content through schedule edits and restore", t => {
  const file = temporary(t);
  let store = openStore(file);
  store.close();
  const legacy = initialSnapshot();
  legacy.schemaVersion = 3;
  delete legacy.navigation.annualYear;
  legacy.workspace = tracking.createProject(tracking.initialWorkspace(), {
    title: "Existing dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "old-project", closedAt);
  legacy.workspace = tracking.addPoint(legacy.workspace, "old-project",
    { kind: "note", text: "Original journal" }, "point", closedAt);
  legacy.workspace = tracking.addItem(legacy.workspace, "old-project",
    { type: "bug", title: "Original item", ref: "REF-1" }, "item", closedAt);
  delete legacy.workspace.families;
  delete legacy.workspace.goals;
  delete legacy.workspace.projects[0].priority;
  delete legacy.workspace.projects[0].start;
  delete legacy.workspace.projects[0].due;
  legacy.reports = [["old-project", "Original report"]];
  const payload = JSON.stringify(legacy);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const loaded = store.load();
    assert.equal(connection.prepare("SELECT payload FROM current_state").get().payload, payload);
    const project = loaded.snapshot.workspace.projects[0];
    assert.equal(project.priority, 2);
    assert.equal(project.due, "");
    loaded.snapshot.workspace = tracking.updateProject(loaded.snapshot.workspace, "old-project", {
      title: project.title, description: "", scope: "local", contour: "Dev", family: "", activity: "",
      priority: 1, start: "2026-10-01", due: "2026-10-31"
    }, closedAt);
    loaded.snapshot.navigation.route = "planning";
    store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    store.close();
    store = openStore(file);
    const saved = store.load();
    assert.equal(saved.snapshot.navigation.route, "planning");
    assert.equal(saved.snapshot.workspace.projects[0].due, "2026-10-31");
    const invalid = structuredClone(saved.snapshot);
    invalid.workspace.projects[0].start = "2026-11-01";
    expectCode(() => store.save(invalid, saved.revision), "INVALID_STATE");
    assert.deepEqual(store.load(), saved);
    const restored = store.restore();
    assert.equal(restored.snapshot.workspace.projects[0].due, "");
    assert.deepEqual(restored.snapshot.workspace.projects[0].points, project.points);
    assert.deepEqual(restored.snapshot.workspace.projects[0].items, project.items);
    assert.deepEqual(restored.snapshot.reports, legacy.reports);
  } finally { connection.close(); store.close(); }
});

test("version-4 profile bytes survive load and become a checkpoint before annual editing", t => {
  const file = temporary(t);
  let store = openStore(file); store.close();
  const legacy = initialSnapshot();
  legacy.schemaVersion = 4;
  delete legacy.navigation.annualYear;
  legacy.workspace = tracking.createProject(tracking.initialWorkspace(), {
    title: "Existing schedule", description: "", scope: "local", contour: "Dev", family: "Free context", activity: "",
    priority: 1, start: "2026-10-01", due: "2026-10-31"
  }, "old-project", closedAt);
  legacy.workspace = tracking.addStep(legacy.workspace, "old-project", "Keep result", "step", closedAt);
  delete legacy.workspace.families; delete legacy.workspace.goals;
  const payload = JSON.stringify(legacy);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const loaded = store.load();
    assert.equal(connection.prepare("SELECT payload FROM current_state").get().payload, payload);
    const annual = require("../preview/domain/annual-workflow");
    loaded.snapshot.workspace = annual.saveEntity(loaded.snapshot.workspace, "family", { name: "Development" }, "family");
    loaded.snapshot.workspace = annual.saveEntity(loaded.snapshot.workspace, "goal", { name: "Reliability", year: 2026 }, "goal");
    loaded.snapshot.workspace = tracking.classifyStep(loaded.snapshot.workspace, "old-project", "step",
      { year: 2025, familyId: "family", goalId: "" }, closedAt);
    loaded.snapshot.navigation.route = "annual"; loaded.snapshot.navigation.annualYear = 2025;
    store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    store.close(); store = openStore(file);
    const result = store.load().snapshot;
    assert.equal(result.navigation.annualYear, 2025);
    assert.equal(result.workspace.projects[0].due, "2026-10-31");
    assert.equal(result.workspace.projects[0].steps[0].goalId, "");
    assert.equal(annual.annualWorkspace(result.workspace, 2025, "UTC").counts.todo, 1);
    const restored = store.restore().snapshot;
    assert.deepEqual(restored.workspace.projects, legacy.workspace.projects);
    assert.deepEqual(restored.workspace.families, []);
  } finally { connection.close(); store.close(); }
});

test("version-5 bytes remain untouched until a historical correction commits in the current schema", t => {
  const file = temporary(t);
  let store = openStore(file); store.close();
  const legacy = initialSnapshot();
  legacy.schemaVersion = 5;
  legacy.workspace = tracking.createProject(tracking.initialWorkspace(), {
    title: "Existing annual work", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", closedAt);
  legacy.workspace = tracking.addStep(legacy.workspace, "project", "Check", "step", closedAt);
  legacy.workspace = tracking.updateStep(legacy.workspace, "project", "step", "Check", "ok", closedAt);
  legacy.navigation.route = "annual"; legacy.navigation.annualYear = 2026;
  const payload = JSON.stringify(legacy, null, 2);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const loaded = store.load();
    assert.equal(loaded.snapshot.schemaVersion, 12);
    assert.equal(connection.prepare("SELECT payload FROM current_state").get().payload, payload);
    loaded.snapshot.workspace = tracking.correctStepCompletion(loaded.snapshot.workspace, "project", "step",
      "2024-02-29", "Europe/Paris", closedAt);
    const saved = store.save(loaded.snapshot, loaded.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    store.close(); store = openStore(file);
    assert.deepEqual(store.load(), saved);
    assert.equal(store.load().snapshot.workspace.projects[0].steps[0].completedOn, "2024-02-29");
    const restored = store.restore();
    assert.equal(restored.snapshot.schemaVersion, 12);
    assert.deepEqual(restored.snapshot.workspace, legacy.workspace);
    assert.equal(restored.snapshot.navigation.annualYear, 2026);
  } finally { connection.close(); store.close(); }
});

test("manual journal and issue transitions survive disk reload; invalid history cannot overwrite", t => {
  const file = temporary(t);
  let store = openStore(file);
  const snapshot = store.load().snapshot;
  let workspace = tracking.createProject(tracking.initialWorkspace(), {
    title: "Dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", closedAt);
  workspace = tracking.addPoint(workspace, "project", { kind: "decision", text: "Keep source" }, "point", closedAt);
  workspace = tracking.addItem(workspace, "project", { type: "bug", title: "Check", ref: "REF-1" }, "item", closedAt);
  workspace = tracking.updateItem(workspace, "project", "item", { title: "Check", ref: "REF-1", state: "done" }, closedAt);
  workspace = tracking.updateItem(workspace, "project", "item", { title: "Check", ref: "REF-1", state: "open" }, closedAt);
  snapshot.workspace = workspace;
  store.save(snapshot, 1);
  store.close();
  store = openStore(file);
  try {
    assert.deepEqual(store.load().snapshot.workspace, workspace);
    const invalid = structuredClone(snapshot);
    invalid.workspace.projects[0].items[0].history[1].state = "open";
    expectCode(() => store.save(invalid, 2), "INVALID_STATE");
    assert.deepEqual(store.load().snapshot.workspace, workspace);
  } finally { store.close(); }
});

test("two connections cannot overwrite a stale revision", t => {
  const file = temporary(t);
  const first = openStore(file);
  const second = openStore(file);
  try {
    const snapshot = first.load().snapshot;
    snapshot.reports = [["demo-script", "First writer"]];
    first.save(snapshot, 1);
    expectCode(() => second.save(initialSnapshot(), 1), "REVISION_CONFLICT");
    assert.equal(second.load().snapshot.reports[0][1], "First writer");
  } finally { first.close(); second.close(); }
});

test("invalid payloads and revision numbers leave the committed state unchanged", t => {
  const store = openStore(temporary(t));
  try {
    const before = store.load();
    expectCode(() => store.save({ ...before.snapshot, extra: "shell" }, 1), "INVALID_STATE");
    expectCode(() => store.save(before.snapshot, -1), "INVALID_REVISION");
    expectCode(() => store.save(before.snapshot, 1.5), "INVALID_REVISION");
    assert.deepEqual(store.load(), before);
  } finally { store.close(); }
});

test("damaged current payload fails closed; explicit restore recovers a previous checkpoint", t => {
  const file = temporary(t);
  let store = openStore(file);
  const first = store.load();
  const second = structuredClone(first.snapshot);
  second.reports = [["demo-envelope", "Saved later"]];
  store.save(second, 1);
  store.close();
  const broken = new DatabaseSync(file);
  broken.prepare("UPDATE current_state SET payload='broken'").run();
  broken.close();
  store = openStore(file);
  try {
    expectCode(() => store.load(), "CORRUPT_STATE");
    expectCode(() => store.save(second, 2), "CORRUPT_STATE");
    const restored = store.restore();
    assert.deepEqual(restored.snapshot, first.snapshot);
    assert.equal(restored.revision, 3);
    assert.deepEqual(store.load(), restored);
  } finally { store.close(); }
});

test("missing current row never silently seeds a new profile", t => {
  const file = temporary(t);
  let store = openStore(file);
  store.close();
  const connection = new DatabaseSync(file);
  connection.exec("DELETE FROM current_state");
  connection.close();
  store = openStore(file);
  try {
    expectCode(() => store.load(), "CORRUPT_STATE");
    expectCode(() => store.save(initialSnapshot(), 0), "CORRUPT_STATE");
  } finally { store.close(); }
});

test("restore without history does not change current state", t => {
  const store = openStore(temporary(t));
  try {
    const before = store.load();
    expectCode(() => store.restore(), "NO_CHECKPOINT");
    assert.deepEqual(store.load(), before);
  } finally { store.close(); }
});

test("only five previous checkpoints are retained", t => {
  const file = temporary(t);
  const store = openStore(file);
  for (let revision = 1; revision <= 9; revision++) store.save(initialSnapshot(), revision);
  store.close();
  const inspect = new DatabaseSync(file);
  assert.equal(inspect.prepare("SELECT count(*) AS total FROM checkpoints").get().total, 5);
  inspect.close();
});

test("a failed SQLite write rolls back both current state and checkpoint changes", t => {
  const file = temporary(t);
  const store = openStore(file);
  const before = store.load();
  const connection = new DatabaseSync(file);
  connection.exec("CREATE TRIGGER reject_write BEFORE UPDATE ON current_state BEGIN SELECT RAISE(FAIL, 'test write failure'); END");
  assert.throws(() => store.save(before.snapshot, before.revision), /test write failure/);
  assert.deepEqual(store.load(), before);
  assert.equal(connection.prepare("SELECT count(*) AS total FROM checkpoints").get().total, 0);
  connection.close();
  store.close();
});

test("a damaged newest checkpoint fails explicitly rather than selecting older history", t => {
  const file = temporary(t);
  const store = openStore(file);
  store.save(initialSnapshot(), 1);
  store.save(initialSnapshot(), 2);
  const before = store.load();
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE checkpoints SET digest='damaged' WHERE revision=2").run();
  expectCode(() => store.restore(), "CORRUPT_STATE");
  assert.deepEqual(store.load(), before);
  connection.close();
  store.close();
});

test("invalid saved timestamps are corruption, not a successful load", t => {
  const file = temporary(t);
  const store = openStore(file);
  const connection = new DatabaseSync(file);
  connection.exec("UPDATE current_state SET saved_at='tomorrow'");
  expectCode(() => store.load(), "CORRUPT_STATE");
  connection.close();
  store.close();
});

test("a missing current row is recoverable only by explicit checkpoint restore", t => {
  const file = temporary(t);
  const store = openStore(file);
  store.save(initialSnapshot(), 1);
  const connection = new DatabaseSync(file);
  connection.exec("DELETE FROM current_state");
  expectCode(() => store.load(), "CORRUPT_STATE");
  const restored = store.restore();
  assert.equal(restored.revision, 3);
  assert.deepEqual(restored.snapshot, initialSnapshot());
  expectCode(() => store.save(initialSnapshot(), 2), "REVISION_CONFLICT");
  connection.close();
  store.close();
});

test("unknown schema is rejected without creating tables or changing schema version", t => {
  const file = temporary(t);
  const connection = new DatabaseSync(file);
  connection.exec("PRAGMA user_version=9; CREATE TABLE future_data(value TEXT); INSERT INTO future_data VALUES ('preserve')");
  connection.close();
  expectCode(() => openStore(file), "UNSUPPORTED_SCHEMA");
  const inspect = new DatabaseSync(file);
  assert.equal(inspect.prepare("PRAGMA user_version").get().user_version, 9);
  assert.equal(inspect.prepare("SELECT value FROM future_data").get().value, "preserve");
  inspect.close();
});

test("closed meeting and its effects survive disk reload without duplicate steps", t => {
  const file = temporary(t);
  let store = openStore(file);
  const snapshot = store.load().snapshot;
  snapshot.meeting.closedAt = closedAt;
  store.save(snapshot, 1);
  store.close();
  store = openStore(file);
  try {
    const projects = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
    const first = materialize(store.load().snapshot, projects, workflow);
    const second = materialize(store.load().snapshot, first.projects, workflow);
    assert.equal(first.projects[0].meetingSteps.length, 1);
    assert.equal(second.projects[0].meetingSteps.length, 1);
    assert.equal(second.projects[1].points.length, 1);
  } finally { store.close(); }
});

test("unfinished meeting drafts allow empty fields, but closed meetings reject them", () => {
  const draft = initialSnapshot();
  draft.meeting.outcomes[0].text = "";
  assert.deepEqual(validateSnapshot(draft), draft);
  draft.meeting.closedAt = closedAt;
  expectCode(() => validateSnapshot(draft), "INVALID_STATE");
});

for (const [label, mutate] of [
  ["wrong version", state => { state.schemaVersion = 13; }],
  ["unknown dossier", state => { state.meeting.outcomes[0].projectId = "real-business-record"; }],
  ["duplicate outcome", state => { state.meeting.outcomes[1].id = state.meeting.outcomes[0].id; }],
  ["unknown operation", state => { state.meeting.outcomes[0].kind = "run-cache"; }],
  ["oversized report", state => { state.reports = [["demo-envelope", "x".repeat(4001)]]; }],
  ["non-ISO closure", state => { state.meeting.closedAt = "tomorrow"; }],
  ["unknown route", state => { state.navigation.route = "file:///sensitive"; }],
  ["extra filesystem field", state => { state.path = "untrusted"; }]
]) {
  test(`host contract rejects ${label}`, () => {
    const state = initialSnapshot();
    mutate(state);
    expectCode(() => validateSnapshot(state), "INVALID_STATE");
  });
}
