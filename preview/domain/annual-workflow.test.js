"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const annual = require("./annual-workflow");
const state = require("./evaluation-state");
const now = "2026-01-01T00:30:00.000Z";
const input = { title: "Check selection", description: "", scope: "local", contour: "Dev", family: "Free context", activity: "" };
const base = () => tracking.addStep(tracking.createProject(tracking.initialWorkspace(), input, "project", now), "project", "Check rule", "step", now);
const classified = () => {
  let workspace = annual.saveEntity(base(), "family", { name: "Development" }, "family");
  workspace = annual.saveEntity(workspace, "goal", { name: "Reliability", year: 2026 }, "goal");
  return tracking.updateProject(workspace, "project", { ...input, familyId: "family", goalId: "goal" }, now);
};
const expectCode = (action, code) => assert.throws(action, error => error.code === code);

test("annual projection excludes fixtures and has twelve zero months without fabricated work", () => {
  const result = annual.annualWorkspace(tracking.initialWorkspace(), 2026, "Europe/Paris");
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.months, Array(12).fill(0));
  assert.equal(result.counts.total, 0);
});

test("completion year uses the explicit local zone; planned year remains unchanged", () => {
  const workspace = tracking.updateStep(base(), "project", "step", "Check rule", "ok", now);
  const utc = annual.annualWorkspace(workspace, 2026, "UTC");
  const pacific = annual.annualWorkspace(workspace, 2025, "America/Los_Angeles");
  assert.equal(utc.counts.ok, 1);
  assert.equal(utc.months[0], 1);
  assert.equal(pacific.counts.ok, 1);
  assert.equal(pacific.months[11], 1);
  assert.equal(pacific.rows[0].completionDay, "2025-12-31");
  assert.equal(pacific.rows[0].plannedYear, 2026);
  assert.equal(annual.annualWorkspace(workspace, 2026, "America/Los_Angeles").counts.total, 0);
});

test("reopening returns a task to its planned year and removes its old monthly achievement", () => {
  let workspace = tracking.classifyStep(base(), "project", "step", { year: 2025, familyId: null, goalId: null }, now);
  workspace = tracking.updateStep(workspace, "project", "step", "Check rule", "ok", now);
  assert.equal(annual.annualWorkspace(workspace, 2026, "UTC").counts.ok, 1);
  workspace = tracking.updateStep(workspace, "project", "step", "Check rule", "blocked", now);
  assert.equal(annual.annualWorkspace(workspace, 2025, "UTC").counts.blocked, 1);
  assert.equal(annual.annualWorkspace(workspace, 2026, "UTC").months.reduce((a, b) => a + b, 0), 0);
});

test("project defaults inherit dynamically; explicit empty overrides never re-inherit", () => {
  let workspace = classified();
  assert.equal(annual.annualWorkspace(workspace, 2026, "UTC").rows[0].familyId, "family");
  workspace = tracking.classifyStep(workspace, "project", "step", { year: 2026, familyId: "", goalId: "" }, now);
  const none = annual.annualWorkspace(workspace, 2026, "UTC").rows[0];
  assert.equal(none.familyId, ""); assert.equal(none.goalId, "");
  const restored = tracking.classifyStep(workspace, "project", "step", { year: 2026, familyId: null, goalId: null }, now);
  assert.equal(annual.annualWorkspace(restored, 2026, "UTC").rows[0].goalId, "goal");
  assert.equal(workspace.projects[0].steps[0].familyId, "");
});

test("completed classification edits retain closing time, completion timestamp, source text and plan dates", () => {
  let workspace = classified();
  workspace = tracking.updateStep(workspace, "project", "step", "Check rule", "ok", now);
  const edited = tracking.classifyStep(workspace, "project", "step", { year: 2024, familyId: "", goalId: null }, now);
  assert.equal(edited.projects[0].closedAt, now);
  assert.equal(edited.projects[0].steps[0].doneAt, now);
  assert.equal(edited.projects[0].status, "done");
  assert.equal(annual.annualWorkspace(edited, 2026, "UTC").counts.ok, 1);
});

test("catalogue removal preserves references, explicit exceptions and all work; undo merges only its entry", () => {
  let workspace = classified();
  workspace = tracking.classifyStep(workspace, "project", "step", { year: 2026, familyId: "family", goalId: "" }, now);
  const before = structuredClone(workspace);
  const removed = annual.removeEntity(workspace, "family", "family");
  assert.deepEqual(removed.projects, workspace.projects);
  assert.equal(annual.annualWorkspace(removed, 2026, "UTC").rows[0].familyId, "");
  const edited = tracking.updateProject(removed, "project", { ...input, title: "Later edit" }, now);
  const restored = annual.restoreEntity(edited, "family", workspace.families[0]);
  assert.equal(restored.projects[0].title, "Later edit");
  assert.equal(annual.annualWorkspace(restored, 2026, "UTC").rows[0].familyId, "family");
  assert.equal(annual.annualWorkspace(restored, 2026, "UTC").rows[0].goalId, "");
  assert.deepEqual(workspace, before);
});

