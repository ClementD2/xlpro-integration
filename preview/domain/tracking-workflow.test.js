"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const state = require("./evaluation-state");
const meetings = require("./meeting-workflow");
const time = "2026-10-30T09:00:00.000Z";
const later = "2026-10-30T09:10:00.000Z";
const final = "2026-10-30T09:20:00.000Z";
const input = { title: "Test dossier", description: "", scope: "local", contour: "Dev", family: "Test", activity: "Vérification" };
const project = () => tracking.createProject(tracking.initialWorkspace(), input, "project-one", time);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const withClosedMeeting = () => {
  let workspace = tracking.createMeeting(project(), "Point de suivi", "meeting-one", time);
  workspace.meetings[0].outcomes = [
    { id: "action-one", kind: "action", projectId: "project-one", text: "Contrôler le résultat" },
    { id: "decision-one", kind: "decision", projectId: "project-one", text: "Tester localement" }
  ];
  workspace.meetings[0].closedAt = later;
  return tracking.linkActions(workspace, workspace.meetings);
};

test("project creation separates opaque identity from sequential PV number without mutating input", () => {
  const original = tracking.initialWorkspace();
  const before = structuredClone(original);
  const first = tracking.createProject(original, input, "opaque-one", time);
  const second = tracking.createProject(first, input, "opaque-two", later);
  assert.deepEqual(original, before);
  assert.equal(first.projects[0].num, 4);
  assert.equal(second.projects[1].num, 5);
  assert.equal(second.projects[0].id, "opaque-one");
  assert.equal(second.projects[1].status, "todo");
  assert.deepEqual(second.projects[1].steps, []);
});

test("metadata edits preserve identity, order, explicit empty family and step completion", () => {
  let workspace = tracking.addStep(project(), "project-one", "First", "step-one", time);
  workspace = tracking.updateStep(workspace, "project-one", "step-one", "First", "ok", later);
  const updated = tracking.updateProject(workspace, "project-one", { ...input, title: "New title", family: "" }, final);
  assert.equal(updated.projects[0].id, workspace.projects[0].id);
  assert.equal(updated.projects[0].num, 4);
  assert.equal(updated.projects[0].family, "");
  assert.equal(updated.projects[0].status, "done");
  assert.deepEqual(updated.projects[0].steps, workspace.projects[0].steps);
  assert.equal(updated.projects[0].closedAt, later);
});

test("last completed step closes; repeated completion retains timestamp; reopening clears it", () => {
  let workspace = tracking.addStep(project(), "project-one", "First", "step-one", time);
  workspace = tracking.addStep(workspace, "project-one", "Second", "step-two", time);
  workspace = tracking.updateStep(workspace, "project-one", "step-one", "First", "ok", later);
  assert.equal(workspace.projects[0].status, "wip");
  workspace = tracking.updateStep(workspace, "project-one", "step-two", "Second", "ok", later);
  assert.equal(workspace.projects[0].status, "done");
  workspace = tracking.updateStep(workspace, "project-one", "step-two", "Second", "ok", final);
  assert.equal(workspace.projects[0].steps[1].doneAt, later);
  assert.equal(workspace.projects[0].closedAt, later);
  workspace = tracking.updateStep(workspace, "project-one", "step-one", "First", "blocked", final);
  assert.equal(workspace.projects[0].status, "wip");
  assert.equal(workspace.projects[0].closedAt, undefined);
  assert.equal(workspace.projects[0].steps[0].doneAt, undefined);
});

test("adding a new step reopens a closed project", () => {
  let workspace = tracking.addStep(project(), "project-one", "First", "step-one", time);
  workspace = tracking.updateStep(workspace, "project-one", "step-one", "First", "ok", later);
  const added = tracking.addStep(workspace, "project-one", "New work", "step-two", final);
  assert.equal(added.projects[0].status, "wip");
  assert.equal(added.projects[0].closedAt, undefined);
  assert.equal(added.projects[0].steps[1].year, 2026);
});

test("reordering retains identities and completion without changing the original", () => {
  let workspace = tracking.addStep(project(), "project-one", "First", "step-one", time);
  workspace = tracking.addStep(workspace, "project-one", "Second", "step-two", time);
  const original = structuredClone(workspace);
  const moved = tracking.moveStep(workspace, "project-one", "step-two", -1, later);
  assert.deepEqual(moved.projects[0].steps.map(step => step.id), ["step-two", "step-one"]);
  assert.deepEqual(workspace, original);
  expectCode(() => tracking.moveStep(workspace, "project-one", "step-one", -1, later), "INVALID_ORDER");
  expectCode(() => tracking.moveStep(workspace, "project-one", "missing", 1, later), "MISSING_STEP");
});

