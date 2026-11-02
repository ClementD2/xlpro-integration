"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");
const { planDashboardMerge } = require("./dashboard-merge.cjs");
const { mergeFixture, at, later } = require("./dashboard-merge-fixture.cjs");
const { initialSnapshot, validateSnapshot, materialize } = require("../preview/domain/evaluation-state");
const tracking = require("../preview/domain/tracking-workflow");
const workflow = require("../preview/domain/meeting-workflow");
const { openStore } = require("./store.cjs");
const { createBackup, parseBackup } = require("./backup.cjs");
const now = "2026-10-30T12:00:00.000Z";
const encode = value => Buffer.from(JSON.stringify(value, null, 2));
const decisions = (projects = []) => ({ projects, families: [], goals: [] });
const resolved = () => decisions([{ id: "original-one", action: "renumber" }]);
const plan = (raw = mergeFixture(), current = initialSnapshot(), choices = resolved()) => planDashboardMerge(encode(raw), current, choices, now);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const current = () => {
  const value = initialSnapshot();
  value.workspace = tracking.createProject(value.workspace, {
    title: "Existing real work", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "existing", at);
  value.workspace = tracking.addItem(value.workspace, "existing", { type: "feature", title: "Existing item", ref: "" }, "existing-item", later);
  return value;
};

test("preparation never resolves occupied PVs, writes records or mutates source/current inputs", () => {
  const raw = mergeFixture(); const target = current();
  const before = structuredClone({ raw, target });
  const result = plan(raw, target, decisions());
  assert.equal(result.preview.ready, false);
  assert.equal(result.snapshot, null);
  assert.deepEqual(result.preview.projects.map(row => row.action), ["keep", "", "keep"]);
  assert.equal(result.preview.conflicts.length, 1);
  assert.deepEqual({ raw, target }, before);
  assert.equal(Object.hasOwn(result.preview, "snapshot"), false);
  assert.equal(JSON.stringify(result.preview).includes("Exact decision"), false);
});

test("explicit renumber preserves original identity/reference and all represented fields without changing existing records", () => {
  const raw = mergeFixture(); const target = current();
  const choices = decisions([{ id: "original-one", action: "renumber" }, { id: "original-four", action: "renumber" }]);
  const result = plan(raw, target, choices);
  assert.equal(result.preview.ready, true);
  assert.deepEqual(result.preview.projects.map(row => row.targetNumber), [6, 7, 5]);
  const merged = result.snapshot.workspace;
  assert.deepEqual(merged.projects[0], target.workspace.projects[0]);
  assert.equal(merged.seq, 7);
  assert.deepEqual(result.snapshot.navigation, target.navigation);
  assert.deepEqual(result.snapshot.drafts, target.drafts);
  const first = merged.projects[1];
  assert.equal(first.scope, "unknown"); assert.equal(first.contour, "Non précisé");
  assert.equal(first.title, raw.projects[0].name);
  assert.equal(first.notes, raw.projects[0].notes);
  assert.equal(first.createdAt, at); assert.equal(first.updatedAt, later);
  assert.equal(first.statusMode, "manual"); assert.equal(first.status, "done");
  assert.equal(Object.hasOwn(first, "closedAt"), false);
  assert.deepEqual(first.points, raw.projects[0].points.map(({ date, ...point }) => ({ ...point, at: date, origin: "dashboard" })));
  assert.deepEqual(first.items, raw.projects[0].items.map(item => ({ ...item, historyBaseline: { state: item.state }, history: [] })));
  assert.equal(first.dashboardSource.id, raw.projects[0].id);
  assert.equal(first.dashboardSource.num, 1);
  assert.equal(first.dashboardSource.digest, createHash("sha256").update(encode(raw)).digest("hex"));
  assert.equal(first.dashboardSource.importedAt, now);
  assert.equal(first.familyId, merged.families[0].id);
  assert.equal(first.goalId, merged.goals[0].id);
  assert.deepEqual(merged.goals[0], { ...raw.goals[0], id: merged.goals[0].id });
  assert.deepEqual(merged.meetings, target.workspace.meetings);
});

test("later manual points remain local and cannot forge Dashboard provenance", () => {
  const merged = plan().snapshot;
  const project = merged.workspace.projects[0];
  const workspace = tracking.addPoint(merged.workspace, project.id,
    { kind: "note", text: "A genuinely new local note", by: "Local author" }, "later-local-point", now);
  const updated = workspace.projects[0];
  assert.deepEqual(updated.points.slice(0, -1), project.points);
  assert.equal(Object.hasOwn(updated.points.at(-1), "origin"), false);
  assert.equal(updated.points[0].origin, "dashboard");
  assert.deepEqual(updated.dashboardSource, project.dashboardSource);
  expectCode(() => tracking.addPoint(merged.workspace, project.id,
    { kind: "note", text: "Not a source entry", origin: "dashboard" }, "forged-point", now), "INVALID_WORKSPACE");
  const legacy = structuredClone(merged); legacy.schemaVersion = 10;
  expectCode(() => validateSnapshot(legacy), "INVALID_STATE");
});

test("skipping a source project is explicit and never deletes an existing record or its source catalogue", () => {
  const result = plan(mergeFixture(), current(), decisions([
    { id: "original-one", action: "skip" }, { id: "original-four", action: "skip" }
  ]));
  assert.equal(result.preview.ready, true);
  assert.equal(result.preview.counts.projects, 1);
  assert.equal(result.preview.counts.families, 1);
  assert.deepEqual(result.snapshot.workspace.projects[0], current().workspace.projects[0]);
  assert.equal(result.snapshot.workspace.projects.at(-1).dashboardSource.num, 5);
});

test("catalogue equivalence requires explicit reuse or a distinct family name; targets and metadata never silently overwrite", () => {
  const target = initialSnapshot();
  target.workspace.families = [{ id: "existing-family", name: "Migration - exemple" }];
  target.workspace.goals = [{ id: "goal", name: "Existing goal", year: 2025, target: 9 }];
  const initial = plan(mergeFixture(), target);
  assert.equal(initial.preview.ready, false);
  assert.deepEqual(initial.preview.catalogues.families[0].action, "");
  const reuse = resolved();
  reuse.families = [{ id: "family", action: "reuse", value: "existing-family" }];
  reuse.goals = [{ id: "goal", action: "reuse", value: "goal" }];
  const result = plan(mergeFixture(), target, reuse);
  assert.equal(result.preview.ready, true);
  assert.deepEqual(result.snapshot.workspace.families, target.workspace.families);
  assert.deepEqual(result.snapshot.workspace.goals, target.workspace.goals);
  assert.equal(result.snapshot.workspace.projects[0].familyId, "existing-family");
  assert.equal(result.snapshot.workspace.projects[0].goalId, "goal");
  const rename = resolved();
  rename.families = [{ id: "family", action: "add", value: "Separate imported family" }];
  rename.goals = [{ id: "goal", action: "add", value: "Separate imported goal" }];
  const distinct = plan(mergeFixture(), target, rename);
  assert.equal(distinct.preview.ready, true);
  assert.equal(distinct.snapshot.workspace.families.length, 2);
  assert.equal(distinct.snapshot.workspace.goals.length, 2);
  assert.deepEqual(distinct.snapshot.workspace.goals[0], target.workspace.goals[0]);
  const wrong = structuredClone(reuse); wrong.families[0].value = "missing";
  expectCode(() => plan(mergeFixture(), target, wrong), "INVALID_MERGE_PLAN");
});

test("source identities, not titles or byte equality, prevent duplicate import even for a changed export", () => {
  const first = plan().snapshot;
  const raw = mergeFixture(); raw.projects[0].name = "New name does not authorize overwrite";
  const second = plan(raw, first, decisions());
  assert.deepEqual(second.preview.projects.map(project => project.action), ["skip", "skip", "skip"]);
  assert.ok(second.preview.projects.every(project => project.duplicate));
  const reuse = decisions();
  reuse.families = [{ id: "family", action: "reuse", value: first.workspace.families[0].id }];
  reuse.goals = [{ id: "goal", action: "reuse", value: first.workspace.goals[0].id }];
  const unchanged = plan(raw, first, reuse);
  assert.equal(unchanged.preview.ready, true);
  assert.equal(unchanged.preview.changed, false);
  assert.deepEqual(unchanged.snapshot, first);
  reuse.projects = [{ id: "original-one", action: "renumber" }];
  assert.equal(plan(raw, first, reuse).preview.ready, false);
  assert.deepEqual(first.workspace.projects[0].title, mergeFixture().projects[0].name);
});

test("exports with malformed steps, meetings or broken provenance fail wholly, never as partial success", () => {
  for (const mutate of [
    raw => { raw.projects[0].steps.push({ id: "step", text: "Invalid step", state: "unknown", year: 2026 }); },
    raw => { raw.meetings.push({}); },
    raw => { raw.projects[0].points[0].meetingId = "missing"; },
    raw => { raw.projects[0].notes = "x".repeat(20001); },
    raw => { raw.projects[0].items[0].extra = "unsupported"; },
    raw => { raw.projects[0].familyId = "removed"; },
    raw => { raw.projects[0].demo = true; },
    raw => { raw.projects[0].num = 1000000; raw.seq = 1000000; },
    raw => { raw.projects[0].points[0].date = now; }
  ]) {
    const raw = mergeFixture(); mutate(raw);
    const target = current(); const before = structuredClone(target);
    expectCode(() => plan(raw, target), "UNSUPPORTED_MERGE_CONTENT");
    assert.deepEqual(target, before);
  }
});

test("decision payloads and time are bounded exact contracts, never renderer-supplied records or paths", () => {
  for (const choices of [null, [], {}, { ...resolved(), path: "untrusted" },
    { ...resolved(), projects: [{ id: "original-one", action: "replace" }] },
    { ...resolved(), projects: [{ id: "missing", action: "skip" }] },
    { ...resolved(), projects: [...resolved().projects, ...resolved().projects] },
    { ...resolved(), families: [{ id: "family", action: "add", value: "", extra: true }] },
    { ...resolved(), projects: [{ id: "original-one", action: "renumber", number: 123 }] }
  ]) expectCode(() => plan(mergeFixture(), initialSnapshot(), choices), "INVALID_MERGE_PLAN");
  expectCode(() => planDashboardMerge(encode(mergeFixture()), initialSnapshot(), resolved(), "2026-10-30"), "INVALID_MERGE_PLAN");
});

test("capacity cannot be bypassed with preview choices and excluded records do not consume target capacity", () => {
  const target = current();
  target.workspace.projects = Array.from({ length: 200 }, (_, index) => ({
    ...structuredClone(target.workspace.projects[0]), id: `existing-${index}`, num: index + 4
  }));
  target.workspace.seq = 203;
  const choices = decisions(mergeFixture().projects.map(project => ({ id: project.id, action: "renumber" })));
  assert.ok(plan(mergeFixture(), target, choices).preview.conflicts.some(conflict => conflict.code === "CAPACITY"));
  choices.projects.forEach(choice => { choice.action = "skip"; });
  const skipped = plan(mergeFixture(), target, choices);
  assert.equal(skipped.preview.ready, true);
  assert.equal(skipped.preview.counts.projects, 0);
});

test("schema-10 bytes, complete histories and unknown dates survive upgrade, additive save, restart, backup and rollback", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-merge-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "evaluation.sqlite");
  let store = openStore(file); store.close();
  const legacy = { ...current(), schemaVersion: 10 };
  const payload = JSON.stringify(legacy, null, 2);
  const connection = new DatabaseSync(file);
  connection.prepare("UPDATE current_state SET payload=?, digest=?").run(payload, createHash("sha256").update(payload).digest("hex"));
  store = openStore(file);
  try {
    const bytes = fs.readFileSync(file);
    const before = store.load();
    assert.equal(before.snapshot.schemaVersion, 12);
    assert.deepEqual(fs.readFileSync(file), bytes);
    const choices = decisions([{ id: "original-one", action: "renumber" }, { id: "original-four", action: "renumber" }]);
    const merged = plan(mergeFixture(), before.snapshot, choices);
    const external = createBackup(before.snapshot, "0.13.0", now);
    const saved = store.save(merged.snapshot, before.revision);
    assert.equal(connection.prepare("SELECT payload FROM checkpoints WHERE revision=1").get().payload, payload);
    expectCode(() => store.save(merged.snapshot, before.revision), "REVISION_CONFLICT");
    store.close(); store = openStore(file);
    assert.deepEqual(store.load(), saved);
    assert.deepEqual(parseBackup(createBackup(saved.snapshot, "0.13.0", now)).snapshot, saved.snapshot);
    assert.deepEqual(store.restoreBackup(parseBackup(external).snapshot, saved.revision).snapshot, before.snapshot);
  } finally { connection.close(); store.close(); }
});

