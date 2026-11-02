"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const state = require("./evaluation-state");
const meetings = require("./meeting-workflow");
const time = "2026-10-30T09:00:00.000Z";
const later = "2026-10-30T09:10:00.000Z";
const final = "2026-10-30T09:20:00.000Z";
const metadata = { title: "Test dossier", description: "", scope: "local", contour: "Dev", family: "", activity: "" };
const project = () => tracking.createProject(tracking.initialWorkspace(), metadata, "project-one", time);
const input = { type: "bug", title: "Unexpected result", ref: "LOCAL-42" };
const point = { kind: "fait", text: "Case reproduced" };
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const fixtures = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));

test("manual point creation is immutable, trimmed, dated and starts a pending dossier", () => {
  const before = project();
  const original = structuredClone(before);
  const result = tracking.addPoint(before, "project-one", { ...point, text: "  Case reproduced  " }, "point-one", later);
  assert.deepEqual(before, original);
  assert.deepEqual(result.projects[0].points[0], { id: "point-one", ...point, at: later });
  assert.equal(result.projects[0].status, "wip");
  assert.equal(result.projects[0].steps.length, 0);
  for (const kind of ["decision", "blocage", "note"]) {
    assert.equal(tracking.addPoint(before, "project-one", { ...point, kind }, kind, later).projects[0].points[0].kind, kind);
  }
});

test("a note on a completed dossier preserves its completed steps and closing timestamp", () => {
  let workspace = tracking.addStep(project(), "project-one", "Check", "step-one", time);
  workspace = tracking.updateStep(workspace, "project-one", "step-one", "Check", "ok", later);
  const result = tracking.addPoint(workspace, "project-one", point, "point-one", final);
  assert.equal(result.projects[0].status, "done");
  assert.equal(result.projects[0].closedAt, later);
  assert.deepEqual(result.projects[0].steps, workspace.projects[0].steps);
});

test("manual points reject invalid kinds, text, unknown fields, dates and duplicate identities", () => {
  const workspace = tracking.addPoint(project(), "project-one", point, "point-one", later);
  expectCode(() => tracking.addPoint(workspace, "missing", point, "new", final), "MISSING_PROJECT");
  expectCode(() => tracking.addPoint(workspace, "project-one", point, "point-one", final), "DUPLICATE_ID");
  for (const invalid of [{ ...point, kind: "action" }, { ...point, text: " " }, { ...point, text: "x".repeat(2001) }]) {
    expectCode(() => tracking.addPoint(workspace, "project-one", invalid, "new", final), "INVALID_POINT");
  }
  expectCode(() => tracking.addPoint(workspace, "project-one", { ...point, meetingId: "forged" }, "new", final), "INVALID_WORKSPACE");
  expectCode(() => tracking.addPoint(workspace, "project-one", point, "new", time), "INVALID_TIMESTAMP");
  expectCode(() => tracking.addPoint(workspace, "project-one", point, "new", "tomorrow"), "INVALID_TIMESTAMP");
});

test("journal text and entry bounds are exact; overflow leaves all input unchanged", () => {
  const workspace = tracking.addPoint(project(), "project-one", { ...point, text: "x".repeat(2000) }, "point-0", later);
  workspace.projects[0].points = Array.from({ length: 100 }, (_, index) =>
    ({ id: `point-${index}`, ...point, at: later }));
  const before = structuredClone(workspace);
  expectCode(() => tracking.addPoint(workspace, "project-one", point, "overflow", final), "INVALID_WORKSPACE");
  assert.deepEqual(workspace, before);
  assert.equal(tracking.validateWorkspace(workspace).projects[0].points.length, 100);
});

test("anomalies and evolutions are project-owned, initially open, without invented steps", () => {
  const workspace = project();
  for (const type of ["bug", "feature"]) {
    const result = tracking.addItem(workspace, "project-one", { ...input, type }, "item-one", later);
    assert.deepEqual(result.projects[0].items[0], { ...input, type, id: "item-one",
      state: "open", createdAt: later, updatedAt: later, history: [{ state: "open", at: later }] });
    assert.equal(result.projects[0].status, "todo");
    assert.deepEqual(result.projects[0].steps, []);
  }
  assert.deepEqual(workspace, project());
});