test("text/status updates reject missing identities and unsupported states", () => {
  const workspace = tracking.addStep(project(), "project-one", "First", "step-one", time);
  expectCode(() => tracking.updateStep(workspace, "project-one", "missing", "First", "ok", later), "MISSING_STEP");
  expectCode(() => tracking.updateStep(workspace, "project-one", "step-one", " ", "ok", later), "INVALID_STEP");
  expectCode(() => tracking.updateStep(workspace, "project-one", "step-one", "First", "executed", later), "INVALID_STEP");
  expectCode(() => tracking.updateProject(workspace, "missing", input, later), "MISSING_PROJECT");
  expectCode(() => tracking.addStep(workspace, "missing", "First", "new", later), "MISSING_PROJECT");
});

test("project, meeting and step identities cannot collide", () => {
  const workspace = project();
  expectCode(() => tracking.createProject(workspace, input, "project-one", time), "DUPLICATE_ID");
  expectCode(() => tracking.createProject(workspace, input, "demo-envelope", time), "DUPLICATE_ID");
  const meeting = tracking.createMeeting(workspace, "Point", "meeting-one", time);
  expectCode(() => tracking.createMeeting(meeting, "Point", "meeting-one", time), "DUPLICATE_ID");
  const step = tracking.addStep(workspace, "project-one", "First", "step-one", time);
  expectCode(() => tracking.addStep(step, "project-one", "Second", "step-one", time), "DUPLICATE_ID");
});

test("input bounds, exact fields and canonical timestamps fail explicitly", () => {
  expectCode(() => tracking.createProject(tracking.initialWorkspace(), { ...input, title: " " }, "new", time), "INVALID_WORKSPACE");
  expectCode(() => tracking.createProject(tracking.initialWorkspace(), { ...input, shell: "run" }, "new", time), "INVALID_WORKSPACE");
  expectCode(() => tracking.createProject(tracking.initialWorkspace(), { ...input, title: "x".repeat(161) }, "new", time), "INVALID_WORKSPACE");
  expectCode(() => tracking.createMeeting(project(), " ", "new", time), "INVALID_WORKSPACE");
  expectCode(() => tracking.createMeeting(project(), "Point", "new", "tomorrow"), "INVALID_TIMESTAMP");
  expectCode(() => tracking.updateProject(project(), "project-one", input, "2026-10-29T00:00:00.000Z"), "INVALID_TIMESTAMP");
  let workspace = tracking.addStep(project(), "project-one", "x".repeat(2000), "step-one", time);
  assert.equal(workspace.projects[0].steps[0].text.length, 2000);
  expectCode(() => tracking.addStep(workspace, "project-one", "x".repeat(2001), "step-two", time), "INVALID_STEP");
});

test("step capacity rejection is atomic", () => {
  const workspace = project();
  workspace.projects[0].steps = Array.from({ length: 100 }, (_, index) =>
    ({ id: `step-${index}`, text: "Pending", state: "todo", year: 2026 }));
  const before = structuredClone(workspace);
  expectCode(() => tracking.addStep(workspace, "project-one", "Too many", "overflow", later), "INVALID_WORKSPACE");
  assert.deepEqual(workspace, before);
});

test("closed meeting actions are linked once and remain editable in status, not source text", () => {
  const workspace = withClosedMeeting();
  assert.equal(workspace.projects[0].steps.length, 1);
  assert.deepEqual(workspace.projects[0].steps[0].source, { meetingId: "meeting-one", outcomeId: "action-one" });
  assert.deepEqual(tracking.linkActions(workspace, workspace.meetings), workspace);
  const step = workspace.projects[0].steps[0];
  expectCode(() => tracking.updateStep(workspace, "project-one", step.id, "Changed source", "ok", final), "INVALID_STEP");
  const done = tracking.updateStep(workspace, "project-one", step.id, step.text, "ok", final);
  assert.equal(done.projects[0].status, "done");
  assert.deepEqual(tracking.linkActions(done, done.meetings), done);
});

