"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const state = require("./evaluation-state");
const workflow = require("./meeting-workflow");
const annual = require("./annual-workflow");
const at = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";
const final = "2026-01-04T10:00:00.000Z";
const workspace = () => tracking.createProject(tracking.initialWorkspace(), {
  title: "Dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
}, "project", at);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const manual = (current, status, now = later) =>
  tracking.updateProjectStatus(current, "project", { mode: "manual", status }, now);

test("manual status is explicit opt-in and does not complete, reopen or otherwise rewrite work", () => {
  const original = tracking.addStep(workspace(), "project", "Check conditions", "step", at);
  const before = structuredClone(original);
  const next = manual(original, "done");
  assert.equal(next.projects[0].statusMode, "manual");
  assert.equal(next.projects[0].status, "done");
  assert.equal(next.projects[0].closedAt, later);
  assert.deepEqual(next.projects[0].steps, original.projects[0].steps);
  assert.deepEqual(original, before);
  assert.equal(Object.hasOwn(original.projects[0], "statusMode"), false);
  assert.deepEqual(manual(next, "done", final), next);
});

test("manual status and undated closures survive every step-state combination without weakening automatic validation", () => {
  for (const status of ["todo", "wip", "done"]) {
    for (const stepState of [null, "todo", "wip", "blocked", "ok"]) {
      let current = workspace();
      if (stepState) {
        current = tracking.addStep(current, "project", "Check", "step", at);
        current = tracking.updateStep(current, "project", "step", "Check", stepState, later);
      }
      const record = current.projects[0];
      record.statusMode = "manual"; record.status = status; delete record.closedAt;
      assert.deepEqual(tracking.validateWorkspace(current), current);
      assert.deepEqual(manual(current, status, final), current);
      assert.equal(Object.hasOwn(current.projects[0], "closedAt"), false);
      if (stepState === "ok" && status !== "done" || status === "done" || status === "todo" && ["wip", "blocked"].includes(stepState)) {
        const automatic = structuredClone(current); delete automatic.projects[0].statusMode;
        expectCode(() => tracking.validateWorkspace(automatic), "INVALID_WORKSPACE");
      }
    }
  }
});

test("step progress, pending work and manual journal leave independent status and an undated closure unchanged", () => {
  let current = manual(workspace(), "done");
  delete current.projects[0].closedAt;
  current = tracking.addStep(current, "project", "Check", "step", final);
  current = tracking.updateStep(current, "project", "step", "Check", "ok", final);
  const completed = structuredClone(current.projects[0].steps);
  current = tracking.addPoint(current, "project", { kind: "note", text: "Recorded" }, "point", final);
  assert.equal(current.projects[0].status, "done");
  assert.equal(Object.hasOwn(current.projects[0], "closedAt"), false);
  assert.deepEqual(current.projects[0].steps, completed);
  current = tracking.updateStep(current, "project", "step", "Check", "blocked", final);
  assert.equal(current.projects[0].status, "done");
  assert.equal(Object.hasOwn(current.projects[0], "closedAt"), false);
  current = manual(current, "todo", final);
  current = tracking.addPoint(current, "project", { kind: "decision", text: "Recorded separately" }, "decision", final);
  assert.equal(current.projects[0].status, "todo");
  expectCode(() => tracking.addStep(current, "project", "Earlier edit", "early", later), "INVALID_TIMESTAMP");
});

test("returning to automatic recomputes status without rewriting steps, events or their historical dates", () => {
  let current = tracking.addStep(workspace(), "project", "Check", "step", at);
  current = tracking.updateStep(current, "project", "step", "Check", "ok", later);
  current = manual(current, "todo");
  const work = structuredClone(current.projects[0]);
  const automatic = tracking.updateProjectStatus(current, "project", { mode: "automatic" }, final);
  assert.equal(automatic.projects[0].status, "done");
  assert.equal(automatic.projects[0].closedAt, final);
  assert.equal(Object.hasOwn(automatic.projects[0], "statusMode"), false);
  assert.deepEqual(automatic.projects[0].steps, work.steps);
  assert.deepEqual(automatic.projects[0].points, work.points);
  assert.deepEqual(tracking.updateProjectStatus(automatic, "project", { mode: "automatic" }, final), automatic);
  const reopened = tracking.addStep(automatic, "project", "New work", "new", final);
  assert.equal(reopened.projects[0].status, "wip");
  assert.equal(Object.hasOwn(reopened.projects[0], "closedAt"), false);
});

test("returning to automatic respects previous actual closure and starts journal-only work", () => {
  let completed = tracking.addStep(workspace(), "project", "Check", "step", at);
  completed = tracking.updateStep(completed, "project", "step", "Check", "ok", at);
  completed = manual(completed, "done", later);
  assert.equal(tracking.updateProjectStatus(completed, "project", { mode: "automatic" }, final).projects[0].closedAt, at);
  const pending = tracking.addPoint(manual(workspace(), "todo"), "project", { kind: "note", text: "Started" }, "point", later);
  assert.equal(tracking.updateProjectStatus(pending, "project", { mode: "automatic" }, final).projects[0].status, "wip");
});

