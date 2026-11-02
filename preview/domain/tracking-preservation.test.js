"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const annual = require("./annual-workflow");
const state = require("./evaluation-state");
const meetings = require("./meeting-workflow");
const start = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";
const workspace = () => tracking.createProject(tracking.initialWorkspace(), {
  title: "Synthetic dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
}, "project", start);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);

test("free notes preserve exact text without changing lifecycle, history, completion or provenance", () => {
  let original = tracking.addStep(workspace(), "project", "Check conditions", "step", start);
  original = tracking.updateStep(original, "project", "step", "Check conditions", "ok", start);
  original = tracking.correctStepCompletion(original, "project", "step", "2024-02-29", "UTC", start);
  const before = structuredClone(original);
  const notes = "  Free notes\r\n\n</textarea><img src=x onerror=alert(1)>\t\u00e9  ";
  const result = tracking.updateProjectNotes(original, "project", notes, later);
  assert.equal(result.projects[0].notes, notes);
  assert.deepEqual(result.projects[0], { ...original.projects[0], notes, updatedAt: later });
  assert.deepEqual(original, before);
  assert.deepEqual(tracking.updateProjectNotes(result, "project", notes, later), result);
  assert.equal(tracking.updateProjectNotes(result, "project", "", later).projects[0].notes, "");
  assert.equal(tracking.updateProjectNotes(result, "project", "x".repeat(20000), later).projects[0].notes.length, 20000);
});

test("notes no-op does not fabricate an empty field or a modification date", () => {
  const original = workspace();
  assert.deepEqual(tracking.updateProjectNotes(original, "project", "", later), original);
  assert.equal(Object.hasOwn(original.projects[0], "notes"), false);
});

test("invalid, oversized or backwards notes edits fail without mutation", () => {
  const original = workspace();
  const before = structuredClone(original);
  for (const bad of [null, 1, {}, [], "x".repeat(20001)]) {
    expectCode(() => tracking.updateProjectNotes(original, "project", bad, later), "INVALID_NOTES");
  }
  expectCode(() => tracking.updateProjectNotes(original, "missing", "x", later), "MISSING_PROJECT");
  expectCode(() => tracking.updateProjectNotes(original, "project", "x", "2026-01-01T10:00:00.000Z"), "INVALID_TIMESTAMP");
  expectCode(() => tracking.updateProjectNotes(original, "project", "x", "invalid"), "INVALID_TIMESTAMP");
  assert.deepEqual(original, before);
});

test("journal author is optional inert text, never an inferred identity or a changed timestamp", () => {
  const by = "  Synthetic author <script>no execution</script>  ";
  const original = workspace();
  const result = tracking.addPoint(original, "project", { kind: "note", text: "Observation", by }, "point", later);
  assert.deepEqual(result.projects[0].points[0], { id: "point", kind: "note", text: "Observation", at: later, by });
  assert.equal(result.projects[0].status, "wip");
  assert.equal(original.projects[0].points.length, 0);
  const absent = tracking.addPoint(original, "project", { kind: "fait", text: "No author provided" }, "point", later);
  assert.equal(Object.hasOwn(absent.projects[0].points[0], "by"), false);
  assert.equal(tracking.addPoint(original, "project", { kind: "note", text: "Empty author", by: "" }, "point", later).projects[0].points[0].by, "");
  assert.equal(tracking.addPoint(original, "project", { kind: "note", text: "Bound", by: "x".repeat(160) }, "point", later).projects[0].points[0].by.length, 160);
});

test("malformed author fields cannot be committed or smuggled into persisted points", () => {
  for (const by of [null, 42, false, {}, [], "x".repeat(161)]) {
    expectCode(() => tracking.addPoint(workspace(), "project", { kind: "note", text: "Check", by }, "point", later), "INVALID_POINT_AUTHOR");
    const raw = tracking.addPoint(workspace(), "project", { kind: "note", text: "Check" }, "point", later);
    raw.projects[0].points[0].by = by;
    expectCode(() => tracking.validateWorkspace(raw), "INVALID_POINT_AUTHOR");
  }
});

test("goal targets are explicit positive safe integers, retained on rename and removed only explicitly", () => {
  const original = workspace();
  const withoutTarget = annual.saveEntity(original, "goal", { name: "Goal", year: 2026 }, "goal");
  assert.equal(Object.hasOwn(withoutTarget.goals[0], "target"), false);
  const withTarget = annual.saveEntity(withoutTarget, "goal", { name: "Goal", year: 2026, target: 10 }, "goal", true);
  assert.equal(withTarget.goals[0].target, 10);
  const renamed = annual.saveEntity(withTarget, "goal", { name: "Renamed", year: 2025 }, "goal", true);
  assert.equal(renamed.goals[0].target, 10);
  assert.deepEqual(renamed.projects, original.projects);
  const cleared = annual.saveEntity(renamed, "goal", { name: "Renamed", year: 2025, target: null }, "goal", true);
  assert.equal(Object.hasOwn(cleared.goals[0], "target"), false);
  const removed = annual.removeEntity(withTarget, "goal", "goal");
  assert.deepEqual(annual.restoreEntity(removed, "goal", withTarget.goals[0]), withTarget);
  assert.equal(annual.saveEntity(original, "goal", { name: "Bound", year: 2026, target: Number.MAX_SAFE_INTEGER }, "goal").goals[0].target, Number.MAX_SAFE_INTEGER);
});