test("materialization rebuilds decisions but never duplicates or resets custom action lifecycles", () => {
  const snapshot = state.initialSnapshot();
  snapshot.workspace = withClosedMeeting();
  const step = snapshot.workspace.projects[0].steps[0];
  snapshot.workspace = tracking.updateStep(snapshot.workspace, "project-one", step.id, step.text, "ok", final);
  snapshot.navigation.activeId = "project-one";
  snapshot.navigation.meetingId = "meeting-one";
  const fixtures = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
  const first = state.materialize(snapshot, fixtures, meetings);
  const second = state.materialize(snapshot, first.projects, meetings);
  assert.equal(second.projects.length, 4);
  assert.equal(second.projects[3].steps.length, 1);
  assert.equal(second.projects[3].steps[0][0], "complete");
  assert.equal(second.projects[3].points.length, 1);
  assert.equal(second.projects[3].status, "Terminé");
  assert.equal(second.meetings[1].title, "Point de suivi");
});

test("snapshot rejects forged source text, missing projections and broken meeting navigation", () => {
  const snapshot = state.initialSnapshot();
  snapshot.workspace = withClosedMeeting();
  const forged = structuredClone(snapshot);
  forged.workspace.projects[0].steps[0].text = "Forged";
  expectCode(() => state.validateSnapshot(forged), "INVALID_STATE");
  const missing = structuredClone(snapshot);
  missing.workspace.projects[0].steps = [];
  expectCode(() => state.validateSnapshot(missing), "INVALID_STATE");
  const navigation = structuredClone(snapshot);
  navigation.navigation.meetingId = "missing";
  expectCode(() => state.validateSnapshot(navigation), "INVALID_STATE");
});

test("legacy version 1 upgrades in memory without losing edits or changing the input", () => {
  const legacy = state.initialSnapshot();
  legacy.schemaVersion = 1;
  delete legacy.workspace;
  delete legacy.navigation.meetingId;
  delete legacy.navigation.annualYear;
  legacy.reports = [["demo-envelope", "Original report"]];
  legacy.meeting.closedAt = time;
  const before = structuredClone(legacy);
  const upgraded = state.validateSnapshot(legacy);
  assert.equal(upgraded.schemaVersion, 12);
  assert.deepEqual(upgraded.workspace, tracking.initialWorkspace());
  assert.deepEqual(upgraded.reports, legacy.reports);
  assert.equal(upgraded.meeting.closedAt, time);
  assert.deepEqual(legacy, before);
  expectCode(() => state.validateSnapshot({ ...legacy, workspace: tracking.initialWorkspace() }), "INVALID_STATE");
});

test("two closed meetings with the same outcome ID retain independent provenance", () => {
  let workspace = withClosedMeeting();
  workspace = tracking.createMeeting(workspace, "Second point", "meeting-two", final);
  workspace.meetings[1].outcomes = [{ id: "action-one", kind: "action", text: "Second action", projectId: "project-one" }];
  workspace.meetings[1].closedAt = final;
  workspace = tracking.linkActions(workspace, workspace.meetings);
  assert.equal(workspace.projects[0].steps.length, 2);
  assert.equal(new Set(workspace.projects[0].steps.map(step => step.id)).size, 2);
});

test("maximum-length source identities still produce a valid deterministic action step", () => {
  let workspace = tracking.createMeeting(project(), "Point", "m".repeat(180), time);
  workspace.meetings[0].outcomes = [{ id: "o".repeat(180), kind: "action", text: "Action", projectId: "project-one" }];
  workspace.meetings[0].closedAt = later;
  workspace = tracking.linkActions(workspace, workspace.meetings);
  assert.equal(workspace.projects[0].steps[0].id.length, 372);
  assert.deepEqual(tracking.validateWorkspace(workspace), workspace);
});

test("source identities containing separators cannot collide across meetings", () => {
  let workspace = tracking.createMeeting(project(), "First", "a:b", time);
  workspace = tracking.createMeeting(workspace, "Second", "a", time);
  workspace.meetings[0].outcomes = [{ id: "c", kind: "action", text: "First action", projectId: "project-one" }];
  workspace.meetings[1].outcomes = [{ id: "b:c", kind: "action", text: "Second action", projectId: "project-one" }];
  workspace.meetings.forEach(meeting => { meeting.closedAt = later; });
  workspace = tracking.linkActions(workspace, workspace.meetings);
  assert.equal(new Set(workspace.projects[0].steps.map(step => step.id)).size, 2);
});

test("a point linked to a pending project begins its work without inventing steps", () => {
  let workspace = tracking.createMeeting(project(), "Point", "meeting-one", time);
  workspace.meetings[0].outcomes = [{ id: "decision", kind: "decision", text: "Clarifier", projectId: "project-one" }];
  workspace.meetings[0].closedAt = later;
  workspace = tracking.linkActions(workspace, workspace.meetings);
  assert.equal(workspace.projects[0].status, "wip");
  assert.equal(workspace.projects[0].steps.length, 0);
});