test("schema 11 discloses unknown environment and source reference on reconstruction; older schemas cannot smuggle either", () => {
  const merged = plan().snapshot;
  const displayed = materialize(merged, ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id })), workflow);
  assert.ok(displayed.projects.slice(3).every(project => project.scope === "Environnement non renseigné"));
  assert.deepEqual(displayed.projects[3].dashboardSource, merged.workspace.projects[0].dashboardSource);
  for (const schemaVersion of [9, 10]) {
    expectCode(() => validateSnapshot({ ...merged, schemaVersion }), "INVALID_STATE");
    const unknown = current(); unknown.workspace.projects[0].scope = "unknown";
    expectCode(() => validateSnapshot({ ...unknown, schemaVersion }), "INVALID_STATE");
  }
  for (const mutate of [
    source => { source.num = 0; }, source => { source.digest = "fake"; },
    source => { source.importedAt = "2026-10-30"; }, source => { source.guessed = true; }
  ]) {
    const invalid = structuredClone(merged); mutate(invalid.workspace.projects[0].dashboardSource);
    expectCode(() => validateSnapshot(invalid), "INVALID_STATE");
  }
  const duplicate = structuredClone(merged);
  duplicate.workspace.projects[1].dashboardSource = { ...duplicate.workspace.projects[0].dashboardSource };
  expectCode(() => validateSnapshot(duplicate), "INVALID_STATE");
  const noSource = structuredClone(merged);
  delete noSource.workspace.projects[0].dashboardSource;
  expectCode(() => validateSnapshot(noSource), "INVALID_STATE");
  const inventedOrigin = structuredClone(merged);
  inventedOrigin.workspace.projects[0].points[0].origin = "guessed";
  expectCode(() => validateSnapshot(inventedOrigin), "INVALID_STATE");
});
