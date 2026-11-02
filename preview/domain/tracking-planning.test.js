"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const state = require("./evaluation-state");
const time = "2026-10-30T09:00:00.000Z";
const later = "2026-10-30T10:00:00.000Z";
const input = { title: "Test dossier", description: "", scope: "local", contour: "Dev", family: "", activity: "" };
const project = extra => tracking.createProject(tracking.initialWorkspace(), { ...input, ...extra }, "project", time);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const plan = (extra, today = "2026-10-30") => tracking.planWorkspace(project(extra), today)[0];

test("default priority is normal and dates remain explicitly unset", () => {
  const record = project().projects[0];
  assert.equal(record.priority, 2);
  assert.equal(record.start, "");
  assert.equal(record.due, "");
  assert.equal(plan().group, "undated");
  assert.equal(plan().daysRemaining, null);
});

test("schedule edits preserve project identity, steps, journal and completed lifecycle", () => {
  let workspace = tracking.addStep(project(), "project", "Check", "step", time);
  workspace = tracking.updateStep(workspace, "project", "step", "Check", "ok", time);
  workspace = tracking.addPoint(workspace, "project", { kind: "note", text: "Keep result" }, "point", time);
  const before = structuredClone(workspace);
  const updated = tracking.updateProject(workspace, "project", {
    ...input, priority: 1, start: "2026-10-01", due: "2026-10-29"
  }, later);
  assert.equal(updated.projects[0].status, "done");
  assert.equal(updated.projects[0].closedAt, time);
  assert.deepEqual(updated.projects[0].steps, before.projects[0].steps);
  assert.deepEqual(updated.projects[0].points, before.projects[0].points);
  assert.equal(updated.projects[0].id, "project");
  assert.equal(updated.projects[0].num, 4);
  assert.deepEqual(workspace, before);
  const retained = tracking.updateProject(updated, "project", input, later);
  assert.equal(retained.projects[0].due, "2026-10-29");
  const cleared = tracking.updateProject(retained, "project", { ...input, start: "", due: "" }, later);
  assert.equal(cleared.projects[0].due, "");
  assert.equal(cleared.projects[0].priority, 1);
});

test("invalid priorities and noncanonical or impossible calendar dates fail explicitly", () => {
  for (const extra of [{ priority: 0 }, { priority: 4 }, { priority: "1" }, { priority: 1.5 },
    { start: "2026-2-01" }, { due: "2026-02-29" }, { due: "2026-04-31" },
    { due: "2026-13-01" }, { due: "0000-01-01" }, { due: "10000-01-01" },
    { due: "2026-10-30T00:00:00.000Z" }, { due: " " }, { due: null },
    { start: "2026-11-01", due: "2026-10-30" }]) {
    expectCode(() => project(extra), "INVALID_SCHEDULE");
  }
  const workspace = project({ due: "2026-10-31" });
  const before = structuredClone(workspace);
  expectCode(() => tracking.updateProject(workspace, "project", { ...input, start: "2026-11-01" }, later), "INVALID_SCHEDULE");
  assert.deepEqual(workspace, before);
});

test("valid leap days, century boundaries and one-sided dates retain their exact date strings", () => {
  for (const due of ["0001-01-01", "2000-02-29", "2028-02-29", "9999-12-31"]) {
    assert.equal(project({ due }).projects[0].due, due);
  }
  expectCode(() => project({ due: "1900-02-29" }), "INVALID_SCHEDULE");
  expectCode(() => project({ due: "2100-02-29" }), "INVALID_SCHEDULE");
  assert.equal(plan({ start: "2026-11-01" }).group, "undated");
  assert.equal(plan({ start: "2026-10-30", due: "2026-10-30" }).group, "today");
});

test("overdue/today/upcoming/later boundaries are calendar days, including exactly seven days", () => {
  for (const [due, group, days] of [
    ["2026-10-29", "overdue", -1], ["2026-10-30", "today", 0],
    ["2026-10-31", "upcoming", 1], ["2026-11-06", "upcoming", 7], ["2026-11-07", "later", 8]
  ]) {
    const row = plan({ due });
    assert.equal(row.group, group);
    assert.equal(row.daysRemaining, days);
  }
});