test("issue resolution, repeated save and reopening retain distinct dated transitions", () => {
  let workspace = tracking.addItem(project(), "project-one", input, "item-one", time);
  const update = (state, now) => {
    workspace = tracking.updateItem(workspace, "project-one", "item-one", { title: "Updated", ref: "", state }, now);
  };
  update("wip", later);
  update("done", final);
  update("done", final);
  assert.deepEqual(workspace.projects[0].items[0].history, [
    { state: "open", at: time }, { state: "wip", at: later }, { state: "done", at: final }
  ]);
  update("open", final);
  assert.equal(workspace.projects[0].items[0].history.length, 4);
  assert.equal(workspace.projects[0].items[0].id, "item-one");
  assert.equal(workspace.projects[0].items[0].type, "bug");
  assert.equal(workspace.projects[0].items[0].ref, "");
  assert.equal(workspace.projects[0].status, "todo");
});

test("adding or reopening an anomaly does not secretly reopen a step-completed dossier", () => {
  let workspace = tracking.addStep(project(), "project-one", "Check", "step", time);
  workspace = tracking.updateStep(workspace, "project-one", "step", "Check", "ok", later);
  workspace = tracking.addItem(workspace, "project-one", input, "item", final);
  workspace = tracking.updateItem(workspace, "project-one", "item", { title: input.title, ref: "", state: "done" }, final);
  workspace = tracking.updateItem(workspace, "project-one", "item", { title: input.title, ref: "", state: "open" }, final);
  assert.equal(workspace.projects[0].status, "done");
  assert.equal(workspace.projects[0].closedAt, later);
});

test("item APIs reject malformed input, missing links, timestamps and identity collisions", () => {
  const workspace = tracking.addItem(project(), "project-one", input, "item", later);
  for (const invalid of [{ ...input, type: "execute" }, { ...input, title: " " },
    { ...input, title: "x".repeat(161) }, { ...input, ref: "x".repeat(161) }]) {
    expectCode(() => tracking.addItem(workspace, "project-one", invalid, "new", final), "INVALID_ITEM");
  }
  expectCode(() => tracking.addItem(workspace, "missing", input, "new", final), "MISSING_PROJECT");
  expectCode(() => tracking.addItem(workspace, "project-one", input, "item", final), "DUPLICATE_ID");
  expectCode(() => tracking.addItem(workspace, "project-one", input, "new", time), "INVALID_TIMESTAMP");
  expectCode(() => tracking.updateItem(workspace, "project-one", "missing", {}, final), "MISSING_ITEM");
  expectCode(() => tracking.updateItem(workspace, "missing", "item", {}, final), "MISSING_PROJECT");
  expectCode(() => tracking.updateItem(workspace, "project-one", "item", { title: "Valid", ref: "", state: "executed" }, final), "INVALID_ITEM");
  expectCode(() => tracking.updateItem(workspace, "project-one", "item", { title: "Valid", ref: "", state: "open", type: "feature" }, final), "INVALID_WORKSPACE");
  expectCode(() => tracking.updateItem(workspace, "project-one", "item", { title: "Valid", ref: "", state: "open" }, time), "INVALID_TIMESTAMP");
});

test("item and transition capacity failures are atomic; metadata remains editable at history capacity", () => {
  const workspace = tracking.addItem(project(), "project-one", input, "item", later);
  workspace.projects[0].items[0].history = Array.from({ length: 100 }, (_, index) =>
    ({ state: index % 2 ? "done" : "open", at: later }));
  workspace.projects[0].items[0].state = "done";
  const before = structuredClone(workspace);
  expectCode(() => tracking.updateItem(workspace, "project-one", "item", { title: "Valid", ref: "", state: "open" }, final), "INVALID_WORKSPACE");
  assert.deepEqual(workspace, before);
  assert.equal(tracking.updateItem(workspace, "project-one", "item", { title: "Valid", ref: "", state: "done" }, final).projects[0].items[0].history.length, 100);
  workspace.projects[0].items = Array.from({ length: 100 }, (_, index) =>
    ({ ...structuredClone(before.projects[0].items[0]), id: `item-${index}` }));
  const full = structuredClone(workspace);
  expectCode(() => tracking.addItem(workspace, "project-one", input, "overflow", final), "INVALID_WORKSPACE");
  assert.deepEqual(workspace, full);
});