test("invalid targets and family quotas reject atomically rather than rounding or defaulting", () => {
  const original = workspace();
  const before = structuredClone(original);
  for (const target of [0, -1, 0.1, "", "10", false, {}, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, undefined]) {
    expectCode(() => annual.saveEntity(original, "goal", { name: "Goal", year: 2026, target }, "goal"), "INVALID_CLASSIFICATION");
  }
  expectCode(() => annual.saveEntity(original, "family", { name: "Family", target: 10 }, "family"), "INVALID_CLASSIFICATION");
  const malformed = structuredClone(original);
  malformed.goals.push({ id: "goal", name: "Goal", year: 2026, target: null });
  expectCode(() => tracking.validateWorkspace(malformed), "INVALID_CLASSIFICATION");
  assert.deepEqual(original, before);
});

test("annual target never changes counts, caps results or counts completions in another year", () => {
  let current = annual.saveEntity(workspace(), "goal", { name: "Goal", year: 2026, target: 1 }, "goal");
  current.projects[0].goalId = "goal";
  for (const id of ["one", "two", "historical", "pending"]) current = tracking.addStep(current, "project", "Check", id, start);
  for (const id of ["one", "two", "historical"]) current = tracking.updateStep(current, "project", id, "Check", "ok", start);
  current = tracking.correctStepCompletion(current, "project", "historical", "2025-12-31", "UTC", start);
  const result = annual.annualWorkspace(current, 2026, "UTC");
  assert.equal(result.goals[0].target, 1);
  assert.equal(result.goals[0].counts.ok, 2);
  assert.equal(result.goals[0].counts.todo, 1);
  assert.equal(result.goals[0].outsideYear, 1);
  delete current.goals[0].target;
  assert.deepEqual(annual.annualWorkspace(current, 2026, "UTC").counts, result.counts);
});

test("current-schema materialization retains notes/authors/targets without substituting reports or meeting projections", () => {
  const snapshot = state.initialSnapshot();
  let current = tracking.updateProjectNotes(workspace(), "project", "Free context", later);
  current = tracking.addPoint(current, "project", { kind: "note", text: "Point", by: "Synthetic author" }, "point", later);
  snapshot.workspace = annual.saveEntity(current, "goal", { name: "Goal", year: 2026, target: 12 }, "goal");
  const valid = state.validateSnapshot(snapshot);
  assert.equal(valid.schemaVersion, 12);
  assert.deepEqual(valid, snapshot);
  const projection = state.materialize(valid, ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id })), meetings);
  const project = projection.projects.find(project => project.id === "project");
  assert.equal(project.notes, "Free context");
  assert.equal(project.points[0].by, "Synthetic author");
  assert.equal(project.report, "");
  assert.equal(project.observations.length, 0);
});

test("schema 6 upgrades without introducing notes, authors or numeric targets", () => {
  const old = { ...state.initialSnapshot(), schemaVersion: 6, workspace: workspace() };
  const original = structuredClone(old);
  const upgraded = state.validateSnapshot(old);
  assert.equal(upgraded.schemaVersion, 12);
  assert.deepEqual(upgraded.workspace, old.workspace);
  assert.deepEqual(old, original);
});

test("schemas 2 through 6 cannot claim the new preservation fields", () => {
  for (const version of [2, 3, 4, 5, 6]) {
    for (const addField of [
      raw => { raw.workspace.projects[0].notes = "Not an old field"; },
      raw => { raw.workspace.projects[0].points ??= [{ id: "point", kind: "note", text: "Point", at: later }];
        raw.workspace.projects[0].points[0].by = "Not an old field"; },
      raw => { raw.workspace.goals ??= [{ id: "goal", name: "Goal", year: 2026 }];
        raw.workspace.goals[0].target = 10; }
    ]) {
      const old = state.initialSnapshot();
      old.schemaVersion = version;
      old.workspace = tracking.addPoint(workspace(), "project", { kind: "note", text: "Point" }, "point", later);
      old.workspace.goals = [{ id: "goal", name: "Goal", year: 2026 }];
      if (version < 5) { delete old.workspace.families; delete old.workspace.goals; delete old.navigation.annualYear; }
      if (version < 4) {
        delete old.workspace.projects[0].priority; delete old.workspace.projects[0].start; delete old.workspace.projects[0].due;
      }
      if (version < 3) { delete old.workspace.projects[0].points; delete old.workspace.projects[0].items; }
      assert.equal(state.validateSnapshot(old).schemaVersion, 12);
      addField(old);
      expectCode(() => state.validateSnapshot(old), "INVALID_STATE");
    }
  }
  expectCode(() => state.validateSnapshot({ ...state.initialSnapshot(), schemaVersion: 13 }), "INVALID_STATE");
});