test("date-only planning is insensitive to DST-length days and preserves leap-day transitions", () => {
  assert.equal(plan({ due: "2026-03-30" }, "2026-03-29").daysRemaining, 1);
  assert.equal(plan({ due: "2026-10-26" }, "2026-10-25").daysRemaining, 1);
  assert.equal(plan({ due: "2028-03-01" }, "2028-02-28").daysRemaining, 2);
  assert.equal(plan({ due: "2027-01-01" }, "2026-12-31").daysRemaining, 1);
});

test("completed dossiers never become overdue; reopening restores their current deadline group", () => {
  let workspace = tracking.addStep(project({ due: "2026-10-01" }), "project", "Check", "step", time);
  workspace = tracking.updateStep(workspace, "project", "step", "Check", "ok", time);
  assert.equal(tracking.planWorkspace(workspace, "2026-10-30")[0].group, "done");
  workspace = tracking.updateStep(workspace, "project", "step", "Check", "blocked", later);
  const row = tracking.planWorkspace(workspace, "2026-10-30")[0];
  assert.equal(row.group, "overdue");
  assert.equal(row.blocked, true);
});

test("planning order is explicit and deterministic without mutating workspace or creating fixture rows", () => {
  let workspace = tracking.initialWorkspace();
  for (const [id, due, priority] of [
    ["later", "2026-12-01", 1], ["today-low", "2026-10-30", 3],
    ["overdue", "2026-10-29", 3], ["today-high", "2026-10-30", 1],
    ["undated-low", "", 3], ["undated-high", "", 1], ["soon", "2026-10-31", 2],
    ["today-high-two", "2026-10-30", 1]
  ]) workspace = tracking.createProject(workspace, { ...input, due, priority }, id, time);
  const before = structuredClone(workspace);
  const rows = tracking.planWorkspace(workspace, "2026-10-30");
  assert.deepEqual(rows.map(row => row.id), [
    "overdue", "today-high", "today-high-two", "today-low", "soon", "later", "undated-high", "undated-low"
  ]);
  assert.deepEqual(workspace, before);
  assert.deepEqual(tracking.planWorkspace(tracking.initialWorkspace(), "2026-10-30"), []);
});

test("invalid reference days fail rather than returning a success-shaped empty plan", () => {
  for (const today of ["tomorrow", "2026-02-29", "", null, "2026-10-30T00:00:00.000Z"]) {
    expectCode(() => tracking.planWorkspace(tracking.initialWorkspace(), today), "INVALID_PLANNING_DAY");
  }
  expectCode(() => tracking.planWorkspace({ projects: [] }, "2026-10-30"), "INVALID_WORKSPACE");
});

test("version-3 upgrade preserves journal, issue history, reports and selection without inventing dates", () => {
  const legacy = state.initialSnapshot();
  legacy.schemaVersion = 3;
  delete legacy.navigation.annualYear;
  legacy.workspace = tracking.addPoint(project(), "project", { kind: "decision", text: "Keep the evidence" }, "point", time);
  legacy.workspace = tracking.addItem(legacy.workspace, "project", { type: "bug", title: "Check", ref: "REF-1" }, "item", time);
  delete legacy.workspace.families;
  delete legacy.workspace.goals;
  const record = legacy.workspace.projects[0];
  delete record.priority; delete record.start; delete record.due;
  legacy.navigation.activeId = "project";
  legacy.navigation.section = "items";
  legacy.reports = [["project", "Saved summary"]];
  const before = structuredClone(legacy);
  const upgraded = state.validateSnapshot(legacy);
  assert.equal(upgraded.schemaVersion, 12);
  assert.deepEqual(upgraded.workspace.projects[0], { ...record, priority: 2, start: "", due: "" });
  assert.deepEqual(upgraded.navigation, { ...legacy.navigation, annualYear: null });
  assert.deepEqual(upgraded.reports, legacy.reports);
  assert.deepEqual(legacy, before);
  expectCode(() => state.validateSnapshot({ ...legacy, navigation: { ...legacy.navigation, route: "planning" } }), "INVALID_STATE");
  expectCode(() => state.validateSnapshot({ ...legacy, workspace: { ...legacy.workspace, projects: [{ ...record, due: "" }] } }), "INVALID_STATE");
  upgraded.navigation.route = "planning";
  assert.equal(state.validateSnapshot(upgraded).navigation.route, "planning");
});