test("classifying a meeting action retains source provenance and never duplicates its annual task", () => {
  let workspace = tracking.createMeeting(classified(), "Review", "meeting", now);
  workspace.meetings[0].outcomes = [{ id: "action", kind: "action", text: "Linked action", projectId: "project" }];
  workspace.meetings[0].closedAt = now;
  workspace = tracking.linkActions(workspace, workspace.meetings);
  const action = workspace.projects[0].steps.find(step => step.source);
  workspace = tracking.classifyStep(workspace, "project", action.id, { year: 2025, familyId: "", goalId: null }, now);
  const snapshot = state.initialSnapshot();
  snapshot.workspace = workspace;
  const saved = state.validateSnapshot(snapshot);
  const result = annual.annualWorkspace(saved.workspace, 2025, "UTC");
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].text, "Linked action");
  assert.equal(result.rows[0].familyId, "");
  assert.deepEqual(saved.workspace.projects[0].steps.find(step => step.id === action.id).source, action.source);
});

test("goal achievements count only their effective year and disclose linked work in other years", () => {
  let workspace = classified();
  workspace = tracking.classifyStep(workspace, "project", "step", { year: 2025, familyId: null, goalId: null }, now);
  let result = annual.annualWorkspace(workspace, 2026, "UTC");
  assert.equal(result.goals[0].counts.total, 0);
  assert.equal(result.goals[0].outsideYear, 1);
  workspace = tracking.updateStep(workspace, "project", "step", "Check rule", "ok", now);
  result = annual.annualWorkspace(workspace, 2026, "UTC");
  assert.equal(result.goals[0].counts.ok, 1);
  assert.equal(result.goals[0].outsideYear, 0);
});

test("catalogue and assignment errors fail atomically with bounded names and identities", () => {
  const workspace = classified();
  const before = structuredClone(workspace);
  expectCode(() => annual.saveEntity(workspace, "family", { name: " DEVELOPMENT " }, "other"), "DUPLICATE_FAMILY");
  expectCode(() => annual.saveEntity(workspace, "goal", { name: " ", year: 2026 }, "other"), "INVALID_CLASSIFICATION");
  expectCode(() => annual.saveEntity(workspace, "goal", { name: "X", year: 1899 }, "other"), "INVALID_CLASSIFICATION");
  expectCode(() => annual.saveEntity(workspace, "family", { name: "X" }, "missing", true), "MISSING_CLASSIFICATION");
  expectCode(() => annual.removeEntity(workspace, "goal", "missing"), "MISSING_CLASSIFICATION");
  expectCode(() => tracking.classifyStep(workspace, "project", "step", { year: 2026, familyId: "unknown", goalId: null }, now), "INVALID_CLASSIFICATION");
  expectCode(() => tracking.classifyStep(workspace, "project", "step", { year: 2026.5, familyId: null, goalId: null }, now), "INVALID_CLASSIFICATION");
  expectCode(() => annual.annualWorkspace(workspace, 2026, "not/a-zone"), "INVALID_TIME_ZONE");
  expectCode(() => annual.annualWorkspace(workspace, 1899, "UTC"), "INVALID_ANNUAL_YEAR");
  assert.deepEqual(workspace, before);
});

test("exact catalogue capacities and name/year boundaries are enforced without deleting work", () => {
  let workspace = base();
  workspace.families = Array.from({ length: 100 }, (_, index) => ({ id: `family-${index}`, name: `Family ${index}` }));
  workspace.goals = Array.from({ length: 200 }, (_, index) => ({ id: `goal-${index}`, name: "x".repeat(200), year: 1900 }));
  assert.equal(tracking.validateWorkspace(workspace).goals.length, 200);
  expectCode(() => annual.saveEntity(workspace, "family", { name: "Extra" }, "extra"), "INVALID_CLASSIFICATION");
  expectCode(() => annual.saveEntity(workspace, "goal", { name: "Extra", year: 9999 }, "extra"), "INVALID_CLASSIFICATION");
  const renamed = annual.saveEntity(workspace, "family", { name: "x".repeat(120) }, "family-0", true);
  assert.equal(renamed.families[0].name.length, 120);
});

test("version-4 upgrade preserves dates, journal and selection; annual navigation requires at least version 5", () => {
  const legacy = state.initialSnapshot();
  legacy.schemaVersion = 4;
  legacy.workspace = base();
  delete legacy.workspace.families; delete legacy.workspace.goals; delete legacy.navigation.annualYear;
  legacy.navigation.route = "planning";
  const before = structuredClone(legacy);
  const upgraded = state.validateSnapshot(legacy);
  assert.equal(upgraded.schemaVersion, 12);
  assert.deepEqual(upgraded.workspace.families, []);
  assert.deepEqual(upgraded.workspace.projects, legacy.workspace.projects);
  assert.equal(upgraded.navigation.annualYear, null);
  assert.deepEqual(legacy, before);
  expectCode(() => state.validateSnapshot({ ...legacy, navigation: { ...legacy.navigation, route: "annual" } }), "INVALID_STATE");
  upgraded.navigation.route = "annual"; upgraded.navigation.annualYear = 2025;
  assert.equal(state.validateSnapshot(upgraded).navigation.annualYear, 2025);
});