test("validator rejects forged dates, sources, duplicate IDs and inconsistent item history", () => {
  let workspace = tracking.addPoint(project(), "project-one", point, "point", later);
  workspace = tracking.addItem(workspace, "project-one", input, "item", final);
  for (const mutate of [
    value => { value.points[0].at = "tomorrow"; },
    value => { value.points[0].at = "2026-10-31T00:00:00.000Z"; },
    value => { value.points[0].meetingId = "forged"; },
    value => { value.points.push(value.points[0]); },
    value => { value.status = "todo"; },
    value => { value.items.push(value.items[0]); },
    value => { value.items[0].state = "done"; },
    value => { value.items[0].history[0].state = "done"; },
    value => { value.items[0].history[0].at = later; },
    value => { value.items[0].history.push({ state: "open", at: final }); },
    value => { value.items[0].history.push({ state: "wip", at: time }); },
    value => { value.items[0].history[0].shell = "untrusted"; }
  ]) {
    const invalid = structuredClone(workspace);
    mutate(invalid.projects[0]);
    expectCode(() => tracking.validateWorkspace(invalid), "INVALID_WORKSPACE");
  }
});

test("manual and meeting journal entries reconstruct in chronological order without duplication", () => {
  const snapshot = state.initialSnapshot();
  let workspace = tracking.addPoint(project(), "project-one", point, "point", time);
  workspace = tracking.createMeeting(workspace, "Point", "meeting", time);
  workspace.meetings[0].outcomes = [{ id: "decision", kind: "decision", text: "Keep the evidence", projectId: "project-one" }];
  workspace.meetings[0].closedAt = later;
  workspace = tracking.linkActions(workspace, workspace.meetings);
  workspace = tracking.addPoint(workspace, "project-one", { kind: "note", text: "Next check" }, "point-two", final);
  snapshot.workspace = workspace;
  const first = state.materialize(snapshot, fixtures, meetings);
  const second = state.materialize(snapshot, first.projects, meetings);
  assert.deepEqual(second.projects[3].points.map(entry => entry.text), ["Next check", "Keep the evidence", point.text]);
  assert.equal(second.projects[3].points[1].meetingId, "meeting");
  assert.equal(second.projects[3].journal, "Next check");
  assert.deepEqual(snapshot.workspace.projects[0].points.length, 2);
});

test("version-2 upgrade preserves dossier steps, report, closed meeting and navigation without mutation", () => {
  const legacy = state.initialSnapshot();
  legacy.schemaVersion = 2;
  delete legacy.navigation.annualYear;
  let workspace = tracking.addStep(project(), "project-one", "Check", "step", time);
  workspace = tracking.updateStep(workspace, "project-one", "step", "Check", "ok", later);
  delete workspace.projects[0].points;
  delete workspace.projects[0].items;
  delete workspace.projects[0].priority;
  delete workspace.projects[0].start;
  delete workspace.projects[0].due;
  legacy.workspace = workspace;
  delete legacy.workspace.families;
  delete legacy.workspace.goals;
  legacy.navigation.activeId = "project-one";
  legacy.navigation.section = "items";
  legacy.reports = [["project-one", "Saved report"]];
  legacy.meeting.closedAt = time;
  const before = structuredClone(legacy);
  const upgraded = state.validateSnapshot(legacy);
  assert.equal(upgraded.schemaVersion, 12);
  assert.deepEqual(upgraded.workspace.projects[0], { ...workspace.projects[0], points: [], items: [], priority: 2, start: "", due: "" });
  assert.deepEqual(upgraded.reports, legacy.reports);
  assert.deepEqual(upgraded.navigation, { ...legacy.navigation, annualYear: null });
  assert.equal(upgraded.meeting.closedAt, time);
  assert.deepEqual(legacy, before);
  expectCode(() => state.validateSnapshot({ ...legacy, workspace: { ...workspace, projects: [{ ...workspace.projects[0], points: [] }] } }), "INVALID_STATE");
  const missing = structuredClone(legacy);
  delete missing.workspace.projects[0].steps;
  expectCode(() => state.validateSnapshot(missing), "INVALID_STATE");
  expectCode(() => state.validateSnapshot({ ...upgraded, schemaVersion: 13 }), "INVALID_STATE");
});

test("manual journal entries with identical timestamps retain newest-submitted-first order on rebuild", () => {
  const snapshot = state.initialSnapshot();
  snapshot.workspace = tracking.addPoint(project(), "project-one", point, "first", time);
  snapshot.workspace = tracking.addPoint(snapshot.workspace, "project-one", { ...point, text: "Second" }, "second", time);
  const materialized = state.materialize(snapshot, fixtures, meetings);
  assert.deepEqual(materialized.projects[3].points.map(entry => entry.id), ["second", "first"]);
  assert.equal(materialized.projects[3].journal, "Second");
});