test("malformed modes, states, dates, closures and unknown fields reject without mutation", () => {
  const current = workspace();
  const before = structuredClone(current);
  for (const mode of [null, "", false, "auto", "MANUAL", 0]) {
    expectCode(() => tracking.updateProjectStatus(current, "project", { mode }, later), "INVALID_STATUS_MODE");
  }
  for (const status of [undefined, null, false, "closed", "", 0]) {
    expectCode(() => tracking.updateProjectStatus(current, "project", { mode: "manual", status }, later), "INVALID_PROJECT_STATUS");
  }
  expectCode(() => tracking.updateProjectStatus(current, "project", { mode: "automatic", status: "done" }, later), "INVALID_STATUS_MODE");
  expectCode(() => tracking.updateProjectStatus(current, "project", { mode: "manual", status: "done", closedAt: at }, later), "INVALID_WORKSPACE");
  expectCode(() => tracking.updateProjectStatus(current, "missing", { mode: "automatic" }, later), "MISSING_PROJECT");
  expectCode(() => tracking.updateProjectStatus(current, "project", { mode: "automatic" }, "2026-01-01"), "INVALID_TIMESTAMP");
  expectCode(() => manual(manual(current, "done", later), "wip", at), "INVALID_TIMESTAMP");
  assert.deepEqual(current, before);
  for (const statusMode of [null, "automatic", false, {}, "manual "]) {
    const invalid = structuredClone(current); invalid.projects[0].statusMode = statusMode;
    expectCode(() => tracking.validateWorkspace(invalid), "INVALID_STATUS_MODE");
  }
  for (const [status, closedAt] of [["todo", at], ["done", "unknown"], ["done", final]]) {
    const invalid = manual(current, "done"); Object.assign(invalid.projects[0], { status, closedAt });
    expectCode(() => tracking.validateWorkspace(invalid), "INVALID_WORKSPACE");
  }
});

test("meeting actions and journal reconstruction preserve explicit status and never recreate an undated closure", () => {
  let current = tracking.createMeeting(manual(workspace(), "done"), "Meeting", "meeting", later);
  delete current.projects[0].closedAt;
  current.meetings[0].outcomes = [
    { id: "action", kind: "action", text: "Source action", projectId: "project" },
    { id: "decision", kind: "decision", text: "Source decision", projectId: "project" }
  ];
  current.meetings[0].closedAt = final;
  current = tracking.linkActions(current, current.meetings);
  assert.equal(current.projects[0].status, "done");
  assert.equal(Object.hasOwn(current.projects[0], "closedAt"), false);
  const snapshot = { ...state.initialSnapshot(), workspace: current };
  const fixtures = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
  const view = state.materialize(snapshot, fixtures, workflow);
  assert.equal(view.projects.at(-1).next, "Dossier déclaré terminé");
  assert.equal(view.projects.at(-1).points.length, 1);
  assert.equal(view.projects.at(-1).steps.length, 1);
  assert.deepEqual(tracking.linkActions(current, current.meetings), current);
  const pending = manual(current, "todo", final);
  assert.equal(state.validateSnapshot({ ...snapshot, workspace: pending }).workspace.projects[0].status, "todo");
  assert.equal(tracking.updateProjectStatus(pending, "project", { mode: "automatic" }, final).projects[0].status, "wip");
});

test("metadata, ordering and classification cannot erase a newer explicit status edit with a backwards clock", () => {
  let current = tracking.addStep(workspace(), "project", "First", "first", at);
  current = tracking.addStep(current, "project", "Second", "second", at);
  current = manual(current, "done", final);
  const before = structuredClone(current);
  const input = { title: "Dossier", description: "", scope: "local", contour: "Dev", family: "", activity: "" };
  expectCode(() => tracking.updateProject(current, "project", input, later), "INVALID_TIMESTAMP");
  expectCode(() => tracking.moveStep(current, "project", "first", 1, later), "INVALID_TIMESTAMP");
  expectCode(() => tracking.classifyStep(current, "project", "first", { year: 2026, familyId: null, goalId: null }, later), "INVALID_TIMESTAMP");
  assert.deepEqual(current, before);
});

test("planning follows explicit dossier status while annual results count only completed steps", () => {
  const closed = manual(tracking.addStep(workspace(), "project", "Not completed", "step", at), "done");
  assert.equal(tracking.planWorkspace(closed, "2026-01-05")[0].group, "done");
  assert.equal(annual.annualWorkspace(closed, 2026, "UTC").counts.ok, 0);
  let open = tracking.updateStep(tracking.addStep(workspace(), "project", "Completed", "step", at), "project", "step", "Completed", "ok", at);
  open = manual(open, "todo");
  assert.equal(tracking.planWorkspace(open, "2026-01-05")[0].group, "undated");
  assert.equal(annual.annualWorkspace(open, 2026, "UTC").counts.ok, 1);
});

test("schemas 2 through 8 upgrade without status modes and cannot smuggle the new manual override", () => {
  for (const version of [2, 3, 4, 5, 6, 7, 8]) {
    const old = { ...state.initialSnapshot(), schemaVersion: version, workspace: workspace() };
    if (version < 5) { delete old.workspace.families; delete old.workspace.goals; delete old.navigation.annualYear; }
    if (version < 4) for (const field of ["priority", "start", "due"]) delete old.workspace.projects[0][field];
    if (version < 3) { delete old.workspace.projects[0].points; delete old.workspace.projects[0].items; }
    const before = structuredClone(old);
    const valid = state.validateSnapshot(old);
    assert.equal(valid.schemaVersion, 12);
    assert.equal(Object.hasOwn(valid.workspace.projects[0], "statusMode"), false);
    assert.deepEqual(old, before);
    old.workspace.projects[0].statusMode = "manual";
    expectCode(() => state.validateSnapshot(old), "INVALID_STATE");
  }
});
