"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const annual = require("./annual-workflow");
const state = require("./evaluation-state");
const meeting = require("./meeting-workflow");
const created = "2026-01-01T00:30:00.000Z";
const now = "2026-10-30T09:00:00.000Z";
const input = { title: "Check selection", description: "", scope: "local", contour: "Dev", family: "", activity: "",
  priority: 1, start: "2026-01-01", due: "2026-11-01" };
const base = () => tracking.addStep(tracking.createProject(tracking.initialWorkspace(), input, "project", created),
  "project", "Check conditions", "step", created);
const completed = () => tracking.updateStep(base(), "project", "step", "Check conditions", "ok", created);
const correct = (workspace, value, zone = "Europe/Paris", at = now) =>
  tracking.correctStepCompletion(workspace, "project", "step", value, zone, at);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);

test("historical realization date predates entry without inventing timestamps or changing source state", () => {
  const workspace = completed();
  const before = structuredClone(workspace);
  const changed = correct(workspace, "2024-02-29");
  const project = changed.projects[0];
  assert.deepEqual(workspace, before);
  assert.equal(project.steps[0].completedOn, "2024-02-29");
  assert.equal(project.steps[0].doneAt, created);
  assert.equal(project.closedAt, created);
  assert.equal(project.createdAt, created);
  assert.equal(project.updatedAt, now);
  assert.equal(project.status, "done");
  assert.equal(project.steps[0].year, 2026);
  assert.equal(project.priority, 1);
  assert.equal(project.due, "2026-11-01");
  for (const zone of ["Europe/Paris", "UTC", "America/Los_Angeles", "Pacific/Kiritimati"]) {
    const result = annual.annualWorkspace(changed, 2024, zone);
    assert.equal(result.counts.ok, 1);
    assert.equal(result.months[1], 1);
    assert.equal(result.rows[0].completionDay, "2024-02-29");
    assert.equal(result.rows[0].completionCorrected, true);
    assert.equal(result.rows[0].plannedYear, 2026);
    assert.equal(annual.annualWorkspace(changed, 2026, zone).counts.total, 0);
  }
});

test("removing a correction returns to recorded timestamp and explicit-zone annual projection", () => {
  const corrected = correct(completed(), "2024-12-31");
  const restored = correct(corrected, null);
  assert.equal(restored.projects[0].steps[0].completedOn, undefined);
  assert.equal(restored.projects[0].steps[0].doneAt, created);
  assert.equal(restored.projects[0].closedAt, created);
  assert.equal(annual.annualWorkspace(restored, 2025, "America/Los_Angeles").months[11], 1);
  assert.equal(annual.annualWorkspace(restored, 2026, "UTC").months[0], 1);
  assert.equal(annual.annualWorkspace(restored, 2026, "UTC").rows[0].completionCorrected, false);
  assert.deepEqual(correct(restored, null), restored);
  assert.deepEqual(correct(corrected, "2024-12-31"), corrected);
});

test("calendar formatter has exact date/time-zone failures and Gregorian year/day boundaries", () => {
  assert.equal(tracking.calendarDay(created, "America/Los_Angeles"), "2025-12-31");
  assert.equal(tracking.calendarDay(created, "Europe/Paris"), "2026-01-01");
  assert.equal(tracking.calendarDay("1900-01-01T00:00:00.000Z", "UTC"), "1900-01-01");
  expectCode(() => tracking.calendarDay("2026-02-30T00:00:00.000Z", "UTC"), "INVALID_TIMESTAMP");
  for (const zone of ["bad/zone", "", null, 2]) {
    expectCode(() => tracking.calendarDay(created, zone), "INVALID_TIME_ZONE");
  }
});

test("future-day validation uses the explicitly supplied zone, not host UTC or clock", () => {
  const at = "2026-01-01T00:30:00.000Z";
  assert.equal(correct(completed(), "2026-01-01", "UTC", at).projects[0].steps[0].completedOn, "2026-01-01");
  expectCode(() => correct(completed(), "2026-01-01", "America/Los_Angeles", at), "INVALID_COMPLETION_DATE");
  assert.equal(correct(completed(), "2025-12-31", "America/Los_Angeles", at).projects[0].steps[0].completedOn, "2025-12-31");
});

test("correction rejects impossible, incomplete, unbounded and future dates atomically", () => {
  const workspace = completed();
  const before = structuredClone(workspace);
  for (const invalid of ["", "2025-02-29", "1900-02-29", "2024-04-31", "2024-2-29", "29/02/2024",
    "0000-01-01", "1899-12-31", "10000-01-01", "2026-10-31", "2026-10-30T00:00:00.000Z", undefined, 0, {}, []]) {
    expectCode(() => correct(workspace, invalid), "INVALID_COMPLETION_DATE");
  }
  assert.equal(correct(workspace, "1900-01-01").projects[0].steps[0].completedOn, "1900-01-01");
  assert.equal(correct(workspace, "2000-02-29").projects[0].steps[0].completedOn, "2000-02-29");
  assert.equal(correct(workspace, "9999-12-31", "UTC", "9999-12-31T23:59:59.999Z").projects[0].steps[0].completedOn, "9999-12-31");
  expectCode(() => correct(workspace, "2024-01-01", "UTC", "2025-01-01T00:00:00.000Z"), "INVALID_TIMESTAMP");
  expectCode(() => correct(workspace, "2024-01-01", "bad/zone"), "INVALID_TIME_ZONE");
  expectCode(() => tracking.correctStepCompletion(workspace, "missing", "step", null, "UTC", now), "MISSING_PROJECT");
  expectCode(() => tracking.correctStepCompletion(workspace, "project", "missing", null, "UTC", now), "MISSING_STEP");
  expectCode(() => correct(base(), "2024-01-01"), "STEP_NOT_COMPLETED");
  assert.deepEqual(workspace, before);
});

test("annual projection reuses its calendar formatter instead of constructing one per completed step", t => {
  const workspace = completed();
  workspace.projects[0].steps = Array.from({ length: 100 }, (_, index) => ({
    ...workspace.projects[0].steps[0], id: `step-${index}`
  }));
  const Original = Intl.DateTimeFormat;
  let calls = 0;
  t.mock.method(Intl, "DateTimeFormat", function (...args) { calls++; return new Original(...args); });
  const result = annual.annualWorkspace(workspace, 2026, "Pacific/Chatham");
  assert.equal(result.counts.ok, 100);
  assert.ok(calls <= 1);
});

test("repeated completion, classification and reorder keep correction; reopening clears both completion fields", () => {
  let workspace = correct(completed(), "2024-02-29");
  workspace = tracking.updateStep(workspace, "project", "step", "Changed text", "ok", now);
  workspace = tracking.classifyStep(workspace, "project", "step", { year: 2020, familyId: "", goalId: "" }, now);
  assert.equal(workspace.projects[0].steps[0].completedOn, "2024-02-29");
  workspace = tracking.addStep(workspace, "project", "Next", "second", now);
  workspace = tracking.moveStep(workspace, "project", "step", 1, now);
  assert.equal(workspace.projects[0].steps[1].completedOn, "2024-02-29");
  for (const nextState of ["todo", "wip", "blocked"]) {
    const reopened = tracking.updateStep(workspace, "project", "step", "Changed text", nextState, now);
    const step = reopened.projects[0].steps[1];
    assert.equal(step.completedOn, undefined);
    assert.equal(step.doneAt, undefined);
    assert.equal(annual.annualWorkspace(reopened, 2020, "UTC").rows[0].state, nextState);
    const finished = tracking.updateStep(reopened, "project", "step", "Changed text", "ok", now);
    assert.equal(finished.projects[0].steps[1].doneAt, now);
    assert.equal(finished.projects[0].steps[1].completedOn, undefined);
  }
});

test("source-linked completion corrections retain immutable minutes and reconstruct once", () => {
  let workspace = tracking.createMeeting(base(), "Review", "meeting", created);
  workspace.meetings[0].outcomes = [{ id: "action", kind: "action", text: "Source action", projectId: "project" }];
  workspace.meetings[0].closedAt = created;
  workspace = tracking.linkActions(workspace, workspace.meetings);
  const action = workspace.projects[0].steps[1];
  workspace = tracking.updateStep(workspace, "project", action.id, action.text, "ok", created);
  workspace = tracking.correctStepCompletion(workspace, "project", action.id, "2024-12-31", "UTC", now);
  const snapshot = { ...state.initialSnapshot(), workspace };
  const fixtures = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
  const result = state.materialize(snapshot, fixtures, meeting);
  const source = result.projects[3];
  assert.equal(source.steps.length, 2);
  assert.ok(source.steps[1][2].includes("31/12/2024"));
  assert.deepEqual(workspace.projects[0].steps[1].source, action.source);
  assert.equal(workspace.meetings[0].outcomes[0].text, action.text);
  assert.deepEqual(tracking.linkActions(workspace, workspace.meetings), workspace);
});

test("schema 6 rejects inconsistent corrections while schema 5 cannot smuggle new completion fields", () => {
  const snapshot = { ...state.initialSnapshot(), workspace: correct(completed(), "2024-02-29") };
  assert.equal(state.validateSnapshot(snapshot).workspace.projects[0].steps[0].completedOn, "2024-02-29");
  expectCode(() => state.validateSnapshot({ ...snapshot, schemaVersion: 5 }), "INVALID_STATE");
  for (const value of ["", null, "2025-02-29", "1899-12-31", "10000-01-01"]) {
    const forged = structuredClone(snapshot);
    forged.workspace.projects[0].steps[0].completedOn = value;
    expectCode(() => state.validateSnapshot(forged), "INVALID_STATE");
  }
  const unfinished = { ...state.initialSnapshot(), workspace: base() };
  unfinished.workspace.projects[0].steps[0].completedOn = "2024-02-29";
  expectCode(() => state.validateSnapshot(unfinished), "INVALID_STATE");
  const old = { ...state.initialSnapshot(), schemaVersion: 5, workspace: completed() };
  const before = structuredClone(old);
  const upgraded = state.validateSnapshot(old);
  assert.equal(upgraded.schemaVersion, 12);
  assert.deepEqual(upgraded.workspace, old.workspace);
  assert.deepEqual(old, before);
});
